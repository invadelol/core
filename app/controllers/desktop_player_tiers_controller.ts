import type { HttpContext } from '@adonisjs/core/http'
import { COMMUNITY_RATES, run } from '#controllers/desktop_community_controller'
import communityPeople from '#services/community/people'
import { playedBy } from '#services/player_tiers/champions'
import playerTierLists from '#services/player_tiers/player_tiers'
import { PLAYER_TIER_LIMITS } from '../../inertia/lib/player_tiers.js'

/**
 * Player tier lists in the desktop app (docs/desktop-sync.md §16): the connected account's own,
 * edited there as on the site, and the one another person pinned on their profile. The app has
 * its own champion names and roles; the server says which champions the person plays.
 */
export default class DesktopPlayerTiersController {
  async index(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, async (user) => {
      const [lists, played] = await Promise.all([
        playerTierLists.of(user.id, user.id),
        playedBy(user.id),
      ])
      return { lists, played, limits: PLAYER_TIER_LIMITS }
    })
  }

  async show(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, (user) => playerTierLists.mine(user, ctx.params.id))
  }

  /**
   * The list a person pinned: by their account id, or the API PUUID of a League account they show
   * on their profile. `{ list: null }` when there is none this person may see.
   */
  async pinned(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.read, async (user) => {
      const id = await communityPeople.resolve(String(ctx.params.person))
      return { list: id ? await playerTierLists.pinned(id, user.id) : null }
    })
  }

  async create(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.tiersNew, async (user) =>
      ctx.response.created(await playerTierLists.create(user, ctx.request.body()))
    )
  }

  async save(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.tiers, (user) =>
      playerTierLists.save(user, ctx.params.id, ctx.request.body())
    )
  }

  async visibility(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.tiers, (user) =>
      playerTierLists.show(user, ctx.params.id, ctx.request.input('visibility'))
    )
  }

  async pin(ctx: HttpContext) {
    const on = ctx.request.method() === 'PUT'
    return run(ctx, COMMUNITY_RATES.tiers, (user) =>
      playerTierLists.pin(
        user,
        ctx.params.id,
        on,
        on ? (ctx.request.input('visibility') ?? undefined) : undefined
      )
    )
  }

  async destroy(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.tiers, async (user) => {
      await playerTierLists.remove(user, ctx.params.id)
      return ctx.response.noContent()
    })
  }

  async report(ctx: HttpContext) {
    return run(ctx, COMMUNITY_RATES.report, async (user) => {
      await playerTierLists.report(user, ctx.params.id, ctx.request.only(['reason', 'note']))
      return ctx.response.created({})
    })
  }
}
