import type { HttpContext } from '@adonisjs/core/http'
import { limit, sameOrigin, signedIn } from '#controllers/account_controller'
import { accountOrigin, type SignedIn } from '#services/accounts/session_service'
import { REPORTS_PER_HOUR } from '#services/moderation/reports'
import { playerTierCard } from '#services/og/player_tier_card'
import { RENDERER } from '#services/og/version'
import { notFoundPage } from '#services/page_meta'
import { championRoster, pickerChampions, playedBy } from '#services/player_tiers/champions'
import playerTierLists, { tierListPath } from '#services/player_tiers/player_tiers'
import profileService from '#services/profiles/profile_service'
import { loadPeople } from '#services/profiles/people'
import followService from '#services/social/follows'
import {
  PLAYER_TIER_LIMITS,
  championsIn,
  type PlayerTierList,
  type TierAuthor,
} from '../../inertia/lib/player_tiers.js'

/** Saves follow the editing: many small ones, far from what a script would send. */
const WRITES_PER_HOUR = 2400
const NEW_PER_HOUR = 60

const names = async (lists: PlayerTierList[]) => {
  const roster = await championRoster().catch(() => new Map<number, string>())
  const ids = new Set(lists.flatMap((l) => l.rows.flatMap((r) => r.champions)))
  return Object.fromEntries([...ids].map((id) => [id, roster.get(id) ?? '']))
}

/** The first champions of a list in words: "Ahri, Orianna, Syndra and 9 more". */
function inWords(list: PlayerTierList, named: Record<number, string>) {
  const all = list.rows.flatMap((r) => r.champions)
  const first = all
    .slice(0, 5)
    .map((id) => named[id])
    .filter(Boolean)
  const rest = all.length - first.length
  return first.length ? `${first.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.` : ''
}

/**
 * Player tier lists on the site: a list's page (read, or edited in place by its owner), a
 * person's lists, a new one, the link preview, and the owner's writes. They are what a person
 * says they play, never the site's statistics (`tier_lists_controller.ts`).
 */
export default class PlayerTiersController {
  async page(ctx: HttpContext) {
    const found = await playerTierLists.find(ctx.params.id, ctx.invadeUser?.id ?? null)
    if (!found) return notFoundPage(ctx)
    const { list, author, mine } = found
    // The list decides whose it is: an old handle or another one in the address leads there.
    if (ctx.params.handle !== author.handle) {
      return ctx.response.redirect(tierListPath(author.handle, list.id), true, 302)
    }
    ctx.response.header('Cache-Control', 'private, no-cache')
    const [named, follow, editor] = await Promise.all([
      names([list]),
      followService.state(ctx.invadeUser?.id ?? null, 'user', author.id),
      mine ? this.editor(ctx.invadeUser!) : null,
    ])
    const description = `${author.name} says what they play: ${inWords(list, named) || 'nothing yet.'}`
    return ctx.inertia.render('player_tiers/list', {
      list,
      author,
      names: named,
      follow,
      editor,
      ...(list.visibility === 'everyone' && championsIn(list.rows)
        ? {}
        : { robots: 'noindex, nofollow' }),
      social: {
        type: 'website',
        title: `${list.name}, ${author.name}’s tier list`,
        description,
        url: list.url,
        canonical: list.url,
        image: `${accountOrigin()}/og/player-tiers/${list.id}.jpg?v=${RENDERER}.${list.revision}`,
        imageType: 'image/jpeg',
        alt: `${author.name}’s champion tier list`,
      },
    })
  }

  /** `/u/<handle>/tier-lists`: the lists this visitor may see. */
  async index(ctx: HttpContext) {
    const user = await profileService.findByHandle(String(ctx.params.handle).toLowerCase())
    const people = await loadPeople(user ? [user.id] : [])
    const person = user ? people.get(user.id) : null
    if (!person) return notFoundPage(ctx)
    ctx.response.header('Cache-Control', 'private, no-cache')
    const viewerId = ctx.invadeUser?.id ?? null
    const lists = await playerTierLists.of(person.id, viewerId)
    const owner = viewerId === person.id
    const author: TierAuthor = {
      id: person.id,
      name: person.name,
      handle: person.handle,
      avatarUrl: person.avatarUrl,
    }
    return ctx.inertia.render('player_tiers/lists', {
      author,
      owner,
      lists,
      names: await names(lists),
      room: owner ? PLAYER_TIER_LIMITS.lists - lists.length : 0,
      robots: 'noindex, follow',
    })
  }

  /** `/account/tier-lists/new`: an empty list, kept on the account from its first champion. */
  async fresh(ctx: HttpContext) {
    if (!ctx.invadeUser) return ctx.response.redirect('/signin?next=/account/tier-lists/new')
    const people = await loadPeople([ctx.invadeUser.id])
    const person = people.get(ctx.invadeUser.id)
    if (!person) return notFoundPage(ctx)
    ctx.response.header('Cache-Control', 'private, no-cache')
    return ctx.inertia.render('player_tiers/list', {
      list: null,
      author: {
        id: person.id,
        name: person.name,
        handle: person.handle,
        avatarUrl: person.avatarUrl,
      },
      names: {},
      follow: null,
      editor: await this.editor(ctx.invadeUser),
      robots: 'noindex, nofollow',
    })
  }

  /** `/og/player-tiers/<id>.jpg`: what a stranger with the link may see, so never a private one. */
  async preview({ params, response }: HttpContext) {
    const id = /^([A-Za-z0-9]{10})\.jpg$/.exec(String(params.file ?? ''))?.[1]
    const found = id ? await playerTierLists.find(id, null) : null
    if (!found) return response.notFound()
    response.header('Content-Type', 'image/jpeg')
    // Short: a list made private must not live on in a shared cache.
    response.header('Cache-Control', 'public, max-age=600')
    return response.send(await playerTierCard(found.list, found.author, await names([found.list])))
  }

  async show(ctx: HttpContext) {
    const user = signedIn(ctx)
    ctx.response.header('Cache-Control', 'no-store')
    return ctx.response.ok(await playerTierLists.mine(user, ctx.params.id))
  }

  async create(ctx: HttpContext) {
    const user = await this.writer(ctx)
    await limit('tiers-new:user', user.id, NEW_PER_HOUR)
    return ctx.response.created(await playerTierLists.create(user, ctx.request.body()))
  }

  async save(ctx: HttpContext) {
    const user = await this.writer(ctx)
    return ctx.response.ok(await playerTierLists.save(user, ctx.params.id, ctx.request.body()))
  }

  async visibility(ctx: HttpContext) {
    const user = await this.writer(ctx)
    return ctx.response.ok(
      await playerTierLists.show(user, ctx.params.id, ctx.request.input('visibility'))
    )
  }

  async pin(ctx: HttpContext) {
    const user = await this.writer(ctx)
    const on = ctx.request.method() === 'PUT'
    return ctx.response.ok(
      await playerTierLists.pin(
        user,
        ctx.params.id,
        on,
        on ? (ctx.request.input('visibility') ?? undefined) : undefined
      )
    )
  }

  async destroy(ctx: HttpContext) {
    const user = await this.writer(ctx)
    await playerTierLists.remove(user, ctx.params.id)
    return ctx.response.noContent()
  }

  async report(ctx: HttpContext) {
    const user = await this.writer(ctx)
    await limit('reports:user', user.id, REPORTS_PER_HOUR)
    await playerTierLists.report(user, ctx.params.id, ctx.request.only(['reason', 'note']))
    return ctx.response.created({ reported: true })
  }

  private async writer(ctx: HttpContext): Promise<SignedIn> {
    sameOrigin(ctx)
    const user = signedIn(ctx)
    await limit('tiers:user', user.id, WRITES_PER_HOUR)
    ctx.response.header('Cache-Control', 'no-store')
    return user
  }

  /** What the editor offers: every champion, and the person's own first. */
  private async editor(user: SignedIn) {
    const [champions, played] = await Promise.all([
      pickerChampions().catch(() => []),
      playedBy(user.id),
    ])
    return { userId: user.id, champions, played }
  }
}
