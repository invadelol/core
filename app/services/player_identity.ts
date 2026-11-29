import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import { rows } from '#services/ranked_games_service'

/**
 * Who a player is, whatever Riot key stored their games.
 *
 * Riot encrypts PUUIDs per API key: the site's key, each crawler key and the pro key see a
 * different PUUID for the same account, and a game is stored once, under the PUUIDs of the key
 * that reached it first. So a player is their Riot ID (name and tag) on a platform, and PUUIDs
 * are per-key aliases of it:
 *
 * - the site key's PUUID (the profile's own), and
 * - every PUUID whose newest stored game carries that Riot ID on that platform (`puuid_names`,
 *   ClickHouse migration 0016). The newest name, not any name: after a rename a PUUID follows
 *   its account, and a Riot ID given up and taken by someone else stops pointing at the old one.
 *
 * Lookups never throw: without ClickHouse (or before the migration) a player is their own PUUID.
 */

/** A Riot ID on a platform. */
export interface RiotIdentity {
  platform: string
  gameName: string
  tagLine: string
}

/** What a `participants` row adds to `puuid_names` (migration 0016's view selects the same). */
export const PUUID_NAME_SELECT = `lowerUTF8(riot_id_game_name) || '#' || lowerUTF8(riot_id_tag_line) AS name_key,
       platform, puuid, max(game_start_ms) AS last_ms`
export const PUUID_NAME_WHERE = `riot_id_game_name != '' AND puuid != ''`

/**
 * How long an answer is kept (a read costs about a tenth of a CPU second): the crawlers store a
 * player's new games under PUUIDs already known, and renames are rare.
 */
const TTL_MS = 30 * 60_000
const MAX_KEPT = 20_000
/** Riot IDs read in one query (each is three short strings in the request). */
const CHUNK = 400

/** A Riot ID's key in this process: case-insensitive, like Riot's own matching. */
export const identityKey = (id: RiotIdentity) =>
  `${id.platform}:${id.gameName}#${id.tagLine}`.toLowerCase()

/**
 * For each Riot ID, the PUUIDs whose newest stored game carries it on the same platform, in one
 * pass: `puuid_names` gives the PUUIDs that ever played under it (its sorting key), and
 * `participants`, sorted by PUUID, their newest Riot ID and platform.
 */
export const ALIASES_SQL = `
  WITH ids AS (
    SELECT t.1 AS game_name, t.2 AS tag_line, t.3 AS platform,
           lowerUTF8(t.1) || '#' || lowerUTF8(t.2) AS name_key
    FROM (SELECT arrayJoin(arrayZip({names:Array(String)}, {tags:Array(String)},
                                    {platforms:Array(String)})) AS t)
  )
  SELECT ids.game_name, ids.tag_line, ids.platform, newest.puuid
  FROM ids
  INNER JOIN (
    SELECT puuid, latest.1 AS name_key, latest.2 AS platform
    FROM (
      SELECT puuid,
             argMax((lowerUTF8(riot_id_game_name) || '#' || lowerUTF8(riot_id_tag_line), platform),
                    game_start_ms) AS latest
      FROM participants
      WHERE puuid IN (
          SELECT puuid FROM puuid_names
          WHERE (name_key, platform) IN (SELECT name_key, platform FROM ids)
        )
        AND riot_id_game_name != ''
      GROUP BY puuid
    )
  ) AS newest ON newest.name_key = ids.name_key AND newest.platform = ids.platform`

export class PlayerIdentity {
  #kept = new Map<string, { at: number; puuids: string[] }>()
  #loading = new Map<string, Promise<string[]>>()

  /**
   * For each Riot ID (by `identityKey`), the PUUIDs of every key whose newest stored game
   * carries it on its platform. An ID with none maps to an empty list.
   */
  async aliases(ids: RiotIdentity[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>()
    const missing = new Map<string, RiotIdentity>()
    const waits: Promise<void>[] = []
    const now = Date.now()
    for (const id of ids) {
      if (!id.gameName || !id.tagLine || !id.platform) continue
      const key = identityKey(id)
      if (out.has(key) || missing.has(key)) continue
      const kept = this.#kept.get(key)
      if (kept && now - kept.at < TTL_MS) {
        out.set(key, kept.puuids)
        continue
      }
      const loading = this.#loading.get(key)
      if (loading) {
        waits.push(loading.then((puuids) => void out.set(key, puuids)))
        continue
      }
      missing.set(key, id)
    }
    if (missing.size) {
      const keys = [...missing.keys()]
      // A failed read is not kept: those IDs have no alias this time, the next request asks again.
      const batch = this.#load([...missing.values()]).then(
        (found) => {
          for (const key of keys) this.#keep(key, found.get(key) ?? [])
          return found
        },
        (error) => {
          logger.warn({ err: error }, 'player aliases unavailable')
          return new Map<string, string[]>()
        }
      )
      for (const key of keys)
        this.#loading.set(
          key,
          batch.then((found) => found.get(key) ?? [])
        )
      const found = await batch.finally(() => keys.forEach((key) => this.#loading.delete(key)))
      for (const key of keys) out.set(key, found.get(key) ?? [])
    }
    await Promise.all(waits)
    return out
  }

  /**
   * Every PUUID of the player a site PUUID belongs to: that PUUID first, then the other keys'
   * aliases of its stored Riot ID. A PUUID the site never looked up is only itself.
   */
  async puuidsOf(puuid: string): Promise<string[]> {
    if (!puuid) return []
    const found = await db
      .from('riot_player')
      .select('platform', 'game_name', 'tag_line')
      .where('puuid', puuid)
      .first()
      .catch(() => null)
    if (!found?.game_name || !found?.tag_line || !found?.platform) return [puuid]
    return this.puuidsOfIdentity(puuid, {
      platform: found.platform,
      gameName: found.game_name,
      tagLine: found.tag_line,
    })
  }

  /**
   * `puuidsOf` for any key's PUUID (a mate in a game another key stored): its stored profile's
   * Riot ID, else the one of its newest stored game.
   */
  async puuidsOfAny(puuid: string): Promise<string[]> {
    const stored = await this.puuidsOf(puuid)
    if (stored.length > 1) return stored
    const found = await rows(
      `SELECT argMax((riot_id_game_name, riot_id_tag_line, platform), game_start_ms)
       FROM participants WHERE puuid = {puuid:String} AND riot_id_game_name != ''`,
      { puuid }
    ).catch(() => [])
    const [gameName, tagLine, platform] = ((found[0]?.[0] as unknown[]) ?? []).map(String)
    if (!gameName || !tagLine || !platform) return stored
    return this.puuidsOfIdentity(puuid, { platform, gameName, tagLine })
  }

  /** `puuidsOf` when the player's Riot ID is already known. */
  async puuidsOfIdentity(puuid: string, id: RiotIdentity): Promise<string[]> {
    const found = await this.aliases([id])
    const aliases = found.get(identityKey(id)) ?? []
    return [puuid, ...aliases.filter((p) => p !== puuid)]
  }

  /** Forgets what is kept (tests, or after a profile changes its Riot ID). */
  forget(id?: RiotIdentity) {
    if (id) this.#kept.delete(identityKey(id))
    else this.#kept.clear()
  }

  async #load(ids: RiotIdentity[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>()
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK)
      const found = await rows(ALIASES_SQL, {
        names: chunk.map((id) => id.gameName),
        tags: chunk.map((id) => id.tagLine),
        platforms: chunk.map((id) => id.platform),
      })
      for (const [gameName, tagLine, platform, puuid] of found) {
        const key = identityKey({
          platform: String(platform),
          gameName: String(gameName),
          tagLine: String(tagLine),
        })
        const list = out.get(key) ?? []
        list.push(String(puuid))
        out.set(key, list)
      }
    }
    return out
  }

  #keep(key: string, puuids: string[]) {
    this.#kept.delete(key)
    if (this.#kept.size >= MAX_KEPT) this.#kept.delete(this.#kept.keys().next().value!)
    this.#kept.set(key, { at: Date.now(), puuids })
  }
}

export default new PlayerIdentity()
