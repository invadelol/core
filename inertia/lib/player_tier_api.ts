import type { ReportReason } from './clip_types.js'
import type { PlayerTierList, TierVisibility } from './player_tiers.js'
import type { SaveTransport } from './tier_saver.js'

/** The site's requests for player tier lists, and the way their editor saves. */

export class TierRequestError extends Error {
  constructor(
    message: string,
    /** 0: no answer. */
    readonly status: number
  ) {
    super(message)
  }
}

const API = '/api/player-tier-lists'
const LOST = 'That did not go through. Try again in a moment.'

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
    // A save still goes out when the page is closed right after.
    keepalive: method !== 'GET',
  }).catch(() => {
    throw new TierRequestError(LOST, 0)
  })
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new TierRequestError(data?.errors?.[0]?.message ?? LOST, response.status)
  }
  return data as T
}

export const tierApi = {
  read: (id: string) => send<PlayerTierList>('GET', `/${id}`),
  show: (id: string, visibility: TierVisibility) =>
    send<PlayerTierList>('PUT', `/${id}/visibility`, { visibility }),
  pin: (id: string, visibility?: TierVisibility) =>
    send<PlayerTierList>('PUT', `/${id}/pin`, { visibility }),
  unpin: (id: string) => send<PlayerTierList>('DELETE', `/${id}/pin`),
  remove: (id: string) => send<void>('DELETE', `/${id}`),
  report: (id: string, body: { reason: ReportReason; note: string }) =>
    send<unknown>('POST', `/${id}/report`, body),
}

export const tierTransport: SaveTransport = {
  create: (key, content) => send('POST', '', { key, ...content }),
  save: (id, revision, content) => send('PUT', `/${id}`, { revision, ...content }),
  read: tierApi.read,
  failure: (error) =>
    error instanceof TierRequestError
      ? { status: error.status, message: error.message }
      : { status: 0, message: LOST },
}
