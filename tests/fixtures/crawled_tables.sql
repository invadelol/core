-- The tables this app reads and never writes, with the columns it reads: for a test database only.
CREATE TABLE IF NOT EXISTS participant_items (
  match_id String, platform LowCardinality(String), game_start_ms UInt64, queue_id UInt16,
  patch LowCardinality(String), participant_id UInt8, team_id UInt16, win UInt8, champion_id UInt16,
  team_position LowCardinality(String), purchases Array(UInt16), purchase_sec Array(UInt32),
  sales Array(UInt16), sale_sec Array(UInt32), ingested_at DateTime DEFAULT now()
) ENGINE = ReplacingMergeTree ORDER BY (patch, champion_id, team_position, match_id, participant_id);
CREATE TABLE IF NOT EXISTS match_seed (
  match_id String, platform LowCardinality(String), patch LowCardinality(String), game_start_ms UInt64,
  seed_tier LowCardinality(String), ingested_at DateTime DEFAULT now()
) ENGINE = ReplacingMergeTree ORDER BY (patch, match_id);
CREATE TABLE IF NOT EXISTS league_entries (
  platform LowCardinality(String), queue LowCardinality(String), puuid String, tier LowCardinality(String),
  division LowCardinality(String), league_points UInt16, wins UInt32, losses UInt32, seen_at DateTime
) ENGINE = ReplacingMergeTree ORDER BY (platform, queue, puuid);
