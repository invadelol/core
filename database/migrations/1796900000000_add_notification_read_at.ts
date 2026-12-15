import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A notification read on its own (`app/services/community/notify.ts`): when the person read that
 * one, null until then. "Everything until now is read" stays a time on the person's settings.
 * Additive and safe on a live database: one nullable column, no row rewritten.
 */
export default class AddNotificationReadAt extends BaseSchema {
  async up() {
    this.schema.raw(
      `ALTER TABLE invade_notification ADD COLUMN IF NOT EXISTS read_at timestamptz NULL`
    )
  }

  async down() {
    this.schema.raw(`ALTER TABLE invade_notification DROP COLUMN IF EXISTS read_at`)
  }
}
