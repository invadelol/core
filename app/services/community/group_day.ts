import type { StatGame } from '#services/community/games'
import { RECAP_STREAK } from '#services/community/group_recap'
import { longestRun } from '#services/community/group_titles'

/**
 * A group's day (docs/desktop-sync.md §15.10), posted to its Discord channel at the hour its
 * owner chose: the player of the day, the game of the day, the worst losing streak and the
 * day's LP of each member who played. Pure: the games and the LP come from what core stores.
 */

/** Games a player of the day needs when nobody won LP. */
export const DAY_STAR_GAMES = 2

export interface GroupDay {
  since: number
  until: number
  /** The members' ranked games (one game played together counts once). */
  games: number
  /** Most Solo/Duo LP won, else the most wins over `DAY_STAR_GAMES` games or more. */
  star: { puuid: string; lp: number | null; games: number; wins: number } | null
  /** The game the most members played together, the longest first. */
  game: {
    matchId: string
    queueId: number
    players: string[]
    minutes: number
    win: boolean
  } | null
  /** Longest run of losses, `RECAP_STREAK` or more. */
  streak: { puuid: string; losses: number } | null
  /** Each member who played, by LP won (unknown last), then games. */
  ranking: { puuid: string; lp: number | null; games: number; wins: number }[]
}

export function buildDay(input: {
  since: number
  until: number
  games: StatGame[]
  gains: Map<string, number>
}): GroupDay {
  const rows = input.games
    .filter((g) => g.at >= input.since && g.at < input.until)
    .sort((a, b) => a.at - b.at)
  const byPuuid = new Map<string, StatGame[]>()
  const byMatch = new Map<string, StatGame[]>()
  for (const g of rows) {
    byPuuid.set(g.puuid, [...(byPuuid.get(g.puuid) ?? []), g])
    byMatch.set(g.matchId, [...(byMatch.get(g.matchId) ?? []), g])
  }

  const ranking = [...byPuuid].map(([puuid, list]) => ({
    puuid,
    lp: input.gains.get(puuid) ?? null,
    games: list.length,
    wins: list.filter((g) => g.win).length,
  }))
  ranking.sort(
    (a, b) => (b.lp ?? -Infinity) - (a.lp ?? -Infinity) || b.wins - a.wins || b.games - a.games
  )

  const climber = ranking.find((r) => (r.lp ?? 0) > 0)
  const winner = [...ranking]
    .filter((r) => r.games >= DAY_STAR_GAMES && r.wins > 0)
    .sort((a, b) => b.wins - a.wins || a.games - b.games)[0]
  const star = climber ?? winner ?? null

  const game = [...byMatch.values()]
    .map((list) => ({
      matchId: list[0].matchId,
      queueId: list[0].queueId,
      players: list.map((g) => g.puuid),
      minutes: list[0].minutes,
      win: list[0].win,
    }))
    .sort((a, b) => b.players.length - a.players.length || b.minutes - a.minutes)[0]

  const streak = [...byPuuid]
    .map(([puuid, list]) => ({
      puuid,
      losses: longestRun(
        list.map((g) => g.win),
        false
      ),
      games: list.length,
    }))
    .filter((s) => s.losses >= RECAP_STREAK)
    .sort((a, b) => b.losses - a.losses || b.games - a.games)[0]

  return {
    since: input.since,
    until: input.until,
    games: byMatch.size,
    star,
    game: game ?? null,
    streak: streak ? { puuid: streak.puuid, losses: streak.losses } : null,
    ranking,
  }
}
