import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Every favorite of the desktop app on the account (docs/desktop-sync.md §10.7).
 *
 * - `invade_favorite`: the ones that open a page of the app (a champion, a build, a rune page, a
 *   matchup). Clips and matches stay in `invade_saved`, which the site's Favorites read: nothing
 *   there changes for the site.
 * - `invade_saved.data`: what the app's row shows of a saved match (result, KDA, date), so a list
 *   is drawn without reading every game again. Null for a match saved from the site until the app
 *   first reads it.
 * - `invade_favorite_removed`: when a favorite was let go, so an older star that arrives late (a
 *   computer that was offline, or one that signs in later) does not bring it back.
 *
 * Additive and safe on a live database: two new tables and one nullable column without a default.
 */
export default class CreateInvadeFavorites extends BaseSchema {
  async up() {
    this.schema.createTable('invade_favorite', (t) => {
      t.uuid('user_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.text('kind').notNullable()
      // What it opens, as the app names it: `103`, `103:MID:8112`, `103:MID:157`.
      t.text('target_id').notNullable()
      t.string('label', 80).notNullable()
      // When it was starred.
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['user_id', 'kind', 'target_id'])
      t.check(`kind IN ('champion', 'build', 'runes', 'matchup')`, [], 'invade_favorite_kind')
    })

    this.schema.createTable('invade_favorite_removed', (t) => {
      t.uuid('user_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.text('kind').notNullable()
      t.text('target_id').notNullable()
      t.timestamp('removed_at', { useTz: true }).notNullable()
      t.primary(['user_id', 'kind', 'target_id'])
      t.index(['user_id', 'removed_at'])
    })

    this.schema.alterTable('invade_saved', (t) => {
      t.jsonb('data').nullable()
    })
  }

  async down() {
    this.schema.alterTable('invade_saved', (t) => {
      t.dropColumn('data')
    })
    this.schema.dropTableIfExists('invade_favorite_removed')
    this.schema.dropTableIfExists('invade_favorite')
  }
}
