import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Groups of League accounts: a person names a group, adds their friends' League accounts to it
 * by Riot ID (they need no Invade account), and everyone who may see it gets its ranking and the
 * ranked games of its members. A group is `private` (its owner, and the people who show one of
 * its accounts on their profile) or `public` (anyone). Only its owner changes it.
 *
 * New tables only.
 */
export default class CreateInvadeGroups extends BaseSchema {
  async up() {
    this.schema.createTable('invade_group', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('owner_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.string('name', 40).notNullable()
      t.string('visibility', 8).notNullable().defaultTo('private')
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.check(`visibility IN ('private', 'public')`, [], 'invade_group_visibility')
    })
    // A person's own groups; the public ones, newest first.
    this.schema.raw(
      `CREATE INDEX invade_group_owner_idx ON invade_group (owner_id, created_at DESC)`
    )
    this.schema.raw(`
      CREATE INDEX invade_group_public_idx ON invade_group (created_at DESC)
      WHERE visibility = 'public'
    `)

    this.schema.createTable('invade_group_member', (t) => {
      t.uuid('group_id').notNullable().references('id').inTable('invade_group').onDelete('CASCADE')
      t.text('puuid').notNullable().references('puuid').inTable('riot_player').onDelete('CASCADE')
      t.timestamp('added_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['group_id', 'puuid'])
    })
    // The groups a League account is in (who may see a private group).
    this.schema.raw(`CREATE INDEX invade_group_member_puuid_idx ON invade_group_member (puuid)`)
  }

  async down() {
    this.schema.dropTableIfExists('invade_group_member')
    this.schema.dropTableIfExists('invade_group')
  }
}
