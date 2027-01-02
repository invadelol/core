import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import logger from '@adonisjs/core/services/logger'
import moderation from '#services/moderation/moderation'
import communityPeople from '#services/community/people'
import privacyService from '#services/community/privacy'
import { absolute, iso } from '#services/social/cards'
import {
  COMMUNITY_LIMITS,
  type Notification,
  type NotificationTarget,
} from '#services/community/types'

/**
 * Notifications: one row per person told, written when it happens (a GG, a comment, a reply, a
 * mention, a follow), read newest first from one index. Never about one's own doing, never
 * between two people when either blocked the other. A GG or a follow taken back takes its row;
 * a deleted comment, item or clip takes its rows (foreign keys).
 */

export interface NotifyInput {
  to: string
  actor: string
  kind: 'gg' | 'comment' | 'reply' | 'mention' | 'follow'
  itemId?: string | null
  clipId?: string | null
  commentId?: string | null
  target?: { kind: 'item' | 'clip' | 'comment'; id: string } | null
}

/** Rows as `page` reads them. */
type Row = {
  id: string
  kind: Notification['kind']
  actor_id: string
  created_at: Date
  item_id: string | null
  clip_id: string | null
  comment_id: string | null
  target_kind: string | null
  target_id: string | null
  comment_body: string | null
  comment_champion: number | null
  comment_parent: string | null
  item_kind: string | null
  item_text: string | null
  item_champion: number | null
  item_data: Record<string, any> | null
  clip_title: string | null
  clip_champion: number | null
  read: boolean
}

const encode = (at: string, id: string) => Buffer.from(`${at}|${id}`).toString('base64url')
export function decodeCursor(cursor: unknown): [string, string] | null {
  if (typeof cursor !== 'string' || !cursor || cursor.length > 200) return null
  const [at, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  return at && !Number.isNaN(Date.parse(at)) && /^\d{1,19}$/.test(id ?? '') ? [at, id] : null
}

class Notify {
  /**
   * Tells people, in the caller's transaction when there is one. Rows about oneself, or between
   * people who blocked each other, are left out; a GG or a follow already told is not told twice.
   */
  async send(list: NotifyInput[], trx?: QueryClientContract) {
    const rows = list.filter((n) => n.to && n.to !== n.actor)
    if (!rows.length) return
    const write = (client: QueryClientContract) =>
      client.rawQuery(
        `INSERT INTO invade_notification
           (user_id, actor_id, kind, item_id, clip_id, comment_id, target_kind, target_id)
         SELECT n.* FROM unnest(:to::uuid[], :actor::uuid[], :kind::text[], :item::bigint[],
                                :clip::text[], :comment::uuid[], :tkind::text[], :tid::text[])
           AS n(user_id, actor_id, kind, item_id, clip_id, comment_id, target_kind, target_id)
         WHERE NOT EXISTS (SELECT 1 FROM invade_block b
           WHERE (b.user_id = n.user_id AND b.blocked_id = n.actor_id)
              OR (b.user_id = n.actor_id AND b.blocked_id = n.user_id))
         ON CONFLICT DO NOTHING`,
        {
          to: rows.map((n) => n.to),
          actor: rows.map((n) => n.actor),
          kind: rows.map((n) => n.kind),
          item: rows.map((n) => n.itemId ?? null),
          clip: rows.map((n) => n.clipId ?? null),
          comment: rows.map((n) => n.commentId ?? null),
          tkind: rows.map((n) => n.target?.kind ?? null),
          tid: rows.map((n) => n.target?.id ?? null),
        } as never
      )
    try {
      // Inside a transaction, a savepoint: a failed row never aborts what the person did.
      if (trx?.isTransaction) {
        await (trx as TransactionClientContract).transaction((sp) => write(sp))
      } else await write(trx ?? db.connection())
    } catch (error) {
      // Telling people never undoes what they did.
      logger.warn({ err: error }, 'notification not written')
    }
  }

  /** A GG or a follow taken back: its row goes. */
  async retract(
    input: {
      to?: string
      actor: string
      kind: 'gg' | 'follow'
      target?: { kind: string; id: string }
    },
    trx?: QueryClientContract
  ) {
    const query = (trx ?? db)
      .from('invade_notification')
      .where({ actor_id: input.actor, kind: input.kind })
    if (input.to) query.where('user_id', input.to)
    if (input.target) query.where({ target_kind: input.target.kind, target_id: input.target.id })
    await query.delete()
  }

  /** How many came since the person last opened them (99 at most). */
  async unread(userId: string): Promise<number> {
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT count(*)::int AS n FROM (
         SELECT 1 FROM invade_notification n
         LEFT JOIN invade_social_settings s ON s.user_id = n.user_id
         WHERE n.user_id = :me AND n.created_at > COALESCE(s.notifications_seen_at, 'epoch')
           AND n.read_at IS NULL
           AND ${visible.person('n.actor_id')}
         LIMIT 99) x`,
      { me: userId }
    )
    return Number(result.rows[0]?.n ?? 0)
  }

  async markRead(userId: string) {
    await privacyService.touch(userId, { notifications_seen_at: new Date() })
  }

  /**
   * One line read on its own: the notification of this id, and for a GG every GG on the same
   * thing (they are one line). Someone else's id, or one that is gone, changes nothing.
   */
  async markOne(userId: string, id: unknown) {
    if (typeof id !== 'string' || !/^\d{1,19}$/.test(id)) return
    await db.rawQuery(
      `UPDATE invade_notification n SET read_at = now()
       FROM invade_notification one
       WHERE one.id = :id::bigint AND one.user_id = :me
         AND n.user_id = :me AND n.read_at IS NULL
         AND (n.id = one.id OR (one.kind = 'gg' AND n.kind = 'gg'
           AND n.target_kind = one.target_kind AND n.target_id = one.target_id))`,
      { me: userId, id }
    )
  }

  /**
   * A page of what the person was told, newest first: GGs on one thing are one line with up to
   * three faces and how many others. `cursor`: the `next` of the page before.
   */
  async page(
    userId: string,
    cursor?: unknown
  ): Promise<{ items: Notification[]; next: string | null; unread: number }> {
    const after = decodeCursor(cursor)
    const visible = await moderation.visibility()
    const take = COMMUNITY_LIMITS.notifications * 2
    const result = await db.rawQuery(
      `SELECT n.id::text, n.kind, n.actor_id, n.created_at, n.item_id::text, n.clip_id,
              n.comment_id, n.target_kind, n.target_id,
              cc.body AS comment_body, cc.champion_id AS comment_champion,
              cc.parent_id AS comment_parent,
              CASE WHEN i.group_id IS NULL THEN i.kind ELSE 'post' END AS item_kind, i.text AS item_text, i.champion_id AS item_champion,
              i.data AS item_data, c.title AS clip_title, c.champion_id AS clip_champion,
              (n.read_at IS NOT NULL
                OR n.created_at <= COALESCE(s.notifications_seen_at, 'epoch')) AS read
       FROM invade_notification n
       LEFT JOIN invade_social_settings s ON s.user_id = n.user_id
       LEFT JOIN invade_clip_comment cc ON cc.id = n.comment_id
       LEFT JOIN invade_feed_item i ON i.id = COALESCE(n.item_id, cc.item_id)
       LEFT JOIN invade_clip c ON c.id = COALESCE(n.clip_id, cc.clip_id, i.clip_id, i.group_clip_id)
       WHERE n.user_id = :me
         ${after ? 'AND (n.created_at, n.id) < (:at::timestamptz, :id::bigint)' : ''}
         AND ${visible.person('n.actor_id')}
         AND (n.comment_id IS NULL OR ${visible.comment('n.comment_id::text')})
         AND (c.id IS NULL OR ${visible.clip('c.id')})
         AND (i.id IS NULL OR ${visible.item('i.id::text')})
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT ${take + 1}`,
      { me: userId, at: after?.[0] ?? null, id: after?.[1] ?? null }
    )
    const rows = result.rows as Row[]
    const more = rows.length > take
    const shown = rows.slice(0, take)

    // GGs on one thing make one line, at its newest GG.
    type Line = { row: Row; actors: string[]; total: number }
    const lines: Line[] = []
    const ggLine = new Map<string, Line>()
    let cut = false
    for (const row of shown) {
      if (row.kind === 'gg' && row.target_kind && row.target_id) {
        const key = `${row.target_kind}:${row.target_id}`
        const line = ggLine.get(key)
        if (line) {
          if (line.actors.length < 3) line.actors.push(row.actor_id)
          line.total++
          continue
        }
        const fresh = { row, actors: [row.actor_id], total: 1 }
        ggLine.set(key, fresh)
        lines.push(fresh)
      } else lines.push({ row, actors: [row.actor_id], total: 1 })
      if (lines.length >= COMMUNITY_LIMITS.notifications) {
        cut = row !== shown.at(-1)
        break
      }
    }
    const last = lines.at(-1)?.row
    const [people, ggTotals, unread] = await Promise.all([
      communityPeople.byIds(
        lines.flatMap((l) => l.actors),
        userId
      ),
      this.ggTotals([...ggLine.keys()]),
      this.unread(userId),
    ])
    const items: Notification[] = []
    for (const line of lines) {
      const actors = line.actors.map((id) => people.get(id)).filter((p) => !!p)
      if (!actors.length) continue
      const { row } = line
      const total =
        row.kind === 'gg' ? (ggTotals.get(`${row.target_kind}:${row.target_id}`) ?? line.total) : 1
      items.push({
        id: row.id,
        kind: row.kind,
        at: new Date(row.created_at).getTime(),
        read: Boolean(row.read),
        actors,
        others: Math.max(0, total - actors.length),
        text:
          row.kind === 'gg' || row.kind === 'follow' ? null : (row.comment_body ?? row.item_text),
        target: this.target(row),
      })
    }
    return {
      items,
      next: (more || cut) && last ? encode(iso(last.created_at), last.id) : null,
      unread,
    }
  }

  /** How many GGs each thing has now (the line's "and N others"). */
  private async ggTotals(keys: string[]) {
    const out = new Map<string, number>()
    if (!keys.length) return out
    const result = await db.rawQuery(
      `SELECT g.target_kind, g.target_id, count(*)::int AS n FROM invade_gg g
       WHERE (g.target_kind, g.target_id) IN (
         SELECT * FROM unnest(:kinds::text[], :ids::text[]))
       GROUP BY 1, 2`,
      { kinds: keys.map((k) => k.split(':')[0]), ids: keys.map((k) => k.slice(k.indexOf(':') + 1)) }
    )
    for (const row of result.rows) out.set(`${row.target_kind}:${row.target_id}`, Number(row.n))
    return out
  }

  private target(row: Row): NotificationTarget | null {
    if (row.kind === 'follow') return null
    const game = row.item_data?.game?.game
    const kda: [number, number, number] | null = game
      ? [Number(game.kills), Number(game.deaths), Number(game.assists)]
      : null
    if (row.target_kind === 'comment') {
      return {
        kind: 'comment',
        item: row.clip_id && !row.item_id ? `clip:${row.clip_id}` : row.item_id,
        title: row.comment_body,
        poster: row.clip_id ? absolute(`/clips/${row.clip_id}.jpg`) : null,
        champion: row.comment_champion,
        kda,
      }
    }
    if (row.clip_id) {
      return {
        kind: 'clip',
        item: row.item_id ?? `clip:${row.clip_id}`,
        title: row.clip_title,
        poster: absolute(`/clips/${row.clip_id}.jpg`),
        champion: row.clip_champion,
        kda,
      }
    }
    return {
      kind: row.item_kind === 'post' && !game ? 'post' : 'game',
      item: row.item_id,
      title: row.item_text || null,
      poster: null,
      champion: row.item_champion,
      kda,
    }
  }
}

export default new Notify()
