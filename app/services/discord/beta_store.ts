import redis from '@adonisjs/redis/services/main'

/**
 * Where the beta program keeps its little state: who has an application waiting, who was declined
 * (for 30 days), the waitlist, and short review locks. Keys expire on their own; no table needed.
 */
export interface BetaStore {
  get(key: string): Promise<string | null>
  /** Stores `value` for `ttlSeconds`; with `onlyIfAbsent`, false when the key already exists. */
  put(key: string, value: string, ttlSeconds: number, onlyIfAbsent?: boolean): Promise<boolean>
  /** Seconds left before the key expires, or null when it does not exist. */
  ttl(key: string): Promise<number | null>
  del(key: string): Promise<void>
  /** Adds `value` at the end of a list, once. */
  listAdd(key: string, value: string): Promise<void>
  listRemove(key: string, value: string): Promise<void>
  list(key: string): Promise<string[]>
}

export const redisBetaStore: BetaStore = {
  async get(key) {
    return redis.get(key)
  },
  async put(key, value, ttlSeconds, onlyIfAbsent = false) {
    const result = onlyIfAbsent
      ? await redis.set(key, value, 'EX', ttlSeconds, 'NX')
      : await redis.set(key, value, 'EX', ttlSeconds)
    return result === 'OK'
  },
  async ttl(key) {
    const seconds = await redis.ttl(key)
    return seconds >= 0 ? seconds : null
  },
  async del(key) {
    await redis.del(key)
  },
  async listAdd(key, value) {
    await redis.multi().lrem(key, 0, value).rpush(key, value).exec()
  },
  async listRemove(key, value) {
    await redis.lrem(key, 0, value)
  },
  async list(key) {
    return redis.lrange(key, 0, -1)
  },
}
