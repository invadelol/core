import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's own feed: items written in a group (`group_id`), read only by its insiders (its
 * owner, and the people who own one of its League accounts), never in the general feed nor on a
 * profile. A clip keeps one item in the general feed (`clip_id`), and may have one more per group
 * it is shared in (`group_clip_id`); those carry their own comments and GGs (on the item, not on
 * the clip).
 *
 * Columns and indexes added, nothing changed: two versions of the site may share this database, and
 * the older one knows nothing of groups. So a group's item is stored in a way it lists nowhere:
 * kind `game`, facet `none`, for friends, no `clip_id`, no `match_id` (its game is in
 * `data.match`). `GROUP_ITEM` in items.ts reads them back.
 */
export default class AddGroupFeed extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_feed_item', (t) => {
      t.uuid('group_id').nullable().references('id').inTable('invade_group').onDelete('CASCADE')
      t.string('group_clip_id', 16)
        .nullable()
        .references('id')
        .inTable('invade_clip')
        .onDelete('CASCADE')
    })
    // A group's feed, newest first.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_group_idx
      ON invade_feed_item (group_id, created_at DESC, id DESC)
      WHERE group_id IS NOT NULL
    `)
    // One item per clip in each group; the groups a clip was shared in.
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_feed_item_group_clip_uq
      ON invade_feed_item (group_clip_id, group_id) WHERE group_clip_id IS NOT NULL
    `)
  }

  async down() {
    this.schema.raw('DELETE FROM invade_feed_item WHERE group_id IS NOT NULL')
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_group_clip_uq')
    this.schema.raw('DROP INDEX IF EXISTS invade_feed_item_group_idx')
    this.schema.alterTable('invade_feed_item', (t) => {
      t.dropColumn('group_clip_id')
      t.dropColumn('group_id')
    })
  }
}
