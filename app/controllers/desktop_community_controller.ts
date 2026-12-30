import type { HttpContext } from '@adonisjs/core/http'
import accountService from '#services/accounts/account_service'
import { AccountError } from '#services/accounts/errors'
import rateLimiter from '#services/desktop/rate_limiter'
import { DesktopException } from '#exceptions/desktop_exception'
import type { SignedIn } from '#services/accounts/session_service'
import communityPeople from '#services/community/people'
import communityItems from '#services/community/items'
import communityActions from '#services/community/actions'
import communityCircle from '#services/community/circle'
import discover from '#services/community/discover'
import recommend from '#services/community/recommend'
import notify from '#services/community/notify'
import privacyService from '#services/community/privacy'
import communityGroups, { DUO_PERIODS, DUO_QUEUES } from '#services/community/groups'
import { BOARD_PERIODS } from '#services/community/group_board'
import { FEED_TABS, type FeedTab } from '#services/community/types'

/**
 * Per device, per window (seconds, default an hour) (docs/desktop-sync.md §15). Reads are many
 * (the feed pages, the bell's count); writes are what a person does by hand.
 */
export const COMMUNITY_RATES = {
  read: { bucket: 'community:read:device', limit: 1800 },
  post: { bucket: 'community:post:device', limit: 30 },
  comment: { bucket: 'community:comment:device', limit: 120 },
  gg: { bucket: 'community:gg:device', limit: 600 },
  follow: { bucket: 'community:follow:device', limit: 200 },
  block: { bucket: 'community:block:device', limit: 60 },
  report: { bucket: 'community:report:device', limit: 20 },
  settings: { bucket: 'community:settings:device', limit: 120 },
  presence: { bucket: 'community:presence:device', limit: 240 },
  league: { bucket: 'community:league:device', limit: 10, window: 86_400 },
  /** Player tier lists save as they are edited (§16). */
  tiers: { bucket: 'community:tiers:device', limit: 2400 },
  tiersNew: { bucket: 'community:tiers-new:device', limit: 60 },
  /** Group changes; adding a member may ask Riot for their Riot ID. */
  group: { bucket: 'community:group:device', limit: 120 },
  // Each one posts a message to Discord.
  webhook: { bucket: 'community:group-webhook:device', limit: 20 },
} as const

type Rate = (typeof COMMUNITY_RATES)[keyof typeof COMMUNITY_RATES]

/**
 * Runs `work` for the Invade account the device is connected to: the device's limit first, then
 * the account (403 `E_NOT_CONNECTED`, `E_ACCOUNT_SUSPENDED`); account refusals keep their status
 * and code in the desktop routes' error shape. Answers are never cached.
 */
export async function run<T>(ctx: HttpContext, rate: Rate, work: (user: SignedIn) => Promise<T>) {
  if (!ctx.desktopDevice) throw DesktopException.unauthorized()
  const window = 'window' in rate ? rate.window : 3600
  const allowed = await rateLimiter.hit(rate.bucket, ctx.desktopDevice.id, rate.limit, window)
  if (!allowed.allowed) throw DesktopException.rateLimited(allowed.retryAfter)
  ctx.response.header('Cache-Control', 'no-store')
  try {
    const user = await accountService.deviceUser(ctx.desktopDevice.id)
    if (!user) throw AccountError.notConnected()
    return await work(user)
  } catch (error) {
    if (error instanceof AccountError) {
      throw new DesktopException(error.message, error.status, error.code ?? 'E_ACCOUNT_INVALID')
    }
    throw error
  }
}

const tabOf = (value: unknown): FeedTab =>
  FEED_TABS.includes(value as FeedTab) ? (value as FeedTab) : 'friends'

/** An epoch-ms time from a query string, or null. */
function timeOf(value: unknown) {
  const n = Number(value)
  return Number.isInteger(n) && n > 1_600_000_000_000 && n < 4_000_000_000_000 ? n : null
}

/** The viewer's minutes from UTC (`offset`, 14 hours at most either way). */
function offsetOf(ctx: HttpContext) {
  const offset = Number(ctx.request.input('offset', 0))
  if (!Number.isInteger(offset) || Math.abs(offset) > 14 * 60) {
    throw AccountError.invalid('Give your time offset in minutes.')
  }
  return offset
}

/** A member's PUUID to show only their games of a group, or none. */
function playerOf(value: unknown) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{40,100}$/.test(value) ? value : null
}

/**
 * The community in the desktop app (docs/desktop-sync.md §15): the feed and its posts, comments
 * and GGs, notifications, people, search, the rail, privacy, League friends and presence. Signed
 * device routes, for the connected Invade account only.
 */
export default class DesktopCommunityController {
  async me(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, async (user) => {
      const me = await communityPeople.one(user.id, user.id)
      return { ...me, unread: await notify.unread(user.id) }
    })
  }

  /** A page of a tab; with `since`, only what is newer (the "Show N new" bar). */
  async feed(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, async (user) => {
      const tab = tabOf(ctx.request.input('tab'))
      const filter = communityItems.filterOf(ctx.request.input('filter'))
      const since = timeOf(ctx.request.input('since'))
      if (since !== null) {
        // Recommended has no "new": its order is not by time.
        if (tab === 'recommended') return { items: [], next: null }
        return communityItems.friends(user.id, { filter, since })
      }
      const cursor = ctx.request.input('cursor')
      return tab === 'recommended'
        ? recommend.page(user.id, filter, cursor)
        : communityItems.friends(user.id, { filter, cursor })
    })
  }

  async personItems(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityItems.ofPerson(String(ctx.params.id), user.id, ctx.request.input('cursor'))
    )
  }

  async item(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => discover.item(user, ctx.params.id))
  }

  async post(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.post, async (user) => {
      const body = ctx.request.body()
      const item = await communityItems.post(user, body)
      return ctx.response.created(item)
    })
  }

  async removeItem(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.post, async (user) => {
      await communityItems.remove(user, ctx.params.id)
      return ctx.response.noContent()
    })
  }

  async comments(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityActions.comments(user, ctx.request.input('item'))
    )
  }

  async comment(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.comment, async (user) => {
      const comment = await communityActions.comment(user, ctx.request.body())
      return ctx.response.created(comment)
    })
  }

  async removeComment(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.comment, async (user) => {
      await communityActions.deleteComment(user, ctx.params.id)
      return ctx.response.noContent()
    })
  }

  async gg(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.gg, (user) => communityActions.gg(user, ctx.request.body()))
  }

  async report(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.report, async (user) => {
      await communityActions.report(user, ctx.request.body())
      return ctx.response.created({})
    })
  }

  async game(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      discover.game(user, { matchId: ctx.params.matchId })
    )
  }

  async follow(ctx: HttpContext) {
    const on = ctx.request.method() === 'PUT'
    return run(ctx, COMMUNITY_RATES.follow, async (user) => {
      await communityActions.follow(user, ctx.params.id, on)
      return ctx.response.noContent()
    })
  }

  async request(ctx: HttpContext) {
    const yes = ctx.request.method() === 'PUT'
    return run(ctx, COMMUNITY_RATES.follow, async (user) => {
      await communityActions.answerRequest(user, ctx.params.id, yes)
      return ctx.response.noContent()
    })
  }

  async block(ctx: HttpContext) {
    const on = ctx.request.method() === 'PUT'
    return run(ctx, COMMUNITY_RATES.block, async (user) => {
      await communityActions.block(user, ctx.params.id, on)
      return ctx.response.noContent()
    })
  }

  /** The people the person blocked, newest first. */
  async blocks(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => communityPeople.blockedBy(user.id))
  }

  async people(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => communityCircle.people(user))
  }

  async card(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityCircle.card(user.id, String(ctx.params.id))
    )
  }

  /** The person's Invade profile: what they put forward, for their profile in the app. */
  async profile(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityCircle.profile(user, String(ctx.params.id))
    )
  }

  async matchLeague(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.league, (user) =>
      communityCircle.matchLeague(user, ctx.request.body())
    )
  }

  async forgetLeague(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.settings, async (user) => {
      await communityCircle.forgetLeague(user.id)
      return ctx.response.noContent()
    })
  }

  async notifications(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      notify.page(user.id, ctx.request.input('cursor'))
    )
  }

  async unread(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, async (user) => ({ count: await notify.unread(user.id) }))
  }

  async markRead(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.settings, async (user) => {
      await notify.markRead(user.id)
      return ctx.response.noContent()
    })
  }

  async markOneRead(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.settings, async (user) => {
      await notify.markOne(user.id, ctx.params.id)
      return ctx.response.noContent()
    })
  }

  async search(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => discover.search(user, ctx.request.input('q')))
  }

  async rail(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => discover.rail(user))
  }

  async privacy(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => privacyService.of(user.id))
  }

  async setPrivacy(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.settings, (user) =>
      privacyService.set(user.id, ctx.request.body())
    )
  }

  async mentionable(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => communityCircle.mentionable(user))
  }

  async myClips(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => discover.myClips(user))
  }

  async clipThread(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityActions.clipThread(user, ctx.params.id)
    )
  }

  async clipMedia(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => communityActions.clipMedia(user, ctx.params.id))
  }

  async clipAudience(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.settings, async (user) => {
      await communityActions.clipAudience(user, ctx.params.id, ctx.request.input('visibility'))
      return ctx.response.noContent()
    })
  }

  async clips(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      discover.clipsOf(user, ctx.request.input('puuid'))
    )
  }

  async myGames(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => discover.myGames(user))
  }

  async presence(ctx: HttpContext) {
    const on = ctx.request.method() === 'PUT'
    return run(ctx, COMMUNITY_RATES.presence, async (user) => {
      await communityCircle.setPresence(user, on ? ctx.request.body() : null)
      return ctx.response.noContent()
    })
  }
  // --- groups (§15.7) ---------------------------------------------------------------------

  async groups(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => communityGroups.list(user.id))
  }

  async group(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityGroups.show(String(ctx.params.id), user.id)
    )
  }

  async createGroup(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, async (user) => {
      const group = await communityGroups.create(user.id, ctx.request.body())
      return ctx.response.created(group)
    })
  }

  async updateGroup(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.update(String(ctx.params.id), user.id, ctx.request.body())
    )
  }

  async removeGroup(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, async (user) => {
      await communityGroups.remove(String(ctx.params.id), user.id)
      return ctx.response.noContent()
    })
  }

  async addGroupMember(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.addMember(String(ctx.params.id), user.id, ctx.request.body())
    )
  }

  async removeGroupMember(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.removeMember(String(ctx.params.id), user.id, String(ctx.params.puuid))
    )
  }

  async setGroupWebhook(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.setWebhook(String(ctx.params.id), user.id, ctx.request.body())
    )
  }

  async clearGroupWebhook(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.clearWebhook(String(ctx.params.id), user.id)
    )
  }

  async testGroupWebhook(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.testWebhook(String(ctx.params.id), user.id)
    )
  }

  async sendGroupRecap(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.sendRecap(String(ctx.params.id), user.id, ctx.request.input('kind'))
    )
  }

  async setGroupPosts(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.setPosts(String(ctx.params.id), user.id, ctx.request.body())
    )
  }

  async groupPostsPreview(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.preview(String(ctx.params.id), user.id, ctx.request.input('locale'))
    )
  }

  async groupDiscordInstall(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.discordInstall(String(ctx.params.id), user.id)
    )
  }

  async groupDiscordChannels(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.discordChannels(String(ctx.params.id), user.id)
    )
  }

  async setGroupDiscordChannel(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, (user) =>
      communityGroups.setDiscordChannel(String(ctx.params.id), user.id, ctx.request.body())
    )
  }

  async groupGames(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityGroups.games(
        String(ctx.params.id),
        user.id,
        timeOf(ctx.request.input('before')),
        playerOf(ctx.request.input('player'))
      )
    )
  }

  async groupStats(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => {
      const period = ctx.request.input('period', 'season')
      const queue = ctx.request.input('queue', 'all')
      const offset = Number(ctx.request.input('offset', 0))
      if (
        !DUO_PERIODS.includes(period) ||
        !Object.hasOwn(DUO_QUEUES, queue) ||
        !Number.isInteger(offset) ||
        Math.abs(offset) > 14 * 60
      ) {
        throw AccountError.invalid('Choose a period and a queue.')
      }
      return communityGroups.stats(String(ctx.params.id), user.id, period, queue, offset)
    })
  }

  async groupBoard(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => {
      const period = ctx.request.input('period', 'week')
      const offset = Number(ctx.request.input('offset', 0))
      if (
        !BOARD_PERIODS.includes(period) ||
        !Number.isInteger(offset) ||
        Math.abs(offset) > 14 * 60
      ) {
        throw AccountError.invalid('Choose a period.')
      }
      return communityGroups.board(String(ctx.params.id), user.id, period, offset)
    })
  }

  async groupChallenge(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityGroups.challenge(String(ctx.params.id), user.id, offsetOf(ctx))
    )
  }

  async createGroupChallenge(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.webhook, async (user) => {
      const made = await communityGroups.createChallenge(
        String(ctx.params.id),
        user.id,
        ctx.request.body(),
        offsetOf(ctx)
      )
      return ctx.response.created(made)
    })
  }

  async cancelGroupChallenge(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.group, (user) =>
      communityGroups.cancelChallenge(String(ctx.params.id), user.id, offsetOf(ctx))
    )
  }

  async groupFeed(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) =>
      communityItems.ofGroup(String(ctx.params.id), user.id, ctx.request.input('cursor'))
    )
  }
}
