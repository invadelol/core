import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's weekly recap in its Discord channel: when the last one went (`webhook_recap_at`), so
 * a week gets one, whichever server runs the round. A new nullable column only.
 */
export default class AddGroupRecap extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_group', (t) => {
      t.timestamp('webhook_recap_at', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('webhook_recap_at')
    })
  }
}
