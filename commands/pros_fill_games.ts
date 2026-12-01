import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { fillProGames } from '#services/pro_games_sync'

/**
 * Fills `pro_games` (ClickHouse migration 0017) with the pros' stored solo queue games of the
 * last 30 days. Run once after the migration; the view and the site's sync keep it current.
 * One read of the pros' slice of `participants`; safe to re-run (rows merge).
 */
export default class ProsFillGames extends BaseCommand {
  static commandName = 'pros:fill-games'
  static description = "Fill pro_games with the pros' stored games of the last 30 days"

  static options: CommandOptions = { startApp: true }

  @flags.number({ description: 'ClickHouse threads (default 2)' })
  declare threads?: number

  async run() {
    const began = Date.now()
    const written = await fillProGames(null, Math.min(8, Math.max(1, this.threads ?? 2)))
    this.logger.success(`${written} rows in ${((Date.now() - began) / 1000).toFixed(1)} s`)
  }
}
