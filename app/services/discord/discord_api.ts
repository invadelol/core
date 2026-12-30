import env from '#start/env'

/**
 * The few Discord REST calls the community server's bot makes, with the bot's token
 * (`DISCORD_BOT_TOKEN`). Behind an interface so tests can stand in for Discord.
 */

const API = 'https://discord.com/api/v10'

export interface DiscordRole {
  id: string
  name: string
}

export interface DiscordChannel {
  id: string
  name: string
  type: number
  position?: number
  parent_id?: string | null
}

export interface DiscordUser {
  id: string
  username: string
  global_name?: string | null
  bot?: boolean
}

export interface DiscordMember {
  user: DiscordUser
  roles: string[]
  joined_at?: string | null
}

export interface DiscordThread {
  id: string
  parent_id: string
  last_message_id?: string | null
  thread_metadata?: { archive_timestamp?: string }
}

export interface DiscordMessage {
  id: string
  channel_id?: string
  author: { id: string; bot?: boolean }
  timestamp: string
}

/** A refusal from Discord, with its JSON error code (50007: the user does not take DMs). */
export class DiscordError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: number | null
  ) {
    super(message)
  }
}

export interface DiscordApi {
  roles(guildId: string): Promise<DiscordRole[]>
  channels(guildId: string): Promise<DiscordChannel[]>
  /** Every member of the server (paged by Discord a thousand at a time). */
  members(guildId: string): Promise<DiscordMember[]>
  addRole(guildId: string, userId: string, roleId: string): Promise<void>
  removeRole(guildId: string, userId: string, roleId: string): Promise<void>
  send(channelId: string, body: object): Promise<{ id: string }>
  edit(channelId: string, messageId: string, body: object): Promise<void>
  /** A direct message; throws a DiscordError when the person does not take them. */
  dm(userId: string, body: object): Promise<void>
  /** Replaces the interaction's first answer (or the message a deferred update acknowledged). */
  editOriginal(applicationId: string, token: string, body: object): Promise<void>
  followUp(applicationId: string, token: string, body: object): Promise<void>
  activeThreads(guildId: string): Promise<DiscordThread[]>
  archivedThreads(channelId: string): Promise<DiscordThread[]>
  /** Up to `limit` messages of a channel posted after the `after` snowflake. */
  messagesAfter(channelId: string, after: string, limit?: number): Promise<DiscordMessage[]>
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The bot's user id, which is also its application's id, read from the token's first part. */
export function botIdOf(token: string | undefined | null): string | null {
  const head = token?.split('.')[0]
  if (!head) return null
  const id = Buffer.from(head, 'base64').toString('utf8')
  return /^\d{17,20}$/.test(id) ? id : null
}

export class DiscordRest implements DiscordApi {
  get token() {
    return env.get('DISCORD_BOT_TOKEN') ?? null
  }

  async #call<T = any>(method: string, path: string, body?: object, auth = true): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`${API}${path}`, {
        method,
        headers: {
          ...(auth ? { Authorization: `Bot ${this.token}` } : {}),
          'Content-Type': 'application/json',
          'User-Agent': 'DiscordBot (https://invade.lol, 1.0)',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      })
      if (response.status === 429 && attempt < 2) {
        const wait = Number(((await response.json().catch(() => null)) as any)?.retry_after ?? 1)
        await sleep(Math.min(wait, 5) * 1000 + 100)
        continue
      }
      const data: any = response.status === 204 ? null : await response.json().catch(() => null)
      if (!response.ok) {
        throw new DiscordError(
          `Discord ${method} ${path.split('?')[0]}: ${response.status}`,
          response.status,
          typeof data?.code === 'number' ? data.code : null
        )
      }
      return data as T
    }
  }

  roles(guildId: string) {
    return this.#call<DiscordRole[]>('GET', `/guilds/${guildId}/roles`)
  }

  channels(guildId: string) {
    return this.#call<DiscordChannel[]>('GET', `/guilds/${guildId}/channels`)
  }

  async members(guildId: string) {
    const all: DiscordMember[] = []
    let after = '0'
    for (;;) {
      const page = await this.#call<DiscordMember[]>(
        'GET',
        `/guilds/${guildId}/members?limit=1000&after=${after}`
      )
      all.push(...page)
      if (page.length < 1000) return all
      after = page[page.length - 1].user.id
    }
  }

  async addRole(guildId: string, userId: string, roleId: string) {
    await this.#call('PUT', `/guilds/${guildId}/members/${userId}/roles/${roleId}`)
  }

  async removeRole(guildId: string, userId: string, roleId: string) {
    await this.#call('DELETE', `/guilds/${guildId}/members/${userId}/roles/${roleId}`)
  }

  send(channelId: string, body: object) {
    return this.#call<{ id: string }>('POST', `/channels/${channelId}/messages`, body)
  }

  async edit(channelId: string, messageId: string, body: object) {
    await this.#call('PATCH', `/channels/${channelId}/messages/${messageId}`, body)
  }

  async dm(userId: string, body: object) {
    const channel = await this.#call<{ id: string }>('POST', '/users/@me/channels', {
      recipient_id: userId,
    })
    await this.send(channel.id, body)
  }

  async editOriginal(applicationId: string, token: string, body: object) {
    await this.#call('PATCH', `/webhooks/${applicationId}/${token}/messages/@original`, body, false)
  }

  async followUp(applicationId: string, token: string, body: object) {
    await this.#call('POST', `/webhooks/${applicationId}/${token}`, body, false)
  }

  async activeThreads(guildId: string) {
    const data = await this.#call<{ threads?: DiscordThread[] }>(
      'GET',
      `/guilds/${guildId}/threads/active`
    )
    return data.threads ?? []
  }

  async archivedThreads(channelId: string) {
    const data = await this.#call<{ threads?: DiscordThread[] }>(
      'GET',
      `/channels/${channelId}/threads/archived/public?limit=100`
    )
    return data.threads ?? []
  }

  messagesAfter(channelId: string, after: string, limit = 100) {
    return this.#call<DiscordMessage[]>(
      'GET',
      `/channels/${channelId}/messages?after=${after}&limit=${limit}`
    )
  }
}
