import { plainQuery } from '#services/community/sql'
import moderation from '#services/moderation/moderation'
import communityPeople, { notBlocked } from '#services/community/people'
import { COMMUNITY_LIMITS, type Comment, type Person } from '#services/community/types'

/**
 * Comments as the feed reads them, for several threads at once: a thread is a clip's (its
 * comments live with the clip, on its page too) or a feed item's. One query reads the newest
 * conversations of every thread, one their replies, one the people: never one per comment.
 */

export type ThreadRef = { kind: 'clip'; id: string } | { kind: 'item'; id: string }

export const threadKey = (t: ThreadRef) => `${t.kind}:${t.id}`

type Row = {
  id: string
  thread: string
  user_id: string
  parent_id: string | null
  body: string
  champion_id: number | null
  at_ms: number | null
  created_at: Date
  mentions: string[] | null
  gg: number
  mine: boolean
  replies: number
}

/** The comment's text, as the threads keep it: trimmed, at most two blank lines in a row. */
export function cleanText(value: unknown, max = COMMUNITY_LIMITS.text) {
  if (typeof value !== 'string') return null
  const text = value
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text.length >= 1 && text.length <= max ? text : null
}

const COLUMNS = `cc.id::text, cc.user_id, cc.parent_id::text, cc.body, cc.champion_id,
  cc.at_ms, cc.created_at, cc.mentions::text[] AS mentions,
  (SELECT count(*) FROM invade_gg g
    WHERE g.target_kind = 'comment' AND g.target_id = cc.id::text)::int AS gg,
  EXISTS (SELECT 1 FROM invade_gg g WHERE g.target_kind = 'comment'
    AND g.target_id = cc.id::text AND g.user_id = :viewer::uuid) AS mine`

class CommunityThreads {
  /**
   * The threads' conversations, newest `top` first (shown oldest first), each with its newest
   * `replies` replies and how many more it has. Moderation and blocks hide a comment with its
   * replies. `owners`: who wrote what each thread is about (their comments say so).
   */
  async load(
    threads: ThreadRef[],
    viewerId: string | null,
    options: { top: number; replies: number; owners: Map<string, string | null> }
  ): Promise<Map<string, Comment[]>> {
    const out = new Map<string, Comment[]>()
    const clips = threads.filter((t) => t.kind === 'clip').map((t) => t.id)
    const items = threads.filter((t) => t.kind === 'item').map((t) => t.id)
    if (!clips.length && !items.length) return out
    const visible = await moderation.visibility()
    const shown = `cc.parent_id IS NULL AND ${visible.thread('cc')} AND ${notBlocked('cc.user_id')}`
    const tops = await plainQuery(
      `SELECT x.* FROM (
         SELECT 'clip:' || t.id AS thread, cc.* FROM unnest(:clips::text[]) t(id)
         CROSS JOIN LATERAL (
           SELECT ${COLUMNS},
             (SELECT count(*) FROM invade_clip_comment r WHERE r.parent_id = cc.id)::int AS replies
           FROM invade_clip_comment cc WHERE cc.clip_id = t.id AND ${shown}
           ORDER BY cc.created_at DESC LIMIT :top) cc
         UNION ALL
         SELECT 'item:' || t.id, cc.* FROM unnest(:items::bigint[]) t(id)
         CROSS JOIN LATERAL (
           SELECT ${COLUMNS},
             (SELECT count(*) FROM invade_clip_comment r WHERE r.parent_id = cc.id)::int AS replies
           FROM invade_clip_comment cc WHERE cc.item_id = t.id AND ${shown}
           ORDER BY cc.created_at DESC LIMIT :top) cc
       ) x`,
      { clips, items, viewer: viewerId, top: options.top }
    )
    const topRows = tops.rows as Row[]
    const replyRows: Row[] = []
    if (topRows.length && options.replies > 0) {
      const replies = await plainQuery(
        `SELECT * FROM (
           SELECT ${COLUMNS}, '' AS thread, 0 AS replies,
             row_number() OVER (PARTITION BY cc.parent_id ORDER BY cc.created_at DESC) AS n
           FROM invade_clip_comment cc
           WHERE cc.parent_id = ANY(:parents::uuid[]) AND ${visible.thread('cc')}
             AND ${notBlocked('cc.user_id')}
         ) r WHERE r.n <= :replies`,
        { parents: topRows.map((r) => r.id), viewer: viewerId, replies: options.replies }
      )
      replyRows.push(...(replies.rows as Row[]))
    }
    const ids = new Set<string>()
    for (const row of [...topRows, ...replyRows]) {
      ids.add(row.user_id)
      for (const m of row.mentions ?? []) ids.add(m)
    }
    const people = await communityPeople.byIds(ids, viewerId)
    const view = (row: Row, owner: string | null): Comment | null => {
      const author = people.get(row.user_id)
      if (!author) return null
      return {
        id: row.id,
        author,
        text: row.body,
        at: new Date(row.created_at).getTime(),
        gg: Number(row.gg),
        mine: Boolean(row.mine),
        champion: row.champion_id,
        atMs: row.at_ms,
        owner: owner !== null && row.user_id === owner,
        mentions: (row.mentions ?? []).map((m) => people.get(m)).filter((p): p is Person => !!p),
        replies: [],
      }
    }
    const byId = new Map<string, Comment>()
    for (const row of topRows.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))) {
      const owner = options.owners.get(row.thread) ?? null
      const comment = view(row, owner)
      if (!comment) continue
      const shownReplies = replyRows.filter((r) => r.parent_id === row.id).length
      if (row.replies > shownReplies) comment.more = row.replies - shownReplies
      byId.set(row.id, comment)
      const list = out.get(row.thread) ?? []
      list.push(comment)
      out.set(row.thread, list)
    }
    for (const row of replyRows.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))) {
      const parent = row.parent_id ? byId.get(row.parent_id) : null
      if (!parent) continue
      const owner = [...out.entries()].find(([, list]) => list.includes(parent))?.[0]
      const reply = view(row, owner ? (options.owners.get(owner) ?? null) : null)
      if (reply) parent.replies.push(reply)
    }
    return out
  }

  /**
   * How many comments each thread shows, the GGs on what each thread is about, the viewer's own,
   * and up to three faces (people the viewer follows first): one query for a page.
   */
  async reactions(threads: ThreadRef[], viewerId: string | null) {
    const out = new Map<string, { gg: number; mine: boolean; comments: number; faces: string[] }>()
    if (!threads.length) return out
    const visible = await moderation.visibility()
    const shown = `${visible.thread('cc')} AND ${notBlocked('cc.user_id')}`
    const target = `g.target_kind = t.kind AND g.target_id = t.id`
    const result = await plainQuery(
      `SELECT t.kind, t.id,
         (SELECT count(*) FROM invade_gg g WHERE ${target})::int AS gg,
         EXISTS (SELECT 1 FROM invade_gg g WHERE ${target} AND g.user_id = :viewer::uuid) AS mine,
         CASE WHEN t.kind = 'clip'
           THEN (SELECT count(*) FROM invade_clip_comment cc WHERE cc.clip_id = t.id AND ${shown})
           ELSE (SELECT count(*) FROM invade_clip_comment cc
                 WHERE cc.item_id = t.num AND ${shown}) END::int AS comments,
         ARRAY(SELECT f.user_id::text FROM (
           SELECT g.user_id, g.created_at FROM invade_gg g WHERE ${target}
           ORDER BY g.created_at DESC LIMIT 200) f
           WHERE f.user_id <> COALESCE(:viewer::uuid, '00000000-0000-0000-0000-000000000000')
           ORDER BY EXISTS (SELECT 1 FROM invade_follow vf WHERE vf.follower_id = :viewer::uuid
             AND vf.target_kind = 'user' AND vf.target_id = f.user_id::text) DESC,
             f.created_at DESC
           LIMIT 3) AS faces
       FROM unnest(:kinds::text[], :ids::text[], :nums::bigint[]) t(kind, id, num)`,
      {
        viewer: viewerId,
        kinds: threads.map((t) => t.kind),
        ids: threads.map((t) => t.id),
        nums: threads.map((t) => (t.kind === 'item' ? t.id : null)),
      }
    )
    for (const row of result.rows) {
      out.set(`${row.kind}:${row.id}`, {
        gg: Number(row.gg),
        mine: Boolean(row.mine),
        comments: Number(row.comments),
        faces: row.faces ?? [],
      })
    }
    return out
  }
}

export default new CommunityThreads()
