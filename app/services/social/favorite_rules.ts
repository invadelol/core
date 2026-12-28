import { AccountError } from '#services/accounts/errors'
import { CLIP_ID, MATCH_ID } from '#services/social/saved'
import { PUUID, UUID } from '#services/social/cards'

/**
 * What the app may send about its favorites (docs/desktop-sync.md §10.7): the shape of each
 * change, checked here before any of it reaches the database, and which of two changes to the same
 * favorite stands.
 */

const CHAMPION = '[1-9]\\d{0,5}'
const LANE = '(?:TOP|JUNGLE|MID|ADC|SUPPORT)'

/** The ids of each kind. A champion, a build, a rune page and a matchup open a page of the app. */
const IDS = {
  champion: new RegExp(`^${CHAMPION}$`),
  build: new RegExp(`^${CHAMPION}:${LANE}:\\d{1,5}$`),
  runes: new RegExp(`^${CHAMPION}:${LANE}:\\d{1,5}$`),
  matchup: new RegExp(`^${CHAMPION}:${LANE}:${CHAMPION}$`),
  match: MATCH_ID,
  clip: CLIP_ID,
} as const

export type FavoriteKind = keyof typeof IDS
export type PageKind = Exclude<FavoriteKind, 'match' | 'clip'>

export const isPageKind = (kind: FavoriteKind): kind is PageKind =>
  kind !== 'match' && kind !== 'clip'

/** A saved game as the app's row shows it, from its player's side. */
export interface FavoriteGame {
  championId: number
  queueId: number
  win: boolean
  remake: boolean
  kills: number
  deaths: number
  assists: number
  /** Epoch ms. */
  creation: number
  /** Seconds. */
  duration: number
}

/** `invade_saved.data`. */
export interface GameData extends FavoriteGame {
  label: string
  /** The player as the app named them: the client's raw PUUID, or the API's. */
  player: string | null
}

export interface FavoriteOp {
  op: 'save' | 'unsave'
  kind: FavoriteKind
  id: string
  /** When the person did it, by this server's clock. */
  at: Date
  label: string
  /** Whose game a match is, as sent: a raw PUUID is mapped where it is stored. */
  player: string | null
  /** What the row of a match shows; null when the app sent none. */
  game: FavoriteGame | null
}

/** Changes a request may carry, and favorites an account keeps beside its clips and matches. */
export const FAVORITE_LIMITS = { ops: 100, kept: 1000, removed: 2000 }
const TEN_YEARS_MS = 10 * 365 * 86_400_000

/** One line of text, 80 characters at most, without anything the database refuses. */
export function cleanLabel(value: unknown): string {
  if (typeof value !== 'string') return ''
  const line = value
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cs}]/gu, '')
    .trim()
  return Array.from(line).slice(0, 80).join('')
}

const count = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max

function gameOf(raw: unknown): FavoriteGame | null {
  if (raw === undefined || raw === null) return null
  const g = raw as Record<string, unknown>
  if (
    typeof raw !== 'object' ||
    !count(g.championId, 999_999) ||
    !count(g.queueId, 99_999) ||
    typeof g.win !== 'boolean' ||
    typeof g.remake !== 'boolean' ||
    !count(g.kills, 999) ||
    !count(g.deaths, 999) ||
    !count(g.assists, 999) ||
    !count(g.creation, 8_640_000_000_000) ||
    !count(g.duration, 86_400)
  ) {
    throw AccountError.invalid('This is not a game the app shows.')
  }
  const { championId, queueId, win, remake, kills, deaths, assists, creation, duration } =
    g as unknown as FavoriteGame
  return { championId, queueId, win, remake, kills, deaths, assists, creation, duration }
}

/**
 * One change, or a refusal. `ago`: how long ago the person did it, in milliseconds by their own
 * clock, so a computer whose clock is wrong still says when; it becomes a date of this server.
 */
export function favoriteOp(raw: unknown, now: number): FavoriteOp {
  const o = raw as Record<string, unknown> | null
  if (!o || typeof o !== 'object' || (o.op !== 'save' && o.op !== 'unsave')) {
    throw AccountError.invalid('Unknown change.')
  }
  const kind = o.kind as FavoriteKind
  if (typeof kind !== 'string' || !Object.hasOwn(IDS, kind)) {
    throw AccountError.invalid('Unknown kind of favorite.')
  }
  if (typeof o.id !== 'string' || !IDS[kind].test(o.id)) {
    throw AccountError.invalid('Unknown favorite.')
  }
  const ago = o.ago ?? 0
  if (typeof ago !== 'number' || !Number.isFinite(ago)) {
    throw AccountError.invalid('Unknown date.')
  }
  const match = kind === 'match' && o.op === 'save'
  const player =
    match && typeof o.player === 'string' && (UUID.test(o.player) || PUUID.test(o.player))
      ? o.player
      : null
  return {
    op: o.op,
    kind,
    id: o.id,
    at: new Date(now - Math.min(Math.max(0, Math.trunc(ago)), TEN_YEARS_MS)),
    label: cleanLabel(o.label),
    player,
    game: match ? gameOf(o.game) : null,
  }
}

/**
 * Whether a change still stands against what the account already knows: the latest thing the
 * person did to a favorite wins, wherever they did it and whenever it arrives. A star older than
 * the last removal, or a removal older than the star kept, comes too late. A tie is a removal.
 */
export function stands(
  change: Pick<FavoriteOp, 'op' | 'at'>,
  known: { savedAt: Date | null; removedAt: Date | null }
): boolean {
  return change.op === 'save'
    ? !known.removedAt || known.removedAt < change.at
    : !known.savedAt || known.savedAt <= change.at
}
