import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * What a sign-in says of the person besides their id and name: the e-mail address the provider has
 * verified (to reach them about their account), their username, full name, picture and language
 * there. Null until their next sign-in, or when the provider does not give it. Additive and safe on
 * a live database: nullable columns, no row changes. They go with the identity when the account is
 * deleted.
 */
export default class AddIdentityDetails extends BaseSchema {
  async up() {
    this.schema.raw(`
      ALTER TABLE invade_identity
        ADD COLUMN IF NOT EXISTS email varchar(320),
        ADD COLUMN IF NOT EXISTS username varchar(100),
        ADD COLUMN IF NOT EXISTS full_name varchar(200),
        ADD COLUMN IF NOT EXISTS avatar_url varchar(500),
        ADD COLUMN IF NOT EXISTS locale varchar(16)
    `)
  }

  async down() {
    this.schema.raw(`
      ALTER TABLE invade_identity
        DROP COLUMN IF EXISTS email,
        DROP COLUMN IF EXISTS username,
        DROP COLUMN IF EXISTS full_name,
        DROP COLUMN IF EXISTS avatar_url,
        DROP COLUMN IF EXISTS locale
    `)
  }
}
