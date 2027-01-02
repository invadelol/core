import db from '@adonisjs/lucid/services/db'
import { AccountError } from '#services/accounts/errors'
import type { Visibility } from '#services/moderation/moderation'
import { mutual, notBlocked } from '#services/community/people'
import {
  AUDIENCES,
  DEFAULT_PRIVACY,
  REACHES,
  type Audience,
  type Privacy,
  type Reach,
} from '#services/community/types'

/**
 * Who sees what in the feed (Settings > Privacy), and the SQL that enforces it on every read.
 *
 * A person's `reach` caps everything they put in the feed: `none` keeps it to themselves,
 * `friends` to the people they follow who follow them back, `everyone` lets an item's own
 * audience decide. The switches hide whole kinds (their promotions, their sittings, their shared
 * clips) at once, old items included.
 */

type Row = Record<string, unknown>

export function privacyOf(row: Row | null | undefined): Privacy {
  if (!row) return { ...DEFAULT_PRIVACY }
  const until = row.private_until ? new Date(row.private_until as string).getTime() : null
  return {
    reach: row.reach as Reach,
    audience: row.audience as Audience,
    clips: Boolean(row.share_clips),
    bestGame: Boolean(row.best_game),
    promotions: Boolean(row.promotions),
    casual: Boolean(row.casual),
    presence: Boolean(row.presence),
    privateUntil: until && until > Date.now() ? until : null,
    approve: Boolean(row.approve),
  }
}

const COLUMNS: Record<keyof Privacy, string> = {
  reach: 'reach',
  audience: 'audience',
  clips: 'share_clips',
  bestGame: 'best_game',
  promotions: 'promotions',
  casual: 'casual',
  presence: 'presence',
  privateUntil: 'private_until',
  approve: 'approve',
}

/** "Play privately" lasts until tomorrow morning at most. */
const PRIVATE_MAX_MS = 36 * 3_600_000

class PrivacyService {
  async of(userId: string): Promise<Privacy> {
    return privacyOf(await db.from('invade_social_settings').where('user_id', userId).first())
  }

  /** Changes what is given (the rest stays), checked whole: a bad value changes nothing. */
  async set(userId: string, input: unknown): Promise<Privacy> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw AccountError.invalid('Choose your privacy settings.')
    }
    const given = input as Record<string, unknown>
    const update: Record<string, unknown> = {}
    for (const key of Object.keys(COLUMNS) as (keyof Privacy)[]) {
      if (!Object.hasOwn(given, key) || given[key] === undefined) continue
      const value = given[key]
      if (key === 'reach') {
        if (!REACHES.includes(value as Reach)) throw AccountError.invalid('Choose who sees you.')
      } else if (key === 'audience') {
        if (!AUDIENCES.includes(value as Audience)) {
          throw AccountError.invalid('Choose who sees your posts.')
        }
      } else if (key === 'privateUntil') {
        if (value !== null && !(Number.isInteger(value) && (value as number) > 0)) {
          throw AccountError.invalid('Choose until when.')
        }
        update[COLUMNS[key]] =
          value === null ? null : new Date(Math.min(value as number, Date.now() + PRIVATE_MAX_MS))
        continue
      } else if (typeof value !== 'boolean') {
        throw AccountError.invalid('Turn it on or off.')
      }
      update[COLUMNS[key]] = value
    }
    if (Object.keys(update).length) {
      await db
        .knexQuery()
        .table('invade_social_settings')
        .insert({ user_id: userId, ...update, updated_at: new Date() })
        .onConflict('user_id')
        .merge({ ...update, updated_at: new Date() })
    }
    return this.of(userId)
  }

  /** Marks notifications read up to now; keeps the League match's bookkeeping. */
  async touch(userId: string, fields: Record<string, unknown>) {
    await db
      .knexQuery()
      .table('invade_social_settings')
      .insert({ user_id: userId, ...fields })
      .onConflict('user_id')
      .merge(fields)
  }
}

/**
 * SQL: the viewer (`:viewer`, a uuid or null) may see the feed item `i` (joined with its
 * author's settings `ss` and its clip `c`). Moderation (`visible`) hides what the team took
 * down and every suspended author; blocks hide both ways.
 */
export function itemSeen(visible: Visibility) {
  const reach = `COALESCE(ss.reach, '${DEFAULT_PRIVACY.reach}')`
  const flag = (column: string, fallback: boolean) => `COALESCE(ss.${column}, ${fallback})`
  return `(
    i.group_id IS NULL
    AND ${visible.item('i.id::text')}
    AND (i.clip_id IS NULL OR (c.status = 'ready' AND ${visible.clip('i.clip_id')}))
    AND (
      i.author_id = :viewer::uuid
      OR (
        i.kind <> 'game'
        AND (i.clip_id IS NULL OR (c.visibility <> 'private'
          AND (c.visibility <> 'friends' OR ${mutual(':viewer', 'i.author_id')})))
        AND (i.author_id IS NULL OR (
          ${visible.person('i.author_id')}
          AND ${notBlocked('i.author_id')}
          AND ${reach} <> 'none'
          AND (i.kind <> 'rank' OR ${flag('promotions', DEFAULT_PRIVACY.promotions)})
          AND (i.kind <> 'sitting' OR ${flag('best_game', DEFAULT_PRIVACY.bestGame)})
          AND (i.clip_id IS NULL OR i.text <> '' OR ${flag('share_clips', DEFAULT_PRIVACY.clips)})
          AND ((i.audience = 'everyone' AND ${reach} = 'everyone')
            OR (:viewer::uuid IS NOT NULL AND ${mutual(':viewer', 'i.author_id')}))
        ))
      )
    )
  )`
}

/**
 * SQL: the viewer is one of the group `group`'s insiders (an expression of its id): its owner, or
 * someone who owns one of its League accounts. They read and write its feed.
 */
export function groupInsider(group: string) {
  return `(:viewer::uuid IS NOT NULL AND EXISTS (SELECT 1 FROM invade_group gi_g
    WHERE gi_g.id = ${group} AND (gi_g.owner_id = :viewer::uuid OR EXISTS (
      SELECT 1 FROM invade_group_member gi_m
      JOIN invade_owned_account gi_o ON gi_o.puuid = gi_m.puuid AND gi_o.removed_at IS NULL
      WHERE gi_m.group_id = gi_g.id AND gi_o.user_id = :viewer::uuid))))`
}

/**
 * SQL: an item of a group's feed reaches the viewer: they are one of its insiders, it is not
 * taken down, its clip is online and not private, and its author is neither taken down nor
 * blocked either way. The author's reach and audience do not apply: the group is its audience.
 */
export function groupItemSeen(visible: Visibility) {
  return `(
    i.group_id IS NOT NULL
    AND ${visible.item('i.id::text')}
    AND (i.group_clip_id IS NULL OR (c.status = 'ready' AND ${visible.clip('i.group_clip_id')}
      AND c.visibility <> 'private'))
    AND (i.author_id = :viewer::uuid
      OR (${visible.person('i.author_id')} AND ${notBlocked('i.author_id')}))
    AND ${groupInsider('i.group_id')}
  )`
}

/** The joins `itemSeen` reads, after `FROM invade_feed_item i`. */
export const ITEM_JOINS = `
  LEFT JOIN invade_social_settings ss ON ss.user_id = i.author_id
  LEFT JOIN invade_clip c ON c.id = COALESCE(i.clip_id, i.group_clip_id)`

/**
 * SQL: the person `id`'s games and items may reach the viewer at all (their reach): what the
 * rail and People read about others.
 */
export function reachSeen(id: string, settings = 'ss') {
  const reach = `COALESCE(${settings}.reach, '${DEFAULT_PRIVACY.reach}')`
  return `(${id} = :viewer::uuid OR (${reach} = 'everyone' AND ${notBlocked(id)})
    OR (${reach} = 'friends' AND ${notBlocked(id)} AND ${mutual(':viewer', id)}))`
}

export default new PrivacyService()
