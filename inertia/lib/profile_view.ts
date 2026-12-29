import type {
  CustomizeData,
  OverviewData,
  ProfileHead,
  ProfileSettings,
  Showcase,
  ShowcaseKey,
} from './invade_profile.js'
import { linkUrl } from './invade_profile.js'

/**
 * How the Invade profile page lays itself out, and how it previews the owner's choices before
 * they are saved.
 */

/**
 * Where a showcase goes under the leading one, and about how tall it is there (px): the wide
 * column, the narrow one, or either, whichever is shorter so far. One line per showcase.
 */
const PLACES: Record<ShowcaseKey, { wide?: number; narrow?: number }> = {
  games: { wide: 760 },
  tierList: { wide: 260, narrow: 300 },
  pinned: { wide: 450, narrow: 480 },
  favorites: { wide: 390, narrow: 220 },
  signature: { narrow: 290 },
  friends: { wide: 160 },
  champion: { wide: 280, narrow: 330 },
  match: { wide: 160 },
  clips: { wide: 250 },
  builds: { narrow: 260 },
  season: { narrow: 160 },
}

export interface OverviewLayout {
  /** The first showcase, across the page; null when it is the games (they lead their column). */
  lead: ShowcaseKey | null
  wide: ShowcaseKey[]
  narrow: ShowcaseKey[]
}

/**
 * The Overview, from the showcases that have something to show, in the owner's order: the first
 * one leads across the page, the others follow in two columns, each in that order. The games lead
 * from the wide column, with the rest beside them. Never an empty column beside a full one.
 */
export function overviewLayout(order: ShowcaseKey[]): OverviewLayout {
  const lead = order.length && order[0] !== 'games' ? order[0] : null
  const rest = lead ? order.slice(1) : order
  const wide: ShowcaseKey[] = []
  const narrow: ShowcaseKey[] = []
  let left = 0
  let right = 0
  for (const key of rest) {
    const place = PLACES[key]
    if (place.wide && (!place.narrow || left <= right)) {
      wide.push(key)
      left += place.wide
    } else {
      narrow.push(key)
      right += place.narrow ?? 0
    }
  }
  if (wide.length) return { lead, wide, narrow }
  return {
    lead,
    wide: narrow.filter((_, i) => i % 2 === 0),
    narrow: narrow.filter((_, i) => i % 2 === 1),
  }
}

/** How many clips the Clips showcase draws: the pinned one first, then the newest. */
export const LEAD_CLIPS = 3
/** The clips each of the two clip showcases draws; the second never repeats the first. */
export function overviewClips(overview: OverviewData, order: ShowcaseKey[]) {
  const all = [
    ...(overview.pinned ? [overview.pinned] : []),
    ...overview.clips.filter((c) => c.id !== overview.pinned?.id),
  ]
  const first = all.slice(0, LEAD_CLIPS)
  return {
    pinned: first,
    clips: (order.includes('pinned') ? all.slice(LEAD_CLIPS) : all).slice(0, 6),
  }
}

/** Whether a showcase has something to show; an empty one is left out of the page. */
export function filled(key: ShowcaseKey, o: OverviewData, order: ShowcaseKey[]): boolean {
  switch (key) {
    case 'games':
      return Boolean(o.games?.games.length)
    case 'pinned':
    case 'clips':
      return overviewClips(o, order)[key].length > 0
    case 'favorites':
    case 'signature':
    case 'builds':
    case 'friends':
      return o[key].length > 0
    case 'champion':
    case 'match':
    case 'tierList':
    case 'season':
      return o[key] !== null
  }
}

/* ── The owner's order ─────────────────────────────────────────── */

/** What the profile puts forward, then what it leaves out, each in its order. */
const tidy = (list: Showcase[]) => [...list.filter((s) => s.on), ...list.filter((s) => !s.on)]

/** Moves a shown showcase to place `to` among the shown ones (0 leads the profile). */
export function moveShowcase(list: Showcase[], key: ShowcaseKey, to: number): Showcase[] {
  const shown = list.filter((s) => s.on)
  const from = shown.findIndex((s) => s.key === key)
  if (from < 0) return list
  const [item] = shown.splice(from, 1)
  shown.splice(Math.max(0, Math.min(to, shown.length)), 0, item)
  return [...shown, ...list.filter((s) => !s.on)]
}

/** Puts a showcase on the profile (after the others) or takes it off; `pick` sets its choice. */
export function switchShowcase(
  list: Showcase[],
  key: ShowcaseKey,
  on: boolean,
  pick: Partial<Showcase> = {}
): Showcase[] {
  const item = list.find((s) => s.key === key)
  if (!item) return list
  const next = { ...item, ...pick, key, on }
  const others = tidy(list.filter((s) => s.key !== key))
  const shown = others.filter((s) => s.on)
  return [...shown, next, ...others.filter((s) => !s.on)]
}

/** Changes what a showcase carries (its champion, words or game), in place. */
export const pickShowcase = (list: Showcase[], key: ShowcaseKey, pick: Partial<Showcase>) =>
  list.map((s) => (s.key === key ? { ...s, ...pick } : s))

const art = (skin: number) => `${Math.floor(skin / 1000)}-${skin % 1000}`

/** The head as it will look with `draft` saved: backdrop, avatar, accent, frame, bio, links. */
export function previewHead(
  head: ProfileHead,
  draft: ProfileSettings,
  customize: CustomizeData
): ProfileHead {
  const owned = new Set(customize.backdrops.map((b) => b.id))
  const skin = draft.backdrop !== null && owned.has(draft.backdrop) ? draft.backdrop : null
  const backdrop = skin
    ? { url: `/cdn/splash/${art(skin)}.jpg`, skin }
    : customize.fallbackChampion
      ? { url: `/cdn/splash/${customize.fallbackChampion}.jpg`, skin: null }
      : null
  const icon = customize.iconId !== null ? `/cdn/profile-icon/${customize.iconId}.png` : null
  const avatarUrl = head.pro?.photo
    ? head.avatarUrl
    : draft.avatar !== 'icon' && skin
      ? `/cdn/tile/${art(skin)}.jpg`
      : icon
  return {
    ...head,
    bio: draft.bio.replace(/\s+/g, ' ').trim(),
    links: draft.links
      .filter((l) => l.handle.trim())
      .map((l) => ({ ...l, url: linkUrl(l.kind, l.handle.replace(/^@/, '')) })),
    accent: draft.accent,
    frame: draft.frame,
    backdrop,
    avatarUrl,
  }
}

/** The Overview as it will look with `draft` saved: what it puts forward, its champion and game. */
export function previewOverview(
  overview: OverviewData,
  draft: ProfileSettings,
  customize: CustomizeData,
  names: Record<number, string>
): OverviewData {
  const picked = draft.showcases.find((s) => s.key === 'champion')
  const played = customize.champions.find((c) => c.championId === picked?.champion)
  const best = draft.showcases.find((s) => s.key === 'match')?.match
  return {
    ...overview,
    showcases: draft.showcases.filter((s) => s.on).map((s) => s.key),
    champion:
      picked?.champion && names[picked.champion]
        ? {
            championId: picked.champion,
            name: names[picked.champion],
            games: played?.games ?? 0,
            wins: played?.wins ?? 0,
            note: (picked.note ?? '').replace(/\s+/g, ' ').trim(),
          }
        : null,
    match: best
      ? ([...(overview.games?.games ?? []), overview.match].find((g) => g?.matchId === best) ??
        null)
      : null,
  }
}

/** The game to start from when Best game is added: the best KDA among the latest wins. */
export function bestGame(games: OverviewData['games']) {
  const kda = (g: { kills: number; deaths: number; assists: number }) =>
    (g.kills + g.assists) / Math.max(1, g.deaths)
  const list = (games?.games ?? []).filter((g) => !g.durationSec || g.durationSec >= 300)
  return [...list].sort((a, b) => Number(b.win) - Number(a.win) || kda(b) - kda(a))[0] ?? null
}

/** An editable copy of the owner's choices, apart from the page's props. */
export const copySettings = (settings: ProfileSettings): ProfileSettings => ({
  ...settings,
  links: settings.links.map((l) => ({ ...l })),
  showcases: tidy(settings.showcases).map((s) => ({ ...s })),
  favorites: [...settings.favorites],
})

/** A clip's length: 21000 → "0:21". */
export function clipLength(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A game clock from its start: "18:42". */
export function gameClock(startedAt: number, now: number) {
  const s = Math.max(0, Math.floor((now - startedAt) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Text as a search compares it: accents, case and punctuation ignored. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
