import type { PlayerForm, StatGame } from '#services/community/games'

/**
 * The figures of a group's stats page (docs/desktop-sync.md §15.9) past its duos and titles: each
 * member's averages, when the group plays, how its win rate moves with the game's length, what it
 * plays, the champion it loses to most and each member's Solo/Duo LP day by day. Pure: the games
 * come from `communityGames.gamesOf`, the forms from `formOf`, the LP from `lpOf`.
 */

/** Edges of the game-length buckets, in minutes: under 20, 20 to 25, …, 40 and more. */
export const LENGTH_EDGES = [20, 25, 30, 35, 40] as const
/** Champions listed in "what we play". */
export const CHAMPIONS_SHOWN = 18
/** Games against a champion before it can be the group's nemesis, and the win rate under which. */
export const NEMESIS_MIN_GAMES = 8
export const NEMESIS_MAX_RATE = 0.45
/** Days of the LP grid, today included. */
export const LP_DAYS = 28
const SOLO = 420

const DAY = 86_400_000

/** A member's averages over the period, raw sums (the app divides). */
export interface StatMember {
  puuid: string
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  damage: number
  cs: number
  vision: number
  minutes: number
  /** Kill participation (0 to 1) over the games read with their team's kills; null without. */
  kp: number | null
}

export interface StatLength {
  /** A member, or null for the group (each game once). */
  puuid: string | null
  games: number[]
  wins: number[]
}

export interface StatChampion {
  championId: number
  games: number
  wins: number
}

export interface StatDay {
  puuid: string
  /** The viewer's day, `YYYY-MM-DD`. */
  day: string
  games: number
  /** Solo/Duo LP won or lost that day, from the games whose LP core accepted; null if none. */
  lp: number | null
}

export interface StatRhythm {
  /** Games of the group (each once) by the viewer's weekday (Monday first) and hour. */
  hours: number[][]
  lengths: StatLength[]
  champions: StatChampion[]
  nemesis: StatChampion | null
  days: StatDay[]
}

/** The game-length bucket of a game of `minutes`. */
export function lengthBucket(minutes: number) {
  const i = LENGTH_EDGES.findIndex((edge) => minutes < edge)
  return i === -1 ? LENGTH_EDGES.length : i
}

/** The viewer's day of a time (`offset` their minutes from UTC), as `YYYY-MM-DD`. */
export function dayOf(at: number, offset: number) {
  return new Date(at + offset * 60_000).toISOString().slice(0, 10)
}

/** Each member's averages: their form, with their kill participation from the games read. */
export function membersOf(forms: PlayerForm[], games: StatGame[]): StatMember[] {
  const part = new Map<string, { took: number; team: number }>()
  for (const g of games) {
    if (g.teamKills <= 0) continue
    const p = part.get(g.puuid) ?? { took: 0, team: 0 }
    p.took += g.kills + g.assists
    p.team += g.teamKills
    part.set(g.puuid, p)
  }
  return forms.map((f) => {
    const p = part.get(f.puuid)
    return {
      puuid: f.puuid,
      games: f.games,
      wins: f.wins,
      kills: f.kills,
      deaths: f.deaths,
      assists: f.assists,
      damage: f.damage,
      cs: f.cs,
      vision: f.vision,
      minutes: f.minutes,
      kp: p && p.team ? Math.min(1, p.took / p.team) : null,
    }
  })
}

/**
 * When and how the group plays, from its members' games (one row per member in a game).
 * `lp`: the LP of games core accepted, keyed `matchId:puuid`. `now` and `offset` place the LP
 * grid's days in the viewer's time.
 */
export function rhythmOf(
  games: StatGame[],
  offset: number,
  lp: Map<string, number>,
  now = Date.now()
): StatRhythm {
  const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  const buckets = () => Array<number>(LENGTH_EDGES.length + 1).fill(0)
  const lengths = new Map<string | null, StatLength>()
  const lengthOf = (puuid: string | null) => {
    let row = lengths.get(puuid)
    if (!row) lengths.set(puuid, (row = { puuid, games: buckets(), wins: buckets() }))
    return row
  }
  const seen = new Set<string>()
  const champions = new Map<number, StatChampion>()
  const foes = new Map<number, StatChampion>()
  const firstDay = dayOf(now - (LP_DAYS - 1) * DAY, offset)
  const days = new Map<string, StatDay>()

  for (const g of games) {
    const bucket = lengthBucket(g.minutes)
    const mine = lengthOf(g.puuid)
    mine.games[bucket]++
    if (g.win) mine.wins[bucket]++

    const champ = champions.get(g.championId) ?? { championId: g.championId, games: 0, wins: 0 }
    champ.games++
    if (g.win) champ.wins++
    champions.set(g.championId, champ)

    // The group's own counts take each game once (two members in it are one game).
    if (!seen.has(g.matchId)) {
      seen.add(g.matchId)
      const local = new Date(g.at + offset * 60_000)
      hours[(local.getUTCDay() + 6) % 7][local.getUTCHours()]++
      const group = lengthOf(null)
      group.games[bucket]++
      if (g.win) group.wins[bucket]++
      for (const foe of new Set(g.foes)) {
        const f = foes.get(foe) ?? { championId: foe, games: 0, wins: 0 }
        f.games++
        if (g.win) f.wins++
        foes.set(foe, f)
      }
    }

    const day = dayOf(g.at, offset)
    if (g.queueId === SOLO && day >= firstDay) {
      const key = `${g.puuid}|${day}`
      const row = days.get(key) ?? { puuid: g.puuid, day, games: 0, lp: null }
      row.games++
      const won = lp.get(`${g.matchId}:${g.puuid}`)
      if (won !== undefined) row.lp = (row.lp ?? 0) + won
      days.set(key, row)
    }
  }

  const rate = (c: StatChampion) => c.wins / Math.max(1, c.games)
  const nemesis =
    [...foes.values()]
      .filter((c) => c.games >= NEMESIS_MIN_GAMES && rate(c) < NEMESIS_MAX_RATE)
      .sort((a, b) => rate(a) - rate(b) || b.games - a.games || a.championId - b.championId)[0] ??
    null

  return {
    hours,
    lengths: [...lengths.values()].sort((a, b) =>
      a.puuid === null ? -1 : b.puuid === null ? 1 : 0
    ),
    champions: [...champions.values()]
      .sort((a, b) => b.games - a.games || b.wins - a.wins || a.championId - b.championId)
      .slice(0, CHAMPIONS_SHOWN),
    nemesis,
    days: [...days.values()].sort(
      (a, b) => a.day.localeCompare(b.day) || a.puuid.localeCompare(b.puuid)
    ),
  }
}
