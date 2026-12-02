import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'

/**
 * What the site knows about a beta applicant from their Discord account: whether they signed in on
 * the site with it (an Invade account), the League accounts that account owns, and how many of
 * their games the desktop app tracked in the last 30 days. Null when it cannot be read (a database
 * without the accounts tables, or an error): the application is reviewed without it.
 */
export interface ApplicantContext {
  linked: boolean
  handle: string | null
  riotIds: string[]
  games30d: number
}

export interface ApplicantLookup {
  of(discordId: string): Promise<ApplicantContext | null>
}

export const databaseApplicants: ApplicantLookup = {
  async of(discordId) {
    try {
      const ready = await db.rawQuery(
        `SELECT to_regclass('invade_identity') IS NOT NULL AND to_regclass('invade_owned_account') IS NOT NULL AS ok`
      )
      if (!ready.rows[0]?.ok) return null
      const found = await db.rawQuery(
        `SELECT u.id, u.handle,
           ARRAY(
             SELECT p.game_name || '#' || p.tag_line
             FROM invade_owned_account o JOIN riot_player p ON p.puuid = o.puuid
             WHERE o.user_id = u.id AND o.removed_at IS NULL AND p.game_name IS NOT NULL
             ORDER BY o.verified_at LIMIT 3
           ) AS riot_ids
         FROM invade_identity i JOIN invade_user u ON u.id = i.user_id
         WHERE i.provider = 'discord' AND i.subject = ?`,
        [discordId]
      )
      const user = found.rows[0]
      if (!user) return { linked: false, handle: null, riotIds: [], games30d: 0 }
      // Their League accounts: the ones they own and the ones their connected apps play on.
      const games = await db.rawQuery(
        `SELECT count(DISTINCT m.match_id)::int AS games
         FROM desktop_match_upload m
         WHERE m.received_at > now() - interval '30 days' AND NOT m.observed
           AND m.uploader_puuid IN (
             SELECT o.puuid FROM invade_owned_account o WHERE o.user_id = ? AND o.removed_at IS NULL
             UNION
             SELECT a.puuid FROM desktop_device_account a
             JOIN invade_device_user d ON d.device_id = a.device_id
             WHERE d.user_id = ?
           )`,
        [user.id, user.id]
      )
      return {
        linked: true,
        handle: user.handle ?? null,
        riotIds: (user.riot_ids ?? []).filter(Boolean),
        games30d: Number(games.rows[0]?.games ?? 0),
      }
    } catch (error) {
      logger.warn({ err: error }, 'beta: could not read the applicant on the site')
      return null
    }
  },
}
