import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import redis from '@adonisjs/redis/services/main'
import { changelog } from '#services/changelog'
import { latestPatch } from '#services/ranked_games_service'
import { patchName } from '../../inertia/lib/patch.js'

/**
 * IndexNow (indexnow.org): tells Bing and the other engines that share its submissions which
 * pages changed, instead of waiting for their next crawl. Off unless `INDEXNOW_KEY` is set (the
 * production site only); the key is served at `/<key>.txt`, which proves the site owns it.
 *
 * On each start the site sends the pages a release or a new patch changes. The same list is
 * sent once: a restart with nothing new sends nothing.
 */

const SITE = 'https://invade.lol'
const HOST = 'invade.lol'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
/** The protocol's key: 8 to 128 letters, digits or dashes. */
const KEY = /^[A-Za-z0-9-]{8,128}$/
/** A list already sent is not sent again for this long. */
const SENT_MS = 7 * 86_400_000

export function indexNowKey(): string | null {
  const key = env.get('INDEXNOW_KEY')
  return key && KEY.test(key) ? key : null
}

/** The body of one submission of `paths` (site paths, at most 10,000). */
export function submission(key: string, paths: string[]) {
  return {
    host: HOST,
    key,
    keyLocation: `${SITE}/${key}.txt`,
    urlList: paths.map((path) => `${SITE}${path}`),
  }
}

/** The pages a release of the app or a new patch changes. */
export async function changedPages(): Promise<string[]> {
  const [log, patch] = await Promise.all([
    changelog().catch(() => null),
    latestPatch().catch(() => null),
  ])
  const release = log?.releases.find((r) => r.date)?.version
  return [
    '/',
    '/app',
    '/app/changelog',
    ...(release ? [`/app/changelog/${release}`] : []),
    '/tier-list',
    '/stats',
    ...(patch ? [`/patch/${patchName(patch)}`] : []),
  ]
}

/** Sends `paths` once (per list, see `SENT_MS`); true when the engines took them. */
export async function submitOnce(paths: string[], send: typeof fetch = fetch): Promise<boolean> {
  const key = indexNowKey()
  if (!key || !paths.length) return false
  const mark = `indexnow:sent:${paths.join(',')}`
  const fresh = await redis
    .set(mark, '1', 'PX', SENT_MS, 'NX')
    .then((done) => done === 'OK')
    .catch(() => false)
  if (!fresh) return false
  try {
    const response = await send(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(submission(key, paths)),
      signal: AbortSignal.timeout(10_000),
    })
    // 200: taken; 202: taken, the key file still to be checked.
    if (response.status === 200 || response.status === 202) {
      logger.info({ urls: paths.length, status: response.status }, 'indexnow: pages submitted')
      return true
    }
    logger.warn({ status: response.status }, 'indexnow: submission refused')
  } catch (error) {
    logger.warn({ err: error }, 'indexnow: submission failed')
  }
  // Not taken: the next start tries again.
  await redis.del(mark).catch(() => {})
  return false
}

/** On start, once the site is up: the pages this deploy may have changed. */
export function announceChanges() {
  if (!indexNowKey()) return
  setTimeout(() => {
    changedPages()
      .then((paths) => submitOnce(paths))
      .catch((error) => logger.warn({ err: error }, 'indexnow: could not list the pages'))
  }, 30_000).unref()
}
