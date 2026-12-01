import logger from '@adonisjs/core/services/logger'
import proService, { LISTED_LENGTHS_SQL, LISTED_SIDES_SQL } from '#services/pro_service'
import { rows } from '#services/ranked_games_service'
import type { ProfileGame, ProfileGames } from '../../../inertia/lib/invade_profile.js'

/** Games listed on a profile's Overview, newest first, across its League accounts. */
export const PROFILE_GAMES = 20

/** How far back a profile's games are read. */
const SINCE_DAYS = 90

/** A game shorter than this was a remake: listed, never counted in the summary. */
const REMAKE_SEC = 300

/** The League accounts a profile shows, as their games are read. */
interface Account {
  puuid: string
  gameName: string
  tagLine: string
}

/**
 * The newest games of the League accounts an Invade profile shows (its first, biggest block), with
 * the latest ones summed up ("Last 20: 12W 8L, 60%, 3.40 KDA") and the champions they were played
 * on. Stored data only: a profile never calls Riot. Each game opens in place when its match is
 * stored, like a pro's. A failed read leaves the block empty, never the page.
 */
export async function profileGames(accounts: Account[]): Promise<ProfileGames> {
  const empty: ProfileGames = { games: [], stored: [], last: summary([]), champions: [] }
  if (!accounts.length) return empty
  try {
    const riotIdOf = new Map(accounts.map((a) => [a.puuid, `${a.gameName}#${a.tagLine}`]))
    const found = await rows(
      `SELECT match_id, puuid, platform, game_start_ms, champion_id, team_position, team_id, win,
              kills, deaths, assists, total_cs, item0, item1, item2, item3, item4, item5, queue_id
       FROM participants
       PREWHERE puuid IN {puuids:Array(String)}
       WHERE game_start_ms >= {since:UInt64}
       ORDER BY game_start_ms DESC, match_id DESC
       LIMIT 1 BY match_id
       LIMIT {limit:UInt32}`,
      {
        puuids: [...riotIdOf.keys()],
        since: Date.now() - SINCE_DAYS * 86_400_000,
        limit: PROFILE_GAMES,
      }
    )
    const games: (ProfileGame & { teamId: number })[] = found.map((r) => ({
      matchId: String(r[0]),
      account: riotIdOf.get(String(r[1])) ?? '',
      current: riotIdOf.get(String(r[1])) ?? '',
      platform: String(r[2]),
      startMs: Number(r[3]),
      champion: Number(r[4]),
      position: String(r[5] ?? ''),
      teamId: Number(r[6]),
      win: Number(r[7]) === 1,
      kills: Number(r[8]),
      deaths: Number(r[9]),
      assists: Number(r[10]),
      cs: Number(r[11]),
      items: r.slice(12, 18).map(Number),
      queueId: Number(r[18]),
      durationSec: 0,
      opponent: null,
    }))
    if (games.length) {
      const ids = games.map((g) => g.matchId)
      const [lengths, sides] = await Promise.all([
        rows(LISTED_LENGTHS_SQL, { ids }),
        rows(LISTED_SIDES_SQL, { ids }),
      ])
      const lengthOf = new Map(lengths.map(([id, sec]) => [String(id), Number(sec)]))
      for (const g of games) {
        g.durationSec = lengthOf.get(g.matchId) || 0
        if (!g.position) continue
        const opp = sides.find(
          (s) => String(s[0]) === g.matchId && s[1] === g.position && Number(s[2]) !== g.teamId
        )
        if (opp && Number(opp[3])) g.opponent = Number(opp[3])
      }
    }
    const listed = games.map(({ teamId: _, ...g }) => g)
    const stored = await proService.recentMatches(listed)
    return {
      games: listed,
      stored,
      last: summary(listed),
      champions: championsOf(listed),
    }
  } catch (error) {
    logger.warn({ err: error }, 'profile games unreadable')
    return empty
  }
}

/** The games that count: not remakes (a game of unknown length counts). */
const counted = (games: ProfileGame[]) =>
  games.filter((g) => !g.durationSec || g.durationSec >= REMAKE_SEC)

/** What the latest games add up to. */
export function summary(games: ProfileGame[]): ProfileGames['last'] {
  const list = counted(games)
  return {
    games: list.length,
    wins: list.filter((g) => g.win).length,
    kills: list.reduce((n, g) => n + g.kills, 0),
    deaths: list.reduce((n, g) => n + g.deaths, 0),
    assists: list.reduce((n, g) => n + g.assists, 0),
  }
}

/** The champions of those games, most played first (wins break ties), five at most. */
export function championsOf(games: ProfileGame[]): ProfileGames['champions'] {
  const by = new Map<number, { games: number; wins: number; k: number; d: number; a: number }>()
  for (const g of counted(games)) {
    const c = by.get(g.champion) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0 }
    c.games++
    c.wins += Number(g.win)
    c.k += g.kills
    c.d += g.deaths
    c.a += g.assists
    by.set(g.champion, c)
  }
  return [...by]
    .sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins)
    .slice(0, 5)
    .map(([championId, c]) => ({
      championId,
      games: c.games,
      wins: c.wins,
      kda: Math.round(((c.k + c.a) / Math.max(1, c.d)) * 100) / 100,
    }))
}
