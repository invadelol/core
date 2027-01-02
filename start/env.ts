/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  APP_KEY: Env.schema.string(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),

  /*
  |----------------------------------------------------------
  | Variables for configuring database connection
  |----------------------------------------------------------
  */
  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring ClickHouse connection
  |----------------------------------------------------------
  */
  CLICKHOUSE_URL: Env.schema.string({ format: 'url', tld: false }),
  CLICKHOUSE_USER: Env.schema.string(),
  CLICKHOUSE_PASSWORD: Env.schema.string.optional(),
  CLICKHOUSE_DB: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the drive package
  |----------------------------------------------------------
  */
  DRIVE_DISK: Env.schema.enum(['r2'] as const),
  R2_KEY: Env.schema.string(),
  R2_SECRET: Env.schema.string(),
  R2_BUCKET: Env.schema.string(),
  R2_ENDPOINT: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the riot service
  |----------------------------------------------------------
  */
  RIOT_API_KEY: Env.schema.string(),

  REDIS_HOST: Env.schema.string({ format: 'host' }),
  REDIS_PORT: Env.schema.number(),
  REDIS_PASSWORD: Env.schema.string.optional(),
  /** Logical database, so a second checkout can share one Redis without sharing keys. */
  REDIS_DB: Env.schema.number.optional(),

  /*
  |----------------------------------------------------------
  | Desktop app sync (docs/desktop-sync.md)
  |----------------------------------------------------------
  | Kill switches, read by the app through GET /api/desktop/config. Uploads
  | (the games the app's account played), observed games and player snapshots
  | default to off: core takes no League client data unless switched on
  | (`app/services/desktop/switches.ts`). Resolve defaults to on. Off pauses the
  | feature with a 503.
  */
  DESKTOP_UPLOADS_ENABLED: Env.schema.boolean.optional(),
  DESKTOP_RESOLVE_ENABLED: Env.schema.boolean.optional(),
  /** Games the app read without the uploader playing them (v1.3); off (default) answers them with a 503. */
  DESKTOP_OBSERVED_ENABLED: Env.schema.boolean.optional(),
  /** Player snapshots (§6) from older apps; off (default) answers them with a 503 and applies no staged one. */
  DESKTOP_PLAYERS_ENABLED: Env.schema.boolean.optional(),
  /** Riot calls per routing cluster per 2 minutes the desktop pipeline may spend (default 30). */
  DESKTOP_RIOT_BUDGET: Env.schema.number.optional(),
  /** Oldest app version allowed to upload, e.g. "0.2.7". Unset means any. */
  DESKTOP_MIN_APP_VERSION: Env.schema.string.optional(),
  /** Beta builds (docs/desktop-sync.md §8.6): the build workflow's upload secret; unset, uploads answer 401. */
  BETA_UPLOAD_SECRET: Env.schema.string.optional(),
  /** Bug reports (§9): the Discord bot's token; unset, reports are kept but not posted. */
  DISCORD_BOT_TOKEN: Env.schema.string.optional(),
  /** The Discord forum channel bug reports are posted in (default: the server's bug forum). */
  DISCORD_BUGS_FORUM: Env.schema.string.optional(),
  /** The bot application's public key, to check interactions (default: the Invade app's). */
  DISCORD_PUBLIC_KEY: Env.schema.string.optional(),
  /** How many Beta Testers the server takes before applicants go on the waitlist (default 30). */
  BETA_SEATS: Env.schema.number.optional(),

  /*
  |----------------------------------------------------------
  | Draft advice (docs/draft-advice.md)
  |----------------------------------------------------------
  | The desktop app's draft advice is asked here and forwarded to the draft
  | server, whose key never leaves this environment. Without DRAFT_API_URL the
  | routes answer 503.
  */
  /** The draft server's address, e.g. https://draft.example.com. Unset: draft advice is off. */
  DRAFT_API_URL: Env.schema.string.optional(),
  /** The draft server's key, sent as `Authorization: Bearer …`. */
  DRAFT_API_TOKEN: Env.schema.string.optional(),
  /** `false` switches draft advice off without removing the address and the key (default true). */
  DRAFT_API_ENABLED: Env.schema.boolean.optional(),
  /** How long one call to the draft server may take, in ms (default 15000). */
  DRAFT_API_TIMEOUT_MS: Env.schema.number.optional(),
  /** How long its champion list and settings are kept, in seconds (default 600). */
  DRAFT_API_CACHE_SECONDS: Env.schema.number.optional(),
  /** Advices a device may ask per hour (default 1500: a champ select asks a few dozen). */
  DRAFT_API_ADVICE_LIMIT: Env.schema.number.optional(),
  /** History loads and refreshes a device may ask per hour (default 30). */
  DRAFT_API_PLAYER_LIMIT: Env.schema.number.optional(),
  /** Other draft reads a device may make per hour (default 1200). */
  DRAFT_API_READ_LIMIT: Env.schema.number.optional(),
  /** Draft calls of every kind an address may make per hour (default 6000). */
  DRAFT_API_IP_LIMIT: Env.schema.number.optional(),

  /*
  |----------------------------------------------------------
  | The publisher on /privacy and /legal
  |----------------------------------------------------------
  | Kept out of the public repository. Every one is optional:
  | the pages leave out a line whose value is not set.
  */
  LEGAL_PUBLISHER_NAME: Env.schema.string.optional(),
  LEGAL_CONTACT_EMAIL: Env.schema.string.optional(),
  /** Unset: the publisher is a private individual whose identity the host holds (LCEN 6-III-2). */
  LEGAL_ADDRESS: Env.schema.string.optional(),
  LEGAL_REGISTRATION: Env.schema.string.optional(),
  LEGAL_PHONE: Env.schema.string.optional(),
  /** The host in one line: company, address, phone. The company is the text before the first comma. */
  LEGAL_HOST: Env.schema.string.optional(),
  /** When the privacy policy last changed, as it should read, e.g. "14 October 2026". */
  LEGAL_UPDATED: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Invade accounts (app/services/accounts)
  |----------------------------------------------------------
  | The site's own origin: browser account requests must come from it, and the
  | OAuth redirect URLs are built on it (`<origin>/auth/discord/callback`,
  | `<origin>/auth/google/callback`). Unset: https://invade.lol. A provider
  | without its id and secret is not offered; without any, nobody can sign in.
  */
  ACCOUNT_ORIGIN: Env.schema.string.optional(),
  /** The feed on the site (app/services/community/feed_switch.ts). Unset: off on invade.lol only. */
  FEED_ENABLED: Env.schema.boolean.optional(),
  DISCORD_CLIENT_ID: Env.schema.string.optional(),
  DISCORD_CLIENT_SECRET: Env.schema.string.optional(),
  GOOGLE_CLIENT_ID: Env.schema.string.optional(),
  GOOGLE_CLIENT_SECRET: Env.schema.string.optional(),
  /** Local only: both providers answered by scripts/oauth_mock.mjs at this origin. Ignored in production. */
  OAUTH_MOCK_ORIGIN: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Clips (app/services/clips)
  |----------------------------------------------------------
  | Where videos live: `local` (default, under CLIPS_DIR, default ./storage)
  | or `drive` (R2's CLIPS_BUCKET, default invade-clips, on the R2 key and
  | endpoint). The largest clip, in MB.
  */
  CLIPS_STORAGE: Env.schema.enum.optional(['local', 'drive'] as const),
  CLIPS_DIR: Env.schema.string.optional(),
  CLIPS_BUCKET: Env.schema.string.optional(),
  CLIPS_MAX_MB: Env.schema.number.optional(),
  /*
  | Posted clips encoded again smaller with ffmpeg (app/services/clips/compression.ts), one at a
  | time at the lowest priority. On one server is enough: the claim is in the database.
  */
  CLIPS_ENCODE: Env.schema.boolean.optional(),
  /*
  | Days a game's timeline and events are kept in ClickHouse: the same number as the TTL of
  | `match_timeline` and `match_events` (app/services/timeline_retention.ts). Unset, for ever.
  */
  TIMELINE_KEEP_DAYS: Env.schema.number.optional(),
  /**
   * IndexNow (app/services/indexnow.ts): the key served at `/<key>.txt`, 8 to 128 letters, digits
   * or dashes. Set on the production site only; unset, nothing is submitted.
   */
  INDEXNOW_KEY: Env.schema.string.optional(),

  /** Local only: a made-up live game for the fictional demo accounts. Ignored in production. */
  DEMO_LIVE: Env.schema.boolean.optional(),

  /*
  |----------------------------------------------------------
  | OpenPanel analytics (app/services/openpanel.ts)
  |----------------------------------------------------------
  | The URL and client id default to the invade.lol project; server events need the secret.
  */
  OPENPANEL_API_URL: Env.schema.string.optional(),
  OPENPANEL_CLIENT_ID: Env.schema.string.optional(),
  OPENPANEL_CLIENT_SECRET: Env.schema.string.optional(),
  OPENPANEL_SCRIPT_URL: Env.schema.string.optional(),

  /** Post groups' ranked games to their Discord webhooks outside production too (§15.7). */
  GROUP_WEBHOOKS_ENABLED: Env.schema.boolean.optional(),
})
