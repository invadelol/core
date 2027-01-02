import type { HttpContext } from '@adonisjs/core/http'
import type { KeyObject } from 'node:crypto'
import env from '#start/env'
import betaProgram from '#services/discord/beta_program'
import { publicKeyFrom, signedByDiscord } from '#services/discord/signature'
import { accountOrigin } from '#services/accounts/session_service'
import { SITE_ORIGIN } from '#services/sitemap'
import logger from '@adonisjs/core/services/logger'

/** Buttons under the messages the bot posts in groups' channels: their ids start with this. */
const GROUP_BUTTON = 'grp:'
/** Where groups live until invade.lol serves them (Discord knows one address per application). */
const GROUPS_AT = 'https://nightly.invade.lol/api/desktop/discord/interactions'
/** Discord waits three seconds for an answer. */
const FORWARD_MS = 2500

/**
 * A group's button handed to the site that has groups, as Discord sent it: its signature is over
 * the raw body, so that site checks it as we did. Its answer, or "nothing changed" without one.
 */
export const forwardGroupButton = {
  async send(raw: string, signature: string, timestamp: string): Promise<object> {
    try {
      const response = await fetch(GROUPS_AT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Signature-Ed25519': signature,
          'X-Signature-Timestamp': timestamp,
        },
        body: raw,
        signal: AbortSignal.timeout(FORWARD_MS),
      })
      if (response.ok) return (await response.json()) as object
      logger.warn({ status: response.status }, 'group button not taken')
    } catch (error) {
      logger.warn({ err: error }, 'group button not forwarded')
    }
    return { type: 6 }
  },
}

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
    const button = interaction?.type === 3 ? interaction.data?.custom_id : null
    if (
      typeof button === 'string' &&
      button.startsWith(GROUP_BUTTON) &&
      accountOrigin() === SITE_ORIGIN
    ) {
      return response.ok(await forwardGroupButton.send(raw, signature!, timestamp!))
    }
    return response.ok(await betaProgram.handle(interaction))
  }
}
