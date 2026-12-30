import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * What a group's Discord channel gets, as its owner chooses: each ranked game (`webhook_games`),
 * a recap of the day at an hour (`webhook_day_hour`, null for none; `webhook_day_at` the last
 * one sent) and the week's on a weekday (`webhook_week_day`, 0 Sunday to 6 Saturday, null for
 * none), the hours in the owner's time zone (`webhook_tz`, null for Paris). Existing groups keep
 * what they had: their games, the Monday recap, no daily one.
 */
export default class AddGroupPostSettings extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_group', (t) => {
      t.boolean('webhook_games').notNullable().defaultTo(true)
      t.smallint('webhook_day_hour').nullable()
      t.timestamp('webhook_day_at', { useTz: true }).nullable()
      t.smallint('webhook_week_day').nullable().defaultTo(1)
      t.string('webhook_tz', 64).nullable()
    })
  }

  async down() {
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('webhook_games')
      t.dropColumn('webhook_day_hour')
      t.dropColumn('webhook_day_at')
      t.dropColumn('webhook_week_day')
      t.dropColumn('webhook_tz')
    })
  }
}
