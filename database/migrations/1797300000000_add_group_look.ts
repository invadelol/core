import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's look: its crest (a League profile icon, shown through the CDN) and its colour (one of
 * a few keys the apps map to their own palette). New nullable columns only.
 */
export default class AddGroupLook extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_group', (t) => {
      t.integer('crest').nullable()
      t.string('color', 8).nullable()
    })
    this.schema.raw(
      `ALTER TABLE invade_group ADD CONSTRAINT invade_group_color_check
       CHECK (color IS NULL OR color IN ('blue', 'green', 'red', 'violet', 'amber', 'grey'))`
    )
    this.schema.raw(
      `ALTER TABLE invade_group ADD CONSTRAINT invade_group_crest_check
       CHECK (crest IS NULL OR (crest >= 0 AND crest <= 100000))`
    )
  }

  async down() {
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('crest')
      t.dropColumn('color')
    })
  }
}
