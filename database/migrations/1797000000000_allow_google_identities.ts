import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A person may sign in with Google as well as Discord. Widens a check only: additive and safe on a
 * live database, no row changes.
 */
export default class AllowGoogleIdentities extends BaseSchema {
  async up() {
    this.schema.raw(`
      ALTER TABLE invade_identity
        DROP CONSTRAINT IF EXISTS invade_identity_provider,
        ADD CONSTRAINT invade_identity_provider CHECK (provider IN ('discord', 'google'))
    `)
  }

  async down() {
    this.schema.raw(`DELETE FROM invade_identity WHERE provider = 'google'`)
    this.schema.raw(`
      ALTER TABLE invade_identity
        DROP CONSTRAINT IF EXISTS invade_identity_provider,
        ADD CONSTRAINT invade_identity_provider CHECK (provider IN ('discord'))
    `)
  }
}
