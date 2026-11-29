import clickhouse from 'adonisjs-clickhouse/services/main'
import logger from '@adonisjs/core/services/logger'

/**
 * Keeps `pro_games` (ClickHouse migration 0017) whole: its view adds the games of PUUIDs already
 * in `pro_puuids` as they are stored, and this adds the stored games of PUUIDs linked since
 * (a PUUID is often linked after its first games were stored). Each pass reads only those
 * PUUIDs' slice of `participants`.
 */

/** What `pro_games` keeps of a `participants` row (the view selects the same). */
export const PRO_GAME_COLUMNS = `champion_id, team_position, game_start_ms, match_id, puuid,
  platform, team_id, win, kills, deaths, assists, total_cs, item0, item1, item2, item3, item4,
  item5, spell1, spell2, keystone, secondary_style, skill_order, riot_id_game_name,
  riot_id_tag_line`

/** How far back the table reaches (its TTL is a day longer). */
export const PRO_GAMES_DAYS = 30
const EVERY_MS = 10 * 60_000
/** Each pass looks back a little further than the last one began, for late writes. */
const OVERLAP_MS = 5 * 60_000

/**
 * Adds the stored solo queue games, of the last `PRO_GAMES_DAYS`, of the pro PUUIDs linked
 * since `linkedSince` (null: every pro PUUID, the first fill). Returns the rows written.
 */
export async function fillProGames(linkedSince: Date | null, threads = 2) {
  const linked = linkedSince
    ? `SELECT puuid FROM pro_puuids WHERE updated_at >= toDateTime({linked:UInt32})`
    : 'SELECT puuid FROM pro_puuids'
  const result = await clickhouse.command({
    query: `
      INSERT INTO pro_games
      SELECT ${PRO_GAME_COLUMNS}
      FROM participants
      WHERE queue_id = 420 AND game_start_ms >= {since:UInt64} AND puuid IN (${linked})`,
    query_params: {
      since: Date.now() - PRO_GAMES_DAYS * 86_400_000,
      linked: linkedSince ? Math.floor(linkedSince.getTime() / 1000) : 0,
    },
    clickhouse_settings: { max_threads: threads },
  })
  return Number((result as { summary?: { written_rows?: string } }).summary?.written_rows ?? 0)
}

let timer: NodeJS.Timeout | null = null

/** Every few minutes, the games of the PUUIDs linked since the last pass (production only). */
export function startProGamesSync() {
  if (timer) return
  let since = new Date(Date.now() - 6 * 3_600_000)
  const pass = async () => {
    const began = new Date()
    try {
      const written = await fillProGames(new Date(since.getTime() - OVERLAP_MS))
      if (written) logger.info({ written }, 'pro games added for newly linked accounts')
      since = began
    } catch (error) {
      logger.warn({ err: error }, 'pro games sync failed')
    }
  }
  timer = setInterval(pass, EVERY_MS)
  timer.unref?.()
  setTimeout(pass, 60_000).unref?.()
}
