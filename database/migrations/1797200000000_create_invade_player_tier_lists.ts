import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Tier lists a person makes of the champions they play: a name, up to ten rows of champions in
 * order, who can see it, and the one pinned on their profile. Not to be confused with the site's
 * own statistics tier list, which has no table here.
 *
 * `rows` is `[{ name, champions: [id, …] }, …]`. `revision` counts the saves of its content: a
 * save names the one it was made from. `draft_key` is the browser's or the app's own key for a new
 * list, so that a create sent twice makes one list.
 *
 * Also lets a report name a tier list (`target_kind = 'tierlist'`). Additive, safe on a live
 * database: a new table, and a check that only widens.
 */
export default class CreateInvadePlayerTierLists extends BaseSchema {
  async up() {
    this.schema.raw(`
      CREATE TABLE IF NOT EXISTS invade_player_tier_list (
        id varchar(10) PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES invade_user (id) ON DELETE CASCADE,
        draft_key uuid NOT NULL,
        name varchar(80) NOT NULL,
        role varchar(8),
        rows jsonb NOT NULL,
        visibility varchar(8) NOT NULL DEFAULT 'private',
        revision integer NOT NULL DEFAULT 1,
        pinned_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT invade_player_tier_list_role
          CHECK (role IN ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')),
        CONSTRAINT invade_player_tier_list_visibility
          CHECK (visibility IN ('everyone', 'friends', 'link', 'private')),
        CONSTRAINT invade_player_tier_list_pin
          CHECK (pinned_at IS NULL OR visibility IN ('everyone', 'friends')),
        CONSTRAINT invade_player_tier_list_draft UNIQUE (user_id, draft_key)
      )
    `)
    this.schema.raw(`
      CREATE UNIQUE INDEX IF NOT EXISTS invade_player_tier_list_one_pin
        ON invade_player_tier_list (user_id) WHERE pinned_at IS NOT NULL
    `)
    this.schema.raw(`
      ALTER TABLE invade_report
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind
          CHECK (target_kind IN ('clip', 'comment', 'item', 'user', 'tierlist'))
    `)
  }

  async down() {
    this.schema.raw(`DELETE FROM invade_report WHERE target_kind = 'tierlist'`)
    this.schema.raw(`
      ALTER TABLE invade_report
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind
          CHECK (target_kind IN ('clip', 'comment', 'item', 'user'))
    `)
    this.schema.raw(`DROP TABLE IF EXISTS invade_player_tier_list`)
  }
}
