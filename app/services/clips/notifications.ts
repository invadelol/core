import db from '@adonisjs/lucid/services/db'
import { accountOrigin } from '#services/accounts/session_service'
import moderation from '#services/moderation/moderation'
import { SHOWN_MAIN_COLUMNS, SHOWN_MAIN_JOIN, avatarOf, iso } from '#services/social/cards'
import type { ClipNotification } from '../../../inertia/lib/clip_types.js'

/** What one answer holds at most. */
const PAGE = 30

/** One item of `notificationsOf`'s union, with its actor and clip. */
type NotificationRow = {
  kind: ClipNotification['kind']
  id: string
  at: Date
  clip_id: string | null
  text: string | null
  champion_id: number | null
  display_name: string
  handle: string
  sm_puuid: string | null
  sm_icon: number | null
  clip_title: string | null
}

/** A cursor is the newest item's time and row: the next poll asks for what came after it. */
const encode = (at: string, id: string) => Buffer.from(`${at}|${id}`).toString('base64url')
function decode(cursor: unknown): [string, string | null] | null {
  if (typeof cursor !== 'string' || !cursor || cursor.length > 200) return null
  const [at, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  if (!at || Number.isNaN(Date.parse(at))) return null
  // A cursor from before the notifications table (its id a uuid or a GG key) keeps its time.
  return [at, /^\d{1,19}$/.test(id ?? '') ? id : null]
}

/**
 * What happened around a person's clips and account (docs/desktop-sync.md §12): comments on their
 * clips, replies to their comments on clips, GGs on either, and new followers; never their own
 * doing, nor what moderation hides (a suspended account's doing, a clip or a comment taken down).
 * Newest first, thirty at most; `after` asks only for what came after an earlier answer.
 *
 * Read from `invade_notification` (written when each thing happens), one index range: the
 * person's rows, newest first. The feed's own notifications (§15) read the same rows.
 */
export async function notificationsOf(userId: string, after?: unknown) {
  const since = decode(after)
  const visible = await moderation.visibility()
  const result = await db.rawQuery(
    `SELECT n.kind, n.id::text AS row_id, n.created_at AS at, n.clip_id, n.target_kind,
            n.target_id, cc.id::text AS comment, cc.body, cc.champion_id,
            u.display_name, u.handle, ${SHOWN_MAIN_COLUMNS}, clip.title AS clip_title, n.actor_id
     FROM invade_notification n
     JOIN invade_user u ON u.id = n.actor_id
     ${SHOWN_MAIN_JOIN}
     LEFT JOIN invade_clip_comment cc ON cc.id = n.comment_id
     LEFT JOIN invade_clip clip ON clip.id = n.clip_id
     WHERE n.user_id = :me
       AND (n.kind = 'follow' OR (n.clip_id IS NOT NULL AND n.kind IN ('comment', 'reply', 'gg')))
       ${
         since
           ? since[1]
             ? "AND (date_trunc('milliseconds', n.created_at), n.id) > (:at::timestamptz, :id::bigint)"
             : "AND date_trunc('milliseconds', n.created_at) > :at::timestamptz"
           : ''
       }
       AND ${visible.person('n.actor_id')}
       AND (n.clip_id IS NULL OR ${visible.clip('n.clip_id')})
       AND (cc.id IS NULL OR ${visible.thread('cc')})
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT ${PAGE}`,
    { me: userId, at: since?.[0] ?? null, id: since?.[1] ?? null }
  )
  const rows = result.rows as (NotificationRow & {
    row_id: string
    body: string | null
    comment: string | null
    target_kind: string | null
    target_id: string | null
    actor_id: string
  })[]
  const items: ClipNotification[] = rows.map((row) => ({
    // The ids the app saw before: the comment's, a GG's target and giver, the follower's.
    id:
      row.kind === 'gg'
        ? `${row.target_kind}:${row.target_id}:${row.actor_id}`
        : row.kind === 'follow'
          ? `follow:${row.actor_id}`
          : (row.comment ?? row.row_id),
    kind: row.kind,
    at: iso(row.at),
    actor: {
      name: row.display_name,
      handle: row.handle,
      avatarUrl: avatarOf(row),
      championId: row.kind === 'gg' ? null : row.champion_id,
      inGame: row.kind !== 'gg' && row.champion_id !== null,
    },
    clip: row.clip_id
      ? {
          id: row.clip_id,
          title: row.clip_title ?? '',
          url: `${accountOrigin()}/clip/${row.clip_id}`,
        }
      : null,
    text: row.kind === 'comment' || row.kind === 'reply' ? row.body : null,
  }))
  const newest = rows[0]
  return {
    items,
    cursor: newest
      ? encode(iso(newest.at), newest.row_id)
      : typeof after === 'string' && since
        ? after
        : null,
  }
}
