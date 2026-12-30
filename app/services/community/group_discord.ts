import db from '@adonisjs/lucid/services/db'
import encryption from '@adonisjs/core/services/encryption'
import logger from '@adonisjs/core/services/logger'
import env from '#start/env'
import { AccountError } from '#services/accounts/errors'
import { callbackUrl } from '#services/accounts/oauth'
import { botIdOf, DiscordError, DiscordRest, type DiscordApi } from '#services/discord/discord_api'
import { ggOf, withGgCount, type Delivery } from '#services/community/discord_webhooks'

/**
 * A group's channel through Invade's own bot (docs/desktop-sync.md §15.7). Its owner adds the
 * bot to a Discord server from the app: core gives the address of Discord's page, with a `state`
 * only core can read (the group, its owner, ten minutes); Discord sends the owner back to the
 * sign-in's callback, which hands a `state` of this kind here. The code is exchanged at once, and
 * Discord's answer names the server the owner chose: that one is kept, whatever the address said.
 * The owner then picks one of its text channels. Posts go there with a GG button under games.
 *
 * The bot is the sign-in's application (`DISCORD_CLIENT_ID`, `DISCORD_BOT_TOKEN` of the same
 * application, whose interactions come to `/api/desktop/discord/interactions`): without both,
 * the app is told the bot is not set up.
 */

/** View channels, send messages, embed links, attach files, read message history. */
export const BOT_PERMISSIONS = (1 << 10) + (1 << 11) + (1 << 14) + (1 << 15) + (1 << 16)
/** A group install's `state` starts with this; a sign-in's never does (base64url, 43 chars). */
export const INSTALL_STATE = 'grp.'
const PURPOSE = 'group-discord'
const AUTHORIZE = 'https://discord.com/oauth2/authorize'
const TOKEN = 'https://discord.com/api/oauth2/token'
/** Text and announcement channels: the ones a bot can post a message in. */
const TEXT_CHANNELS = new Set([0, 5])
const SNOWFLAKE = /^\d{15,22}$/

type Row = Record<string, unknown>

export interface GroupGuild {
  id: string
  name: string
}

export interface GroupChannel {
  id: string
  name: string
}

/** What the owner learns of the server the bot is in, and of its channel. */
export interface GroupDiscordState {
  guildId: string
  guildName: string
  /** Null until the owner picks one. */
  channelId: string | null
  channelName: string | null
}

/** The bot is not set up on this server (no client, or a bot of another application). */
const unavailable = () =>
  new AccountError("Invade's Discord bot is not set up yet.", 503, 'E_DISCORD_UNAVAILABLE')

/** A server's text channels, in Discord's order (categories first, then each one's position). */
export function textChannels(
  list: { id: string; name: string; type: number; position?: number; parent_id?: string | null }[]
): GroupChannel[] {
  const categories = new Map(
    list.filter((c) => c.type === 4).map((c) => [c.id, c.position ?? 0] as const)
  )
  return list
    .filter((c) => TEXT_CHANNELS.has(c.type) && SNOWFLAKE.test(c.id))
    .sort(
      (a, b) =>
        (a.parent_id ? (categories.get(a.parent_id) ?? 0) + 1 : 0) -
          (b.parent_id ? (categories.get(b.parent_id) ?? 0) + 1 : 0) ||
        (a.position ?? 0) - (b.position ?? 0)
    )
    .map((c) => ({ id: c.id, name: String(c.name).slice(0, 100) }))
}

/** What Discord answered a bot's post, as a webhook's is told (`gone`: the bot cannot post). */
export function deliveryOf(error: unknown): Delivery {
  if (error instanceof DiscordError && (error.status === 403 || error.status === 404)) {
    return { ok: false, gone: true }
  }
  return { ok: false, gone: false, retryAfter: 60_000 }
}

export class GroupDiscord {
  /** Discord's API with the bot's token. Tests stand it in. */
  discord: DiscordApi = new DiscordRest()

  /** The client the install goes through, or null when the bot is not set up. */
  config() {
    const clientId = env.get('DISCORD_CLIENT_ID')
    const secret = env.get('DISCORD_CLIENT_SECRET')
    const bot = botIdOf(env.get('DISCORD_BOT_TOKEN'))
    return clientId && secret && bot === clientId ? { clientId, secret } : null
  }

  /**
   * Exchanges the code Discord gave back for the server the bot was added to. Tests stand it in.
   */
  exchange = async (code: string): Promise<GroupGuild | null> => {
    const config = this.config()
    if (!config) return null
    const response = await fetch(TOKEN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
      },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.secret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUrl('discord'),
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Discord bot exchange failed (${response.status})`)
    const data = (await response.json()) as { guild?: { id?: unknown; name?: unknown } }
    const id = data.guild?.id
    const name = data.guild?.name
    return typeof id === 'string' && SNOWFLAKE.test(id) && typeof name === 'string'
      ? { id, name: name.slice(0, 100) }
      : null
  }

  /** The address of Discord's page that adds the bot to a server, for one group's owner. */
  installUrl(groupId: string, ownerId: string) {
    const config = this.config()
    if (!config) throw unavailable()
    const url = new URL(AUTHORIZE)
    url.searchParams.set('client_id', config.clientId)
    // `identify` too, so the code is a user's grant Discord answers with the server it went to.
    url.searchParams.set('scope', 'identify bot')
    url.searchParams.set('permissions', String(BOT_PERMISSIONS))
    url.searchParams.set('integration_type', '0')
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('redirect_uri', callbackUrl('discord'))
    url.searchParams.set(
      'state',
      INSTALL_STATE + encryption.encrypt({ g: groupId, o: ownerId }, '10m', PURPOSE)
    )
    return url.href
  }

  /**
   * Discord sent the owner back: the server the bot was added to is kept on the group (a new
   * server drops the channel of the old one). The group's name and the server's, or why not.
   */
  async installed(
    state: string,
    code: unknown
  ): Promise<{ ok: true; group: string; guild: string } | { ok: false; error: string }> {
    const claim = encryption.decrypt<{ g?: unknown; o?: unknown }>(
      state.slice(INSTALL_STATE.length),
      PURPOSE
    )
    if (!claim || typeof claim.g !== 'string' || typeof claim.o !== 'string') {
      return { ok: false, error: 'expired' }
    }
    if (typeof code !== 'string' || !code || code.length > 512)
      return { ok: false, error: 'denied' }
    const group = await db
      .from('invade_group')
      .where({ id: claim.g, owner_id: claim.o })
      .select('name', 'discord_guild_id')
      .first()
    if (!group) return { ok: false, error: 'expired' }
    let guild: GroupGuild | null
    try {
      guild = await this.exchange(code)
    } catch (error) {
      logger.warn({ err: error }, 'group discord install failed')
      return { ok: false, error: 'failed' }
    }
    if (!guild) return { ok: false, error: 'failed' }
    await db
      .from('invade_group')
      .where('id', claim.g)
      .update({
        discord_guild_id: guild.id,
        discord_guild_name: guild.name,
        ...(group.discord_guild_id === guild.id
          ? {}
          : { discord_channel_id: null, discord_channel_name: null }),
        updated_at: new Date(),
      })
    return { ok: true, group: String(group.name), guild: guild.name }
  }

  /** The server and channel of a group, as its owner sees them, or null without the bot. */
  async stateOf(groupId: string): Promise<GroupDiscordState | null> {
    const row = await db
      .from('invade_group')
      .where('id', groupId)
      .select(
        'discord_guild_id',
        'discord_guild_name',
        'discord_channel_id',
        'discord_channel_name'
      )
      .first()
    if (!row?.discord_guild_id) return null
    return {
      guildId: String(row.discord_guild_id),
      guildName: String(row.discord_guild_name ?? ''),
      channelId: row.discord_channel_id ? String(row.discord_channel_id) : null,
      channelName: row.discord_channel_id ? String(row.discord_channel_name ?? '') : null,
    }
  }

  /**
   * The text channels of the group's server. A server that removed the bot is forgotten (the
   * owner adds it again).
   */
  async channels(groupId: string): Promise<GroupChannel[]> {
    const state = await this.stateOf(groupId)
    if (!state) throw AccountError.notFound("Invade's bot is in no server of this group.")
    try {
      return textChannels(await this.discord.channels(state.guildId))
    } catch (error) {
      if (error instanceof DiscordError && (error.status === 403 || error.status === 404)) {
        await this.forget(groupId)
        throw AccountError.notFound("Invade's bot is no longer in this server.")
      }
      throw AccountError.upstreamBusy('Discord is busy, try again in a minute.')
    }
  }

  /** The server dropped (the bot left it, or the owner unplugs it), and its channel with it. */
  async forget(groupId: string) {
    await db.from('invade_group').where('id', groupId).update({
      discord_guild_id: null,
      discord_guild_name: null,
      discord_channel_id: null,
      discord_channel_name: null,
      updated_at: new Date(),
    })
  }

  /** Posts a message to a channel as the bot. */
  async send(channelId: string, body: object): Promise<Delivery> {
    try {
      await this.discord.send(channelId, body)
      return { ok: true }
    } catch (error) {
      return deliveryOf(error)
    }
  }

  /**
   * Someone pressed GG under a game the bot posted: their GG counts, or no longer does when they
   * press it again; the button shows how many there are. Only in the group's own channel.
   */
  async gg(interaction: Row) {
    const data = interaction.data as Row | undefined
    const message = interaction.message as Row | undefined
    const target = ggOf(data?.custom_id)
    const member = interaction.member as { user?: { id?: unknown } } | undefined
    const user = member?.user?.id ?? (interaction.user as { id?: unknown } | undefined)?.id
    // Acknowledged, nothing changed.
    const nothing = { type: 6 }
    if (!target || typeof user !== 'string' || !SNOWFLAKE.test(user)) return nothing
    const group = await db
      .from('invade_group')
      .where('id', target.groupId)
      .select('discord_channel_id')
      .first()
    if (!group?.discord_channel_id || group.discord_channel_id !== interaction.channel_id) {
      return nothing
    }
    const key = { group_id: target.groupId, match_id: target.matchId, discord_user_id: user }
    const added = await db.rawQuery(
      `INSERT INTO invade_group_gg (group_id, match_id, discord_user_id)
       VALUES (:group_id::uuid, :match_id, :discord_user_id)
       ON CONFLICT DO NOTHING RETURNING match_id`,
      key
    )
    if (!added.rows.length) await db.from('invade_group_gg').where(key).delete()
    const counted = await db
      .from('invade_group_gg')
      .where({ group_id: target.groupId, match_id: target.matchId })
      .count('* as n')
      .first()
    return {
      type: 7,
      data: {
        components: withGgCount(message?.components, String(data?.custom_id), Number(counted?.n)),
      },
    }
  }
}

const groupDiscord = new GroupDiscord()
export default groupDiscord
