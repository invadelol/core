import { timingSafeEqual } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import sessionService, {
  SESSION_COOKIE,
  secureCookies,
  sessionCookieOptions,
} from '#services/accounts/session_service'
import {
  availableProviders,
  identify,
  isProvider,
  safeNext,
  startFlow,
  type OAuthFlow,
} from '#services/accounts/oauth'
import { FixedWindowLimiter } from '#services/desktop/rate_limiter'
import { sameOrigin } from '#controllers/account_controller'
import { track } from '#services/openpanel'
import moderation from '#services/moderation/moderation'
import groupDiscord, { INSTALL_STATE } from '#services/community/group_discord'

const FLOW_COOKIE = 'invade_oauth'
const limiter = new FixedWindowLimiter('account:rl:')

const flowCookieOptions = () => ({
  httpOnly: true,
  secure: secureCookies(),
  // Lax: the provider's redirect back is a top-level GET, which carries it.
  sameSite: 'lax' as const,
  path: '/auth',
  maxAge: 600,
})

const ERRORS = new Set(['expired', 'failed', 'unavailable', 'denied', 'busy', 'suspended'])

/**
 * Sign-in with Discord or Google (app/services/accounts/oauth.ts): the page, the redirect to the
 * provider, its callback, and sign-out. A session is a random token in an HttpOnly cookie; the
 * database keeps only its hash.
 */
export default class AccountAuthController {
  /** The sign-in page; someone already signed in goes on to where they were heading. */
  async page({ inertia, request, response, invadeUser }: HttpContext) {
    const next = safeNext(request.input('next'))
    if (invadeUser) return response.redirect(next)
    const error = request.input('error')
    return inertia.render('account/signin', {
      next,
      error: typeof error === 'string' && ERRORS.has(error) ? error : null,
      providers: availableProviders(),
      robots: 'noindex, follow',
    })
  }

  /**
   * On to the provider. `link=1`, from the account's settings: the identity joins the account
   * signed in here instead of opening its own.
   */
  async redirect({ params, request, response, invadeUser }: HttpContext) {
    if (!isProvider(params.provider)) return response.notFound()
    const next = safeNext(request.input('next'))
    const linkTo = request.input('link') === '1' ? (invadeUser?.id ?? null) : null
    const failed = (error: string) =>
      response.redirect(`${linkTo ? '/account/settings' : '/signin'}?error=${error}`)
    const allowed = await limiter.hit('signin:ip', request.ip(), 60)
    if (!allowed.allowed) return failed('busy')
    const started = startFlow(params.provider, next, linkTo)
    if (!started) return failed('unavailable')
    response.encryptedCookie(FLOW_COOKIE, started.flow, flowCookieOptions())
    return response.redirect(started.url)
  }

  async callback(ctx: HttpContext) {
    const { params, request, response } = ctx
    if (!isProvider(params.provider)) return response.notFound()
    // Invade's bot added to a server for a group (group_discord.ts), not a sign-in: the flow
    // cookie, if any, is left as it is.
    const install = request.input('state')
    if (
      params.provider === 'discord' &&
      typeof install === 'string' &&
      install.startsWith(INSTALL_STATE)
    ) {
      return this.groupInstalled(ctx, install)
    }
    const flow = request.encryptedCookie(FLOW_COOKIE) as OAuthFlow | null
    const failed = (error: string) =>
      response.redirect(`${flow?.linkTo ? '/account/settings' : '/signin'}?error=${error}`)
    response.clearCookie(FLOW_COOKIE, { path: '/auth' })
    const state = request.input('state')
    const code = request.input('code')
    if (request.input('error')) {
      // The person said no on the provider's page.
      return failed('denied')
    }
    if (
      !flow ||
      flow.provider !== params.provider ||
      flow.expires < Date.now() ||
      typeof state !== 'string' ||
      typeof code !== 'string' ||
      code.length > 512 ||
      state.length !== flow.state.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))
    ) {
      return failed('expired')
    }
    // Signed out, or in as someone else, since the settings page: the identity joins nobody.
    if (flow.linkTo && ctx.invadeUser?.id !== flow.linkTo) return failed('expired')

    try {
      const person = await identify(flow, code)
      if (flow.linkTo) {
        const result = await sessionService.link(
          flow.linkTo,
          flow.provider,
          person.subject,
          person.name,
          person.details
        )
        if (result === 'taken') return failed('taken')
        track('account_provider_added', { provider: flow.provider }, { profileId: flow.linkTo })
        return response.redirect(safeNext(flow.next))
      }
      const userId = await sessionService.signIn(
        flow.provider,
        person.subject,
        person.name,
        person.details
      )
      if (await moderation.suspended(userId)) return response.redirect('/signin?error=suspended')
      if (ctx.invadeUser?.id !== userId) {
        await sessionService.destroy(request.cookie(SESSION_COOKIE))
        const token = await sessionService.create(userId)
        response.cookie(SESSION_COOKIE, token, sessionCookieOptions())
      }
      track('account_signed_in', { provider: flow.provider }, { profileId: userId })
      return response.redirect(safeNext(flow.next))
    } catch (error) {
      logger.warn({ err: error, provider: flow.provider }, 'sign-in failed')
      return failed('failed')
    }
  }

  /** Back from adding Invade's bot to a server: the page says to go back to the app. */
  private async groupInstalled({ inertia, request, response }: HttpContext, state: string) {
    response.header('Cache-Control', 'no-store')
    const allowed = await limiter.hit('group-bot:ip', request.ip(), 30)
    const done = !allowed.allowed
      ? ({ ok: false, error: 'busy' } as const)
      : request.input('error')
        ? ({ ok: false, error: 'denied' } as const)
        : await groupDiscord.installed(state, request.input('code'))
    return inertia.render('account/discord_group', {
      error: done.ok ? null : done.error,
      group: done.ok ? done.group : null,
      guild: done.ok ? done.guild : null,
      robots: 'noindex, nofollow',
    })
  }

  /**
   * Signs the browser out, then goes home, or on to `next` (the app's link page sends "This is
   * not me" to the sign-in, and back to the link).
   */
  async signout(ctx: HttpContext) {
    sameOrigin(ctx)
    await sessionService.destroy(ctx.request.cookie(SESSION_COOKIE))
    ctx.response.clearCookie(SESSION_COOKIE, { path: '/' })
    const next = ctx.request.input('next')
    return ctx.response.redirect(next ? safeNext(next) : '/')
  }
}
