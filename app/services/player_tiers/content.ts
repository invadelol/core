import { AccountError } from '#services/accounts/errors'
import {
  PLAYER_TIER_LIMITS as LIMITS,
  TIER_LANES,
  type TierContent,
  type TierRow,
} from '../../../inertia/lib/player_tiers.js'

/**
 * One line of a person's words: control characters, invisible ones and text-direction overrides
 * are dropped, runs of spaces become one. Null when it is not text, empty, or too long.
 */
export function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length > max * 8) return null
  const text = value
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, '')
    .trim()
  const length = [...text].length
  // Joiners alone would leave a name nobody can see.
  return length <= max && /[\p{L}\p{N}\p{P}\p{S}]/u.test(text) ? text : null
}

/**
 * The content a save sends, checked whole: names, one role or none, 1 to 10 rows, champions the
 * game has, each once. `known` says whether a champion exists; `kept` are those the list already
 * holds, which stay valid even if the game's own list cannot be read.
 */
export function parseContent(
  input: unknown,
  known: (id: number) => boolean,
  kept: ReadonlySet<number> = new Set()
): TierContent {
  const body = (input ?? {}) as Record<string, unknown>
  const name = cleanLine(body.name, LIMITS.name)
  if (!name) throw AccountError.invalid(`Name the list, in ${LIMITS.name} characters at most.`)
  const role = body.role ?? null
  if (role !== null && !TIER_LANES.includes(role as never)) {
    throw AccountError.invalid('This role does not exist.')
  }
  if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > LIMITS.rows) {
    throw AccountError.invalid(`A tier list has 1 to ${LIMITS.rows} rows.`)
  }
  const seen = new Set<number>()
  const rows: TierRow[] = body.rows.map((entry) => {
    const row = (entry ?? {}) as Record<string, unknown>
    const rowName = cleanLine(row.name, LIMITS.row)
    if (!rowName) {
      throw AccountError.invalid(`Name each row, in ${LIMITS.row} characters at most.`)
    }
    if (!Array.isArray(row.champions) || row.champions.length > 1000) {
      throw AccountError.invalid('A row holds champions.')
    }
    for (const id of row.champions) {
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || !(kept.has(id) || known(id))) {
        throw AccountError.invalid('This champion does not exist.')
      }
      if (seen.has(id)) throw AccountError.invalid('Each champion goes in a list once.')
      seen.add(id)
    }
    return { name: rowName, champions: [...row.champions] as number[] }
  })
  return { name, role: role as TierContent['role'], rows }
}
