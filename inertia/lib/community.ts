/**
 * What a community's two pages on the site are given (`/community/<id>` and its `/challenge`),
 * and the pure maths they draw with. A player is never named by an account id here: everything
 * points at `players` by position, and the server builds these from what the page shows only.
 */

export interface CommunityRank {
  tier: string
  /** "I" to "IV"; null from Master up. */
  division: string | null
  lp: number
}

/** The community as both pages' top bar shows it. */
export interface CommunityHead {
  id: string
  name: string
  /** Seen by its owner and its members only. */
  private: boolean
  /** Its crest, a profile icon id. */
  crest: number | null
  color: string | null
  players: number
  /** The Discord server Invade's bot posts in, by its name. */
  server: string | null
  /** The latest challenge, for the tab. */
  challenge: { status: ChallengeStatus; days: number } | null
  /** The visitor made it: the empty states tell them what to do. */
  mine: boolean
}

export interface CommunityPlayer {
  name: string
  tag: string
  icon: number
  /** The visitor's own League account. */
  you: boolean
  rank: CommunityRank | null
  /** The champion and role they play most over the period, when a game is stored. */
  champion: number | null
  role: string | null
}

export type BoardPeriod = 'day' | 'week' | 'season'
export const BOARD_PERIODS: { key: BoardPeriod; label: string }[] = [
  { key: 'day', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'season', label: 'Season' },
]

/** A player's line of the ranking; the rows follow `players`. */
export interface BoardRow {
  /** Among the ranked, from 1; null without a rank. */
  place: number | null
  /** LP to the ranked player above. */
  gap: number | null
  /** Solo/Duo LP won or lost over the period. */
  gain: number | null
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  /** Their last ranked games, newest first: won or not. */
  last: boolean[]
}

export type CommunityEvent = { at: number; player: number } & (
  | { kind: 'promoted' | 'demoted'; rank: string }
  | { kind: 'streak'; win: boolean; count: number }
  | { kind: 'passed'; other: number }
)

export interface CommunityGame {
  matchId: string
  at: number
  queueId: number
  /** In seconds. */
  duration: number
  /** The community's players in it. */
  players: {
    player: number
    champion: number
    win: boolean
    remake: boolean
    kills: number
    deaths: number
    assists: number
    lp: number | null
  }[]
}

export interface CommunityDuo {
  players: [number, number]
  games: number
  wins: number
}

export interface CommunityTitle {
  id: string
  player: number
  value: number
}

/** A player's averages over the period; `player` points at `players`. */
export interface StatRow {
  player: number
  games: number
  win: number
  kda: number
  kills: number
  deaths: number
  assists: number
  damage: number
  cs: number
  kp: number | null
  vision: number
}

export interface CommunityStats {
  period: 'week' | 'season'
  duos: CommunityDuo[]
  titles: CommunityTitle[]
  rows: StatRow[]
}

/* ── The challenge ─────────────────────────────────────────────── */

export type ChallengeStatus = 'upcoming' | 'live' | 'done'
export type Team = 'a' | 'b'

export interface TeamScore {
  name: string
  gain: number
  today: number
}

export interface ChallengePlayer {
  name: string
  tag: string
  icon: number
  you: boolean
  team: Team | null
  champion: number | null
  /** LP won since the start; null without a rank. */
  gain: number | null
  today: number | null
  from: CommunityRank | null
  to: CommunityRank | null
  played: number
  /** They played every game that counts. */
  done: boolean
  /** The LP won by the end of each day passed. */
  days: (number | null)[]
}

export interface Challenge {
  status: ChallengeStatus
  startsAt: number
  endsAt: number
  /** "Sunday at 23:59", in the challenge's own time zone. */
  startsText: string
  endsText: string
  /** Days left (live), or before it starts (upcoming). */
  days: number
  /** How long it lasts, in days. */
  length: number
  maxGames: number | null
  teams: { a: TeamScore; b: TeamScore } | null
  /** Each midnight after the start. */
  ends: number[]
  /** The day it starts, then the one each midnight opens: "Jan 7", "Jan 8"… */
  dates: string[]
  /** Best first. */
  players: ChallengePlayer[]
  /** The last games are counted: the podium is for good. */
  finished: boolean
}

/** What the community's page tells of it, in a strip. */
export interface ChallengeStrip {
  status: ChallengeStatus
  days: number
  startsText: string
  endsText: string
  teams: { a: TeamScore; b: TeamScore } | null
  /** The first ones, best first. */
  players: Pick<ChallengePlayer, 'name' | 'icon' | 'team' | 'champion' | 'gain' | 'you'>[]
}

const DAY = 86_400_000

/** Days left, today counted (live), or days before the start (upcoming); 0 once over. */
export function daysLeft(
  c: { status: ChallengeStatus; startsAt: number; endsAt: number },
  now: number
) {
  if (c.status === 'upcoming') return Math.max(1, Math.ceil((c.startsAt - now) / DAY))
  if (c.status === 'done' || now > c.endsAt) return 0
  return Math.max(1, Math.ceil((c.endsAt + 1 - now) / DAY))
}

/* ── Words ─────────────────────────────────────────────────────── */

const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
const word = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

/** "Diamond III", "Challenger". */
export const rankWord = (r: Pick<CommunityRank, 'tier' | 'division'>) =>
  `${word(r.tier)}${!APEX.has(r.tier.toUpperCase()) && r.division ? ` ${r.division}` : ''}`

/** "1 day", "3 days". */
export const daysWord = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US')
/** "+118", "−15", "0" (a minus sign, not a hyphen). */
export const signedLp = (n: number) => (n ? `${n > 0 ? '+' : '−'}${thousands(Math.abs(n))}` : '0')

/** (kills + assists) per death, as the site counts it (no death counts as one). */
export const kdaOf = (r: { kills: number; deaths: number; assists: number }) =>
  (r.kills + r.assists) / Math.max(1, r.deaths)

/** Each title's name, what it is held for, and its figure. */
export const TITLES: Record<string, { name: string; of: string; figure: (v: number) => string }> = {
  carry: { name: 'The carry', of: 'damage a minute', figure: thousands },
  butcher: { name: 'The butcher', of: 'kills a game', figure: (v) => v.toFixed(1) },
  guardian: { name: 'Guardian angel', of: 'assists a game', figure: (v) => v.toFixed(1) },
  feeder: { name: 'The feeder', of: 'deaths a game', figure: (v) => v.toFixed(1) },
  unkillable: { name: 'Unkillable', of: 'deaths a game', figure: (v) => v.toFixed(1) },
  farmer: { name: 'The farmer', of: 'CS a minute', figure: (v) => v.toFixed(1) },
  seer: { name: 'The seer', of: 'vision a minute', figure: (v) => v.toFixed(1) },
  winner: { name: 'The winner', of: 'of games won', figure: (v) => `${Math.round(v * 100)}%` },
  blackcat: { name: 'The black cat', of: 'of games won', figure: (v) => `${Math.round(v * 100)}%` },
  hot: { name: 'On fire', of: 'wins in a row', figure: String },
  cursed: { name: 'Cursed', of: 'losses in a row', figure: String },
  nolife: { name: 'No-life', of: 'games played', figure: String },
  insomniac: { name: 'Insomniac', of: 'games after midnight', figure: String },
  onetrick: {
    name: 'One-trick',
    of: 'of games on one champion',
    figure: (v) => `${Math.round(v * 100)}%`,
  },
}

/**
 * The titles of the class photo, `max` at most: one per player first (everyone is in the picture),
 * then the titles left, in the order the server ranks them.
 */
export function photoOf(titles: CommunityTitle[], max = 7): CommunityTitle[] {
  const known = titles.filter((t) => TITLES[t.id])
  const seen = new Set<number>()
  const first: CommunityTitle[] = []
  const rest: CommunityTitle[] = []
  for (const title of known) {
    if (seen.has(title.player)) rest.push(title)
    else {
      seen.add(title.player)
      first.push(title)
    }
  }
  return [...first, ...rest].slice(0, max)
}

/** The games two players or more were in: the fullest first, then the newest two others. */
export function togetherOf(games: CommunityGame[], max = 3): CommunityGame[] {
  const shared = games.filter((g) => g.players.length > 1)
  if (!shared.length) return []
  const lead = shared.reduce((a, b) => (b.players.length > a.players.length ? b : a))
  return [lead, ...shared.filter((g) => g !== lead)].slice(0, max)
}

/* ── The race ──────────────────────────────────────────────────── */

/** A player's line: 0 at the start, their LP won at each midnight passed, then now. */
export function seriesOf(
  c: Pick<Challenge, 'startsAt' | 'endsAt' | 'ends'>,
  p: Pick<ChallengePlayer, 'gain' | 'days'>,
  now: number
) {
  const points: { at: number; lp: number }[] = [{ at: c.startsAt, lp: 0 }]
  p.days.forEach((lp, i) => {
    const at = Math.min(c.ends[i], c.endsAt)
    if (lp !== null && at > points[points.length - 1].at && at <= now) points.push({ at, lp })
  })
  const last = Math.min(now, c.endsAt)
  if (p.gain !== null && last > points[points.length - 1].at) points.push({ at: last, lp: p.gain })
  return points
}

/** Round steps for an LP axis between two values: at most `max` lines, 0 always on one. */
export function lpSteps(lo: number, hi: number, max = 6): number[] {
  const span = Math.max(1, hi - lo)
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => span / s <= max) ?? 5000
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v || 0)
  return out
}

/**
 * Where labels go so none covers another: each keeps its own place when it can, neighbours closer
 * than `gap` are pushed apart evenly, all between `top` and `bottom`. `at` is sorted.
 */
export function spread(at: number[], gap: number, top: number, bottom: number): number[] {
  const out = [...at]
  for (let pass = 0; pass < 80; pass++) {
    let moved = false
    for (let i = 1; i < out.length; i++) {
      const miss = gap - (out[i] - out[i - 1])
      if (miss > 0.1) {
        out[i] += miss / 2
        out[i - 1] -= miss / 2
        moved = true
      }
    }
    if (!moved) break
  }
  if (out.length && out[0] < top) {
    out[0] = top
    for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap)
  }
  const last = out.length - 1
  if (last >= 0 && out[last] > bottom) {
    out[last] = bottom
    for (let i = last - 1; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - gap)
  }
  return out
}

export type Highlight =
  | { kind: 'comeback'; team: Team; lp: number; player: ChallengePlayer | null }
  | { kind: 'today'; player: ChallengePlayer; lp: number }
  | { kind: 'left'; player: ChallengePlayer; left: number; max: number }
  | { kind: 'most'; player: ChallengePlayer }

/** The two blocks under the race: who won LP back since last evening, and who is nearly done. */
export function highlightsOf(c: Challenge): Highlight[] {
  if (c.status !== 'live') return []
  const out: Highlight[] = []
  const best = (list: ChallengePlayer[]) =>
    list.filter((p) => (p.today ?? 0) > 0).sort((a, b) => (b.today ?? 0) - (a.today ?? 0))[0] ??
    null
  if (c.teams && c.teams.a.gain !== c.teams.b.gain) {
    const behind: Team = c.teams.a.gain < c.teams.b.gain ? 'a' : 'b'
    const ahead: Team = behind === 'a' ? 'b' : 'a'
    const back = c.teams[behind].today - c.teams[ahead].today
    if (back > 0) {
      const player = best(c.players.filter((p) => p.team === behind))
      out.push({ kind: 'comeback', team: behind, lp: back, player })
    }
  }
  if (!out.length) {
    const player = best(c.players)
    if (player) out.push({ kind: 'today', player, lp: player.today ?? 0 })
  }
  // The second card is about someone else.
  const told = out[0]?.player
  const byGames = c.players.filter((p) => p !== told).sort((a, b) => b.played - a.played)
  const max = c.maxGames
  if (max !== null) {
    const near = byGames.find((p) => p.played < max)
    // Said once it is close: a third of the games left at most.
    if (near && max - near.played <= Math.ceil(max / 3))
      out.push({ kind: 'left', player: near, left: max - near.played, max })
  } else if (byGames[0]?.played) out.push({ kind: 'most', player: byGames[0] })
  return out
}
