import app from '@adonisjs/core/services/app'
import { startCellCounter } from '#services/stats_cells'
import { startStatsWarmer } from '#services/stats_warmer'
import { startRankSnapshots } from '#services/pro_ladder_service'
import { startProGamesSync } from '#services/pro_games_sync'
import { announceChanges } from '#services/indexnow'

/**
 * The patches are counted into the stats cells (the next one before it is shown), the default
 * champion pages answered before the first visitor asks, the pros' ranks kept an hour at a
 * time for their moves of the last 24 hours, the games of newly linked pro accounts added to
 * the champion pages' pro games, and the pages a release or a patch changed sent to IndexNow
 * when its key is set (production only).
 */
if (app.inProduction) {
  startCellCounter()
  startStatsWarmer()
  startRankSnapshots()
  startProGamesSync()
  announceChanges()
}
