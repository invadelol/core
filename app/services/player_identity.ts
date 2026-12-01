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
 *   its account, and a Riot ID given up and taken by someone else stops pointing at the old one
 *   once a later game of the old owner is stored.
 * - minus strangers: two PUUIDs seen in the same game are two people. Until the old owner of a
 *   recycled Riot ID plays again, their PUUID still claims it; when it ever shared a game with
 *   the profile's own PUUID, or with a claimer seen under the name more lately, it is dropped
 *   (`withoutStrangers`). A stale claimer never seen with the others stays: only asking Riot
 *   who that PUUID is now (account-v1, with the key that owns it) settles it.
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
/** Bots share one PUUID (`BOT`) and are nobody's alias. */
export const PUUID_NAME_WHERE = `riot_id_game_name != '' AND puuid != '' AND puuid != 'BOT'`

/**
 * How long an answer is kept (a read costs about a tenth of a CPU second): the crawlers store a
 * player's new games under PUUIDs already known, and renames are rare.
 */
const TTL_MS = 30 * 60_000
const MAX_KEPT = 20_000
/** Riot IDs read in one query (each is three short strings in the request). */
const CHUNK = 400
/** A profile's PUUIDs are asked by every read of one view: kept this long. */
const VIEW_MS = 60_000

/** Platforms are stored upper case (`EUW1`); a Riot ID is matched without case, as Riot does. */
const platformOf = (platform: string) => platform.toUpperCase()

/** A Riot ID's key in this process: case-insensitive, like Riot's own matching. */
export const identityKey = (id: RiotIdentity) =>
  `${id.platform}:${id.gameName}#${id.tagLine}`.toLowerCase()

/** A PUUID that played under a Riot ID, with its newest stored game. */
export interface NameCandidate {
  puuid: string
  /** The asked Riot ID, lower case (`name#tag`), and its platform. */
  nameKey: string
  platform: string
  /** The PUUID's newest stored Riot ID (lower case) and platform. */
  newestKey: string
  newestPlatform: string
  /** The start of its newest game under the asked Riot ID. */
  lastMs: number
}

/** A PUUID claiming a Riot ID: its newest game carries it. */
export interface Claim {
  puuid: string
  lastMs: number
}

/**
 * The newest-name rule: of the PUUIDs that ever played under a Riot ID, those whose newest
 * stored game carries it on the same platform. Bots are nobody.
 */
export function claimsOf(candidates: NameCandidate[]): Claim[] {
  return candidates
    .filter(
      (c) =>
        c.puuid &&
        c.puuid !== 'BOT' &&
        c.newestKey === c.nameKey &&
        platformOf(c.newestPlatform) === platformOf(c.platform)
    )
    .map((c) => ({ puuid: c.puuid, lastMs: c.lastMs }))
}

/**
 * The claimers who can be the player: never one seen in a game with one of the player's own
 * PUUIDs (`anchors`), and of claimers seen in a game together, the one seen under the name most
 * lately. `together` lists the PUUIDs of each game where several of them played.
 */
export function withoutStrangers(
  anchors: readonly string[],
  claims: readonly Claim[],
  together: readonly (readonly string[])[]
): string[] {
  const met = new Map<string, Set<string>>()
  for (const game of together)
    for (const a of game)
      for (const b of game) {
        if (a === b) continue
        const set = met.get(a) ?? new Set<string>()
        set.add(b)
        met.set(a, set)
      }
  const kept: string[] = []
  const metAny = (puuid: string, others: readonly string[]) =>
    others.some((o) => met.get(puuid)?.has(o))
  for (const claim of [...claims].sort((a, b) => b.lastMs - a.lastMs)) {
    if (anchors.includes(claim.puuid) || kept.includes(claim.puuid)) continue
    if (metAny(claim.puuid, anchors) || metAny(claim.puuid, kept)) continue
    kept.push(claim.puuid)
  }
  return kept
}

/**
 * For each asked Riot ID, every PUUID that ever played under it (`puuid_names`, by its sorting
 * key), with that PUUID's newest stored Riot ID and platform (`participants`, sorted by PUUID).
 */
export const CANDIDATES_SQL = `
  WITH ids AS (
    SELECT t.1 AS game_name, t.2 AS tag_line, t.3 AS platform,
           lowerUTF8(t.1) || '#' || lowerUTF8(t.2) AS name_key
    FROM (SELECT arrayJoin(arrayZip({names:Array(String)}, {tags:Array(String)},
                                    {platforms:Array(String)})) AS t)
  ),
  named AS (
    SELECT name_key, platform, puuid, max(last_ms) AS last_ms FROM puuid_names
    WHERE (name_key, platform) IN (SELECT name_key, platform FROM ids) AND puuid != 'BOT'
    GROUP BY name_key, platform, puuid
  )
  SELECT ids.game_name, ids.tag_line, ids.platform, named.puuid, named.last_ms,
         newest.latest.1, newest.latest.2
  FROM ids
  INNER JOIN named ON named.name_key = ids.name_key AND named.platform = ids.platform
  INNER JOIN (
    SELECT puuid,
           argMax((lowerUTF8(riot_id_game_name) || '#' || lowerUTF8(riot_id_tag_line), platform),
                  game_start_ms) AS latest
    FROM participants
    WHERE puuid IN (SELECT puuid FROM named) AND riot_id_game_name != ''
    GROUP BY puuid
  ) AS newest ON newest.puuid = named.puuid`

/** The games where several of some PUUIDs played: their PUUIDs, one list per game. */
export const TOGETHER_SQL = `
  SELECT groupUniqArray(puuid) FROM participants
  WHERE puuid IN {puuids:Array(String)}
  GROUP BY match_id
  HAVING length(groupUniqArray(puuid)) > 1`

export class PlayerIdentity {
  #kept = new Map<string, { at: number; claims: Claim[] }>()
  #loading = new Map<string, Promise<Claim[]>>()
  #views = new Map<string, { at: number; puuids: Promise<string[]> }>()

  /**
   * For each Riot ID (by `identityKey`), the PUUIDs of every key that can be its player: the
   * claimers by the newest-name rule, minus strangers among them (`withoutStrangers`), and minus
   * any seen in a game with that ID's `anchors` (PUUIDs known to be the player). An ID with none
   * maps to an empty list.
   */
  async aliases(
    ids: RiotIdentity[],
    anchors: ReadonlyMap<string, readonly string[]> = new Map()
  ): Promise<Map<string, string[]>> {
    const claims = await this.claims(ids)
    const out = new Map<string, string[]>()
    const involved = new Set<string>()
    for (const [key, list] of claims) {
      for (const c of list) involved.add(c.puuid)
      for (const a of anchors.get(key) ?? []) involved.add(a)
    }
    const together = await this.together([...involved])
    for (const [key, list] of claims) {
      out.set(key, withoutStrangers(anchors.get(key) ?? [], list, together))
    }
    return out
  }

  /** Each Riot ID's claimers by the newest-name rule, kept a while (`TTL_MS`). */
  private async claims(ids: RiotIdentity[]): Promise<Map<string, Claim[]>> {
    const out = new Map<string, Claim[]>()
    const missing = new Map<string, RiotIdentity>()
    const waits: Promise<void>[] = []
    const now = Date.now()
    for (const raw of ids) {
      if (!raw.gameName || !raw.tagLine || !raw.platform) continue
      const id = { ...raw, platform: platformOf(raw.platform) }
      const key = identityKey(id)
      if (out.has(key) || missing.has(key)) continue
      const kept = this.#kept.get(key)
      if (kept && now - kept.at < TTL_MS) {
        out.set(key, kept.claims)
        continue
      }
      const loading = this.#loading.get(key)
      if (loading) {
        waits.push(loading.then((claims) => void out.set(key, claims)))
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
          return new Map<string, Claim[]>()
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

  /** The games where several of these PUUIDs played (`TOGETHER_SQL`); none on a failure. */
  private async together(puuids: string[]): Promise<string[][]> {
    if (puuids.length < 2) return []
    const found = await rows(TOGETHER_SQL, { puuids }).catch((error) => {
      logger.warn({ err: error }, 'player games together unavailable')
      return null
    })
    // Without the check, a claimer could be a stranger: only the anchors are kept.
    if (!found) return [puuids]
    return found.map(([list]) => (list as unknown[]).map(String))
  }

  /**
   * Every PUUID of the player a site PUUID belongs to: that PUUID first, then the other keys'
   * aliases of its stored Riot ID. A PUUID the site never looked up is only itself. Every read of
   * a profile view asks it: the answer is kept a minute.
   */
  async puuidsOf(puuid: string): Promise<string[]> {
    if (!puuid) return []
    const now = Date.now()
    const held = this.#views.get(puuid)
    if (held && now - held.at < VIEW_MS) return held.puuids
    const puuids = this.#puuidsOf(puuid)
    if (this.#views.size >= MAX_KEPT) this.#views.delete(this.#views.keys().next().value!)
    this.#views.set(puuid, { at: now, puuids })
    puuids.catch(() => this.#views.delete(puuid))
    return puuids
  }

  async #puuidsOf(puuid: string): Promise<string[]> {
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

  /** `puuidsOf` when the player's Riot ID is already known: never an alias seen with `puuid`. */
  async puuidsOfIdentity(puuid: string, id: RiotIdentity): Promise<string[]> {
    const key = identityKey({ ...id, platform: platformOf(id.platform) })
    const found = await this.aliases([id], new Map([[key, [puuid]]]))
    const aliases = found.get(key) ?? []
    return [puuid, ...aliases.filter((p) => p !== puuid)]
  }

  /** Forgets what is kept (tests, or after a profile changes its Riot ID). */
  forget(id?: RiotIdentity) {
    if (id) this.#kept.delete(identityKey({ ...id, platform: platformOf(id.platform) }))
    else this.#kept.clear()
    this.#views.clear()
  }

  async #load(ids: RiotIdentity[]): Promise<Map<string, Claim[]>> {
    const out = new Map<string, Claim[]>()
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK)
      const found = await rows(CANDIDATES_SQL, {
        names: chunk.map((id) => id.gameName),
        tags: chunk.map((id) => id.tagLine),
        platforms: chunk.map((id) => id.platform),
      })
      const byKey = new Map<string, NameCandidate[]>()
      for (const [gameName, tagLine, platform, puuid, lastMs, newestKey, newestPlatform] of found) {
        const id = {
          platform: String(platform),
          gameName: String(gameName),
          tagLine: String(tagLine),
        }
        const key = identityKey(id)
        const list = byKey.get(key) ?? []
        list.push({
          puuid: String(puuid),
          nameKey: `${id.gameName}#${id.tagLine}`.toLowerCase(),
          platform: id.platform,
          newestKey: String(newestKey),
          newestPlatform: String(newestPlatform),
          lastMs: Number(lastMs),
        })
        byKey.set(key, list)
      }
      for (const [key, list] of byKey) out.set(key, claimsOf(list))
    }
    return out
  }

  #keep(key: string, claims: Claim[]) {
    this.#kept.delete(key)
    if (this.#kept.size >= MAX_KEPT) this.#kept.delete(this.#kept.keys().next().value!)
    this.#kept.set(key, { at: Date.now(), claims })
  }
}

const identity = new PlayerIdentity()
export default identity

/**
 * The PUUIDs of the player a match page's address names (`Name-TAG`) on the game's server: the
 * stored profile's and every alias of that Riot ID there. The page finds the player by them when
 * the game shows them under an older Riot ID.
 */
export async function ownPuuids(summoner: string, matchId: string): Promise<string[]> {
  let decoded = summoner
  try {
    decoded = decodeURIComponent(summoner)
  } catch {}
  const at = decoded.lastIndexOf('-')
  const platform = matchId.split('_')[0] ?? ''
  if (at <= 0 || !/^[A-Z0-9]{2,5}$/.test(platform)) return []
  const id = { platform, gameName: decoded.slice(0, at), tagLine: decoded.slice(at + 1) }
  const stored = await db
    .from('riot_player')
    .select('puuid')
    .where({ platform, game_name: id.gameName, tag_line: id.tagLine })
    .first()
    .catch(() => null)
  if (stored?.puuid) return identity.puuidsOfIdentity(stored.puuid, id)
  const found = await identity.aliases([id])
  return found.get(identityKey(id)) ?? []
}
