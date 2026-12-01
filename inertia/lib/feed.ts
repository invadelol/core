/**
 * The feed on the site (`/feed`): the shapes core's community services answer
 * (app/services/community/types.ts, the same as the desktop app's), as the page reads them, and the
 * words it writes about them.
 */
import type { MatchSummary } from '@invadelol/ui/logic'

export type FeedTab = 'friends' | 'recommended'
export type FeedFilter = 'all' | 'games' | 'clips' | 'ranks' | 'posts'

export interface FeedRank {
  tier: string
  division: string | null
  lp: number | null
}

export interface FeedPerson {
  id: string
  handle: string | null
  name: string
  tag: string
  icon: number
  avatar: string | null
  rank: FeedRank | null
  you?: boolean
}

/** One game line: a game's summary, with its LP change when known. */
export type FeedGameLine = MatchSummary & { lp?: number | null }

export interface FeedItemView {
  id: string
  kind: 'post' | 'game' | 'sitting' | 'rank' | 'pro' | 'patch' | 'line' | 'thread'
  at: number
  author: FeedPerson
  audience: 'everyone' | 'friends'
  reactions: { gg: number; mine: boolean; faces: FeedPerson[]; comments: number }
  text?: string
  clip?: {
    id: string
    title: string
    poster: string
    video?: string
    champion: number
    moment?: { label: string } | null
  } | null
  game?: { player: string; game: MatchSummary; lp: number | null } | null
  with?: FeedPerson[]
  games?: FeedGameLine[]
  won?: number
  lp?: number | null
  rank?: FeedRank
  from?: FeedRank | null
  peak?: boolean
  move?: { champion: number; role: string; patch?: string; from: number; to: number } | null
  line?: string
}

export interface FeedPageData {
  items: FeedItemView[]
  next: string | null
}

export interface FeedRail {
  playing: { person: FeedPerson; champion: number | null; queueId: number | null; since: number }[]
  week: { person: FeedPerson; rank: FeedRank | null; lp: number }[]
  champions: { champion: number; games: number; who: FeedPerson[] }[]
  suggested: FeedPerson[]
}

export const QUEUES: Record<number, string> = {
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
}

const TIERS: Record<string, string> = {
  IRON: 'Iron',
  BRONZE: 'Bronze',
  SILVER: 'Silver',
  GOLD: 'Gold',
  PLATINUM: 'Platinum',
  EMERALD: 'Emerald',
  DIAMOND: 'Diamond',
  MASTER: 'Master',
  GRANDMASTER: 'Grandmaster',
  CHALLENGER: 'Challenger',
}

/** "Diamond IV", "Master 120 LP". */
export function rankWords(rank: FeedRank | null | undefined) {
  if (!rank) return ''
  const tier = TIERS[rank.tier?.toUpperCase()] ?? rank.tier
  if (rank.division) return `${tier} ${rank.division}`
  return rank.lp !== null && rank.lp !== undefined ? `${tier} ${rank.lp} LP` : tier
}

/** "22 min", "3 h", "Yesterday", "2 Dec". */
export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)} min`
  if (s < 86_400) return `${Math.floor(s / 3600)} h`
  if (s < 2 * 86_400) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
