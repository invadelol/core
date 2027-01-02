import env from '#start/env'
import logger from '@adonisjs/core/services/logger'

/**
 * Draft advice for the desktop app (docs/draft-advice.md): the app asks core, core asks the
 * draft server. The draft server takes one key for all its callers; it stays here, in the
 * environment, so no app holds it. Core adds nothing to the advice: a request's body and the
 * answer's body pass through as they are.
 *
 * Everything is set by the environment:
 *
 * - `DRAFT_API_URL`: the draft server (`https://draft.example.com`). Unset, the routes are off;
 * - `DRAFT_API_TOKEN`: its key, sent as `Authorization: Bearer …` (a server without one needs none);
 * - `DRAFT_API_ENABLED`: `false` switches the routes off without removing the two above;
 * - `DRAFT_API_TIMEOUT_MS`: how long one call may take (default 15 s);
 * - `DRAFT_API_CACHE_SECONDS`: how long the champion list and the settings are kept (default 600);
 * - `DRAFT_API_*_LIMIT`: the hourly limits (`draftLimits`).
 */

export interface DraftConfig {
  /** The draft server's address, without a trailing slash; null when unset or unusable. */
  url: string | null
  token: string | null
  enabled: boolean
  timeoutMs: number
  cacheSeconds: number
}

/** The draft server's own routes. */
export const DRAFT_ROUTES = {
  health: '/api/sante',
  champions: '/api/champions',
  settings: '/api/reglages',
  advice: '/api/conseil',
  lane: '/api/lane',
  learn: '/api/apprendre',
  player: '/api/joueur',
  refresh: '/api/joueur/rafraichir',
} as const

export type DraftRoute = (typeof DRAFT_ROUTES)[keyof typeof DRAFT_ROUTES]

/**
 * What the app gets: the draft server's answer, or a refusal in the desktop routes' shape
 * (`{ errors: [{ message, code }] }`). A refusal's message is the draft server's own when it
 * gave one; it can name a player, so it is sent and never logged.
 */
export type DraftReply =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number; code: DraftCode; message: string; retryAfter?: number }

export type DraftCode =
  /** Switched off, or not set up on this site. */
  | 'E_DRAFT_OFF'
  /** No answer, a slow one, one core cannot read, or the draft server refused core's key. */
  | 'E_DRAFT_UNAVAILABLE'
  /** The draft server refused the request itself (a draft it cannot read, an unknown player). */
  | 'E_DRAFT_REFUSED'

/** The largest answer read: the champion list and an advice are tens of KB. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024
/** How long the health answer is kept: the route is open, and the page asks every 5 s while the models load. */
const HEALTH_SECONDS = 5
const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_CACHE_SECONDS = 600

function positive(value: number | undefined, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

/** `DRAFT_API_URL` as a base address: http(s), no query, no trailing slash. */
export function draftBase(raw: string | undefined | null): string | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

export function draftConfig(): DraftConfig {
  const url = draftBase(env.get('DRAFT_API_URL'))
  return {
    url,
    token: env.get('DRAFT_API_TOKEN')?.trim() || null,
    enabled: url !== null && env.get('DRAFT_API_ENABLED', true),
    timeoutMs: positive(env.get('DRAFT_API_TIMEOUT_MS'), DEFAULT_TIMEOUT_MS),
    cacheSeconds: positive(env.get('DRAFT_API_CACHE_SECONDS'), DEFAULT_CACHE_SECONDS),
  }
}

/**
 * The hourly limits, each with its environment variable: advices and other reads per device,
 * history loads per device (each one costs the draft server Riot requests), and everything
 * together per address.
 */
export function draftLimits() {
  return {
    advice: {
      bucket: 'draft:advice:device',
      limit: positive(env.get('DRAFT_API_ADVICE_LIMIT'), 1500),
    },
    player: {
      bucket: 'draft:player:device',
      limit: positive(env.get('DRAFT_API_PLAYER_LIMIT'), 30),
    },
    read: { bucket: 'draft:read:device', limit: positive(env.get('DRAFT_API_READ_LIMIT'), 1200) },
    ip: { bucket: 'draft:ip', limit: positive(env.get('DRAFT_API_IP_LIMIT'), 6000) },
  } as const
}

function refusal(
  status: number,
  code: DraftCode,
  message: string,
  retryAfter?: number
): DraftReply {
  return { ok: false, status, code, message, ...(retryAfter ? { retryAfter } : {}) }
}

/** The draft server's `{"erreur": "…"}`, cut to a line the app can show. */
function said(body: unknown): string | null {
  const text = (body as { erreur?: unknown } | null)?.erreur
  return typeof text === 'string' && text.trim() ? text.trim().slice(0, 300) : null
}

export class DraftService {
  #kept = new Map<string, { until: number; reply: DraftReply }>()

  constructor(
    private config: () => DraftConfig = draftConfig,
    private send: typeof fetch = fetch,
    private clock: () => number = Date.now
  ) {}

  enabled(): boolean {
    return this.config().enabled
  }

  /** Is the draft server up and its models loaded? Kept a few seconds, whatever it says. */
  health(): Promise<DraftReply> {
    return this.#once(
      'health',
      HEALTH_SECONDS,
      () => true,
      () => this.forward('GET', DRAFT_ROUTES.health)
    )
  }

  /** The champions the draft server knows; they change with its tables, not within the hour. */
  champions(): Promise<DraftReply> {
    return this.#keptRead('champions', DRAFT_ROUTES.champions)
  }

  /** The sliders, filters, roles and platforms the draft server takes. */
  settings(): Promise<DraftReply> {
    return this.#keptRead('settings', DRAFT_ROUTES.settings)
  }

  #keptRead(what: string, route: DraftRoute) {
    return this.#once(
      what,
      this.config().cacheSeconds,
      (reply) => reply.ok,
      () => this.forward('GET', route)
    )
  }

  async #once(
    what: string,
    seconds: number,
    keep: (reply: DraftReply) => boolean,
    ask: () => Promise<DraftReply>
  ) {
    const now = this.clock()
    const kept = this.#kept.get(what)
    if (kept && kept.until > now) return kept.reply
    const reply = await ask()
    // Never the "off" answer: switching the routes on takes effect at once.
    if (keep(reply) && !(reply.ok === false && reply.code === 'E_DRAFT_OFF')) {
      this.#kept.set(what, { until: now + seconds * 1000, reply })
    } else {
      this.#kept.delete(what)
    }
    return reply
  }

  /**
   * One call to the draft server, with the key. Nothing of the request or the answer is logged:
   * a draft says who plays what, a player route carries a Riot ID.
   */
  async forward(
    method: 'GET' | 'POST',
    route: DraftRoute,
    options: { query?: Record<string, string>; body?: unknown } = {}
  ): Promise<DraftReply> {
    const config = this.config()
    if (!config.enabled || !config.url) {
      return refusal(503, 'E_DRAFT_OFF', 'Draft advice is switched off', 1800)
    }

    const url = new URL(`${config.url}${route}`)
    for (const [name, value] of Object.entries(options.query ?? {})) {
      url.searchParams.set(name, value)
    }
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (config.token) headers.Authorization = `Bearer ${config.token}`
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'

    let response: Response
    let bytes: ArrayBuffer
    try {
      response = await this.send(url, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        // The key goes to the address set here and nowhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(config.timeoutMs),
      })
      const announced = Number(response.headers.get('content-length') ?? 0)
      if (announced > MAX_ANSWER_BYTES) throw new Error('answer too large')
      bytes = await response.arrayBuffer()
      if (bytes.byteLength > MAX_ANSWER_BYTES) throw new Error('answer too large')
    } catch (error) {
      const slow = (error as { name?: string })?.name === 'TimeoutError'
      logger.warn(
        { route, reason: slow ? 'timeout' : ((error as Error)?.message ?? 'failed') },
        'draft: no answer from the draft server'
      )
      return slow
        ? refusal(504, 'E_DRAFT_UNAVAILABLE', 'The draft server took too long to answer', 5)
        : refusal(502, 'E_DRAFT_UNAVAILABLE', 'The draft server cannot be reached', 5)
    }

    let body: unknown = null
    try {
      body = JSON.parse(Buffer.from(bytes).toString('utf8'))
    } catch {
      body = null
    }
    const status = response.status

    if (status >= 200 && status < 300) {
      if (body === null || typeof body !== 'object') {
        logger.warn({ route, status }, 'draft: unreadable answer from the draft server')
        return refusal(502, 'E_DRAFT_UNAVAILABLE', 'The draft server sent an unreadable answer', 5)
      }
      return { ok: true, status, body }
    }
    // The key is core's business: the app must not take this for a problem with its device.
    if (status === 401 || status === 403) {
      logger.error({ route, status }, 'draft: the draft server refused DRAFT_API_TOKEN')
      return refusal(503, 'E_DRAFT_UNAVAILABLE', 'Draft advice is unavailable', 300)
    }
    if (status === 503) {
      // Its models are loading (about 30 s after it starts): the app asks again.
      return refusal(503, 'E_DRAFT_UNAVAILABLE', said(body) ?? 'The draft server is loading', 5)
    }
    if (status >= 500 || status === 429) {
      // What it said, so a failure can be traced on the draft server's side.
      const detail = (body as { detail?: unknown } | null)?.detail
      const reason =
        said(body) ??
        (typeof detail === 'string'
          ? detail.slice(0, 300)
          : Buffer.from(bytes).toString('utf8').slice(0, 200) || null)
      logger.warn({ route, status, reason }, 'draft: the draft server failed')
      return refusal(502, 'E_DRAFT_UNAVAILABLE', said(body) ?? 'The draft server failed', 5)
    }
    return refusal(
      status === 404 ? 404 : 400,
      'E_DRAFT_REFUSED',
      said(body) ?? 'The draft server refused this request'
    )
  }
}

export default new DraftService()
