import { errors, type HttpContext } from '@adonisjs/core/http'
import { feedEnabled } from '#services/community/feed_switch'
import communityItems from '#services/community/items'
import communityActions from '#services/community/actions'
import communityPeople from '#services/community/people'
import discover from '#services/community/discover'
import recommend from '#services/community/recommend'
import { AccountError } from '#services/accounts/errors'
import { browserWriter, writeLimiter } from '#services/profiles/browser_writes'
import { FEED_TABS, type FeedTab } from '#services/community/types'
import championStatsService from '#services/champion_stats_service'

/** Feed reads per person and hour from the site: the pages, Show more, a tab or filter changed. */
const READS_PER_HOUR = 1800

const tabOf = (value: unknown): FeedTab =>
  FEED_TABS.includes(value as FeedTab) ? (value as FeedTab) : 'friends'

/** Where the feed is off (feed_switch.ts), its routes do not exist. */
function feedOnly({ request }: HttpContext) {
  if (!feedEnabled()) throw new errors.E_ROUTE_NOT_FOUND([request.method(), request.url()])
}

/**
 * The feed on invade.lol (`/feed`): the signed-in person's Friends and Recommended tabs, the same
 * items, GGs and posts as the desktop app's (the community services of docs/desktop-sync.md §15),
 * with the rail beside them. Signed out, the page asks to sign in first.
 */
export default class FeedController {
  async page(ctx: HttpContext) {
    feedOnly(ctx)
    const user = ctx.invadeUser
    if (!user) {
      return ctx.response.redirect(`/signin?next=${encodeURIComponent(ctx.request.url(true))}`)
    }
    const tab = tabOf(ctx.request.input('tab'))
    const filter = communityItems.filterOf(ctx.request.input('filter'))
    const [page, rail, people, champions] = await Promise.all([
      tab === 'recommended'
        ? recommend.page(user.id, filter)
        : communityItems.friends(user.id, { filter }),
      discover.rail(user).catch(() => null),
      communityPeople.byIds(new Set([user.id]), user.id),
      championStatsService.champions().catch(() => []),
    ])
    ctx.response.header('Cache-Control', 'no-store')
    return ctx.inertia.render('feed/show', {
      tab,
      filter,
      page,
      rail,
      me: people.get(user.id) ?? null,
      names: Object.fromEntries(champions.map((c) => [c.id, c.name])),
      robots: 'noindex, nofollow',
    })
  }

  /** `GET /api/feed?tab=&filter=&cursor=`: the next page of a tab. */
  async list(ctx: HttpContext) {
    feedOnly(ctx)
    const user = ctx.invadeUser
    if (!user) throw AccountError.signedOut()
    const hit = await writeLimiter.hit('feed:reads:user', user.id, READS_PER_HOUR)
    if (!hit.allowed) throw AccountError.rateLimited(hit.retryAfter)
    ctx.response.header('Cache-Control', 'no-store')
    const filter = communityItems.filterOf(ctx.request.input('filter'))
    const cursor = ctx.request.input('cursor')
    return tabOf(ctx.request.input('tab')) === 'recommended'
      ? recommend.page(user.id, filter, cursor)
      : communityItems.friends(user.id, { filter, cursor })
  }

  /** `POST /api/feed/gg`: `{ item, comment?, on }`, a GG given or taken back. */
  async gg(ctx: HttpContext) {
    feedOnly(ctx)
    const user = await browserWriter(ctx)
    return communityActions.gg(user, ctx.request.body())
  }

  /** `POST /api/feed/posts`: `{ text, audience }`, a few words to the feed. */
  async post(ctx: HttpContext) {
    feedOnly(ctx)
    const user = await browserWriter(ctx)
    const body = ctx.request.body()
    const item = await communityItems.post(user, { text: body.text, audience: body.audience })
    return ctx.response.created(item)
  }
}
