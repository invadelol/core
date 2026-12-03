import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A League account a person shows on their Invade profile is now that person when it is followed
 * (FollowService.target). Follows made on such an account before move to the person, keeping when
 * they started; one that duplicates a follow of the person already is dropped. Follows across a
 * block, around a person who approves their followers, and of one's own accounts stay as they are.
 *
 * Data only, no schema change: one statement on `invade_follow`, safe on a live database. Not
 * undone: which rows were account follows is not kept. The same statement as
 * `MERGE_ACCOUNT_FOLLOWS` in app/services/social/follows.ts (for every account), copied so this
 * file stays as it ran.
 */
const MERGE = `
  WITH gone AS (
    DELETE FROM invade_follow f
    USING invade_owned_account o
    WHERE f.target_kind = 'player' AND o.puuid = f.target_id
      AND o.removed_at IS NULL AND o.shown AND o.user_id <> f.follower_id
      AND (
        EXISTS (SELECT 1 FROM invade_follow g
          WHERE g.follower_id = f.follower_id AND g.target_kind = 'user'
            AND g.target_id = o.user_id::text)
        OR (
          NOT EXISTS (SELECT 1 FROM invade_block b
            WHERE (b.user_id = f.follower_id AND b.blocked_id = o.user_id)
               OR (b.user_id = o.user_id AND b.blocked_id = f.follower_id))
          AND NOT EXISTS (SELECT 1 FROM invade_social_settings s
            WHERE s.user_id = o.user_id AND s.approve)
        )
      )
    RETURNING f.follower_id, o.user_id, f.created_at
  )
  INSERT INTO invade_follow (follower_id, target_kind, target_id, created_at)
  SELECT follower_id, 'user', user_id::text, min(created_at) FROM gone
  GROUP BY follower_id, user_id
  ON CONFLICT (follower_id, target_kind, target_id) DO NOTHING`

export default class MergeAccountFollowsIntoPeople extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      await db.rawQuery(MERGE)
    })
  }

  async down() {}
}
