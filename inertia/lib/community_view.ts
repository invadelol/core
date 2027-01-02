import { profilePath } from './format.js'
import type { CommunityGame, CommunityPlayer } from './community.js'

/** What a community's components share to draw a game. */

/** The match's page, seen from its first player of the community. */
export function gameHref(game: CommunityGame, players: CommunityPlayer[]) {
  const first = players[game.players[0].player]
  return `${profilePath(first.name, first.tag)}/match/${encodeURIComponent(game.matchId)}`
}

/** How it ended for the community: on both sides, it won and lost. */
export function resultOf(game: CommunityGame): {
  word: string
  tone: 't-won' | 't-lost' | 't-even'
} {
  if (game.players.every((p) => p.remake)) return { word: 'Remake', tone: 't-even' }
  const won = game.players.filter((p) => p.win).length
  if (won && won < game.players.length) return { word: 'Against each other', tone: 't-even' }
  return won ? { word: 'Victory', tone: 't-won' } : { word: 'Defeat', tone: 't-lost' }
}

/** Inertia writes a title into `<title>` as it is: a name never closes that tag. */
export const titleText = (name: string) => name.replace(/</g, '‹').replace(/>/g, '›')
