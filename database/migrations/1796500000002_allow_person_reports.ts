import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A report may name a person (`target_kind = 'user'`, the person's account id): their name,
 * picture or what they do, with no post to point at. Widens a check only: additive and safe on a
 * live database, no row changes.
 */
export default class AllowPersonReports extends BaseSchema {
  async up() {
    this.schema.raw(`
      ALTER TABLE invade_report
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind
          CHECK (target_kind IN ('clip', 'comment', 'item', 'user'))
    `)
  }

  async down() {
    this.schema.raw(`DELETE FROM invade_report WHERE target_kind = 'user'`)
    this.schema.raw(`
      ALTER TABLE invade_report
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind CHECK (target_kind IN ('clip', 'comment', 'item'))
    `)
  }
}
