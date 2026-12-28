import type { ClipVisibility } from './clip_types.js'
import type { Lane } from './champions.js'

/**
 * Player tier lists: the champions a person says they play, in rows of their own. Their opinion,
 * never the site's statistics (that one is `/tier-list`). Shared by the server and the pages.
 */

export type TierVisibility = ClipVisibility

export const TIER_LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const satisfies Lane[]

export const PLAYER_TIER_LIMITS = {
  /** Lists on one account. */
  lists: 20,
  rows: 10,
  /** Characters of a list's name and of a row's. */
  name: 40,
  row: 24,
}

export interface TierRow {
  name: string
  /** Champion ids, in the player's order. */
  champions: number[]
}

/** What a save sends: the list's whole content. */
export interface TierContent {
  name: string
  /** The one role it is about; null for every role. */
  role: Lane | null
  rows: TierRow[]
}

export interface PlayerTierList extends TierContent {
  id: string
  visibility: TierVisibility
  pinned: boolean
  /** Counts the saves of the content: a save names the one it was made from. */
  revision: number
  createdAt: string
  updatedAt: string
  /** The page to share. */
  url: string
}

/** The person a list belongs to, as its page names them. */
export interface TierAuthor {
  id: string
  name: string
  handle: string
  avatarUrl: string | null
}

/** A champion the picker offers: its name and the roles it is played in (empty: not known). */
export interface PickerChampion {
  id: number
  name: string
  lanes: Lane[]
}

/** The list pinned on a profile, ready to draw: rows with champions only, the first ones. */
export interface PinnedTierList {
  id: string
  name: string
  role: Lane | null
  url: string
  updatedAt: string
  /** Champions in the whole list. */
  total: number
  rows: { name: string; total: number; champions: { id: number; name: string }[] }[]
}

/** Rows and champions of a row the pinned view carries: more than any size of it draws. */
export const PINNED_ROWS = 4
export const PINNED_CHAMPIONS = 10

export const DEFAULT_TIER_NAME = 'What I play'
/**
 * The rows a new list starts with: how ready the player is on a champion, which is what a
 * visitor wants to know. The letters are one click away while the list is empty.
 */
export const READY_ROWS = ['Main', 'Comfortable', 'If needed', 'Learning']
export const LETTER_ROWS = ['S', 'A', 'B', 'C', 'D']

export const TIER_VISIBILITY_WORDS: Record<TierVisibility, string> = {
  everyone: 'Everyone can see',
  friends: 'Friends can see',
  link: 'Only with the link',
  private: 'Only me',
}

/** Only a list others can find on the profile can be pinned there. */
export const canPin = (visibility: TierVisibility) =>
  visibility === 'everyone' || visibility === 'friends'

export const championsIn = (rows: TierRow[]) => rows.reduce((n, r) => n + r.champions.length, 0)

/** Whether two contents say the same thing. */
export const sameContent = (a: TierContent, b: TierContent) =>
  a.name === b.name &&
  a.role === b.role &&
  a.rows.length === b.rows.length &&
  a.rows.every(
    (row, i) =>
      row.name === b.rows[i].name &&
      row.champions.length === b.rows[i].champions.length &&
      row.champions.every((id, k) => id === b.rows[i].champions[k])
  )
