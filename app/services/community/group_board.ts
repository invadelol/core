import { ladderLp, lpGains, type RankSnapshot } from '#services/community/group_recap'

/**
 * A group's board (docs/desktop-sync.md §15.11): its Solo/Duo ranking over a period (today, the
 * last 7 days, the season) with each member's LP won, record, KDA and last games, and what
 * happened since last evening (promotions, streaks, one member passing another). Pure parts here,
 * read from the games and ranks core stores (never Riot) in `groups.ts`.
 */

export const BOARD_PERIODS = ['day', 'week', 'season'] as const
export type BoardPeriod = (typeof BOARD_PERIODS)[number]

/** Last games shown per member. */
export const BOARD_LAST = 10
/** A run of this many wins or losses in a row is an event. */
export const BOARD_STREAK = 3
/** "Since last evening": from this hour of the day before, in the viewer's time. */
export const EVENING_HOUR = 18

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** The start of the viewer's day (epoch ms), `offset` their minutes from UTC. */
export function dayStart(now: number, offset: number) {
  const shift = offset * 60_000
  return Math.floor((now + shift) / DAY) * DAY - shift
}

/** When a period starts (epoch ms). */
export function boardSince(period: BoardPeriod, now: number, offset: number, seasonStart: number) {
  if (period === 'day') return dayStart(now, offset)
  if (period === 'week') return now - 7 * DAY
  return seasonStart
}

/** Last evening, in the viewer's time: the events are counted from there. */
export function eveningBefore(now: number, offset: number) {
  return dayStart(now, offset) - (24 - EVENING_HOUR) * HOUR
}

/** One of a member's last games: when, won or not, the champion and the role. */
export interface BoardGame {
  at: number
  win: boolean
  championId: number
  role: string
}

export interface BoardMember {
  puuid: string
  /** LP won (or lost) over the period, Solo/Duo, from the ranks core fetched; null unknown. */
  gain: number | null
  /** Their Solo/Duo rank as LP from the bottom of Iron, now and at the period's start. */
  ladder: number | null
  ladderBefore: number | null
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  /** Their last games (`BOARD_LAST`), newest first: won or not. */
  last: boolean[]
  /** The champion and role they played most over the period (else in their last games). */
  championId: number | null
  role: string | null
}

export type BoardEvent =
  | {
      kind: 'promoted' | 'demoted'
      puuid: string
      at: number
      tier: string
      division: string | null
    }
  | { kind: 'streak'; puuid: string; at: number; win: boolean; count: number }
  | { kind: 'passed'; puuid: string; at: number; other: string }

/** The member's rank as ladder LP in a snapshot. */
const ladderOf = (s: Pick<RankSnapshot, 'tier' | 'division' | 'lp'>) =>
  ladderLp(s.tier, s.division, s.lp)

/** The ladder LP each member had at `at`: their last snapshot taken by then, else none. */
export function laddersAt(snapshots: RankSnapshot[], at: number) {
  const out = new Map<string, number>()
  const latest = new Map<string, RankSnapshot>()
  for (const s of snapshots) {
    if (s.at > at) continue
    const seen = latest.get(s.puuid)
    if (!seen || s.at > seen.at) latest.set(s.puuid, s)
  }
  for (const [puuid, s] of latest) {
    const value = ladderOf(s)
    if (value !== null) out.set(puuid, value)
  }
  return out
}

const tierIndex = (tier: string) =>
  [
    'IRON',
    'BRONZE',
    'SILVER',
    'GOLD',
    'PLATINUM',
    'EMERALD',
    'DIAMOND',
    'MASTER',
    'GRANDMASTER',
    'CHALLENGER',
  ].indexOf(tier.toUpperCase())

/**
 * What happened since `since`, newest first: a member reaching a new tier or falling to a lower
 * one (between two snapshots), a run of `BOARD_STREAK` or more wins or losses that is still going
 * and has a game since then, and a member passing another on the ladder (below at `since`, above
 * now; ties left out).
 */
export function boardEvents(input: {
  since: number
  now: number
  snapshots: RankSnapshot[]
  last: Map<string, BoardGame[]>
}): BoardEvent[] {
  const events: BoardEvent[] = []
  const byPuuid = new Map<string, RankSnapshot[]>()
  for (const s of input.snapshots) byPuuid.set(s.puuid, [...(byPuuid.get(s.puuid) ?? []), s])
  for (const [puuid, list] of byPuuid) {
    const sorted = [...list].sort((a, b) => a.at - b.at)
    for (let i = 1; i < sorted.length; i++) {
      const before = sorted[i - 1]
      const after = sorted[i]
      if (after.at <= input.since) continue
      const from = tierIndex(before.tier)
      const to = tierIndex(after.tier)
      if (from < 0 || to < 0 || from === to) continue
      events.push({
        kind: to > from ? 'promoted' : 'demoted',
        puuid,
        at: after.at,
        tier: after.tier.toUpperCase(),
        division: to >= 7 ? null : after.division,
      })
    }
  }
  for (const [puuid, games] of input.last) {
    if (!games.length || games[0].at < input.since) continue
    const win = games[0].win
    let count = 0
    while (count < games.length && games[count].win === win) count++
    if (count >= BOARD_STREAK) events.push({ kind: 'streak', puuid, at: games[0].at, win, count })
  }
  const then = laddersAt(input.snapshots, input.since)
  const now = laddersAt(input.snapshots, input.now)
  const puuids = [...now.keys()].filter((p) => then.has(p))
  for (const a of puuids) {
    for (const b of puuids) {
      if (a === b) continue
      if (then.get(a)! < then.get(b)! && now.get(a)! > now.get(b)!) {
        const at = Math.max(...(byPuuid.get(a) ?? []).map((s) => s.at))
        events.push({ kind: 'passed', puuid: a, at, other: b })
      }
    }
  }
  return events.sort((x, y) => y.at - x.at || x.kind.localeCompare(y.kind))
}

/** The most frequent value of a list (the first one met among ties), or null. */
function mostOf<T>(values: T[]): T | null {
  const counts = new Map<T, number>()
  let best: T | null = null
  let top = 0
  for (const v of values) {
    const n = (counts.get(v) ?? 0) + 1
    counts.set(v, n)
    if (n > top) {
      top = n
      best = v
    }
  }
  return best
}

/** Each member's board row, from their period's form, last games and rank snapshots. */
export function boardMembers(input: {
  puuids: string[]
  since: number
  now: number
  snapshots: RankSnapshot[]
  forms: Map<
    string,
    {
      games: number
      wins: number
      kills: number
      deaths: number
      assists: number
      championId: number | null
      role: string | null
    }
  >
  last: Map<string, BoardGame[]>
}): BoardMember[] {
  const gains = lpGains(input.snapshots, input.since)
  const before = laddersAt(input.snapshots, input.since)
  const now = laddersAt(input.snapshots, input.now)
  return input.puuids.map((puuid) => {
    const form = input.forms.get(puuid)
    const last = input.last.get(puuid) ?? []
    return {
      puuid,
      gain: gains.get(puuid) ?? (now.has(puuid) && before.has(puuid) ? 0 : null),
      ladder: now.get(puuid) ?? null,
      ladderBefore: before.get(puuid) ?? null,
      games: form?.games ?? 0,
      wins: form?.wins ?? 0,
      kills: form?.kills ?? 0,
      deaths: form?.deaths ?? 0,
      assists: form?.assists ?? 0,
      last: last.slice(0, BOARD_LAST).map((g) => g.win),
      championId: form?.championId ?? mostOf(last.map((g) => g.championId)),
      role: form?.role || mostOf(last.map((g) => g.role).filter(Boolean)),
    }
  })
}
