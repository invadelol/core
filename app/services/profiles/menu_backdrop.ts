import logger from '@adonisjs/core/services/logger'

/**
 * The backdrop of a person's profile, as the header's account menu draws it on every page: the skin
 * they chose, else the champion their profile falls back to. That champion is read from their
 * season, too much for every page: it is kept in memory and asked for in the background, so a page
 * never waits for it (the first one after a restart draws the menu without it).
 */
const FRESH_MS = 60 * 60 * 1000
const LIMIT = 5000

const known = new Map<string, { at: number; champion: number | null }>()

const centered = (championId: number, num = 0) =>
  `/cdn/centered/${championId}${num ? `-${num}` : ''}.jpg`

/** Notes the time first: while it loads, or after a failure, nobody asks again for an hour. */
function learn(userId: string, puuid: string, key: string) {
  if (known.size >= LIMIT) known.clear()
  known.set(key, { at: Date.now(), champion: known.get(key)?.champion ?? null })
  // Loaded late: the profile service itself reads accounts through the skins' collection.
  import('#services/profiles/profile_service')
    .then(({ default: profiles }) => profiles.fallbackChampion(userId, puuid))
    .then((champion) => known.set(key, { at: Date.now(), champion }))
    .catch((error) => logger.warn({ err: error }, 'account menu backdrop unreadable'))
}

/** `puuid`: their main League account, only when their profile shows it. */
export function menuBackdrop(
  userId: string,
  skin: number | null,
  puuid: string | null
): string | null {
  if (skin) return centered(Math.floor(skin / 1000), skin % 1000)
  if (!puuid) return null
  const key = `${userId}:${puuid}`
  const found = known.get(key)
  if (!found || Date.now() - found.at > FRESH_MS) learn(userId, puuid, key)
  return found?.champion ? centered(found.champion) : null
}
