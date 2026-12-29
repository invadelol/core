import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import json from '@poppinss/utils/json'
import { accountOrigin } from '#services/accounts/session_service'

/** Where the preview used to live. */
const OLD_ORIGIN = 'https://pp.invade.lol'
/** The hosts that only lead to the preview: its old address, and the `www` forms. */
const OLD_HOSTS = new Set(['pp.invade.lol', 'www.pp.invade.lol', 'www.nightly.invade.lol'])

/**
 * The preview moved to `nightly.invade.lol`: a browser visit to a page of its old address lands on
 * the same page of the new one. Off until `ACCOUNT_ORIGIN` says the site lives elsewhere.
 *
 * Everything else keeps being answered on the old address, for the desktop builds that only know
 * that one: they follow no redirect to another host (API, pages read as JSON), load pictures and
 * videos from the hosts their CSP names, and open only links that start with it. So the links in
 * the desktop API's answers keep the old address there; opened in a browser, they land here too.
 */
export default class MovedHostMiddleware {
  async handle({ request, response }: HttpContext, next: NextFn) {
    const host = (request.hostname() ?? '').toLowerCase()
    if (!OLD_HOSTS.has(host)) return next()
    const site = accountOrigin()
    if (OLD_HOSTS.has(new URL(site).hostname)) return next()

    if (request.method() === 'GET') {
      const target = `${site}${request.url(true)}`
      // Only browsers send `Sec-Fetch-*`: a page opened, or one followed from a tab left open.
      if (request.header('sec-fetch-dest') === 'document') {
        response.header('Cache-Control', 'no-store')
        return response.redirect().status(302).toPath(target)
      }
      if (request.header('x-inertia') && request.header('sec-fetch-mode')) {
        return response.status(409).header('X-Inertia-Location', target).send('')
      }
    }

    await next()

    if (!request.url().startsWith('/api/desktop/')) return
    const body = response.getBody()
    if (!body || typeof body !== 'object' || body instanceof Uint8Array) return
    const text = json.safeStringify(body)
    if (!text?.includes(`${site}/`)) return
    response.send(JSON.parse(text.replaceAll(`${site}/`, `${OLD_ORIGIN}/`)))
  }
}
