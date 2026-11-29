import clickhouse from 'adonisjs-clickhouse/services/main'
import { asString, escapeClickhouseString } from '#utils/clickhouse'
import type {
  SummonerActivity,
  SummonerFriend,
  SummonerStats,
  SummonerChampionStats,
} from '#types/summoner'
import { DEFAULT_STATS_COUNT, DEFAULT_FRIENDS_LIMIT, TOP_CHAMPIONS_COUNT } from '#config/constants'
import { VISIBLE_QUEUES_SQL } from '#constants/riot'
import { notRemake } from './remakes.js'
import { isPlayerSql, notPlayerSql, puuidsOf, type PlayerPuuids } from './players_sql.js'

/** Positional rows: see `columns.ts` for why these queries avoid key names. */
async function rows(query: string): Promise<unknown[][]> {
  const result = await clickhouse.query({ query, format: 'JSONCompactEachRow' })
  return (await result.json<unknown[]>()) ?? []
}

function number(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function integer(value: number | undefined, fallback: number) {
  const n = Math.trunc(Number(value))
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/**
 * Repository for summoner statistics ClickHouse queries.
 *
 * Every query here restricts `participants` with an `IN` set over a small
 * window of match ids before anything else happens. That set is what lets
 * ClickHouse prune granules with the primary key and the `match_id` bloom
 * filter. Expressing the same restriction as a JOIN instead would stream the
 * whole `participants` table through the join on every request, which is the
 * difference between reading a few thousand rows and reading all of them.
 *
 * A CTE is inlined wherever it is referenced, so each reference to the
 * player's window is another read of their slice in every monthly partition.
 * The player's own rows already *are* that window, so they are read from it
 * rather than looked up again by match id.
 */
export class StatsRepository {
  /**
   * Get daily activity (games played per day)
   */
  async getSummonerActivity(puuid: PlayerPuuids): Promise<SummonerActivity[]> {
    const result = await rows(`
      SELECT
        toDate(fromUnixTimestamp64Milli(game_start_ms)) as day,
        count() as games,
        sum(win) as wins
      FROM participants
      PREWHERE ${isPlayerSql(puuid)}
      WHERE ${VISIBLE_QUEUES_SQL} AND ${notRemake(puuidsOf(puuid))}
      GROUP BY day
      ORDER BY day ASC
    `)

    return result.map((row) => ({
      day: asString(row[0]),
      games: number(row[1]),
      wins: number(row[2]),
    }))
  }

  /**
   * Get frequent teammates.
   *
   * `match_id IN (...)` is what prunes the read; the tuple test that follows
   * it keeps only players who were on the same side of those games.
   */
  async getSummonerFriends(puuid: PlayerPuuids): Promise<SummonerFriend[]> {
    // Per PUUID of each mate (a rename keeps one), then merged across Riot keys by the newest
    // Riot ID (`mergeMates`). The games' ids alone pick the rows (`windowReads` in
    // match_repository.ts): who played on the player's side is counted, not filtered.
    const result = await rows(`
      WITH my_matches AS (
        SELECT match_id, team_id
        FROM participants
        PREWHERE ${isPlayerSql(puuid)}
        WHERE ${VISIBLE_QUEUES_SQL} AND ${notRemake(puuidsOf(puuid))}
      )
      SELECT
        puuid,
        argMaxIf(riot_id_game_name, game_start_ms, mate) as gameName,
        argMaxIf(riot_id_tag_line, game_start_ms, mate) as tagLine,
        argMaxIf(profile_icon_id, game_start_ms, mate) as profileIconId,
        argMaxIf(summoner_level, game_start_ms, mate) as level,
        countIf(mate) as games,
        sumIf(win, mate) as wins,
        maxIf(game_start_ms, mate) as lastMs
      FROM (
        SELECT puuid, riot_id_game_name, riot_id_tag_line, profile_icon_id, summoner_level,
               game_start_ms, win,
               (match_id, team_id) IN (SELECT match_id, team_id FROM my_matches)
                 AND ${notPlayerSql(puuid)} AND puuid != 'BOT' AS mate
        FROM participants
        WHERE match_id IN (SELECT match_id FROM my_matches)
      )
      GROUP BY puuid
      HAVING games > 0
      ORDER BY games DESC
      LIMIT ${DEFAULT_FRIENDS_LIMIT * 10}
    `)

    return mergeMates(
      result.map((row) => ({
        puuid: asString(row[0]),
        gameName: asString(row[1]),
        tagLine: asString(row[2]),
        profileIconId: number(row[3]),
        level: number(row[4]),
        games: number(row[5]),
        wins: number(row[6]),
        lastMs: number(row[7]),
      }))
    )
  }

  /**
   * Get global stats and top champions
   */
  async getSummonerStats(
    puuid: PlayerPuuids,
    filters: {
      queueIds?: number[] | readonly number[]
      count: number
      /** Skips this many of the most recent games, so a period can be
       *  compared against the one before it. */
      offset?: number
      championId?: number
      role?: string
    }
  ): Promise<SummonerStats> {
    const count = integer(filters.count, DEFAULT_STATS_COUNT)
    const offset = Math.max(0, Math.trunc(Number(filters.offset)) || 0)

    // Brawl and League Classic never count (EXCLUDED_QUEUE_IDS).
    // Remakes are no result: left out before the window, so N games are N played.
    const whereClauses: string[] = [VISIBLE_QUEUES_SQL, notRemake(puuidsOf(puuid))]
    if (filters.queueIds?.length) {
      whereClauses.push(`queue_id IN (${filters.queueIds.map(Number).join(',')})`)
    }
    if (filters.championId) {
      whereClauses.push(`champion_id = ${Math.trunc(filters.championId)}`)
    }
    if (filters.role && filters.role !== 'all') {
      whereClauses.push(`team_position = '${escapeClickhouseString(filters.role)}'`)
    }
    const whereSql = whereClauses.length ? `AND ${whereClauses.join(' AND ')}` : ''

    // The player's own rows in the window: everything about them is read
    // from here, and only their teams' totals need the rest of each game.
    const filteredMatches = `
      SELECT match_id, champion_id, win, kills, deaths, assists
      FROM participants
      PREWHERE ${isPlayerSql(puuid)}
      WHERE 1=1 ${whereSql}
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${count} OFFSET ${offset}
    `

    // One pass over the window's games: each team's totals, with the
    // player's own figures picked out of the team they played on.
    const me = isPlayerSql(puuid)
    const mine = (column: string) => `sumIf(${column}, ${me})`
    const query = `
      WITH filtered_matches AS (${filteredMatches}),
      teams AS (
        SELECT
          match_id,
          ${mine('total_cs')} as my_cs,
          ${mine('vision_score')} as my_vision,
          ${mine('gold_earned')} as my_gold,
          ${mine('dmg_to_champ')} as my_dmg,
          ${mine('kills')} as my_kills,
          ${mine('deaths')} as my_deaths,
          ${mine('assists')} as my_assists,
          ${mine('win')} as my_win,
          sum(dmg_to_champ) as total_dmg,
          sum(gold_earned) as total_gold,
          sum(kills) as total_kills
        FROM participants
        WHERE match_id IN (SELECT match_id FROM filtered_matches)
        GROUP BY match_id, team_id
        HAVING countIf(${me}) > 0
      ),
      durations AS (
        SELECT match_id, duration_sec
        FROM matches
        WHERE match_id IN (SELECT match_id FROM filtered_matches)
      )
      SELECT
        avg(t.my_cs / (m.duration_sec / 60.0)) as csMin,
        avg(t.my_vision / (m.duration_sec / 60.0)) as visionMin,
        avg(t.my_gold / (m.duration_sec / 60.0)) as goldPerMinute,
        avg(t.my_dmg / (m.duration_sec / 60.0)) as damagePerMinute,
        avg((t.my_kills + t.my_assists) / if(t.my_deaths = 0, 1, t.my_deaths)) as kda,
        avg(t.my_win) as winrate,
        count() as total,
        avg(t.my_dmg / if(t.total_dmg = 0, 1, t.total_dmg)) as damageShare,
        avg(t.my_gold / if(t.total_gold = 0, 1, t.total_gold)) as goldShare,
        avg((t.my_kills + t.my_assists) / if(t.total_kills = 0, 1, t.total_kills)) as killParticipation
      FROM teams t
      JOIN durations m ON t.match_id = m.match_id
    `

    const champsQuery = `
      SELECT
        champion_id as championId,
        count() as games,
        avg(win) as winrate,
        avg((kills + assists) / if(deaths = 0, 1, deaths)) as kda
      FROM (${filteredMatches})
      GROUP BY championId
      ORDER BY games DESC, kda DESC
      LIMIT ${TOP_CHAMPIONS_COUNT}
    `

    const [globalRows, champRows] = await Promise.all([rows(query), rows(champsQuery)])

    const row = globalRows[0]
    const total = row ? number(row[6]) : 0

    if (!total) {
      return {
        global: {
          csMin: 0,
          visionMin: 0,
          goldPerMinute: 0,
          damagePerMinute: 0,
          kda: 0,
          killParticipation: 0,
          damageShare: 0,
          goldShare: 0,
          winrate: 0,
          total: 0,
        },
        champions: [],
      }
    }

    return {
      global: {
        csMin: number(row[0]),
        visionMin: number(row[1]),
        goldPerMinute: number(row[2]),
        damagePerMinute: number(row[3]),
        kda: number(row[4]),
        winrate: number(row[5]),
        total,
        damageShare: number(row[7]),
        goldShare: number(row[8]),
        killParticipation: number(row[9]),
      },
      champions: champRows.map((champ) => ({
        championId: number(champ[0]),
        games: number(champ[1]),
        winrate: number(champ[2]),
        kda: number(champ[3]),
      })),
    }
  }

  /**
   * The last `count` games of each player, newest first: champion, position and result. A live
   * lobby's ten players in one read rather than one query each; at most `count` rows per player.
   */
  async getRecentGames(
    puuids: string[],
    count: number
  ): Promise<
    Array<{
      puuid: string
      championId: number
      position: string
      win: boolean
      matchId: string
      teamId: number
      /** Absent from a row that does not carry the score. */
      kills?: number
      deaths?: number
      assists?: number
    }>
  > {
    if (!puuids.length) return []
    const result = await rows(`
      SELECT puuid, champion_id, team_position, win, match_id, team_id, kills, deaths, assists
      FROM participants
      PREWHERE puuid IN (${puuids.map((puuid) => `'${escapeClickhouseString(puuid)}'`).join(',')})
      WHERE ${VISIBLE_QUEUES_SQL} AND ${notRemake(puuids)}
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${integer(count, DEFAULT_STATS_COUNT)} BY puuid
    `)
    return result.map((row) => ({
      puuid: asString(row[0]),
      championId: number(row[1]),
      position: asString(row[2]),
      win: number(row[3]) === 1,
      matchId: asString(row[4]),
      teamId: number(row[5]),
      ...(row.length > 8
        ? { kills: number(row[6]), deaths: number(row[7]), assists: number(row[8]) }
        : {}),
    }))
  }

  /**
   * A player's season in two sums over the same games: per champion (kills, deaths, assists and
   * wins) and per position. What a multi search shows of each player, in one read.
   */
  async getSeasonPool(
    puuid: PlayerPuuids,
    filters: { sinceMs: number; queueIds: readonly number[] }
  ): Promise<{
    champions: Array<{
      championId: number
      games: number
      wins: number
      kills: number
      deaths: number
      assists: number
    }>
    roles: Array<{ role: string; games: number; wins: number }>
  }> {
    const mine = `
      SELECT champion_id, team_position, win, kills, deaths, assists
      FROM participants
      PREWHERE ${isPlayerSql(puuid)}
      WHERE ${VISIBLE_QUEUES_SQL}
        AND ${notRemake(puuidsOf(puuid))}
        AND game_start_ms >= ${Math.trunc(filters.sinceMs)}
        AND queue_id IN (${filters.queueIds.map(Number).join(',')})
    `
    const [champions, roles] = await Promise.all([
      rows(`
        SELECT champion_id, count(), sum(win), sum(kills), sum(deaths), sum(assists)
        FROM (${mine})
        GROUP BY champion_id
        ORDER BY count() DESC, sum(win) DESC
      `),
      rows(`
        SELECT team_position, count(), sum(win)
        FROM (${mine})
        WHERE team_position != ''
        GROUP BY team_position
        ORDER BY count() DESC
      `),
    ])
    return {
      champions: champions.map((row) => ({
        championId: number(row[0]),
        games: number(row[1]),
        wins: number(row[2]),
        kills: number(row[3]),
        deaths: number(row[4]),
        assists: number(row[5]),
      })),
      roles: roles.map((row) => ({
        role: asString(row[0]),
        games: number(row[1]),
        wins: number(row[2]),
      })),
    }
  }

  /**
   * Get per-champion statistics
   */
  async getSummonerChampionStats(
    puuid: PlayerPuuids,
    count: number = DEFAULT_STATS_COUNT,
    filters: { queueIds?: readonly number[]; role?: string } = {}
  ): Promise<SummonerChampionStats[]> {
    const conditions = [VISIBLE_QUEUES_SQL, notRemake(puuidsOf(puuid))]
    if (filters.queueIds?.length)
      conditions.push(`queue_id IN (${filters.queueIds.map(Number).join(',')})`)
    if (filters.role && filters.role !== 'all')
      conditions.push(
        `team_position = '${escapeClickhouseString(filters.role === 'SUPPORT' ? 'UTILITY' : filters.role)}'`
      )
    const result = await rows(`
      WITH mine AS (
        SELECT match_id, champion_id, win, kills, deaths, assists,
               total_cs, gold_earned, dmg_to_champ
        FROM participants
        PREWHERE ${isPlayerSql(puuid)}
        WHERE ${conditions.join(' AND ')}
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${integer(count, DEFAULT_STATS_COUNT)}
      ),
      durations AS (
        SELECT match_id, duration_sec
        FROM matches
        WHERE match_id IN (SELECT match_id FROM mine)
      )
      SELECT
        p.champion_id as championId,
        count() as games,
        sum(p.win) as wins,
        avg(p.win) as winrate,
        avg((p.kills + p.assists) / if(p.deaths = 0, 1, p.deaths)) as kda,
        avg(p.kills) as avgKills,
        avg(p.deaths) as avgDeaths,
        avg(p.assists) as avgAssists,
        avg(p.total_cs / (m.duration_sec / 60.0)) as csMin,
        avg(p.gold_earned / (m.duration_sec / 60.0)) as goldMin,
        avg(p.dmg_to_champ / (m.duration_sec / 60.0)) as damageMin,
        max(p.kills) as maxKills,
        sum(m.duration_sec) as duration
      FROM mine p
      JOIN durations m ON p.match_id = m.match_id
      GROUP BY p.champion_id
      ORDER BY games DESC
    `)

    return result.map((row) => ({
      championId: number(row[0]),
      games: number(row[1]),
      wins: number(row[2]),
      winrate: number(row[3]),
      kda: number(row[4]),
      avgKills: number(row[5]),
      avgDeaths: number(row[6]),
      avgAssists: number(row[7]),
      csMin: number(row[8]),
      goldMin: number(row[9]),
      damageMin: number(row[10]),
      maxKills: number(row[11]),
      duration: number(row[12]),
    }))
  }
}

/**
 * Mates of the player, one line each: a mate's games under several Riot keys' PUUIDs merge when
 * those PUUIDs' newest Riot IDs are the same, named by the newest; mates met once are left out.
 */
export function mergeMates(
  lines: Array<SummonerFriend & { lastMs: number }>,
  limit = DEFAULT_FRIENDS_LIMIT
): SummonerFriend[] {
  const byName = new Map<string, SummonerFriend & { lastMs: number }>()
  for (const line of lines) {
    const key = line.gameName ? `${line.gameName}#${line.tagLine}`.toLowerCase() : line.puuid
    const held = byName.get(key)
    if (!held) {
      byName.set(key, { ...line })
      continue
    }
    const newer = line.lastMs > held.lastMs ? line : held
    byName.set(key, {
      ...newer,
      games: held.games + line.games,
      wins: held.wins + line.wins,
      lastMs: Math.max(held.lastMs, line.lastMs),
    })
  }
  return [...byName.values()]
    .filter((m) => m.games > 1)
    .sort((a, b) => b.games - a.games)
    .slice(0, limit)
    .map(({ lastMs: _, ...m }) => m)
}

export default new StatsRepository()
