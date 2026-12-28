import {
  DEFAULT_TIER_NAME,
  LETTER_ROWS,
  PLAYER_TIER_LIMITS,
  READY_ROWS,
  type TierContent,
} from './player_tiers.js'
import type { Lane } from './champions.js'

/**
 * The board of a tier list being edited: every change returns a new board, so a step back is the
 * board before. Rows carry a key of their own (a name can be used twice, and changes).
 */
export interface BoardRow {
  key: number
  name: string
  champions: number[]
}
export interface Board {
  name: string
  role: Lane | null
  rows: BoardRow[]
}

let keys = 0
const rowOf = (name: string, champions: number[] = []): BoardRow => ({
  key: ++keys,
  name,
  champions,
})

export const newBoard = (): Board => ({
  name: DEFAULT_TIER_NAME,
  role: null,
  rows: READY_ROWS.map((name) => rowOf(name)),
})

export const boardOf = (content: TierContent): Board => ({
  name: content.name,
  role: content.role,
  rows: content.rows.map((row) => rowOf(row.name, [...row.champions])),
})

export const contentOf = (board: Board): TierContent => ({
  name: board.name,
  role: board.role,
  rows: board.rows.map((row) => ({ name: row.name, champions: [...row.champions] })),
})

export const isEmpty = (board: Board) => board.rows.every((row) => !row.champions.length)

/** Where a champion is: its row and its place there; null when it is not on the board. */
export function locate(board: Board, champion: number) {
  for (const row of board.rows) {
    const index = row.champions.indexOf(champion)
    if (index >= 0) return { row, index }
  }
  return null
}

/**
 * Puts a champion in a row, at `index` (the end without one) among the row's other champions,
 * wherever it was before. The same board when that changes nothing.
 */
export function place(board: Board, champion: number, key: number, index?: number): Board {
  const target = board.rows.find((row) => row.key === key)
  if (!target) return board
  const others = target.champions.filter((id) => id !== champion)
  const at = Math.max(0, Math.min(index ?? others.length, others.length))
  const before = locate(board, champion)
  if (before?.row.key === key && before.index === at) return board
  return {
    ...board,
    rows: board.rows.map((row) => {
      if (row.key === key) {
        return { ...row, champions: [...others.slice(0, at), champion, ...others.slice(at)] }
      }
      return row.champions.includes(champion)
        ? { ...row, champions: row.champions.filter((id) => id !== champion) }
        : row
    }),
  }
}

export function takeOut(board: Board, champion: number): Board {
  if (!locate(board, champion)) return board
  return {
    ...board,
    rows: board.rows.map((row) => ({
      ...row,
      champions: row.champions.filter((id) => id !== champion),
    })),
  }
}

/** One step with the arrows: along its row, or to the end of the row above or below. */
export function step(board: Board, champion: number, to: 'left' | 'right' | 'up' | 'down'): Board {
  const at = locate(board, champion)
  if (!at) return board
  if (to === 'left' || to === 'right') {
    const index = at.index + (to === 'left' ? -1 : 1)
    if (index < 0 || index >= at.row.champions.length) return board
    return place(board, champion, at.row.key, index)
  }
  const row = board.rows[board.rows.indexOf(at.row) + (to === 'up' ? -1 : 1)]
  return row ? place(board, champion, row.key) : board
}

/** A row's words as they are kept: one line, cut at its limit; null for nothing. */
export const cleanName = (text: string, max: number) =>
  [...text.replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim() || null

export function renameRow(board: Board, key: number, text: string): Board {
  const name = cleanName(text, PLAYER_TIER_LIMITS.row)
  const row = board.rows.find((r) => r.key === key)
  if (!name || !row || row.name === name) return board
  return { ...board, rows: board.rows.map((r) => (r.key === key ? { ...r, name } : r)) }
}

/** A new row under `key`, and that row's key; the same board when there is no room. */
export function addRow(board: Board, key: number | null, name: string): [Board, number | null] {
  if (board.rows.length >= PLAYER_TIER_LIMITS.rows) return [board, null]
  const row = rowOf(name)
  const at = key === null ? board.rows.length : board.rows.findIndex((r) => r.key === key) + 1
  return [{ ...board, rows: [...board.rows.slice(0, at), row, ...board.rows.slice(at)] }, row.key]
}

export function moveRow(board: Board, key: number, by: -1 | 1): Board {
  const from = board.rows.findIndex((r) => r.key === key)
  const to = from + by
  if (from < 0 || to < 0 || to >= board.rows.length) return board
  const rows = [...board.rows]
  ;[rows[from], rows[to]] = [rows[to], rows[from]]
  return { ...board, rows }
}

/** Without the row; its champions go back to the picker. The last row stays. */
export function removeRow(board: Board, key: number): Board {
  if (board.rows.length < 2) return board
  return { ...board, rows: board.rows.filter((r) => r.key !== key) }
}

/** The two sets of rows an empty list can start from. */
export function startWith(board: Board, rows: 'ready' | 'letters'): Board {
  if (!isEmpty(board)) return board
  return { ...board, rows: (rows === 'ready' ? READY_ROWS : LETTER_ROWS).map((n) => rowOf(n)) }
}

/** Which of the two starting sets the rows are, if either. */
export function startOf(board: Board): 'ready' | 'letters' | null {
  const names = board.rows.map((r) => r.name).join('\n')
  if (names === READY_ROWS.join('\n')) return 'ready'
  if (names === LETTER_ROWS.join('\n')) return 'letters'
  return null
}

/** What a champion search compares: case, accents, spaces and punctuation dropped. */
export const searchKey = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\p{Diacritic}\p{P}\s]/gu, '')
    .toLowerCase()
