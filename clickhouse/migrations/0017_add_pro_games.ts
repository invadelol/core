import { BaseSchema } from 'adonisjs-clickhouse/schema'

/**
 * The solo queue games of pros' accounts, by champion: what a champion page lists as its pro
 * games, read in a few granules instead of a scan of `participants`.
 *
 * `participants` is sorted by PUUID, so "the pros' games on this champion" had to test every
 * row of the last two weeks against `pro_puuids` (the PUUIDs of every pro account): seconds of
 * CPU per champion and role. This keeps those rows apart, sorted by champion:
 *
 * - `pro_games`: one row per pro and game (the line a champion page draws), 31 days.
 * - `pro_games_mv`: every insert into `participants` adds the rows of PUUIDs already in
 *   `pro_puuids`. A PUUID linked later has its stored games added by the site
 *   (`pro_games_sync.ts`, every few minutes), and the table is first filled by
 *   `node ace pros:fill-games`. Rows added twice merge (`ReplacingMergeTree`).
 */
export default class extends BaseSchema {
  async up() {
    await this.client.command({
      query: `
        CREATE TABLE IF NOT EXISTS pro_games (
          champion_id        UInt16,
          team_position      LowCardinality(String),
          game_start_ms      UInt64,
          match_id           String,
          puuid              String,
          platform           LowCardinality(String),
          team_id            UInt16,
          win                UInt8,
          kills              UInt8,
          deaths             UInt8,
          assists            UInt8,
          total_cs           UInt16,
          item0              UInt16,
          item1              UInt16,
          item2              UInt16,
          item3              UInt16,
          item4              UInt16,
          item5              UInt16,
          spell1             UInt16,
          spell2             UInt16,
          keystone           UInt16,
          secondary_style    UInt16,
          skill_order        Array(UInt8),
          riot_id_game_name  String,
          riot_id_tag_line   LowCardinality(String)
        )
        ENGINE = ReplacingMergeTree
        ORDER BY (champion_id, team_position, game_start_ms, match_id, puuid)
        TTL toDateTime(intDiv(game_start_ms, 1000)) + INTERVAL 31 DAY
      `,
    })
    await this.client.command({
      query: `
        CREATE MATERIALIZED VIEW IF NOT EXISTS pro_games_mv TO pro_games AS
        SELECT champion_id, team_position, game_start_ms, match_id, puuid, platform, team_id, win,
               kills, deaths, assists, total_cs, item0, item1, item2, item3, item4, item5,
               spell1, spell2, keystone, secondary_style, skill_order,
               riot_id_game_name, riot_id_tag_line
        FROM participants
        WHERE queue_id = 420 AND puuid IN (SELECT puuid FROM pro_puuids)
      `,
    })
  }

  async down() {
    await this.client.command({ query: 'DROP VIEW IF EXISTS pro_games_mv' })
    await this.client.command({ query: 'DROP TABLE IF EXISTS pro_games' })
  }
}
