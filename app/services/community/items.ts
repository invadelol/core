import db from '@adonisjs/lucid/services/db'
import { plainQuery } from '#services/community/sql'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { AccountError } from '#services/accounts/errors'
import type { SignedIn } from '#services/accounts/session_service'
import moderation from '#services/moderation/moderation'
import { keyEvent } from '#services/clips/events'
import { absolute, PUUID, UUID } from '#services/social/cards'
import communityPeople, { proPerson } from '#services/community/people'
import privacyService, {
  groupInsider,
  groupItemSeen,
  itemSeen,
  ITEM_JOINS,
} from '#services/community/privacy'
import communityGames from '#services/community/games'
import communityThreads, { cleanText, threadKey, type ThreadRef } from '#services/community/threads'
import notify from '#services/community/notify'
import groupPosts from '#services/community/group_posts'
import logger from '@adonisjs/core/services/logger'
import {
  AUDIENCES,
  COMMUNITY_LIMITS,
  FACET_OF,
  FEED_FILTERS,
  type Audience,
  type Facet,
  type FeedClip,
  type FeedFilter,
  type FeedGame,
  type FeedItem,
  type FeedPage,
  type Person,
  type Reason,
} from '#services/community/types'
import type { ClipEvent } from '../../../inertia/lib/clip_types.js'

/**
 * Feed items: posts people write (text, with a clip or a game attached), the items core makes
 * from what it already stores, and the lists the feed reads (Friends, one person's posts, what is
 * new). Fan-out on read: an item is written once, under its author; a list reads the newest range
 * of each author the viewer follows from one index and merges them. Every read goes through
 * `itemSeen` (privacy, audience, blocks, moderation), and a page is completed (people, games,
 * clips, GGs, comments) in a fixed number of queries, whatever its size.
 */

export const ITEM_ID = /^\d{1,18}$/
const DAY_MS = 86_400_000
const MATCH_ID = /^[A-Z0-9]{2,6}_\d{1,15}$/

/** A row of `ITEM_COLUMNS`. */
export type ItemRow = {
  id: string
  author_id: string | null
  /** The group whose feed it is in (only its insiders read it), or null: the general feed. */
  group_id: string | null
  pro_slug: string | null
  kind: FeedItem['kind']
  facet: Facet
  audience: Audience
  text: string
  clip_id: string | null
  match_id: string | null
  puuid: string | null
  champion_id: number | null
  queue_id: number | null
  data: Record<string, any>
  mentions: string[] | null
  created_at: Date
  at_us: string
  clip_title: string | null
  clip_duration: number | null
  clip_champion: number | null
  clip_events: ClipEvent[] | null
  clip_visibility: string | null
}

/**
 * A group's item as it is read: a post, with its clip and its game. It is stored as kind `game`,
 * facet `none`, for friends, without `clip_id` nor `match_id`: a site that knows no groups lists it
 * nowhere (two versions may share one database; see the migration `add_group_feed`).
 */
const GROUP_ITEM = `CASE WHEN i.group_id IS NULL THEN i.kind ELSE 'post' END AS kind,
  COALESCE(i.clip_id, i.group_clip_id) AS clip_id,
  CASE WHEN i.group_id IS NULL THEN i.match_id ELSE i.data->>'match' END AS match_id`

export const ITEM_COLUMNS = `i.id::text AS id, i.author_id, i.group_id, i.pro_slug, i.facet,
  ${GROUP_ITEM}, i.audience, i.text, i.puuid, i.champion_id, i.queue_id, i.data,
  i.mentions::text[] AS mentions, i.created_at,
  (extract(epoch FROM i.created_at) * 1000000)::bigint::text AS at_us,
  c.title AS clip_title, c.duration_ms AS clip_duration, c.champion_id AS clip_champion,
  c.events AS clip_events, c.visibility AS clip_visibility`

/* ── Cursors ───────────────────────────────────────────────────────────── */

/** A timestamp of microseconds since 1970, as Postgres reads it back exactly. */
export function isoMicros(us: string) {
  const big = BigInt(us)
  const ms = Number(big / 1000n)
  const rest = String(big % 1000n).padStart(3, '0')
  return new Date(ms).toISOString().replace('Z', `${rest}Z`)
}

export const encodeCursor = (row: Pick<ItemRow, 'at_us' | 'id'>) =>
  Buffer.from(`${row.at_us}.${row.id}`).toString('base64url')

export function decodeCursor(cursor: unknown): { at: string; id: string } | null {
  if (typeof cursor !== 'string' || !cursor || cursor.length > 64) return null
  const [us, id] = Buffer.from(cursor, 'base64url').toString().split('.')
  if (!/^\d{1,17}$/.test(us ?? '') || !ITEM_ID.test(id ?? '')) return null
  return { at: isoMicros(us), id }
}

/* ── Drawing ───────────────────────────────────────────────────────────── */

const MULTI: Record<string, string> = {
  '2': 'Double kill',
  '3': 'Triple kill',
  '4': 'Quadra kill',
  '5': 'Penta kill',
}

/** The clip's key moment, as the app draws it: what, on whom, when (game seconds). */
export function momentOf(events: ClipEvent[], champion: number): FeedClip['moment'] {
  const key = keyEvent(events, champion)
  if (!key) return null
  const label =
    key.kind === 'multikill'
      ? (MULTI[key.detail ?? ''] ?? 'Multikill')
      : key.kind === 'ace'
        ? 'Ace'
        : key.kind === 'first_blood'
          ? 'First blood'
          : key.kind === 'objective'
            ? (key.detail ?? 'Objective')
            : key.kind === 'kill'
              ? key.assisters.length
                ? 'Kill'
                : 'Solo kill'
              : key.kind === 'assist'
                ? 'Assist'
                : 'Death'
  const on = key.kind === 'death' ? key.killer : key.kind === 'objective' ? null : key.victim
  return { label, on: on ?? null, at: Math.round(key.t / 1000), ability: null }
}

export function clipOf(
  row: Pick<
    ItemRow,
    'clip_id' | 'clip_title' | 'clip_duration' | 'clip_champion' | 'clip_events' | 'clip_visibility'
  >
): FeedClip | null {
  if (!row.clip_id) return null
  const champion = Number(row.clip_champion ?? 0)
  return {
    id: row.clip_id,
    title: row.clip_title ?? '',
    poster: absolute(`/clips/${row.clip_id}.jpg`),
    preview: null,
    duration: Math.round(Number(row.clip_duration ?? 0) / 1000),
    champion,
    moment: momentOf(row.clip_events ?? [], champion),
    url: absolute(`/clip/${row.clip_id}`),
    video: absolute(`/clips/${row.clip_id}.mp4`),
    visibility: row.clip_visibility ?? undefined,
  }
}

/** Invade itself, the author of a patch's numbers. */
const INVADE: Person = {
  id: 'invade',
  handle: null,
  name: 'Invade',
  tag: '',
  icon: 29,
  avatar: absolute('/favicon.svg'),
  rank: null,
  main: null,
  puuid: null,
  pro: null,
}

/**
 * What a feed item's reactions and comments live on: its clip, else itself. An item of a group's
 * feed keeps its own (what the group says about a clip stays in the group).
 */
export const threadOf = (row: Pick<ItemRow, 'id' | 'clip_id' | 'group_id'>): ThreadRef =>
  row.clip_id && !row.group_id ? { kind: 'clip', id: row.clip_id } : { kind: 'item', id: row.id }

/** The facet a post gets: a clip, else a game, else words. */
function facetOf(clip: boolean, game: boolean): Facet {
  return clip ? 'clip' : game ? 'game' : 'post'
}

class CommunityItems {
  /**
   * Feed items as the viewer sees them, completed in a fixed number of queries: the people
   * (authors, mentions, faces, the players of a sitting), the GGs and comments, the pros.
   */
  async hydrate(
    rows: ItemRow[],
    viewerId: string | null,
    options: { comments?: boolean; reasons?: Map<string, Reason> } = {}
  ): Promise<FeedItem[]> {
    if (!rows.length) return []
    const threads = rows.map(threadOf)
    const owners = new Map(rows.map((r) => [threadKey(threadOf(r)), r.author_id]))
    const [reactions, comments] = await Promise.all([
      communityThreads.reactions(threads, viewerId),
      options.comments === false
        ? Promise.resolve(new Map())
        : communityThreads.load(threads, viewerId, {
            top: COMMUNITY_LIMITS.previewComments,
            replies: COMMUNITY_LIMITS.previewReplies,
            owners,
          }),
    ])
    const ids = new Set<string>()
    for (const row of rows) {
      if (row.author_id) ids.add(row.author_id)
      for (const m of row.mentions ?? []) ids.add(m)
      for (const w of (row.data?.with as string[] | undefined) ?? []) ids.add(w)
      for (const f of reactions.get(threadKey(threadOf(row)))?.faces ?? []) ids.add(f)
    }
    const slugs = [...new Set(rows.map((r) => r.pro_slug).filter((s): s is string => !!s))]
    const [people, pros] = await Promise.all([
      communityPeople.byIds(ids, viewerId),
      this.pros(slugs),
    ])
    const out: FeedItem[] = []
    for (const row of rows) {
      const author = row.author_id
        ? people.get(row.author_id)
        : row.pro_slug
          ? pros.get(row.pro_slug)
          : INVADE
      // Suspended, or blocked either way: the item is not shown.
      if (!author) continue
      const key = threadKey(threadOf(row))
      const r = reactions.get(key)
      const base = {
        id: row.id,
        kind: row.kind,
        at: new Date(row.created_at).getTime(),
        author,
        audience: row.audience,
        reactions: {
          gg: r?.gg ?? 0,
          mine: r?.mine ?? false,
          faces: (r?.faces ?? []).map((f) => people.get(f)).filter((p): p is Person => !!p),
          comments: r?.comments ?? 0,
        },
        comments: comments.get(key) ?? [],
        reason: options.reasons?.get(row.id) ?? null,
      }
      out.push({ ...base, ...this.fields(row, people) })
    }
    return out
  }

  /** The kind's own fields. */
  private fields(row: ItemRow, people: Map<string, Person>): Record<string, unknown> {
    const d = row.data ?? {}
    switch (row.kind) {
      case 'post':
      case 'game':
        return {
          kind: 'post',
          text: row.text,
          mentions: (row.mentions ?? []).map((m) => people.get(m)).filter((p) => !!p),
          clip: clipOf(row),
          game: (d.game as FeedGame | undefined) ?? null,
        }
      case 'sitting':
        return {
          with: ((d.with as string[] | undefined) ?? [])
            .map((w) => people.get(w))
            .filter((p) => !!p),
          games: d.games ?? [],
          from: d.from ?? 0,
          to: d.to ?? 0,
          won: d.won ?? 0,
          lp: d.lp ?? null,
          best: d.best ?? null,
        }
      case 'rank':
        return { rank: d.rank, from: d.from, peak: Boolean(d.peak), game: d.game ?? null }
      case 'pro':
        return { game: d.game }
      case 'patch':
        return { move: d.move }
      case 'line':
        return { line: d.line, count: d.count ?? 0, champions: d.champions ?? [] }
      default:
        return {}
    }
  }

  private async pros(slugs: string[]) {
    const out = new Map<string, Person>()
    if (!slugs.length) return out
    const result = await db.rawQuery(
      `SELECT pp.slug, pp.name, pp.role, (
         SELECT t.name FROM pro_team_member tm JOIN pro_team t ON t.id = tm.team_id
         WHERE tm.player_id = pp.id AND tm.current
         ORDER BY tm.joined_at DESC NULLS LAST LIMIT 1) AS team
       FROM pro_player pp WHERE pp.slug = ANY(:slugs::text[])`,
      { slugs }
    )
    for (const row of result.rows) out.set(row.slug, proPerson(row))
    return out
  }

  /* ── Reading ─────────────────────────────────────────────────────────── */

  /** Items by id that the viewer may see, newest first. */
  async rowsByIds(ids: string[], viewerId: string | null): Promise<ItemRow[]> {
    const list = ids.filter((id) => ITEM_ID.test(id)).slice(0, 100)
    if (!list.length) return []
    const visible = await moderation.visibility()
    const result = await plainQuery(
      `SELECT ${ITEM_COLUMNS} FROM invade_feed_item i ${ITEM_JOINS}
       WHERE i.id = ANY(:ids::bigint[])
         AND (${itemSeen(visible)} OR ${groupItemSeen(visible)})
       ORDER BY i.created_at DESC, i.id DESC`,
      { ids: list, viewer: viewerId }
    )
    return result.rows as ItemRow[]
  }

  async one(id: string, viewerId: string | null): Promise<FeedItem | null> {
    const [row] = await this.rowsByIds([id], viewerId)
    if (!row) return null
    const [item] = await this.hydrate([row], viewerId)
    return item ?? null
  }

  /**
   * The Friends tab: the newest items of the people the viewer follows (friends see more), their
   * own, and the pros they follow. One range per author on `(author_id, created_at)`, merged.
   * `since`: only what came after (the "Show N new" bar).
   *
   * The ranges are read in widening windows back from the cursor (three days, a month, then all):
   * when a window already holds a full page, nothing older can belong on it, so someone who
   * follows two thousand people reads a few hundred rows instead of twenty per person.
   */
  async friends(
    viewerId: string,
    q: { filter: FeedFilter; cursor?: unknown; since?: number | null; limit?: number }
  ): Promise<FeedPage> {
    const limit = q.limit ?? COMMUNITY_LIMITS.page
    const after = decodeCursor(q.cursor)
    const top = after ? Date.parse(after.at) : Date.now()
    const windows = q.since ? [null] : [3 * DAY_MS, 30 * DAY_MS, null]
    let rows: ItemRow[] = []
    for (const span of windows) {
      rows = await this.friendRows(viewerId, {
        ...q,
        limit,
        after,
        floor: span === null ? null : new Date(top - span),
      })
      if (rows.length > limit) break
    }
    return this.page(rows, viewerId, limit)
  }

  private async friendRows(
    viewerId: string,
    q: {
      filter: FeedFilter
      since?: number | null
      limit: number
      after: { at: string; id: string } | null
      floor: Date | null
    }
  ): Promise<ItemRow[]> {
    const facet = FACET_OF[q.filter]
    const visible = await moderation.visibility()
    const range = [
      facet ? 'AND i.facet = :facet' : "AND i.facet <> 'none'",
      q.after ? 'AND (i.created_at, i.id) < (:at::timestamptz, :id::bigint)' : '',
      q.since ? 'AND i.created_at > :since::timestamptz' : '',
      q.floor ? 'AND i.created_at > :floor::timestamptz' : '',
    ].join(' ')
    const result = await plainQuery(
      `WITH authors AS (
         SELECT :viewer::uuid AS id
         UNION
         SELECT f.target_id::uuid FROM invade_follow f
         WHERE f.follower_id = :viewer::uuid AND f.target_kind = 'user'
       ),
       pros AS (
         SELECT f.target_id AS slug FROM invade_follow f
         WHERE f.follower_id = :viewer::uuid AND f.target_kind = 'pro'
       ),
       picked AS (
         SELECT x.id, x.created_at FROM authors a
         CROSS JOIN LATERAL (
           SELECT i.id, i.created_at FROM invade_feed_item i ${ITEM_JOINS}
           WHERE i.author_id = a.id ${range} AND ${itemSeen(visible)}
           ORDER BY i.created_at DESC, i.id DESC LIMIT :take) x
         UNION ALL
         SELECT x.id, x.created_at FROM pros p
         CROSS JOIN LATERAL (
           SELECT i.id, i.created_at FROM invade_feed_item i ${ITEM_JOINS}
           WHERE i.pro_slug = p.slug ${range} AND ${itemSeen(visible)}
           ORDER BY i.created_at DESC, i.id DESC LIMIT :take) x
       ),
       page AS (
         SELECT id FROM picked ORDER BY created_at DESC, id DESC LIMIT :take
       )
       SELECT ${ITEM_COLUMNS} FROM page JOIN invade_feed_item i ON i.id = page.id ${ITEM_JOINS}
       ORDER BY i.created_at DESC, i.id DESC`,
      {
        viewer: viewerId,
        facet,
        at: q.after?.at ?? null,
        id: q.after?.id ?? null,
        since: q.since ? new Date(q.since) : null,
        floor: q.floor,
        take: q.limit + 1,
      }
    )
    return result.rows as ItemRow[]
  }

  /** One person's items (their profile's Posts), or a pro's, as the viewer may see them. */
  async ofPerson(personId: string, viewerId: string | null, cursor?: unknown): Promise<FeedPage> {
    const limit = COMMUNITY_LIMITS.page
    const after = decodeCursor(cursor)
    const pro = personId.startsWith('pro:') ? personId.slice(4) : null
    // A League account (its API PUUID) names its owner, when they show it on their profile.
    if (!pro && PUUID.test(personId) && !UUID.test(personId)) {
      const owner = await db
        .from('invade_owned_account')
        .where({ puuid: personId, shown: true })
        .whereNull('removed_at')
        .select('user_id')
        .first()
      if (!owner) return { items: [], next: null }
      personId = String(owner.user_id)
    }
    if (!pro && !UUID.test(personId)) throw AccountError.notFound('This person is not on Invade.')
    const visible = await moderation.visibility()
    const result = await plainQuery(
      `SELECT ${ITEM_COLUMNS} FROM invade_feed_item i ${ITEM_JOINS}
       WHERE ${pro ? 'i.pro_slug = :who' : 'i.author_id = :who::uuid'} AND i.facet <> 'none'
         ${after ? 'AND (i.created_at, i.id) < (:at::timestamptz, :id::bigint)' : ''}
         AND ${itemSeen(visible)}
       ORDER BY i.created_at DESC, i.id DESC LIMIT :take`,
      {
        who: pro ?? personId,
        viewer: viewerId,
        at: after?.at ?? null,
        id: after?.id ?? null,
        take: limit + 1,
      }
    )
    return this.page(result.rows as ItemRow[], viewerId, limit)
  }

  /**
   * A group's feed (docs/desktop-sync.md §15.8), newest first: what its insiders posted there.
   * Read by its insiders only; anyone else is told it does not exist.
   */
  async ofGroup(groupId: unknown, viewerId: string, cursor?: unknown): Promise<FeedPage> {
    await this.insider(groupId, viewerId)
    const limit = COMMUNITY_LIMITS.page
    const after = decodeCursor(cursor)
    const visible = await moderation.visibility()
    const result = await plainQuery(
      `SELECT ${ITEM_COLUMNS} FROM invade_feed_item i ${ITEM_JOINS}
       WHERE i.group_id = :group::uuid
         ${after ? 'AND (i.created_at, i.id) < (:at::timestamptz, :id::bigint)' : ''}
         AND ${groupItemSeen(visible)}
       ORDER BY i.created_at DESC, i.id DESC LIMIT :take`,
      {
        group: groupId,
        viewer: viewerId,
        at: after?.at ?? null,
        id: after?.id ?? null,
        take: limit + 1,
      }
    )
    return this.page(result.rows as ItemRow[], viewerId, limit)
  }

  /** The group, when the person is one of its insiders (its owner, or owns one of its accounts). */
  async insider(groupId: unknown, userId: string): Promise<{ id: string; owner_id: string }> {
    const group =
      typeof groupId === 'string' && UUID.test(groupId)
        ? await plainQuery(
            `SELECT g.id, g.owner_id, g.name FROM invade_group g
             WHERE g.id = :group::uuid AND ${groupInsider('g.id')}`,
            { group: groupId, viewer: userId }
          ).then((r) => r.rows[0])
        : null
    if (!group) throw AccountError.notFound('This group is gone.')
    return group
  }

  private async page(rows: ItemRow[], viewerId: string | null, limit: number): Promise<FeedPage> {
    const more = rows.length > limit
    const shown = more ? rows.slice(0, limit) : rows
    return {
      items: await this.hydrate(shown, viewerId),
      next: more ? encodeCursor(shown[shown.length - 1]) : null,
    }
  }

  /* ── Writing ─────────────────────────────────────────────────────────── */

  /** The people a post or a comment may mention: related to the writer, not blocked. */
  async mentionable(userId: string, ids: unknown): Promise<string[]> {
    if (!Array.isArray(ids) || !ids.length) return []
    const list = [
      ...new Set(ids.filter((id): id is string => typeof id === 'string' && UUID.test(id))),
    ]
      .filter((id) => id !== userId)
      .slice(0, COMMUNITY_LIMITS.mentions)
    if (!list.length) return []
    const result = await db.rawQuery(
      `SELECT u.id FROM invade_user u
       WHERE u.id = ANY(:ids::uuid[])
         AND (EXISTS (SELECT 1 FROM invade_follow a WHERE a.follower_id = :me
                AND a.target_kind = 'user' AND a.target_id = u.id::text)
           OR EXISTS (SELECT 1 FROM invade_follow b WHERE b.follower_id = u.id
                AND b.target_kind = 'user' AND b.target_id = :me::text))
         AND NOT EXISTS (SELECT 1 FROM invade_block bl
           WHERE (bl.user_id = :me AND bl.blocked_id = u.id)
              OR (bl.user_id = u.id AND bl.blocked_id = :me))`,
      { ids: list, me: userId }
    )
    return result.rows.map((r: { id: string }) => r.id)
  }

  /**
   * A post: words, and a clip of the person's or one of their games attached. A clip already in
   * the feed (shared to Everyone or Friends) gets the words instead of a second item.
   */
  async post(
    user: SignedIn,
    draft: {
      text?: unknown
      audience?: unknown
      mentions?: unknown
      clipId?: unknown
      game?: unknown
      /** A group's id: the post goes in that group's feed only (its insiders). */
      group?: unknown
    }
  ): Promise<FeedItem> {
    const text = draft.text === undefined || draft.text === '' ? '' : cleanText(draft.text)
    if (text === null) {
      throw AccountError.invalid(`Write up to ${COMMUNITY_LIMITS.text} characters.`)
    }
    const settings = await privacyService.of(user.id)
    const audience =
      draft.audience === undefined || draft.audience === null
        ? settings.audience
        : AUDIENCES.includes(draft.audience as Audience)
          ? (draft.audience as Audience)
          : null
    if (!audience) throw AccountError.invalid('Choose who sees it.')
    const group =
      draft.group === undefined || draft.group === null
        ? null
        : await this.insider(draft.group, user.id)

    let clip: { id: string; match_id: string; puuid: string; champion_id: number } | null = null
    if (draft.clipId !== undefined && draft.clipId !== null) {
      const row =
        typeof draft.clipId === 'string' && /^[A-Za-z0-9]{10}$/.test(draft.clipId)
          ? await db
              .from('invade_clip')
              .where({ id: draft.clipId, user_id: user.id, status: 'ready' })
              .whereNot('visibility', 'private')
              .first()
          : null
      if (!row) throw AccountError.notFound('This clip is not online.')
      clip = row
    }

    let game: (FeedGame & { puuid: string }) | null = null
    if (!clip && draft.game !== undefined && draft.game !== null) {
      game = await this.ownGame(user.id, draft.game)
    }
    if (!text && !clip && !game)
      throw AccountError.invalid('Write something, or attach a clip or a game.')
    // A group's post tells no one outside it: no mentions there.
    const mentions = group ? [] : await this.mentionable(user.id, draft.mentions)

    const matchId = clip?.match_id ?? game?.game.matchId ?? null
    const fields = {
      author_id: user.id,
      // In a group: stored as `GROUP_ITEM` reads it back.
      group_id: group?.id ?? null,
      kind: group ? 'game' : 'post',
      facet: group ? 'none' : facetOf(Boolean(clip), Boolean(game)),
      audience: group ? 'friends' : audience,
      text,
      clip_id: group ? null : (clip?.id ?? null),
      group_clip_id: group ? (clip?.id ?? null) : null,
      match_id: group ? null : matchId,
      puuid: clip?.puuid ?? game?.puuid ?? null,
      champion_id: clip?.champion_id ?? game?.game.championId ?? null,
      queue_id: game?.game.queueId ?? null,
      data: JSON.stringify({
        ...(game ? { game: { player: game.player, game: game.game, lp: game.lp } } : {}),
        ...(group && matchId ? { match: matchId } : {}),
      }),
      mentions: `{${mentions.join(',')}}`,
    }
    const id = await db.transaction(async (trx) => {
      if (clip) {
        const existing = await trx
          .from('invade_feed_item')
          .where(group ? { group_clip_id: clip.id, group_id: group.id } : { clip_id: clip.id })
          .forUpdate()
          .first()
        if (existing) {
          await trx
            .from('invade_feed_item')
            .where('id', existing.id)
            .update({ ...fields, created_at: new Date() })
          return String(existing.id)
        }
      }
      const [row] = await trx.table('invade_feed_item').insert(fields).returning('id')
      return String(row.id ?? row)
    })
    await notify.send(
      mentions.map((to) => ({ to, actor: user.id, kind: 'mention' as const, itemId: id }))
    )
    const item = await this.one(id, user.id)
    if (!item) throw AccountError.notFound('This post is gone.')
    if (group) this.toChannel(group.id, item)
    return item
  }

  /** A group's post goes to its Discord channel too, without holding the answer up. */
  private toChannel(groupId: string, item: FeedItem) {
    const post = item as FeedItem & {
      text?: string
      clip?: FeedClip | null
      game?: FeedGame | null
    }
    const g = post.game?.game
    groupPosts
      .shared(groupId, {
        author: item.author.tag ? `${item.author.name}#${item.author.tag}` : item.author.name,
        text: post.text ?? '',
        clip: post.clip?.url
          ? { title: post.clip.title, url: post.clip.url, poster: post.clip.poster }
          : null,
        game: g
          ? {
              championId: g.championId,
              win: g.win,
              kills: g.kills,
              deaths: g.deaths,
              assists: g.assists,
            }
          : null,
      })
      .catch((error) => logger.warn({ err: error, groupId }, 'group post to Discord failed'))
  }

  /**
   * One of the person's own stored games, as its match row: `{ matchId, puuid? }`. Without
   * `puuid`, the League account of theirs that played it.
   */
  async ownGame(userId: string, input: unknown): Promise<FeedGame & { puuid: string }> {
    const ref = input as { matchId?: unknown; puuid?: unknown }
    if (
      !ref ||
      typeof ref.matchId !== 'string' ||
      !MATCH_ID.test(ref.matchId) ||
      (ref.puuid !== undefined && ref.puuid !== null && typeof ref.puuid !== 'string')
    ) {
      throw AccountError.invalid('Choose one of your games.')
    }
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', userId)
      .whereNull('removed_at')
      .select('puuid')
    const mine = owned.map((o) => String(o.puuid))
    let puuid = typeof ref.puuid === 'string' ? ref.puuid : null
    if (puuid && !mine.includes(puuid)) throw AccountError.invalid('Choose one of your games.')
    if (!puuid) {
      const [seat] = await communityGames.seats(ref.matchId, mine)
      puuid = seat?.puuid ?? null
    }
    if (!puuid) throw AccountError.invalid('Choose one of your games.')
    const games = await communityGames.feedGames([{ matchId: ref.matchId, puuid, player: userId }])
    const game = games.get(`${ref.matchId}:${puuid}`)
    if (!game) throw AccountError.notFound('This game is not on invade.lol yet.')
    return { ...game, puuid }
  }

  /**
   * Deletes the person's own item, or one in the feed of a group they own, with its comments,
   * GGs and what people were told.
   */
  async remove(user: SignedIn, id: unknown) {
    const row =
      typeof id === 'string' && ITEM_ID.test(id)
        ? await db
            .from('invade_feed_item as i')
            .leftJoin('invade_group as g', 'g.id', 'i.group_id')
            .where('i.id', id)
            .where((q) => q.where('i.author_id', user.id).orWhere('g.owner_id', user.id))
            .select('i.id')
            .first()
        : null
    if (!row) throw AccountError.notFound('This post is gone.')
    await db.transaction(async (trx) => {
      await this.forgetReactions(trx, [String(row.id)])
      await trx.from('invade_feed_item').where('id', row.id).delete()
    })
  }

  /** The GGs on items and on their comments (they have no foreign key to go with). */
  async forgetReactions(trx: QueryClientContract, ids: string[]) {
    if (!ids.length) return
    await trx.rawQuery(
      `DELETE FROM invade_gg WHERE target_kind = 'comment' AND target_id IN (
         SELECT id::text FROM invade_clip_comment WHERE item_id = ANY(:ids::bigint[]))`,
      { ids }
    )
    await trx.rawQuery(
      `DELETE FROM invade_gg WHERE target_kind = 'item' AND target_id = ANY(:ids::text[])`,
      { ids }
    )
  }

  /** A person's account goes: the GGs on their items and comments go with it. */
  async forgetAccount(trx: QueryClientContract, userId: string) {
    const rows = await trx.from('invade_feed_item').where('author_id', userId).select('id')
    await this.forgetReactions(
      trx,
      rows.map((r) => String(r.id))
    )
    await trx.rawQuery(
      `DELETE FROM invade_gg WHERE target_kind = 'comment' AND target_id IN (
         SELECT id::text FROM invade_clip_comment WHERE user_id = :u)`,
      { u: userId }
    )
  }

  /**
   * A clip went online or changed audience: shared to Everyone or Friends, it is in the feed
   * (one item per clip, created once, its audience kept in step); anything else takes it out.
   */
  async syncClip(clipId: string) {
    const clip = await db.from('invade_clip').where('id', clipId).first()
    if (!clip) return
    const shared =
      clip.status === 'ready' && (clip.visibility === 'everyone' || clip.visibility === 'friends')
    const existing = await db.from('invade_feed_item').where('clip_id', clipId).first()
    if (!shared) {
      if (existing && !existing.text) {
        await db.transaction(async (trx) => {
          await this.forgetReactions(trx, [String(existing.id)])
          await trx.from('invade_feed_item').where('id', existing.id).delete()
        })
      }
      return
    }
    const audience: Audience = clip.visibility === 'friends' ? 'friends' : 'everyone'
    if (existing) {
      if (existing.audience !== audience) {
        await db.from('invade_feed_item').where('id', existing.id).update({ audience })
      }
      return
    }
    await db.rawQuery(
      `INSERT INTO invade_feed_item
         (author_id, kind, facet, audience, clip_id, match_id, puuid, champion_id, created_at)
       VALUES (:author, 'post', 'clip', :audience, :clip, :match, :puuid, :champion, :at)
       ON CONFLICT (clip_id) WHERE clip_id IS NOT NULL DO NOTHING`,
      {
        author: clip.user_id,
        audience,
        clip: clip.id,
        match: clip.match_id,
        puuid: clip.puuid,
        champion: clip.champion_id,
        at: clip.ready_at ?? new Date(),
      }
    )
  }

  /** Whether the viewer may read and write in an item's thread (they see it). */
  async seen(id: string, viewerId: string): Promise<ItemRow | null> {
    const [row] = await this.rowsByIds([id], viewerId)
    return row ?? null
  }

  /** The filter as given, or `all`. */
  filterOf(value: unknown): FeedFilter {
    return FEED_FILTERS.includes(value as FeedFilter) ? (value as FeedFilter) : 'all'
  }
}

export default new CommunityItems()
