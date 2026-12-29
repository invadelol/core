import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Where each clip's smaller copy is (`app/services/clips/compression.ts`): null while it waits,
 * `working`, `swapped` (served, the upload still kept), `smaller` (the upload gone), `original`
 * (the upload stays). Additive and safe on a live database: new nullable columns and a constant
 * default, no row rewritten. Clips already online wait, and are made smaller in turn.
 */
export default class AddClipCompression extends BaseSchema {
  async up() {
    this.schema.raw(`
      ALTER TABLE invade_clip
        ADD COLUMN IF NOT EXISTS encode text NULL,
        ADD COLUMN IF NOT EXISTS encode_tries smallint NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS encode_started_at timestamptz NULL,
        ADD COLUMN IF NOT EXISTS encoded_at timestamptz NULL,
        ADD COLUMN IF NOT EXISTS upload_bytes bigint NULL,
        DROP CONSTRAINT IF EXISTS invade_clip_encode,
        ADD CONSTRAINT invade_clip_encode
          CHECK (encode IN ('working', 'swapped', 'smaller', 'original'))
    `)
    this.schema.raw(
      `CREATE INDEX IF NOT EXISTS invade_clip_encode_waiting ON invade_clip (ready_at)
         WHERE status = 'ready' AND (encode IS NULL OR encode IN ('working', 'swapped'))`
    )
  }

  async down() {
    this.schema.raw(`DROP INDEX IF EXISTS invade_clip_encode_waiting`)
    this.schema.raw(`
      ALTER TABLE invade_clip
        DROP CONSTRAINT IF EXISTS invade_clip_encode,
        DROP COLUMN IF EXISTS upload_bytes,
        DROP COLUMN IF EXISTS encoded_at,
        DROP COLUMN IF EXISTS encode_started_at,
        DROP COLUMN IF EXISTS encode_tries,
        DROP COLUMN IF EXISTS encode
    `)
  }
}
