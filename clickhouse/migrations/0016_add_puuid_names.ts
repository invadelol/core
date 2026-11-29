import { BaseSchema } from 'adonisjs-clickhouse/schema'

/**
 * Which Riot ID each PUUID played under, and when last: how a player's games are found under
 * every Riot key's PUUID.
 *
 * Riot encrypts PUUIDs per API key, and a game is stored once, by whichever key reached it first,
 * so one player's games sit under several PUUIDs. A player is their Riot ID on a platform; a
 * PUUID belongs to them when the newest game stored under it carries that Riot ID there.
 *
 * - `puuid_names`: one row per lower-cased Riot ID (`name_key`, `name#tag`), platform and PUUID,
 *   with the start of the newest game seen that way. Sorted by `name_key`, so finding the PUUIDs
 *   of a Riot ID reads one granule; a PUUID's newest name is read from `participants`, which is
 *   sorted by PUUID.
 * - `puuid_names_mv`: keeps it current from every insert into `participants`. Existing rows are
 *   added once by `node ace identity:backfill` (the same select, a PUUID range at a time); rows
 *   counted twice merge (`max`).
 */
export default class extends BaseSchema {
  async up() {
    await this.client.command({
      query: `
        CREATE TABLE IF NOT EXISTS puuid_names (
          name_key  String CODEC(ZSTD(3)),
          platform  LowCardinality(String),
          puuid     String CODEC(ZSTD(3)),
          last_ms   SimpleAggregateFunction(max, UInt64) CODEC(T64, ZSTD(3))
        )
        ENGINE = AggregatingMergeTree
        ORDER BY (name_key, platform, puuid)
      `,
    })
    await this.client.command({
      query: `
        CREATE MATERIALIZED VIEW IF NOT EXISTS puuid_names_mv TO puuid_names AS
        SELECT lowerUTF8(riot_id_game_name) || '#' || lowerUTF8(riot_id_tag_line) AS name_key,
               platform, puuid, max(game_start_ms) AS last_ms
        FROM participants
        WHERE riot_id_game_name != '' AND puuid != ''
        GROUP BY name_key, platform, puuid
      `,
    })
  }

  async down() {
    await this.client.command({ query: 'DROP VIEW IF EXISTS puuid_names_mv' })
    await this.client.command({ query: 'DROP TABLE IF EXISTS puuid_names' })
  }
}
