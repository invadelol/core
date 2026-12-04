import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's own feed: items written in a group (`group_id`), read only by its insiders (its
 * owner, and the people who own one of its League accounts), never in the general feed nor on a
 * profile. A clip keeps one item in the general feed, and may have one more per group it is
 * shared in; those carry their own comments and GGs (on the item, not on the clip).
 *
 * A new nullable column; the one-item-per-clip index is replaced by one for the general feed and
 * one per group (same rows today: no item has a group yet).
 */
export default class AddGroupFeed extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_feed_item', (t) => {
      t.uuid('group_id').nullable().references('id').inTable('invade_group').onDelete('CASCADE')
    })
    // A group's feed, newest first.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_group_idx
      ON invade_feed_item (group_id, created_at DESC, id DESC)
      WHERE group_id IS NOT NULL
    `)
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_clip_uq')
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_feed_item_clip_uq
      ON invade_feed_item (clip_id) WHERE clip_id IS NOT NULL AND group_id IS NULL
    `)
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_feed_item_group_clip_uq
      ON invade_feed_item (group_id, clip_id) WHERE clip_id IS NOT NULL AND group_id IS NOT NULL
    `)
  }

  async down() {
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_group_clip_uq')
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_clip_uq')
    this.schema.raw('DELETE FROM invade_feed_item WHERE group_id IS NOT NULL')
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_feed_item_clip_uq
      ON invade_feed_item (clip_id) WHERE clip_id IS NOT NULL
    `)
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_group_idx')
    this.schema.alterTable('invade_feed_item', (t) => {
      t.dropColumn('group_id')
    })
  }
}
