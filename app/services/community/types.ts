/**
 * The community's answers to the desktop app (docs/desktop-sync.md §15), shaped as the app's feed
 * reads them (`src/feed/api.ts` in the app). Times are epoch milliseconds. A person's `id` is
 * their Invade account id; a pro without an Invade account is `pro:<slug>`.
 */
import type { MatchSummary } from '@invadelol/ui/logic'

export type Audience = 'everyone' | 'friends'
export type Reach = 'everyone' | 'friends' | 'none'
export type FeedTab = 'friends' | 'recommended'
export type FeedFilter = 'all' | 'games' | 'clips' | 'ranks' | 'posts'
export type Facet = 'post' | 'clip' | 'game' | 'rank' | 'none'
export type ItemKind = 'post' | 'game' | 'sitting' | 'rank' | 'pro' | 'patch' | 'line' | 'thread'

export const AUDIENCES: Audience[] = ['everyone', 'friends']
export const REACHES: Reach[] = ['everyone', 'friends', 'none']
export const FEED_TABS: FeedTab[] = ['friends', 'recommended']
export const FEED_FILTERS: FeedFilter[] = ['all', 'games', 'clips', 'ranks', 'posts']

/** The filter's facet (null: all of them). */
export const FACET_OF: Record<FeedFilter, Facet | null> = {
  all: null,
  games: 'game',
  clips: 'clip',
  ranks: 'rank',
  posts: 'post',
}

export interface FeedRank {
  tier: string
  division: string | null
  lp: number | null
}

export interface Person {
  id: string
  /** Their address on invade.lol (`/u/<handle>`); null for a pro without an Invade account. */
  handle: string | null
  /** Their main League account's Riot ID when they show it on their profile, else their name. */
  name: string
  tag: string
  /** Profile icon id (29, League's default, when they show no account). */
  icon: number
  /** Their picture on invade.lol, when they have one. */
  avatar: string | null
  rank: FeedRank | null
  /** The champion behind their profile, when they chose one. */
  main: number | null
  /** The Riot API PUUID of the main account they show (null when hidden). */
  puuid: string | null
  you?: boolean
  following?: boolean
  followsYou?: boolean
  /** They asked to follow and wait for a yes. */
  requested?: boolean
  pro?: { team: string; role: string } | null
}

export interface Reactions {
  gg: number
  mine: boolean
  faces: Person[]
  comments: number
}

export interface Comment {
  id: string
  author: Person
  text: string
  at: number
  gg: number
  mine: boolean
  champion?: number | null
  /** On a clip: the moment of it the comment is about (ms from its start). */
  atMs?: number | null
  owner?: boolean
  mentions?: Person[]
  replies: Comment[]
  more?: number
}

export interface FeedGame {
  /** Whose game: the person's id. */
  player: string
  /** The League account that played it (Riot API puuid); stored items made before it lack it. */
  puuid?: string
  game: MatchSummary
  lp: number | null
}

export interface FeedClip {
  id: string
  title: string
  poster: string
  preview: string | null
  duration: number
  champion: number
  moment?: { label: string; on?: number | null; at: number; ability?: string | null } | null
  /** Its page on invade.lol and its video, absolute. */
  url?: string
  video?: string
  visibility?: string
}

export type Reason =
  | { why: 'watched'; champion: number }
  | { why: 'role'; role: string }
  | { why: 'patch'; role: string }
  | { why: 'followed'; by: Person }
  | { why: 'climbing'; tier: string }

export interface FeedItem {
  id: string
  kind: ItemKind
  at: number
  author: Person
  audience: Audience
  reactions: Reactions
  comments: Comment[]
  reason?: Reason | null
  [field: string]: unknown
}

export interface FeedPage {
  items: FeedItem[]
  next: string | null
}

export interface NotificationTarget {
  kind: 'clip' | 'game' | 'post' | 'comment'
  item: string | null
  title: string | null
  poster: string | null
  champion: number | null
  kda: [number, number, number] | null
}

export interface Notification {
  id: string
  kind: 'gg' | 'comment' | 'reply' | 'mention' | 'follow'
  at: number
  read: boolean
  actors: Person[]
  others: number
  text: string | null
  target: NotificationTarget | null
  /** A follow waiting for a yes (the person approves new followers). */
  request?: boolean
}

export interface PeopleRow extends Person {
  plays: number[]
  last: { state: 'game' | 'draft' | 'idle'; at: number }
  why?:
    | { kind: 'together'; n: number }
    | { kind: 'duo'; at: number }
    | { kind: 'against'; n: number }
    | null
}

export interface LeagueFriends {
  matched: number | null
  total: number
  onInvade: PeopleRow[]
}

export interface Privacy {
  reach: Reach
  audience: Audience
  clips: boolean
  bestGame: boolean
  promotions: boolean
  casual: boolean
  presence: boolean
  privateUntil: number | null
  approve: boolean
}

export const DEFAULT_PRIVACY: Privacy = {
  reach: 'friends',
  audience: 'friends',
  clips: true,
  bestGame: true,
  promotions: true,
  casual: false,
  presence: true,
  privateUntil: null,
  approve: false,
}

/** What one request may hold. */
export const COMMUNITY_LIMITS = {
  page: 20,
  text: 500,
  mentions: 10,
  /** A page's comments per thread in the feed, and the replies shown under each. */
  previewComments: 2,
  previewReplies: 2,
  /** A thread read whole. */
  thread: 200,
  notifications: 30,
  search: 5,
  leagueFriends: 1000,
  people: 200,
}
