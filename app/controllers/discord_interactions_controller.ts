import type { HttpContext } from '@adonisjs/core/http'
import type { KeyObject } from 'node:crypto'
import env from '#start/env'
import betaProgram from '#services/discord/beta_program'
import groupDiscord from '#services/community/group_discord'
import { ggOf } from '#services/community/discord_webhooks'
import groupChallenges from '#services/community/group_challenges'
import { watchOf } from '#services/community/challenge_messages'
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
 * community server, and the GG buttons under the games it posts in groups' channels. Every request must carry Discord's signature over the raw body.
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
    // A GG under a group's game (a button of a message the bot posted in a group's channel).
    if (interaction?.type === 3 && ggOf(interaction.data?.custom_id)) {
      return response.ok(await groupDiscord.gg(interaction))
    }
    // "Notify me" under a group's challenge.
    if (interaction?.type === 3 && watchOf(interaction.data?.custom_id)) {
      return response.ok(await groupChallenges.watch(interaction))
    }
    return response.ok(await betaProgram.handle(interaction))
  }
}
