import type { HttpContext } from '@adonisjs/core/http'
import type { KeyObject } from 'node:crypto'
import env from '#start/env'
import betaProgram from '#services/discord/beta_program'
import { publicKeyFrom, signedByDiscord } from '#services/discord/signature'

/** The Invade application's public key (its `verify_key`); `DISCORD_PUBLIC_KEY` overrides it. */
export const INVADE_APP_PUBLIC_KEY =
  '81d8a52c220dde4ec9c96026894d2e6f589f543dde9cdcc865677f464e8e3eb9'

/** The key interactions are checked with; tests put their own here. */
export const interactionKey: { current: KeyObject | null | undefined } = { current: undefined }

function key() {
  interactionKey.current ??= publicKeyFrom(env.get('DISCORD_PUBLIC_KEY') || INVADE_APP_PUBLIC_KEY)
  return interactionKey.current
}

/**
 * Discord's interactions endpoint for the Invade bot: buttons, forms and slash commands on the
 * community server. Every request must carry Discord's signature over the raw body.
 */
export default class DiscordInteractionsController {
  /**
   * An interaction from Discord (signed); answered as Discord expects
   * @tag Discord
   */
  async handle({ request, response }: HttpContext) {
    response.header('Cache-Control', 'no-store')
    const raw = request.raw() ?? ''
    const signature = request.header('x-signature-ed25519')
    const timestamp = request.header('x-signature-timestamp')
    if (!signedByDiscord(key(), signature, timestamp, raw)) {
      return response.unauthorized({ error: 'invalid request signature' })
    }
    let interaction
    try {
      interaction = JSON.parse(raw)
    } catch {
      return response.badRequest({ error: 'invalid body' })
    }
    return response.ok(await betaProgram.handle(interaction))
  }
}
