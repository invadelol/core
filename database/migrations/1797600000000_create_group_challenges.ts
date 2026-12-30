import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A group's SoloQ challenges: its owner picks the days (`starts_at` to `ends_at`), the most
 * Solo/Duo games that count for each player (`max_games`, null for no limit) and whether two
 * teams play against each other (`teams`, their names). Each player's LP won is read from the
 * ranks core stores, between the start and the end (or their last counted game). No points, no
 * bets, no rating of Invade's own: only Riot's LP.
 *
 * `discord_message_id`, `edited_at`: the message Invade's bot keeps up to date in the group's
 * channel, and when it last did. `ranked_at`: the players' ranks were asked of Riot at the start. `finished_at`: the podium was posted (or the challenge was
 * cancelled, `cancelled`). `invade_group_challenge_watch`: who asked, from Discord, to be told
 * when it ends.
 *
 * New tables and one new column with a default only.
 */
export default class CreateGroupChallenges extends BaseSchema {
  async up() {
    this.schema.createTable('invade_group_challenge', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('group_id').notNullable().references('id').inTable('invade_group').onDelete('CASCADE')
      t.timestamp('starts_at', { useTz: true }).notNullable()
      t.timestamp('ends_at', { useTz: true }).notNullable()
      t.string('time_zone', 64).notNullable()
      t.smallint('max_games').nullable()
      t.boolean('teams').notNullable().defaultTo(false)
      t.string('team_a', 24).nullable()
      t.string('team_b', 24).nullable()
      t.boolean('cancelled').notNullable().defaultTo(false)
      t.string('discord_message_id', 22).nullable()
      t.timestamp('edited_at', { useTz: true }).nullable()
      t.timestamp('ranked_at', { useTz: true }).nullable()
      t.timestamp('finished_at', { useTz: true }).nullable()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.index(['group_id', 'created_at'])
    })
    // The challenges the round looks after: not over yet.
    this.schema.raw(`
      CREATE INDEX invade_group_challenge_open_idx ON invade_group_challenge (ends_at)
      WHERE finished_at IS NULL
    `)

    this.schema.createTable('invade_group_challenge_player', (t) => {
      t.uuid('challenge_id')
        .notNullable()
        .references('id')
        .inTable('invade_group_challenge')
        .onDelete('CASCADE')
      t.text('puuid').notNullable()
      t.string('team', 1).nullable()
      t.primary(['challenge_id', 'puuid'])
    })

    this.schema.createTable('invade_group_challenge_watch', (t) => {
      t.uuid('challenge_id')
        .notNullable()
        .references('id')
        .inTable('invade_group_challenge')
        .onDelete('CASCADE')
      t.string('discord_user_id', 22).notNullable()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['challenge_id', 'discord_user_id'])
    })

    this.schema.alterTable('invade_group', (t) => {
      t.boolean('webhook_challenge').notNullable().defaultTo(true)
    })
  }

  async down() {
    this.schema.alterTable('invade_group', (t) => {
      t.dropColumn('webhook_challenge')
    })
    this.schema.dropTableIfExists('invade_group_challenge_watch')
    this.schema.dropTableIfExists('invade_group_challenge_player')
    this.schema.raw('DROP INDEX IF EXISTS invade_group_challenge_open_idx')
    this.schema.dropTableIfExists('invade_group_challenge')
  }
}
