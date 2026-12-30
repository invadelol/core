import db from '@adonisjs/lucid/services/db'
import moderation from '#services/moderation/moderation'
import { avatarOf, proPhotoUrl, PUUID, UUID } from '#services/social/cards'
import type { FeedRank, Person } from '#services/community/types'

/**
 * People as the feed draws them, read in one query for a whole page (never one per row): their
 * name, the main League account they show (its Riot ID, icon and rank), their picture, the
 * champion behind their profile, a verified pro's team, and how they relate to the viewer.
 */

/** A person `u`'s shown main account `m`, its rank `mr` (with LP), their profile `pav`. */
export const PERSON_JOIN = `
  LEFT JOIN invade_owned_account mo
    ON mo.puuid = u.main_puuid AND mo.user_id = u.id AND mo.removed_at IS NULL AND mo.shown
  LEFT JOIN riot_player m ON m.puuid = mo.puuid
  LEFT JOIN LATERAL (
    SELECT tier, division, league_points FROM riot_rank
    WHERE puuid = m.puuid AND queue_type = 'RANKED_SOLO_5x5'
    ORDER BY fetched_at DESC LIMIT 1
  ) mr ON m.puuid IS NOT NULL
  LEFT JOIN invade_profile pav ON pav.user_id = u.id
  LEFT JOIN invade_verified_pro vp ON vp.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT pp.slug, pp.role, (
      SELECT t.name FROM pro_team_member tm JOIN pro_team t ON t.id = tm.team_id
      WHERE tm.player_id = pp.id AND tm.current
      ORDER BY tm.joined_at DESC NULLS LAST LIMIT 1
    ) AS team
    FROM pro_player pp WHERE pp.id = vp.player_id
  ) pro ON vp.user_id IS NOT NULL`

export const PERSON_COLUMNS = `
  u.id AS person_id, u.handle, u.display_name,
  m.puuid AS sm_puuid, m.game_name AS sm_game_name, m.tag_line AS sm_tag_line,
  m.profile_icon_id AS sm_icon, mr.tier AS sm_tier, mr.division AS sm_division,
  mr.league_points AS sm_lp, pav.avatar AS sm_avatar, pav.backdrop_skin AS sm_backdrop,
  pro.slug AS pro_slug, pro.role AS pro_role, pro.team AS pro_team`

type Row = Record<string, unknown>

/** A pro's role as the app's positions name it. */
const ROLE: Record<string, string> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MID: 'MID',
  MIDDLE: 'MID',
  ADC: 'ADC',
  BOTTOM: 'ADC',
  SUPPORT: 'SUPPORT',
  UTILITY: 'SUPPORT',
}

export const rankOf = (tier: unknown, division: unknown, lp: unknown): FeedRank | null =>
  typeof tier === 'string' && tier
    ? {
        tier,
        division: typeof division === 'string' ? division : null,
        lp: lp === null || lp === undefined ? null : Number(lp),
      }
    : null

/** A `PERSON_COLUMNS` row as the feed draws it; `viewer` marks the viewer themselves. */
export function personOf(row: Row, viewerId: string | null): Person {
  const shown = Boolean(row.sm_puuid)
  const backdrop =
    row.sm_backdrop === null || row.sm_backdrop === undefined ? null : Number(row.sm_backdrop)
  const person: Person = {
    id: String(row.person_id),
    handle: String(row.handle),
    name: shown ? String(row.sm_game_name) : String(row.display_name),
    tag: shown ? String(row.sm_tag_line) : '',
    icon: shown && row.sm_icon !== null ? Number(row.sm_icon) : 29,
    avatar: avatarOf(row),
    rank: shown ? rankOf(row.sm_tier, row.sm_division, row.sm_lp) : null,
    main: backdrop ? Math.floor(backdrop / 1000) : null,
    puuid: shown ? String(row.sm_puuid) : null,
    pro: row.pro_slug
      ? { team: String(row.pro_team ?? ''), role: ROLE[String(row.pro_role)] ?? 'MID' }
      : null,
  }
  if (viewerId && person.id === viewerId) person.you = true
  if ('following' in row) person.following = Boolean(row.following)
  if ('follows_you' in row) person.followsYou = Boolean(row.follows_you)
  if ('requested' in row) person.requested = Boolean(row.requested)
  return person
}

/** A pro of `pro_player` (no Invade account) as the feed draws them. */
export function proPerson(row: {
  slug: string
  name: string
  role: string | null
  team: string | null
}): Person {
  return {
    id: `pro:${row.slug}`,
    handle: null,
    name: row.name,
    tag: '',
    icon: 29,
    avatar: proPhotoUrl(row.slug),
    rank: null,
    main: null,
    puuid: null,
    pro: { team: row.team ?? '', role: ROLE[String(row.role)] ?? 'MID' },
  }
}

/** The SQL of whether the viewer `:viewer` follows the person `u`, and the other way. */
export const RELATION_COLUMNS = `
  EXISTS (SELECT 1 FROM invade_follow vf WHERE vf.follower_id = :viewer::uuid
    AND vf.target_kind = 'user' AND vf.target_id = u.id::text) AS following,
  EXISTS (SELECT 1 FROM invade_follow fv WHERE fv.follower_id = u.id
    AND fv.target_kind = 'user' AND fv.target_id = :viewer::text) AS follows_you,
  EXISTS (SELECT 1 FROM invade_follow_request rq WHERE rq.follower_id = :viewer::uuid
    AND rq.target_id = u.id) AS requested`

class CommunityPeople {
  /**
   * People by id, as the viewer sees them, in one query. Suspended accounts are left out; so is
   * anyone the viewer blocked or who blocked them (unless `blocked` is asked for: the viewer's
   * list of the people they blocked).
   */
  async byIds(
    ids: Iterable<string>,
    viewerId: string | null,
    options: { blocked?: boolean } = {}
  ): Promise<Map<string, Person>> {
    const list = [...new Set(ids)].filter((id) => UUID.test(id)).slice(0, 500)
    const out = new Map<string, Person>()
    if (!list.length) return out
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT ${PERSON_COLUMNS}, ${RELATION_COLUMNS}
       FROM invade_user u ${PERSON_JOIN}
       WHERE u.id = ANY(:ids::uuid[]) AND ${visible.person('u.id')}
         ${options.blocked ? '' : `AND ${notBlocked('u.id')}`}`,
      { ids: list, viewer: viewerId }
    )
    for (const row of result.rows as Row[]) out.set(String(row.person_id), personOf(row, viewerId))
    return out
  }

  async one(id: string, viewerId: string | null) {
    const found = await this.byIds([id], viewerId)
    return found.get(id) ?? null
  }

  /**
   * Who a person id names: an account id as it is, or the API PUUID of a League account its owner
   * shows on their profile (a profile in the app) as that owner. Null: nobody shows it.
   */
  async resolve(id: string): Promise<string | null> {
    if (UUID.test(id)) return id
    if (!PUUID.test(id)) return null
    const owner = await db
      .from('invade_owned_account')
      .where({ puuid: id, shown: true })
      .whereNull('removed_at')
      .select('user_id')
      .first()
    return owner ? String(owner.user_id) : null
  }

  /** The people the viewer blocked, newest first (Settings > Privacy in the app). */
  async blockedBy(viewerId: string): Promise<Person[]> {
    const rows = await db
      .from('invade_block')
      .where('user_id', viewerId)
      .orderBy('created_at', 'desc')
      .limit(500)
      .select('blocked_id')
    const ids = rows.map((r) => String(r.blocked_id))
    const people = await this.byIds(ids, viewerId, { blocked: true })
    return ids.flatMap((id) => {
      const person = people.get(id)
      return person ? [person] : []
    })
  }

  /** Whether the two follow each other (friends). */
  async friends(a: string, b: string) {
    if (a === b) return true
    const result = await db.rawQuery(`SELECT ${mutual(':a', ':b')} AS yes`, { a, b })
    return Boolean(result.rows[0]?.yes)
  }

  /** Whether either blocked the other. */
  async blocked(a: string, b: string) {
    const result = await db.rawQuery(
      `SELECT EXISTS (SELECT 1 FROM invade_block
         WHERE (user_id = :a AND blocked_id = :b) OR (user_id = :b AND blocked_id = :a)) AS yes`,
      { a, b }
    )
    return Boolean(result.rows[0]?.yes)
  }

  /** The people the viewer follows (ids), newest first. */
  async followingIds(viewerId: string): Promise<string[]> {
    const rows = await db
      .from('invade_follow')
      .where({ follower_id: viewerId, target_kind: 'user' })
      .orderBy('created_at', 'desc')
      .limit(2000)
      .select('target_id')
    return rows.map((r) => String(r.target_id))
  }

  /** Everyone the viewer blocked, and everyone who blocked them. */
  async blockedIds(viewerId: string): Promise<Set<string>> {
    const result = await db.rawQuery(
      `SELECT blocked_id AS id FROM invade_block WHERE user_id = :v
       UNION SELECT user_id FROM invade_block WHERE blocked_id = :v`,
      { v: viewerId }
    )
    return new Set(result.rows.map((r: { id: string }) => r.id))
  }
}

/**
 * SQL: the people `a` and `b` (expressions of uuids) follow each other. Two lookups on the
 * follows' unique index.
 */
export function mutual(a: string, b: string) {
  return `(EXISTS (SELECT 1 FROM invade_follow mfa WHERE mfa.follower_id = ${a}::uuid
            AND mfa.target_kind = 'user' AND mfa.target_id = ${b}::text)
       AND EXISTS (SELECT 1 FROM invade_follow mfb WHERE mfb.follower_id = ${b}::uuid
            AND mfb.target_kind = 'user' AND mfb.target_id = ${a}::text))`
}

/** SQL: neither the viewer (`:viewer`) nor the person `id` blocked the other. */
export function notBlocked(id: string) {
  return `NOT EXISTS (SELECT 1 FROM invade_block bl
    WHERE (bl.user_id = :viewer::uuid AND bl.blocked_id = ${id})
       OR (bl.user_id = ${id} AND bl.blocked_id = :viewer::uuid))`
}

export default new CommunityPeople()
