import type { HttpContext } from '@adonisjs/core/http'
import riotAssets from '#services/riot/assets'
import buildsService, { buildUrl } from '#services/builds/builds_service'
import { limit, sameOrigin, signedIn } from '#controllers/account_controller'
import { renderBuildCard } from '#services/build_card'
import { parseBuildLink, routeOf } from '#services/build_link'
import { buildSocial, resolveBuild, type SharedBuild } from '#services/build_share'
import { ByteCache } from '#utils/byte_cache'

/** About 85 KB a card. */
const cards = new ByteCache<Buffer>(24 * 1024 * 1024, 512)
const pending = new Map<string, Promise<{ body: Buffer; complete: boolean }>>()

/** Renders at once: a link pasted in a busy channel brings many crawlers. */
const RENDERS = 2
let running = 0
const waiting: Array<() => void> = []
async function limited<T>(work: () => Promise<T>): Promise<T> {
  if (running >= RENDERS) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await work()
  } finally {
    running--
    waiting.shift()?.()
  }
}

async function draw(build: SharedBuild) {
  // The card draws the route: the first starting set and boots, the core, the later slots.
  const route = routeOf(build.items)
  const ids = [
    ...new Set([
      ...route.start,
      ...(route.boots === null ? [] : [route.boots]),
      ...route.core,
      ...route.later.flat(),
    ]),
  ]
  const [art, ...pictures] = await Promise.all([
    riotAssets.get('centered', String(build.championId)),
    ...ids.map((id) => riotAssets.get('item', String(id))),
  ])
  const icons = new Map<number, Uint8Array>()
  pictures.forEach((p, i) => !p.placeholder && icons.set(ids[i], p.body))
  const body = await renderBuildCard(
    {
      championName: build.championName,
      lane: build.lane,
      name: build.name,
      items: route,
    },
    art.placeholder ? undefined : art.body,
    icons
  )
  return { body, complete: !art.placeholder && icons.size === ids.length }
}

/** The build's own fields, as the page draws them. */
const pageBuild = (build: SharedBuild) => ({
  championId: build.championId,
  championName: build.championName,
  lane: build.lane,
  name: build.name,
  items: build.items,
  itemNames: build.itemNames,
  spells: build.spells,
  spellNames: build.spellNames,
  runes: build.runes,
  runeTrees: build.runeTrees,
})

/**
 * A build shared from the desktop app: `/desktop/build/1/ahri/mid/1056,2003-3020-…?n=…` (or a
 * version 2 link, every row of the build), its page, and `/og/build/1/ahri/mid/1056,2003-3020-….jpg?n=…`,
 * its link preview (`build_card`). A build kept on an Invade account and shared has its own page,
 * `/build/<id>`: the same page with who made it, how often it was opened and imported, and Save
 * to my builds.
 * Anything the app would not have written, or that names an unknown champion or item, is a 404;
 * spells (`d`) or runes (`r`) that are not are left out, the build shown without them.
 */
export default class SharedBuildsController {
  async show({ inertia, params, request, response }: HttpContext) {
    const { n, d, r } = request.qs()
    const link = parseBuildLink(
      params.version,
      params.champion,
      params.role,
      params.groups,
      n,
      d,
      r
    )
    const build = await resolveBuild(link).catch(() => null)
    if (!build) {
      response.status(404)
      return inertia.render('errors/not_found', { error: { status: 404, message: null } })
    }
    const social = buildSocial(build)
    return inertia.render('desktop/build', {
      build: pageBuild(build),
      link: social.url,
      description: social.description,
      social,
      account: null,
    })
  }

  /** `/build/:id`: a build kept on an account, for anyone when it is shared. */
  async account({ inertia, invadeUser, params, request, response }: HttpContext) {
    const page = await buildsService.page(params.id, invadeUser?.id ?? null)
    if (!page) {
      response.status(404)
      return inertia.render('errors/not_found', { error: { status: 404, message: null } })
    }
    await buildsService.opened(page, request.ip())
    const url = buildUrl(page.id)
    const social = { ...buildSocial(page.build), url, canonical: url }
    return inertia.render('desktop/build', {
      build: pageBuild(page.build),
      link: url,
      description: social.description,
      social,
      account: {
        id: page.id,
        author: page.author,
        opens: page.opens,
        imports: page.imports,
        shared: page.shared,
        mine: page.mine,
        saved: page.saved,
      },
      robots: page.shared ? undefined : 'noindex, nofollow',
    })
  }

  /** Save to my builds: someone else's shared build joins the visitor's account and app. */
  async save(ctx: HttpContext) {
    sameOrigin(ctx)
    const user = signedIn(ctx)
    await limit('builds:user', user.id, 120)
    await buildsService.save(user.id, ctx.params.id)
    ctx.response.header('Cache-Control', 'no-store')
    return ctx.response.ok({ saved: true })
  }

  async unsave(ctx: HttpContext) {
    sameOrigin(ctx)
    const user = signedIn(ctx)
    await limit('builds:user', user.id, 120)
    await buildsService.unsave(user.id, ctx.params.id)
    ctx.response.header('Cache-Control', 'no-store')
    return ctx.response.ok({ saved: false })
  }

  async image({ params, request, response }: HttpContext) {
    const groups = /^(.+)\.jpg$/.exec(String(params.file))?.[1]
    const link = groups
      ? parseBuildLink(params.version, params.champion, params.role, groups, request.qs().n)
      : null
    const build = await resolveBuild(link).catch(() => null)
    if (!build) {
      response.header('Cache-Control', 'public, max-age=60')
      return response.notFound()
    }
    const key = JSON.stringify([build.championId, build.lane, build.name, build.items])
    let body = cards.get(key)
    let complete = true
    if (!body) {
      let job = pending.get(key)
      if (!job) {
        job = limited(() => draw(build))
          .then((result) => {
            if (result.complete) cards.set(key, result.body, result.body.byteLength, 3_600_000)
            return result
          })
          .finally(() => pending.delete(key))
        pending.set(key, job)
      }
      const result = await job
      body = result.body
      complete = result.complete
    }
    response.header('Content-Type', 'image/jpeg')
    // The URL says everything drawn; a missing picture (art unavailable for now) is retried soon.
    response.header(
      'Cache-Control',
      complete ? 'public, max-age=604800, stale-while-revalidate=86400' : 'public, max-age=300'
    )
    return response.send(body)
  }
}
