import type { HttpContext } from '@adonisjs/core/http'
import { errors as vineErrors } from '@vinejs/vine'
import env from '#start/env'
import deviceService from '#services/desktop/device_service'
import invadeMark from '#services/desktop/invade_mark'
import publicationService from '#services/desktop/publication_service'
import resolveService from '#services/desktop/resolve_service'
import playerSnapshotService from '#services/desktop/player_snapshot_service'
import crashReportService from '#services/desktop/crash_report_service'
import { playersEnabled } from '#services/desktop/switches'
import rateLimiter, { DESKTOP_LIMITS } from '#services/desktop/rate_limiter'
import { DESKTOP_MAX_PAYLOAD_BYTES } from '#middleware/body_parser_middleware'
import matchSourceService from '#services/match_source_service'
import matchRepository from '#services/analytics/match_repository'
import { DesktopException } from '#exceptions/desktop_exception'
import {
  crashesValidator,
  knownValidator,
  linkValidator,
  playersValidator,
  registerDeviceValidator,
  resolveValidator,
  seenValidator,
  unlinkValidator,
  uploadValidator,
} from '#validators/desktop'
import type DesktopDevice from '#models/desktop_device'
import { track } from '#services/openpanel'
import type { CrashReport, MatchUpload, PlayerBatch } from '#types/desktop'

type Limit = (typeof DESKTOP_LIMITS)[keyof typeof DESKTOP_LIMITS]

/** Counts `amount` units against an hourly limit; over it answers 429 with `Retry-After`. */
async function limit(rule: Limit, id: string, amount = 1) {
  const result = await rateLimiter.hit(rule.bucket, id, rule.limit, 3600, amount)
  if (!result.allowed) throw DesktopException.rateLimited(result.retryAfter)
}

/**
 * Whether an upload is an observed game (v1.3), read from the body before it
 * is validated, to pick its rate limit: the uploader is not one of the
 * identities. Anything unreadable counts as the uploader's own game.
 */
function observedBody(body: Record<string, any>) {
  const uploader = typeof body.uploader === 'string' ? body.uploader.toLowerCase() : null
  const identities = body.game?.participantIdentities
  if (!uploader || !Array.isArray(identities)) return false
  return !identities.some(
    (identity) =>
      typeof identity?.player?.puuid === 'string' &&
      identity.player.puuid.toLowerCase() === uploader
  )
}

/** Set by the `desktopAuth` middleware on every authenticated route. */
function device(ctx: HttpContext): DesktopDevice {
  if (!ctx.desktopDevice) throw DesktopException.unauthorized()
  return ctx.desktopDevice
}

/**
 * The desktop app's API (docs/desktop-sync.md). Thin on purpose: the rules
 * live in `app/services/desktop`, where they can be tested without HTTP.
 */
export default class DesktopController {
  /**
   * Kill switches and limits the app reads before uploading
   * @tag Desktop
   * @responseBody 200 - {"uploads": true, "resolve": true, "observed": false, "players": false, "encodings": ["gzip", "deflate"], "maxPayloadBytes": 2000000, "minAppVersion": null}
   */
  async config({ response }: HttpContext) {
    response.header('Cache-Control', 'public, max-age=300')
    return response.ok({
      uploads: publicationService.enabled(),
      resolve: resolveService.enabled(),
      // Since v1.3: observed games and `POST /matches/known`, and compressed request bodies.
      observed: publicationService.observedEnabled(),
      // Player snapshots (§6), which only apps before 0.3.7 send: they read `uploads` alone and
      // take the 503 of a refused batch as a pause.
      players: playersEnabled(),
      encodings: ['gzip', 'deflate'],
      maxPayloadBytes: DESKTOP_MAX_PAYLOAD_BYTES,
      minAppVersion: env.get('DESKTOP_MIN_APP_VERSION') || null,
    })
  }

  /**
   * Register a device; the token and the signing secret are returned once
   * and never stored in clear
   * @tag Desktop
   * @requestBody {"app": "0.2.7", "os": "macos"}
   * @responseBody 201 - {"deviceId": "uuid", "token": "inv_dev_...", "secret": "64 hex"}
   * @responseBody 429 - Too many registrations from this address
   */
  async register({ request, response }: HttpContext) {
    await limit(DESKTOP_LIMITS.register, request.ip())
    const { app, os } = await request.validateUsing(registerDeviceValidator)
    const registered = await deviceService.register(app, os)
    track('app_device_registered', { app, os }, { profileId: registered.deviceId })
    return response.created(registered)
  }

  /**
   * Revoke this device's token
   * @tag Desktop
   * @responseBody 204 - Revoked
   * @responseBody 401 - Unknown or revoked token
   */
  async revoke(ctx: HttpContext) {
    await deviceService.revoke(device(ctx).id, 'user')
    return ctx.response.noContent()
  }

  /**
   * The app's daily ping: the version and system it runs, and whether it shows that it uses Invade
   * @tag Desktop
   * @requestBody {"app": "0.3.9", "os": "windows", "mark": true}
   * @responseBody 204 - Seen
   * @responseBody 401 - Unknown or revoked token
   */
  async seen(ctx: HttpContext) {
    const current = device(ctx)
    await limit(DESKTOP_LIMITS.seenDevice, current.id)
    await limit(DESKTOP_LIMITS.seenIp, ctx.request.ip())
    const { app, os, mark } = await ctx.request.validateUsing(seenValidator)
    await deviceService.seen(current, app, os)
    await invadeMark.said(current.id, mark)
    return ctx.response.noContent()
  }

  /**
   * Make an account one of this device's uploaders
   * @tag Desktop
   * @requestBody {"gameName": "Mirelight", "tagLine": "727", "platform": "EUW1", "rawPuuid": null, "source": "riot_id"}
   * @responseBody 200 - {"puuid": "...", "profileUrl": "https://invade.lol/Mirelight-727"}
   * @responseBody 404 - Unknown Riot ID
   */
  async link(ctx: HttpContext) {
    const current = device(ctx)
    await limit(DESKTOP_LIMITS.link, current.id)
    const payload = await ctx.request.validateUsing(linkValidator)
    return ctx.response.ok(await deviceService.link(current, payload))
  }

  /**
   * Stop uploading for an account
   * @tag Desktop
   * @paramPath puuid - API PUUID of the linked account
   * @responseBody 204 - Unlinked
   */
  async unlink(ctx: HttpContext) {
    const { puuid } = await ctx.request.validateUsing(unlinkValidator, { data: ctx.params })
    await deviceService.unlink(device(ctx).id, puuid)
    return ctx.response.noContent()
  }

  /**
   * Onboard a player by Riot ID without the League client
   * @tag Desktop
   * @paramQuery gameName - Riot ID name
   * @paramQuery tagLine - Riot ID tag
   * @responseBody 200 - {"puuid": "...", "solo": null, "flex": null, "mastery": [], "recent": [], "stale": false}
   * @responseBody 404 - Unknown Riot ID
   */
  async resolve(ctx: HttpContext) {
    const current = ctx.desktopDevice
    if (current) await limit(DESKTOP_LIMITS.resolveDevice, current.id)
    else await limit(DESKTOP_LIMITS.resolveIp, ctx.request.ip())

    const { gameName, tagLine, platform } = await ctx.request.validateUsing(resolveValidator, {
      data: ctx.request.qs(),
    })
    ctx.response.header('Cache-Control', 'no-store')
    return ctx.response.ok(await resolveService.resolve(gameName, tagLine, platform))
  }

  /**
   * Upload a finished game the uploader played, or one the app read (observed)
   * @tag Desktop
   * @responseBody 200 - {"matchId": "EUW1_1", "status": "stored", "lp": "none", "url": "https://invade.lol/Mirelight-727/match/EUW1_1"}
   * @responseBody 403 - The uploader is not linked to this device
   * @responseBody 413 - Larger than 2 MB
   * @responseBody 422 - Not a plausible game
   */
  async upload(ctx: HttpContext) {
    const current = device(ctx)
    const ip = ctx.request.ip()
    const body = ctx.request.body()
    const observed = observedBody(body)
    await limit(observed ? DESKTOP_LIMITS.observedDevice : DESKTOP_LIMITS.uploadDevice, current.id)
    await limit(observed ? DESKTOP_LIMITS.observedIp : DESKTOP_LIMITS.uploadIp, ip)
    if (!publicationService.enabled()) throw DesktopException.paused('uploads')

    if (body.lp !== undefined && body.lp !== null && typeof body.lp !== 'object') {
      throw new DesktopException('lp must be an object or null', 422, 'E_INVALID_LP')
    }
    const payload = (await ctx.request.validateUsing(uploadValidator)) as unknown as MatchUpload
    const result = await publicationService.upload(payload, { device: current, ip })
    if (!observed) {
      track(
        'app_game_uploaded',
        { queue: payload.game?.queueId ?? null, app: current.app, os: current.os },
        { profileId: current.id }
      )
    }
    return ctx.response.ok(result)
  }

  /**
   * Which of these games core already holds, so the app sends only the others
   * @tag Desktop
   * @requestBody {"matchIds": ["EUW1_7998180573"]}
   * @responseBody 200 - {"known": ["EUW1_7998180573"]}
   * @responseBody 422 - Not 1-100 distinct match ids
   */
  async known(ctx: HttpContext) {
    await limit(DESKTOP_LIMITS.knownDevice, device(ctx).id)
    if (!publicationService.observedEnabled()) throw DesktopException.paused('uploads')
    const { matchIds } = await ctx.request.validateUsing(knownValidator)
    // A game is held once a writer claimed it, or when it was stored before the lock existed.
    const [claimed, stored] = await Promise.all([
      matchSourceService.claimed(matchIds),
      matchRepository.getExistingIds(matchIds),
    ])
    return ctx.response.ok({ known: matchIds.filter((id) => claimed.has(id) || stored.has(id)) })
  }

  /**
   * Report players the League client showed (identity, ranks, mastery)
   * @tag Desktop
   * @responseBody 200 - {"results": [{"rawPuuid": "uuid", "status": "applied"}]}
   * @responseBody 413 - Larger than 256 KB
   * @responseBody 422 - Not 1-25 players, or not schema 1
   */
  async players(ctx: HttpContext) {
    const current = device(ctx)
    const ip = ctx.request.ip()
    await limit(DESKTOP_LIMITS.playersDevice, current.id)
    await limit(DESKTOP_LIMITS.playersIp, ip)
    if (!playersEnabled()) throw DesktopException.paused('uploads')

    const batch = (await ctx.request.validateUsing(playersValidator)) as unknown as PlayerBatch
    // `distinct` compares the input as sent: catch a PUUID repeated in another case too.
    if (new Set(batch.players.map((player) => player.rawPuuid)).size !== batch.players.length) {
      throw new vineErrors.E_VALIDATION_ERROR([
        {
          message: 'The players field has duplicate values',
          rule: 'distinct',
          field: 'players',
          meta: { fields: 'rawPuuid' },
        },
      ])
    }
    await limit(DESKTOP_LIMITS.playersDevicePlayers, current.id, batch.players.length)
    return ctx.response.ok(await playerSnapshotService.ingest(batch, { device: current, ip }))
  }

  /**
   * Anonymous crash reports; stored without the device, account or address
   * @tag Desktop
   * @requestBody {"reports": [{"kind": "panic", "process": "core", "app": "0.3.2", "os": "windows", "osVersion": "10.0.22631", "message": "called `Option::unwrap()` on a `None` value", "location": "src/lcu.rs:120:9", "at": 1792000000000}]}
   * @responseBody 202 - {"stored": 1}
   * @responseBody 422 - Not 1-10 reports of the documented shape
   */
  async crashes(ctx: HttpContext) {
    const current = device(ctx)
    await limit(DESKTOP_LIMITS.crashesDevice, current.id)
    await limit(DESKTOP_LIMITS.crashesIp, ctx.request.ip())
    const { reports } = await ctx.request.validateUsing(crashesValidator)
    const stored = await crashReportService.store(reports as CrashReport[])
    return ctx.response.accepted({ stored })
  }
}
