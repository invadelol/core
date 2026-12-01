import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import clickhouse from 'adonisjs-clickhouse/services/main'
import { PUUID_NAME_SELECT, PUUID_NAME_WHERE } from '#services/player_identity'

/**
 * The PUUID ranges a backfill walks: `participants` is sorted by PUUID, so each range reads only
 * its own slice of the table. PUUIDs are base64url (`-`, `0-9`, `A-Z`, `_`, `a-z`, in byte order);
 * the first range also takes anything below `-`, the last anything above `z`.
 */
export function puuidRanges(): [string | null, string | null][] {
  const alphabet = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz'
  return [...alphabet].map((c, i) => [i ? c : null, alphabet[i + 1] ?? null])
}

/**
 * Fills `puuid_names` (ClickHouse migration 0016) from the games stored before its view existed:
 * which Riot ID each PUUID played under, so a player's games are found under every Riot key.
 *
 * Run once, after the migration (the view then keeps it current). Reads `participants` one PUUID
 * range at a time (64 ranges, each its own slice of the sorting key) with a few threads and a
 * pause between ranges, so the site keeps its share of ClickHouse. Safe to re-run or resume
 * (`--from`): a row counted twice merges into one.
 */
export default class IdentityBackfill extends BaseCommand {
  static commandName = 'identity:backfill'
  static description = "Fill puuid_names from the stored games' Riot IDs"

  static options: CommandOptions = { startApp: true }

  @flags.number({ description: 'ClickHouse threads per range (default 4)' })
  declare threads?: number

  @flags.number({ description: 'Pause between ranges, in ms (default 2000)' })
  declare pause?: number

  @flags.string({ description: 'Start at the range that begins with this character' })
  declare from?: string

  async run() {
    const ranges = puuidRanges()
    const start = this.from ? ranges.findIndex(([lo]) => (lo ?? '') === this.from) : 0
    if (start < 0) {
      this.logger.error(`no range starts with "${this.from}"`)
      this.exitCode = 1
      return
    }
    const threads = Math.min(8, Math.max(1, this.threads ?? 4))
    const began = Date.now()
    let added = 0
    for (const [lo, hi] of ranges.slice(start)) {
      const t = Date.now()
      const bounds = [
        lo === null ? null : `puuid >= {lo:String}`,
        hi === null ? null : `puuid < {hi:String}`,
      ].filter(Boolean)
      const result = await clickhouse.command({
        query: `
          INSERT INTO puuid_names
          SELECT ${PUUID_NAME_SELECT}
          FROM participants
          WHERE ${[PUUID_NAME_WHERE, ...bounds].join(' AND ')}
          GROUP BY name_key, platform, puuid`,
        query_params: { lo: lo ?? '', hi: hi ?? '' },
        clickhouse_settings: { max_threads: threads, send_progress_in_http_headers: 0 },
      })
      const written = Number(
        (result as { summary?: { written_rows?: string } }).summary?.written_rows ?? 0
      )
      added += written
      this.logger.info(
        `${lo ?? '…'}–${hi ?? '…'}: ${written} rows in ${((Date.now() - t) / 1000).toFixed(1)} s`
      )
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, this.pause ?? 2000)))
    }
    this.logger.success(
      `${added} rows in ${((Date.now() - began) / 1000).toFixed(0)} s; merges fold them by Riot ID and PUUID`
    )
  }
}
