import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A League account's LP changes by time: the feed's "LP since Monday" reads one short range per
 * account. Built without blocking writes (`CONCURRENTLY`, outside a transaction).
 */
export default class AddLpChangeTimeIndex extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.schema.raw(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS lp_change_puuid_after_idx
      ON lp_change (puuid, after_at DESC)
    `)
  }

  async down() {
    this.schema.raw('DROP INDEX CONCURRENTLY IF EXISTS lp_change_puuid_after_idx')
  }
}
