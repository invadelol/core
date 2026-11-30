/**
 * Whether a profile address (`Name-TAG`, the Riot ID with `#` as `-`) can name a Riot account at
 * all: a game name (16 characters at Riot; up to 24 code points here, so names written with
 * combining marks are never refused), then a tag line of 2 to 5 letters or digits (the same rule as
 * the multisearch box). Anything else, such as an article slug or a mistyped page, is not
 * a player who may not be stored yet: it answers the site's 404 page rather than a profile shell.
 */
const TAG = /^[\p{L}\p{N}]{2,5}$/u

export function isRiotIdAddress(address: string): boolean {
  let decoded = address
  try {
    decoded = decodeURIComponent(address)
  } catch {
    return false
  }
  const dash = decoded.lastIndexOf('-')
  if (dash <= 0) return false
  const name = decoded.slice(0, dash).trim()
  const tag = decoded.slice(dash + 1).trim()
  return name.length > 0 && [...name].length <= 24 && TAG.test(tag)
}
