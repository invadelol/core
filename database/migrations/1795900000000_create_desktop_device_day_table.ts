import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * One row per desktop device per day it was seen (docs/desktop-sync.md §2.7),
 * day in Europe/Paris. `desktop_device.last_seen_at` is overwritten, so this
 * is the only history of which apps ran on which day, and with which version.
 * Append-only: a row is written the first time a device is seen that day and
 * only its version and system change afterwards. It goes with its device.
 */
export default class CreateDesktopDeviceDayTable extends BaseSchema {
  protected tableName = 'desktop_device_day'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table
        .uuid('device_id')
        .notNullable()
        .references('id')
        .inTable('desktop_device')
        .onDelete('CASCADE')
      table.date('day').notNullable()
      table.string('app', 32).notNullable()
      table.string('os', 16).notNullable()
      table.timestamp('first_seen_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.primary(['device_id', 'day'])
      table.index(['day'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
