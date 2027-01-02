import { createHash } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import riotAssets from '#services/riot/assets'
import communityPages from '#services/community_page_service'
import { FixedWindowLimiter } from '#services/desktop/rate_limiter'
import { challengeCard, communityCard } from '#services/og/community_cards'
import { meta, ORIGIN } from '#services/page_meta'
import { accountOrigin } from '#services/accounts/session_service'
import { UUID } from '#services/social/cards'
import { ByteCache } from '#utils/byte_cache'
import {
  BOARD_PERIODS,
  daysWord,
  rankWord,
  signedLp,
  type BoardPeriod,
  type Challenge,
} from '../../inertia/lib/community.js'

/** Views of these pages from one address. Tests give it a prefix of their own. */
export const communityViews = new FixedWindowLimiter('community:view:')
/** Per minute: a person moving through the periods and the two pages never gets near it. */
const VIEWS = 120
const CARDS = 60

type Props = Awaited<ReturnType<typeof communityPages.community>>

/** A card a minute old is good enough: a link pasted in a busy channel brings many readers. */
const cards = new ByteCache<Buffer>(12 * 1024 * 1024, 200)
const CARD_MS = 5 * 60_000
const drawing = new Map<string, Promise<Buffer>>()

const art = async (kind: 'centered' | 'profile-icon', id: number | null) => {
  if (id === null) return null
  const asset = await riotAssets.get(kind, String(id)).catch(() => null)
  return asset && !asset.placeholder ? asset.body : null
}

/** The page's share tags on the host that serves it, as a clip's: the nightly site has its own. */
function preview(opts: Parameters<typeof meta>[0]) {
  const { social: tags, description } = meta(opts)
  const here = (address: string) => address.replace(ORIGIN, accountOrigin())
  return {
    description,
    social: {
      ...tags,
      url: here(tags.url),
      canonical: here(tags.canonical),
      image: here(tags.image),
    },
  }
}

const periodOf = (value: unknown): BoardPeriod | null =>
  BOARD_PERIODS.find((p) => p.key === value)?.key ?? null

/** "12 League players ranked by Solo/Duo. Ember leads at Diamond III, 41 LP." */
function communityLine({ community, players }: Props) {
  const first = players[0]
  const count =
    community.players === 1
      ? 'One League player'
      : `${community.players} League players ranked by Solo/Duo`
  if (!first?.rank) return `${community.players ? count : 'A League of Legends community'}.`
  return `${count}. ${first.name} leads at ${rankWord(first.rank)}, ${first.rank.lp} LP.`
}

/** "Krugs +412 LP, Gromps +333 LP. 3 days left." */
function challengeLine(c: Challenge | null) {
  if (!c) return 'No SoloQ challenge yet.'
  const entries = c.players.length
  if (c.status === 'upcoming') return `Starts ${c.startsText}, ${entries} players.`
  const sides = c.teams
    ? [c.teams.a, c.teams.b].sort((a, b) => b.gain - a.gain)
    : c.players.flatMap((p) => (p.gain === null ? [] : [{ name: p.name, gain: p.gain }]))
  const score = sides
    .slice(0, 2)
    .map((s) => `${s.name} ${signedLp(s.gain)} LP`)
    .join(', ')
  const when = c.status === 'done' ? 'It is over.' : `${daysWord(c.days)} left.`
  return score ? `${score}. ${when}` : when
}

/**
 * A community on the site: its page and its SoloQ challenge's, open to anyone when it is public
 * and to its owner and members when it is private. Anyone else gets one page, the same for a
 * private one, one that does not exist and an address that is no id at all. The link previews
 * exist for the public ones only.
 */
export default class CommunitiesController {
  /** `/community/:id` */
  async page(ctx: HttpContext) {
    const { group, page } = await this.open(ctx)
    if (!group) return page
    const props = await communityPages.community(group, periodOf(ctx.request.input('period')))
    const path = `/community/${group.id}`
    const open = group.visibility === 'public'
    return ctx.inertia.render('communities/community', {
      ...props,
      robots: 'noindex',
      ...(open
        ? preview({
            title: group.name,
            description: communityLine(props),
            path,
            image: `/og${path}.jpg`,
            version: this.version(props.players.slice(0, 3)),
            alt: `${group.name}, its first players by Solo/Duo rank`,
          })
        : {}),
    })
  }

  /** `/community/:id/challenge` */
  async challenge(ctx: HttpContext) {
    const { group, page } = await this.open(ctx)
    if (!group) return page
    const props = await communityPages.challenge(group)
    const path = `/community/${group.id}/challenge`
    const open = group.visibility === 'public'
    const c = props.challenge
    return ctx.inertia.render('communities/challenge', {
      ...props,
      robots: 'noindex',
      ...(open
        ? preview({
            title: `${group.name}, SoloQ challenge`,
            description: challengeLine(c),
            path,
            image: `/og${path}.jpg`,
            version: this.version([c?.status, c?.days, c?.teams, c?.players.map((p) => p.gain)]),
            alt: `The SoloQ challenge of ${group.name}`,
          })
        : {}),
    })
  }

  /** `/og/community/:file` and `/og/community/:id/challenge.jpg`: a public community's previews. */
  async card({ params, request, response }: HttpContext) {
    const race = params.id !== undefined
    const id = race ? String(params.id) : /^(.+)\.jpg$/.exec(String(params.file ?? ''))?.[1]
    response.header('Cache-Control', 'no-store')
    if (!id || !UUID.test(id)) return response.notFound()
    const seen = await communityViews.hit('card', request.ip(), CARDS, 60)
    if (!seen.allowed) {
      response.header('Retry-After', String(seen.retryAfter))
      return response.status(429).send('')
    }
    // Asked each time, as a visitor who is not signed in: one made private loses its preview.
    const group = await communityPages.open(id, null)
    if (!group) return response.notFound()
    const key = `${group.id}:${group.name}:${group.crest}:${group.print}:${race}`
    let body = cards.get(key)
    if (!body) {
      let pending = drawing.get(key)
      if (!pending) {
        pending = (race ? this.drawChallenge(group) : this.drawCommunity(group)).finally(() =>
          drawing.delete(key)
        )
        drawing.set(key, pending)
      }
      body = await pending
      cards.set(key, body, body.byteLength, CARD_MS)
    }
    response.header('Content-Type', 'image/jpeg')
    response.header('Cache-Control', 'public, max-age=300')
    return response.send(body)
  }

  private async drawCommunity(group: NonNullable<Awaited<ReturnType<typeof communityPages.open>>>) {
    const { players, community } = await communityPages.community(group, 'season')
    const first = players.filter((p) => p.rank).slice(0, 3)
    const [crest, ...arts] = await Promise.all([
      art('profile-icon', group.crest),
      ...first.map((p) => (p.champion ? art('centered', p.champion) : art('profile-icon', p.icon))),
    ])
    return communityCard({
      name: group.name,
      crest,
      players: community.players,
      first: first.map((p, i) => ({
        name: p.name,
        rank: `${rankWord(p.rank!)}, ${p.rank!.lp} LP`,
        art: arts[i],
      })),
    })
  }

  private async drawChallenge(group: NonNullable<Awaited<ReturnType<typeof communityPages.open>>>) {
    const { challenge: c } = await communityPages.challenge(group)
    const crest = await art('profile-icon', group.crest)
    const sides = !c
      ? []
      : c.teams
        ? (['a', 'b'] as const).map((t) => ({
            name: c.teams![t].name,
            gain: c.teams![t].gain,
            players: c.players.filter((p) => p.team === t),
          }))
        : c.players.slice(0, 2).map((p) => ({ name: p.name, gain: p.gain ?? 0, players: [p] }))
    return challengeCard({
      name: group.name,
      crest,
      line: !c
        ? 'No SoloQ challenge yet'
        : c.status === 'done'
          ? 'SoloQ challenge, final result'
          : 'SoloQ challenge',
      days:
        !c || c.status === 'done'
          ? null
          : {
              value: String(c.days),
              word: `${c.days === 1 ? 'day' : 'days'} ${c.status === 'live' ? 'left' : 'to go'}`,
            },
      sides: await Promise.all(
        sides.map(async (s) => ({
          name: s.name,
          gain: c?.status === 'upcoming' ? null : signedLp(s.gain),
          art: await Promise.all(
            s.players
              .slice(0, 6)
              .map((p) => (p.champion ? art('centered', p.champion) : art('profile-icon', p.icon)))
          ),
        }))
      ),
    })
  }

  /** A short mark of what a card draws, so the platforms fetch a changed one again. */
  private version(of: unknown) {
    return createHash('sha1').update(JSON.stringify(of)).digest('hex').slice(0, 10)
  }

  /** The community this visitor may see; else the page that answers them instead. */
  private async open(ctx: HttpContext) {
    const seen = await communityViews.hit('page', ctx.request.ip(), VIEWS, 60)
    if (!seen.allowed) {
      ctx.response.header('Retry-After', String(seen.retryAfter))
      ctx.response.status(429)
      return { group: null, page: await this.refusal(ctx, 'busy') }
    }
    const id = String(ctx.params.id ?? '')
    const group = UUID.test(id) ? await communityPages.open(id, ctx.invadeUser?.id ?? null) : null
    if (group) return { group, page: null }
    // Private, unknown or no id at all: one answer, which says nothing of which it is.
    ctx.response.status(404)
    return { group: null, page: await this.refusal(ctx, 'missing') }
  }

  private async refusal(ctx: HttpContext, why: 'missing' | 'busy') {
    return ctx.inertia.render('communities/missing', { why, robots: 'noindex' })
  }
}
