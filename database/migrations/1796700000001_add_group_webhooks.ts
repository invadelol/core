import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's Discord webhook: its owner gives one, and each ranked game of its members is posted
 * to that Discord channel once. The address is a secret (anyone holding it may post there): kept
 * encrypted with the app key, never sent back. `webhook_since`: only games started after it are
 * posted; `webhook_locale`: the language the posts are written in (the owner's app's);
 * `webhook_broken_at`: Discord refused it for good (deleted), nothing is posted until the
 * owner gives one again. `invade_group_post`: the games already posted to a group's channel.
 *
 * New columns (nullable) and a new table only.
 */
export default class AddGroupWebhooks extends BaseSchema {
  async up() {
    this.schema.alterTable('invade_group', (t) => {
      t.text('webhook_encrypted').nullable()
      t.timestamp('webhook_since', { useTz: true }).nullable()
      t.string('webhook_locale', 8).nullable()
      t.timestamp('webhook_broken_at', { useTz: true }).nullable()
    })
    // The groups the watcher posts for.
    this.schema.raw(`
      CREATE INDEX invade_group_webhook_idx ON invade_group (id)
      WHERE webhook_encrypted IS NOT NULL AND webhook_broken_at IS NULL
    `)

    this.schema.createTable('invade_group_post', (t) => {
      t.uuid('group_id').notNullable().references('id').inTable('invade_group').onDelete('CASCADE')
      t.text('match_id').notNullable()
      t.timestamp('posted_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['group_id', 'match_id'])
    })
  }

  async down() {
    this.schema.dropTableIfExists('invade_group_post')
    this.schema.raw('DROP INDEX IF EXISTS invade_group_webhook_idx')
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('webhook_encrypted')
      t.dropColumn('webhook_since')
      t.dropColumn('webhook_locale')
      t.dropColumn('webhook_broken_at')
    })
  }
}
