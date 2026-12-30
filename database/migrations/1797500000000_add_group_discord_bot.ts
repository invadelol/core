import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's channel through Invade's own bot, instead of a webhook: its owner adds the bot to a
 * Discord server (`discord_guild_id`, its name as Discord gave it), then picks one of its text
 * channels (`discord_channel_id`, its name). A group posts to that channel when it has one, else
 * to its webhook; the `webhook_*` settings (since, locale, broken, what it posts) are the
 * channel's either way. `invade_group_gg`: who pressed GG under a game posted by the bot, once
 * each (a Discord user id, not an Invade account).
 *
 * New columns (nullable) and a new table only.
 */
export default class AddGroupDiscordBot extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_group', (t) => {
      t.string('discord_guild_id', 22).nullable()
      t.string('discord_guild_name', 100).nullable()
      t.string('discord_channel_id', 22).nullable()
      t.string('discord_channel_name', 100).nullable()
    })
    // The groups the watcher posts for, through the bot.
    this.schema.raw(`
      CREATE INDEX invade_group_discord_idx ON invade_group (id)
      WHERE discord_channel_id IS NOT NULL AND webhook_broken_at IS NULL
    `)

    this.schema.createTable('invade_group_gg', (t) => {
      t.uuid('group_id').notNullable().references('id').inTable('invade_group').onDelete('CASCADE')
      t.text('match_id').notNullable()
      t.string('discord_user_id', 22).notNullable()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['group_id', 'match_id', 'discord_user_id'])
    })
  }

  async down() {
    this.schema.dropTableIfExists('invade_group_gg')
    this.schema.raw('DROP INDEX IF EXISTS invade_group_discord_idx')
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('discord_guild_id')
      t.dropColumn('discord_guild_name')
      t.dropColumn('discord_channel_id')
      t.dropColumn('discord_channel_name')
    })
  }
}
