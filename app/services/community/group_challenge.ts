import { AccountError } from '#services/accounts/errors'
import { ladderLp, zoneOf, type RankSnapshot } from '#services/community/group_recap'

/**
 * A group's SoloQ challenge (docs/desktop-sync.md §15.12): over some days, each player's Solo/Duo
 * LP won, read from the ranks core stores, alone or in two teams. Only the first `maxGames`
 * Solo/Duo games of each player count (remakes left out): their LP is read up to the start of
 * the next one. Riot's LP only: no points, no bets, no rating of Invade's own. Pure parts here,
 * read and stored in `group_challenges.ts`.
 */

/** Ranked Solo/Duo: the only queue a challenge counts. */
export const CHALLENGE_QUEUE = 420
/** A challenge lasts this many days at most. */
export const CHALLENGE_MAX_DAYS = 62
/** A challenge starts this many days from today at the latest. */
export const CHALLENGE_AHEAD_DAYS = 31
/** The most games a challenge may count for each player. */
export const CHALLENGE_MAX_GAMES = 500
export const TEAM_NAME_MAX = 24
/** The podium goes this long after the end: the last games' ranks are in by then. */
export const PODIUM_AFTER_MS = 30 * 60_000
/** The bot's message is brought up to date this often at most. */
export const EDIT_EVERY_MS = 30 * 60_000

const DAY = 86_400_000

export type Team = 'a' | 'b'
export type ChallengeStatus = 'upcoming' | 'live' | 'done'

type Row = Record<string, unknown>

// --- days in a time zone ----------------------------------------------------------------------

/** The date in `zone` at `at` (month from 0), and the zone's offset from UTC then (ms). */
function dateIn(at: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  const y = get('year')
  const m = get('month') - 1
  const d = get('day')
  const wall = Date.UTC(y, m, d, get('hour'), get('minute'), get('second'))
  return { y, m, d, offset: wall - Math.floor(at / 1000) * 1000 }
}

/** The minutes `zone` is ahead of UTC at `at`. */
export const offsetIn = (at: number, zone: string) => Math.round(dateIn(at, zone).offset / 60_000)

/** Midnight of a day (month from 0, overflow allowed) in `zone`, as epoch ms. */
export function midnightIn(y: number, m: number, d: number, zone: string) {
  const wall = Date.UTC(y, m, d)
  const first = wall - dateIn(wall, zone).offset
  return wall - dateIn(first, zone).offset
}

/** `YYYY-MM-DD` → its year, month (from 0) and day, or null when it is no such date. */
export function dateOf(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const at = new Date(Date.UTC(y, m - 1, d))
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null
  return { y, m: m - 1, d }
}

/** Each midnight in `zone` after `startsAt`, up to the one that ends the challenge. */
export function dayEnds(startsAt: number, endsAt: number, zone: string) {
  const out: number[] = []
  const first = dateIn(startsAt, zone)
  for (let i = 1; i <= CHALLENGE_MAX_DAYS + 1; i++) {
    const at = midnightIn(first.y, first.m, first.d + i, zone)
    out.push(at)
    if (at > endsAt) break
  }
  return out
}

// --- what the owner asks for ------------------------------------------------------------------

export interface ChallengeDraft {
  startsAt: number
  endsAt: number
  timeZone: string
  maxGames: number | null
  teams: boolean
  teamA: string | null
  teamB: string | null
  players: { puuid: string; team: Team | null }[]
}

const teamName = (value: unknown) => {
  if (typeof value !== 'string') return null
  const name = value.trim().replace(/\s+/g, ' ')
  return name && [...name].length <= TEAM_NAME_MAX ? name : null
}

/**
 * A new challenge from what the app sent: `start` and `end` (`YYYY-MM-DD`, both days in, in
 * `timeZone`), `maxGames` (null for no limit), `teams` with `teamA` and `teamB` (their names),
 * and `players` (`{ puuid, team }`, members of the group). It starts at once when its first day
 * is today. Throws when something is not right.
 */
export function draftOf(body: Row, members: string[], now: number): ChallengeDraft {
  const wrong = (why: string) => AccountError.invalid(why)
  const zone = zoneOf(body.timeZone)
  if (!zone) throw wrong('Give the challenge a time zone.')
  const start = dateOf(body.start)
  const end = dateOf(body.end)
  if (!start || !end) throw wrong('Choose the days of the challenge.')
  const today = dateIn(now, zone)
  const todayAt = midnightIn(today.y, today.m, today.d, zone)
  const startAt = midnightIn(start.y, start.m, start.d, zone)
  const endAt = midnightIn(end.y, end.m, end.d + 1, zone) - 1
  const days =
    Math.round((Date.UTC(end.y, end.m, end.d) - Date.UTC(start.y, start.m, start.d)) / DAY) + 1
  if (startAt < todayAt) throw wrong('A challenge cannot start in the past.')
  if (startAt > todayAt + CHALLENGE_AHEAD_DAYS * DAY + 2 * 3_600_000) {
    throw wrong(`A challenge starts within ${CHALLENGE_AHEAD_DAYS} days.`)
  }
  if (days < 1) throw wrong('A challenge ends after it starts.')
  if (days > CHALLENGE_MAX_DAYS)
    throw wrong(`A challenge lasts ${CHALLENGE_MAX_DAYS} days at most.`)

  let maxGames: number | null = null
  if (body.maxGames !== undefined && body.maxGames !== null) {
    const n = body.maxGames
    if (!Number.isInteger(n) || Number(n) < 1 || Number(n) > CHALLENGE_MAX_GAMES) {
      throw wrong('Choose how many games count.')
    }
    maxGames = Number(n)
  }

  const teams = body.teams === undefined ? false : body.teams
  if (typeof teams !== 'boolean') throw wrong('Choose the format.')
  const teamA = teams ? teamName(body.teamA) : null
  const teamB = teams ? teamName(body.teamB) : null
  if (teams && (!teamA || !teamB)) throw wrong('Give both teams a name.')

  if (!Array.isArray(body.players)) throw wrong('Choose who plays.')
  const seen = new Set<string>()
  const players: ChallengeDraft['players'] = []
  for (const entry of body.players as unknown[]) {
    const puuid = (entry as Row | null)?.puuid
    const team = (entry as Row | null)?.team ?? null
    if (typeof puuid !== 'string' || !members.includes(puuid) || seen.has(puuid)) {
      throw wrong('Only the members of the group play, once each.')
    }
    if (teams ? team !== 'a' && team !== 'b' : team !== null) throw wrong('Choose the teams.')
    seen.add(puuid)
    players.push({ puuid, team: team as Team | null })
  }
  if (players.length < 2) throw wrong('A challenge needs two players at least.')
  if (teams && !(players.some((p) => p.team === 'a') && players.some((p) => p.team === 'b'))) {
    throw wrong('Each team needs a player at least.')
  }
  return {
    startsAt: Math.max(startAt, now),
    endsAt: endAt,
    timeZone: zone,
    maxGames,
    teams,
    teamA,
    teamB,
    players,
  }
}

export function statusOf(c: { startsAt: number; endsAt: number }, now: number): ChallengeStatus {
  if (now < c.startsAt) return 'upcoming'
  if (now <= c.endsAt) return 'live'
  return 'done'
}

// --- the standings ----------------------------------------------------------------------------

export interface ChallengeRank {
  tier: string
  division: string | null
  lp: number
}

/** A Solo/Duo game a player started (remakes left out). */
export interface ChallengeGame {
  puuid: string
  at: number
  championId: number
}

export interface ChallengeStanding {
  puuid: string
  team: Team | null
  /** LP won since the start, up to now or the last game that counts; null: no rank known. */
  gain: number | null
  /** Of that, since last evening. */
  today: number | null
  from: ChallengeRank | null
  to: ChallengeRank | null
  /** Games that count, and whether the player played all those they may. */
  played: number
  done: boolean
  championId: number | null
  /** The LP won by the end of each day passed (`dayEnds` up to now). */
  days: (number | null)[]
}

export interface TeamScore {
  name: string
  gain: number
  today: number
}

const rankOf = (s: RankSnapshot | undefined): ChallengeRank | null =>
  s ? { tier: s.tier, division: s.division, lp: s.lp } : null
const ladderOf = (s: RankSnapshot) => ladderLp(s.tier, s.division, s.lp)

/** Best first, a player without a rank last, then the most games, then by puuid. */
const byGain = (a: ChallengeStanding, b: ChallengeStanding) =>
  (b.gain ?? Number.NEGATIVE_INFINITY) - (a.gain ?? Number.NEGATIVE_INFINITY) ||
  b.played - a.played ||
  a.puuid.localeCompare(b.puuid)

export function standingsOf(input: {
  players: { puuid: string; team: Team | null }[]
  startsAt: number
  endsAt: number
  maxGames: number | null
  now: number
  /** Last evening, in the viewer's time ("today" counts from there). */
  evening: number
  snapshots: RankSnapshot[]
  games: ChallengeGame[]
  ends: number[]
}): ChallengeStanding[] {
  const { startsAt, endsAt, maxGames, now } = input
  return input.players
    .map(({ puuid, team }): ChallengeStanding => {
      const own = input.snapshots.filter((s) => s.puuid === puuid).sort((a, b) => a.at - b.at)
      const started = input.games
        .filter((g) => g.puuid === puuid && g.at >= startsAt)
        .sort((a, b) => a.at - b.at)
      const games = started.filter((g) => g.at <= endsAt)
      const counted = maxGames === null ? games : games.slice(0, maxGames)
      const next = maxGames === null ? undefined : games[maxGames]
      // A game started in time counts even when it ends after the challenge: its LP is only known
      // later, so ranks are read up to the podium, or to the player's next game after the end.
      const late = started.find((g) => g.at > endsAt)
      const cutoff = Math.min(
        next ? next.at - 1 : Number.POSITIVE_INFINITY,
        late ? late.at - 1 : Number.POSITIVE_INFINITY,
        endsAt + PODIUM_AFTER_MS,
        now
      )
      const before = (at: number) => {
        let found: RankSnapshot | undefined
        for (const s of own) if (s.at <= at) found = s
        return found
      }
      const first = counted[0]?.at ?? cutoff
      const from =
        before(Math.min(first, cutoff)) ?? (own[0] && own[0].at <= cutoff ? own[0] : undefined)
      const to = before(cutoff)
      const valueAt = (at: number) => {
        if (!from) return null
        const s = before(Math.min(at, cutoff))
        const start = ladderOf(from)
        const value = s && s.at >= from.at ? ladderOf(s) : start
        return value === null || start === null ? null : value - start
      }
      const gain = from && to ? valueAt(cutoff) : null
      const sinceEvening = valueAt(input.evening)
      const champions = new Map<number, number>()
      for (const g of counted) champions.set(g.championId, (champions.get(g.championId) ?? 0) + 1)
      const championId = [...champions].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null
      return {
        puuid,
        team,
        gain,
        today: gain === null || sinceEvening === null ? null : gain - sinceEvening,
        from: rankOf(from),
        to: rankOf(to ?? from),
        played: counted.length,
        done: maxGames !== null && counted.length >= maxGames,
        championId,
        days: input.ends.filter((at) => at <= now).map((at) => valueAt(at > endsAt ? cutoff : at)),
      }
    })
    .sort(byGain)
}

/** Each team's LP won, and since last evening (a player without a rank counts for none). */
export function teamScores(standings: ChallengeStanding[], names: { a: string; b: string }) {
  const score = (team: Team): TeamScore => {
    const own = standings.filter((s) => s.team === team)
    return {
      name: names[team],
      gain: own.reduce((sum, s) => sum + (s.gain ?? 0), 0),
      today: own.reduce((sum, s) => sum + (s.today ?? 0), 0),
    }
  }
  return { a: score('a'), b: score('b') }
}

/** A challenge as the apps and the messages tell it. */
export interface ChallengeView {
  id: string
  status: ChallengeStatus
  startsAt: number
  endsAt: number
  timeZone: string
  maxGames: number | null
  /** The two teams' scores, or null when each plays for themselves. */
  teams: { a: TeamScore; b: TeamScore } | null
  /** "Today" counts from there (last evening, in the viewer's time). */
  evening: number
  /** Each midnight of the challenge after its start (`days` of a standing follow them). */
  ends: number[]
  /** Best first. */
  players: (ChallengeStanding & { name: string; tag: string; icon: number })[]
  /** Its podium was posted (or is due): it is over for good. */
  finished: boolean
}
