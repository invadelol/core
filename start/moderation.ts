import app from '@adonisjs/core/services/app'
import { startRemovalSweep } from '#services/moderation/sweep'
import { startFeedJobs } from '#services/community/generator'
import { startClipGameJobs } from '#services/clips/clip_game'
import { startClipCompression } from '#services/clips/compression'
import { startGroupPosts } from '#services/community/group_posts'
import env from '#start/env'

/** What the team took down is deleted for good once it can no longer be restored (production). */
if (app.inProduction) {
  startRemovalSweep()
  // The feed's catch-up of uploaded games and the followed pros' games.
  startFeedJobs()
  // The games of clips posted before core stored them: linked once Riot gives them.
  startClipGameJobs()
  // Posted clips made smaller, and the uploads they replaced deleted (CLIPS_ENCODE).
  startClipCompression()
}

/** Groups' ranked games to their Discord channels: production, or a server that asks for it. */
if (app.inProduction || env.get('GROUP_WEBHOOKS_ENABLED')) startGroupPosts()
