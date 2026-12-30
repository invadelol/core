import redis from '@adonisjs/redis/services/main'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'

/**
 * "Uses Invade": which players of a lobby run the desktop app, for the small mark the app shows
 * after their Riot ID.
 *
 * A player is marked only when a device linked to their account said so itself: the app's daily
 * ping carries `mark: true` while its "Show that I use Invade" setting is on. That word is kept
 * here for {@link KEEP_SECONDS} and renewed by each ping, so it lapses on its own when the app is
 * no longer run, and a device that never said it (an older version, or the setting off) is never
 * marked. Nothing is stored in the database, and nothing is ever asked from Riot.
 */

/** A ping's word is kept this long: the app pings once a day, the mark means "ran it this month". */
export const KEEP_SECONDS = 30 * 24 * 3600

const key = (deviceId: string) => `desktop:mark:${deviceId}`

/** The subset of Redis used, so tests can stand in for it. */
export interface MarkStore {
  set(key: string, seconds: number): Promise<unknown>
  del(key: string): Promise<unknown>
  /** For each key, whether it is held. */
  has(keys: string[]): Promise<boolean[]>
}

const redisStore: MarkStore = {
  set: (k, seconds) => redis.set(k, '1', 'EX', seconds),
  del: (k) => redis.del(k),
  has: async (keys) => {
    if (!keys.length) return []
    const values = await redis.mget(...keys)
    return values.map((value) => value !== null)
  },
}

/** `[puuid, deviceId]` of the live devices linked to these accounts. */
export type LinkedDevices = (puuids: readonly string[]) => Promise<[string, string][]>

const linkedDevices: LinkedDevices = async (puuids) => {
  const rows: { puuid: string; device_id: string }[] = await db
    .from('desktop_device_account as a')
    .join('desktop_device as d', 'd.id', 'a.device_id')
    .whereIn('a.puuid', [...puuids])
    .whereNull('d.revoked_at')
    .select('a.puuid', 'a.device_id')
  return rows.map((row) => [row.puuid, row.device_id])
}

export class InvadeMark {
  constructor(
    private store: MarkStore = redisStore,
    private linked: LinkedDevices = linkedDevices
  ) {}

  /**
   * What a device's ping said: `true` shows its accounts, `false` hides them now, and a ping
   * without the word (an older app) changes nothing. Never fails the ping.
   */
  async said(deviceId: string, mark: boolean | undefined) {
    if (mark === undefined) return
    try {
      if (mark) await this.store.set(key(deviceId), KEEP_SECONDS)
      else await this.store.del(key(deviceId))
    } catch (error) {
      logger.warn({ err: error, deviceId }, 'invade mark not recorded')
    }
  }

  /**
   * The accounts among `puuids` that show the mark: linked to a device that said so. An account
   * on several devices is hidden as soon as one of them does not say it. Never fails the lobby:
   * on any error, nobody is marked.
   */
  async users(puuids: readonly string[]): Promise<Set<string>> {
    const out = new Set<string>()
    if (!puuids.length) return out
    try {
      const pairs = await this.linked(puuids)
      if (!pairs.length) return out
      const devices = [...new Set(pairs.map(([, device]) => device))]
      const held = await this.store.has(devices.map(key))
      const shown = new Set(devices.filter((_, i) => held[i]))
      const hidden = new Set<string>()
      for (const [puuid, device] of pairs) {
        if (shown.has(device)) out.add(puuid)
        else hidden.add(puuid)
      }
      for (const puuid of hidden) out.delete(puuid)
    } catch (error) {
      logger.warn({ err: error }, 'invade marks not read')
      out.clear()
    }
    return out
  }
}

export default new InvadeMark()
