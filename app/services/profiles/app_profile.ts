import type { Person } from '#services/community/types'
import type { PinnedTierList } from '../../../inertia/lib/player_tiers.js'
import { posterUrl, skinPath, splashUrl } from '../../../inertia/lib/skins.js'
import { filled, overviewClips } from '../../../inertia/lib/profile_view.js'
import { DEFAULT_SHOWCASES } from '../../../inertia/lib/invade_profile.js'
import type { ClipCard, ProfileBuild } from '../../../inertia/lib/profile_types.js'
import type {
  OverviewData,
  ProfileGame,
  ProfileHead,
  SeasonLine,
  ShowcaseKey,
  SignatureChampion,
} from '../../../inertia/lib/invade_profile.js'

/**
 * An Invade profile as the desktop app draws it (docs/desktop-sync.md §15.5): the head, and what
 * the owner puts forward as `blocks`, in their order, each with what it needs. Built from the page
 * a visitor gets, so the app never receives more than the website shows: no hidden League
 * account, no private clip. Addresses are absolute.
 */

interface AppClip {
  id: string
  title: string
  url: string
  poster: string | null
  championId: number
  durationMs: number
  moment: string | null
  views: number
  gg: number
  comments: number
  at: number
}

export type AppProfileBlock =
  /** The app draws the games itself: it reads them already for the League profile it has open. */
  | { kind: 'games' }
  | { kind: 'pinned' | 'clips'; clips: AppClip[] }
  | {
      kind: 'favorites'
      skins: { id: number; name: string; championId: number; poster: string; url: string }[]
    }
  | { kind: 'tierList'; list: PinnedTierList }
  | { kind: 'signature'; champions: SignatureChampion[] }
  | { kind: 'champion'; champion: SignatureChampion & { note: string; splash: string } }
  | { kind: 'match'; game: ProfileGame }
  | {
      kind: 'builds'
      builds: { id: string; name: string; championId: number; url: string; items: number[] }[]
    }
  | { kind: 'friends'; people: Person[] }
  | { kind: 'season'; season: SeasonLine }

export interface AppProfile {
  id: string
  name: string
  handle: string
  url: string
  avatar: string | null
  backdrop: string | null
  bio: string
  links: { kind: string; handle: string; url: string }[]
  accent: string
  frame: boolean
  followers: number
  following: number
  accounts: {
    puuid: string
    gameName: string
    tagLine: string
    platform: string
    profileIconId: number | null
    main: boolean
    rank: { tier: string; division: string | null; lp: number } | null
  }[]
  /** The owner changed what the profile puts forward or its order, or pinned a tier list. */
  customised: boolean
  blocks: AppProfileBlock[]
}

/** An order as it was before tier lists: one saved then is not a change of the owner's. */
const orderOf = (keys: ShowcaseKey[]) => keys.filter((key) => key !== 'tierList').join()
const DEFAULT_ORDER = orderOf(DEFAULT_SHOWCASES.filter((s) => s.on).map((s) => s.key))

const routeOf = ({ items }: ProfileBuild) =>
  [...items.core, ...(items.boots ? [items.boots] : []), ...items.later].slice(0, 6)

export function appProfile(
  { head, overview }: { head: ProfileHead; overview: OverviewData | null },
  friends: Person[],
  absolute: (path: string) => string
): AppProfile {
  // A picture may already be a full address (a pro's photo).
  const full = (path: string) => (/^https?:/.test(path) ? path : absolute(path))
  const clip = (c: ClipCard): AppClip => ({
    id: c.id,
    title: c.title,
    url: full(c.url),
    poster: c.poster && full(c.poster),
    championId: c.championId,
    durationMs: c.durationMs,
    moment: c.moment,
    views: c.views,
    gg: c.gg,
    comments: c.comments,
    at: Date.parse(c.postedAt),
  })
  // A verified pro's Overview is their solo queue: they put nothing forward yet.
  const put = head.pro ? null : overview
  const order = put?.showcases ?? []

  function block(key: ShowcaseKey, o: OverviewData): AppProfileBlock | null {
    if (key === 'games') return head.plates.length ? { kind: key } : null
    if (!filled(key, o, order)) return null
    switch (key) {
      case 'pinned':
      case 'clips':
        return { kind: key, clips: overviewClips(o, order)[key].map(clip) }
      case 'favorites':
        return {
          kind: key,
          skins: o.favorites.map((s) => ({
            id: s.id,
            name: s.name,
            championId: s.championId,
            poster: full(posterUrl(s)),
            url: full(skinPath(s.id)),
          })),
        }
      case 'tierList':
        return { kind: key, list: o.tierList! }
      case 'signature':
        return { kind: key, champions: o.signature }
      case 'champion': {
        const champion = o.champion!
        return {
          kind: key,
          champion: {
            ...champion,
            splash: full(splashUrl({ championId: champion.championId, num: 0 })),
          },
        }
      }
      case 'match':
        return { kind: key, game: o.match! }
      case 'builds':
        return {
          kind: key,
          builds: o.builds.map((b) => ({
            id: b.id,
            name: b.name,
            championId: b.championId,
            url: full(b.url),
            items: routeOf(b),
          })),
        }
      case 'friends':
        return friends.length ? { kind: key, people: friends } : null
      case 'season':
        return { kind: key, season: o.season! }
    }
  }

  return {
    id: head.id,
    name: head.name,
    handle: head.handle,
    url: full(`/u/${head.handle}`),
    avatar: head.avatarUrl && full(head.avatarUrl),
    backdrop: head.backdrop && full(head.backdrop.url),
    bio: head.bio,
    links: head.links,
    accent: head.accent,
    frame: head.frame,
    followers: head.followers,
    following: head.following,
    accounts: head.plates.map((p) => ({
      puuid: p.puuid,
      gameName: p.gameName,
      tagLine: p.tagLine,
      platform: p.platform,
      profileIconId: p.profileIconId,
      main: p.main,
      rank: p.rank && { tier: p.rank.tier, division: p.rank.division, lp: p.rank.lp },
    })),
    customised: put !== null && (orderOf(order) !== DEFAULT_ORDER || put.tierList !== null),
    blocks: put ? order.flatMap((key) => block(key, put) ?? []) : [],
  }
}
