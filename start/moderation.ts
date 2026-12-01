import app from '@adonisjs/core/services/app'
import { startRemovalSweep } from '#services/moderation/sweep'
import { startFeedJobs } from '#services/community/generator'

/** What the team took down is deleted for good once it can no longer be restored (production). */
if (app.inProduction) {
  startRemovalSweep()
  // The feed's catch-up of uploaded games and the followed pros' games.
  startFeedJobs()
}
