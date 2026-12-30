import type { PlayerForm } from '#services/community/games'
import { longestRun, TITLE_MIN_GAMES } from '#services/community/group_titles'

/**
 * A group's week (docs/desktop-sync.md §15.10), posted to its Discord channel on Monday morning:
 * its best player, who climbed most, the worst losing streak, who played most, the champion the
 * group played most and its best duo. Pure: the forms, duos and champions come from the games
 * core stores, the LP from the ranks it fetched.
 */

/** Days a recap looks back on. */
export const RECAP_DAYS = 7
/** A losing (or winning) streak worth telling. */
export const RECAP_STREAK = 3
/** Games a duo needs to be told. */
export const RECAP_DUO_GAMES = 3

export interface GroupRecap {
  since: number
  until: number
  /** The members' ranked games (one game played together counts once). */
  games: number
  /** Best win rate over `TITLE_MIN_GAMES` games or more. */
  best: { puuid: string; games: number; wins: number } | null
  /** Most Solo/Duo LP won over the week (tiers and divisions counted). */
  climber: { puuid: string; lp: number } | null
  /** Longest run of losses, `RECAP_STREAK` or more. */
  streak: { puuid: string; losses: number } | null
  /** Most games played. */
  active: { puuid: string; games: number } | null
  champion: { championId: number; games: number; wins: number } | null
  duo: { players: [string, string]; games: number; wins: number } | null
}

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND']
const DIVISIONS = ['IV', 'III', 'II', 'I']

/** A Solo/Duo rank as LP from the bottom of Iron (Master and up: Diamond I's top, plus LP). */
export function ladderLp(tier: string, division: string | null, lp: number) {
  const t = tier.toUpperCase()
  const i = TIERS.indexOf(t)
  if (i >= 0) return i * 400 + Math.max(0, DIVISIONS.indexOf(String(division))) * 100 + lp
  if (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(t)) return TIERS.length * 400 + lp
  return null
}

export interface RankSnapshot {
  puuid: string
  tier: string
  division: string | null
  lp: number
  at: number
}

/**
 * LP won over a period by League account, from their rank snapshots: the last one minus the last
 * one taken before `since` (or, without one, the first one since). One snapshot says nothing.
 */
export function lpGains(snapshots: RankSnapshot[], since: number) {
  const byPuuid = new Map<string, RankSnapshot[]>()
  for (const s of snapshots) byPuuid.set(s.puuid, [...(byPuuid.get(s.puuid) ?? []), s])
  const gains = new Map<string, number>()
  for (const [puuid, list] of byPuuid) {
    const sorted = [...list].sort((a, b) => a.at - b.at)
    const before = sorted.filter((s) => s.at <= since).pop()
    const start = before ?? sorted[0]
    const end = sorted[sorted.length - 1]
    if (start === end) continue
    const from = ladderLp(start.tier, start.division, start.lp)
    const to = ladderLp(end.tier, end.division, end.lp)
    if (from !== null && to !== null) gains.set(puuid, to - from)
  }
  return gains
}

const rate = (x: { games: number; wins: number }) => x.wins / Math.max(1, x.games)

export function buildRecap(input: {
  since: number
  until: number
  games: number
  forms: PlayerForm[]
  duos: { players: [string, string]; games: number; wins: number }[]
  champions: { championId: number; games: number; wins: number }[]
  gains: Map<string, number>
}): GroupRecap {
  const { forms } = input
  const best = forms
    .filter((f) => f.games >= TITLE_MIN_GAMES)
    .sort((a, b) => rate(b) - rate(a) || b.games - a.games)[0]
  const climber = [...input.gains].filter(([, lp]) => lp > 0).sort((a, b) => b[1] - a[1])[0]
  const streak = forms
    .map((f) => ({ puuid: f.puuid, losses: longestRun(f.results, false), games: f.games }))
    .filter((s) => s.losses >= RECAP_STREAK)
    .sort((a, b) => b.losses - a.losses || b.games - a.games)[0]
  const active = forms.filter((f) => f.games > 0).sort((a, b) => b.games - a.games)[0]
  const duo = input.duos
    .filter((d) => d.games >= RECAP_DUO_GAMES)
    .sort((a, b) => rate(b) - rate(a) || b.games - a.games)[0]
  return {
    since: input.since,
    until: input.until,
    games: input.games,
    best: best ? { puuid: best.puuid, games: best.games, wins: best.wins } : null,
    climber: climber ? { puuid: climber[0], lp: climber[1] } : null,
    streak: streak ? { puuid: streak.puuid, losses: streak.losses } : null,
    active: active ? { puuid: active.puuid, games: active.games } : null,
    champion: input.champions[0] ?? null,
    duo: duo ? { players: duo.players, games: duo.games, wins: duo.wins } : null,
  }
}

/**
 * When this week's recap is due: Monday 10:00 in Paris (the hour Discord channels wake up), as
 * epoch ms, for the week `now` is in.
 */
export function recapDue(now: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    hourCycle: 'h23',
    minute: 'numeric',
  }).formatToParts(new Date(now))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'))
  // Paris's offset now, from its wall clock against UTC.
  const wall = Date.UTC(
    Number(get('year')),
    Number(get('month')) - 1,
    Number(get('day')),
    Number(get('hour')),
    Number(get('minute'))
  )
  const offset = wall - Math.floor(now / 60_000) * 60_000
  const monday = Date.UTC(
    Number(get('year')),
    Number(get('month')) - 1,
    Number(get('day')) - day,
    10
  )
  return monday - offset
}

/** The time zone a group's recaps follow when its owner gave none. */
export const RECAP_ZONE = 'Europe/Paris'
/** The hour the week's recap goes, on its day. */
export const WEEK_HOUR = 10

/** An IANA time zone this server knows (`Europe/Paris`), or null. */
export function zoneOf(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 64) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return value
  } catch {
    return null
  }
}

/** The wall clock in `zone` at `now`, and the zone's offset from UTC then (ms). */
function wallClock(now: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    hourCycle: 'h23',
    minute: 'numeric',
  }).formatToParts(new Date(now))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const year = Number(get('year'))
  const month = Number(get('month')) - 1
  const day = Number(get('day'))
  const at = Date.UTC(year, month, day, Number(get('hour')), Number(get('minute')))
  return {
    year,
    month,
    day,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
    offset: at - Math.floor(now / 60_000) * 60_000,
  }
}

/**
 * The last time, `now` or before, the clock in `zone` showed `hour`:00, on `weekday` (0 Sunday to
 * 6 Saturday) when one is given: when a group's daily or weekly recap was due (epoch ms).
 */
export function lastDue(now: number, zone: string, hour: number, weekday: number | null = null) {
  const w = wallClock(now, zone)
  const back = weekday === null ? 0 : (w.weekday - weekday + 7) % 7
  const at = (days: number) => Date.UTC(w.year, w.month, w.day - days, hour) - w.offset
  const due = at(back)
  return due <= now ? due : at(back + (weekday === null ? 1 : 7))
}
