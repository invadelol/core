import type { HttpContext } from '@adonisjs/core/http'
import draftService, {
  DRAFT_ROUTES,
  draftLimits,
  type DraftReply,
  type DraftRoute,
} from '#services/desktop/draft_service'
import rateLimiter from '#services/desktop/rate_limiter'
import { DesktopException } from '#exceptions/desktop_exception'
import { draftPlayerValidator } from '#validators/desktop'

type Rule = { bucket: string; limit: number }

/** Counts one call against an hourly limit; over it answers 429 with `Retry-After`. */
async function limit(rule: Rule, id: string) {
  const result = await rateLimiter.hit(rule.bucket, id, rule.limit, 3600)
  if (!result.allowed) throw DesktopException.rateLimited(result.retryAfter)
}

/** The address' limit, then the device's own for this kind of call. */
async function limits(ctx: HttpContext, kind: 'advice' | 'player' | 'read') {
  if (!ctx.desktopDevice) throw DesktopException.unauthorized()
  const rules = draftLimits()
  await limit(rules.ip, ctx.request.ip())
  await limit(rules[kind], ctx.desktopDevice.id)
}

/**
 * The JSON the app sent, exactly: the body parser turns empty strings into null, and a champ select
 * session has some (an enemy's role, unknown until the game starts).
 */
function sentJson(ctx: HttpContext): unknown {
  const raw = ctx.request.raw()
  if (!raw) return ctx.request.body()
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** The draft server's answer as it is, or a refusal in the desktop routes' shape. */
function send({ response }: HttpContext, reply: DraftReply) {
  response.header('Cache-Control', 'no-store')
  if (reply.ok) return response.status(reply.status).send(reply.body)
  if (reply.retryAfter) response.header('Retry-After', String(reply.retryAfter))
  return response.status(reply.status).send({
    errors: [{ message: reply.message, code: reply.code }],
    ...(reply.retryAfter ? { retryAfter: reply.retryAfter } : {}),
  })
}

/** Forwards the JSON object the app sent to `route`, as it is. */
async function forwardJson(ctx: HttpContext, route: DraftRoute) {
  const body = sentJson(ctx)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return ctx.response.status(422).send({
      errors: [{ message: 'The body must be a JSON object', code: 'E_VALIDATION_ERROR' }],
    })
  }
  return send(ctx, await draftService.forward('POST', route, { body }))
}

/**
 * Draft advice for the desktop app (docs/draft-advice.md): every route forwards one call to the
 * draft server, with the key core holds. Thin on purpose: the rules are in
 * `app/services/desktop/draft_service.ts`.
 */
export default class DesktopDraftController {
  /**
   * Is the draft server up and its models loaded
   * @tag Desktop
   * @responseBody 200 - {"version": 5, "pret": true, "erreur": null, "tables": "2026-12-04", "modele": "ref7"}
   * @responseBody 503 - Draft advice is off, or the draft server is loading
   */
  async health(ctx: HttpContext) {
    await limit(draftLimits().ip, ctx.request.ip())
    return send(ctx, await draftService.health())
  }

  /**
   * The champions the draft server knows, with the share of each role
   * @tag Desktop
   * @responseBody 200 - {"champions": [{"id": 103, "nom": "Ahri", "roles": {"middle": 98.2}}]}
   */
  async champions(ctx: HttpContext) {
    await limits(ctx, 'read')
    return send(ctx, await draftService.champions())
  }

  /**
   * The sliders, filters, roles and platforms the draft server takes
   * @tag Desktop
   */
  async settings(ctx: HttpContext) {
    await limits(ctx, 'read')
    return send(ctx, await draftService.settings())
  }

  /**
   * The champions advised for a draft; the body and the answer are the draft server's own
   * @tag Desktop
   * @responseBody 200 - {"candidats": [{"champion_id": 96, "nom": "Kog'Maw", "victoire": 52.0}], "phase": "complet"}
   * @responseBody 400 - The draft server could not read this draft
   * @responseBody 429 - Too many advices from this device or address
   */
  async advice(ctx: HttpContext) {
    await limits(ctx, 'advice')
    return forwardJson(ctx, DRAFT_ROUTES.advice)
  }

  /**
   * One lane matchup, level by level; the body and the answer are the draft server's own
   * @tag Desktop
   * @requestBody {"role": "top", "allies": {"top": 10}, "adversaires": {"top": 58}}
   * @responseBody 200 - {"lane": "top", "niveaux": [{"niveau": 1, "note": 34, "or": -9}]}
   * @responseBody 400 - A side of the lane is unknown
   * @responseBody 404 - The draft server has no lane data
   */
  async lane(ctx: HttpContext) {
    await limits(ctx, 'read')
    return forwardJson(ctx, DRAFT_ROUTES.lane)
  }

  /**
   * The champions worth learning for a player in a role; the body and the answer are the draft
   * server's own. An advice's work for the draft server, so it counts with the advices.
   * @tag Desktop
   * @requestBody {"role": "middle", "joueur": {"riot_id": "Name#TAG", "plateforme": "EUW1"}}
   * @responseBody 200 - {"role": "middle", "pret": true, "champions": [{"champion_id": 910, "gain": 1.6, "difficulte": 6.1}]}
   * @responseBody 400 - The role or the player is missing
   * @responseBody 404 - The draft server does not have this yet
   */
  async learn(ctx: HttpContext) {
    await limits(ctx, 'advice')
    return forwardJson(ctx, DRAFT_ROUTES.learn)
  }

  /**
   * Where a player's history is (ready, loading, how many games)
   * @tag Desktop
   * @paramQuery riot_id - Name#TAG - @type(string) @required
   * @paramQuery plateforme - EUW1, NA1, KR… - @type(string)
   * @responseBody 404 - The draft server does not know this player
   */
  async player(ctx: HttpContext) {
    await limits(ctx, 'read')
    const { riot_id: riotId, plateforme } = await draftPlayerValidator.validate(ctx.request.qs())
    const query = { riot_id: riotId, ...(plateforme ? { plateforme } : {}) }
    return send(ctx, await draftService.forward('GET', DRAFT_ROUTES.player, { query }))
  }

  /**
   * Start loading a player's ranked history on the draft server
   * @tag Desktop
   * @requestBody {"riot_id": "Name#TAG", "plateforme": "EUW1"}
   */
  async load(ctx: HttpContext) {
    await limits(ctx, 'player')
    const body = await draftPlayerValidator.validate(ctx.request.body())
    return send(ctx, await draftService.forward('POST', DRAFT_ROUTES.player, { body }))
  }

  /**
   * Look for a player's new games now (after a game)
   * @tag Desktop
   * @requestBody {"riot_id": "Name#TAG", "plateforme": "EUW1"}
   */
  async refresh(ctx: HttpContext) {
    await limits(ctx, 'player')
    const body = await draftPlayerValidator.validate(ctx.request.body())
    return send(ctx, await draftService.forward('POST', DRAFT_ROUTES.refresh, { body }))
  }
}
