import env from '#start/env'
import { accountOrigin } from '#services/accounts/session_service'
import { SITE_ORIGIN } from '#services/sitemap'

/**
 * Whether the site shows the feed: its page, its menu entry and their JSON routes. invade.lol waits
 * until the desktop app ships it too; a site that lives elsewhere (`ACCOUNT_ORIGIN`: the
 * preproduction, a local server) has it. `FEED_ENABLED` decides for either. The desktop app's own
 * routes (docs/desktop-sync.md §15) are not concerned.
 */
export const feedEnabled = () => env.get('FEED_ENABLED') ?? accountOrigin() !== SITE_ORIGIN
