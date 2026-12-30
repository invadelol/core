import { profilePath } from './format.js'
import type { ProfileGame } from './invade_profile.js'

/** The words and figures of a profile's games, the same in its list and its best game. */

const QUEUES: Record<number, string> = {
  420: 'Ranked Solo',
  440: 'Ranked Flex',
  400: 'Normal Draft',
  430: 'Normal Blind',
  490: 'Quickplay',
  480: 'Swiftplay',
  450: 'ARAM',
  2400: 'ARAM Mayhem',
  1700: 'Arena',
  1710: 'Arena',
  900: 'URF',
  1900: 'URF',
  700: 'Clash',
  720: 'ARAM Clash',
}
export const queueName = (id: number) => QUEUES[id] ?? 'Game'

/** "26 Dec", in UTC, so the server and the browser write the same. */
export const dayOf = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
export const kdaOf = (g: { kills: number; deaths: number; assists: number }) =>
  ((g.kills + g.assists) / Math.max(1, g.deaths)).toFixed(2)

/** The game's page, under the account that played it. */
export function gamePath(g: ProfileGame) {
  const id = g.current || g.account
  const at = id.lastIndexOf('#')
  return at > 0 ? `${profilePath(id.slice(0, at), id.slice(at + 1))}/match/${g.matchId}` : null
}
