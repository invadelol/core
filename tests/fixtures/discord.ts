import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import type { BetaStore } from '#services/discord/beta_store'
import {
  DiscordError,
  type DiscordApi,
  type DiscordChannel,
  type DiscordMember,
  type DiscordMessage,
  type DiscordRole,
  type DiscordThread,
} from '#services/discord/discord_api'
import type { ApplicantContext, ApplicantLookup } from '#services/discord/applicant_context'

export const INTERACTIONS_PATH = '/api/desktop/discord/interactions'

/** A key pair standing in for Discord's: tests sign interactions with the private half. */
export function discordKeys() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'jwk' }).x!
  return { publicKey, privateKey, hex: Buffer.from(raw, 'base64url').toString('hex') }
}

export function signInteraction(privateKey: KeyObject, body: string, timestamp: number) {
  const message = Buffer.concat([Buffer.from(String(timestamp)), Buffer.from(body)])
  return sign(null, message, privateKey).toString('hex')
}

/** POSTs an interaction signed like Discord does. */
export function postInteraction(
  http: ApiClient,
  privateKey: KeyObject,
  payload: unknown,
  timestamp = Math.floor(Date.now() / 1000)
) {
  const body = JSON.stringify(payload)
  return http
    .post(INTERACTIONS_PATH)
    .headers({
      'X-Signature-Ed25519': signInteraction(privateKey, body, timestamp),
      'X-Signature-Timestamp': String(timestamp),
    })
    .json(body)
}

/** Redis, in memory, with expiries read off a clock the test controls. */
export class MemoryStore implements BetaStore {
  values = new Map<string, { value: string; until: number }>()
  lists = new Map<string, string[]>()
  constructor(public clock: () => number = Date.now) {}

  #live(key: string) {
    const entry = this.values.get(key)
    if (entry && entry.until <= this.clock()) this.values.delete(key)
    return this.values.get(key) ?? null
  }

  async get(key: string) {
    return this.#live(key)?.value ?? null
  }

  async put(key: string, value: string, ttlSeconds: number, onlyIfAbsent = false) {
    if (onlyIfAbsent && this.#live(key)) return false
    this.values.set(key, { value, until: this.clock() + ttlSeconds * 1000 })
    return true
  }

  async ttl(key: string) {
    const entry = this.#live(key)
    return entry ? Math.ceil((entry.until - this.clock()) / 1000) : null
  }

  async del(key: string) {
    this.values.delete(key)
  }

  async listAdd(key: string, value: string) {
    const list = (this.lists.get(key) ?? []).filter((item) => item !== value)
    this.lists.set(key, [...list, value])
  }

  async listRemove(key: string, value: string) {
    this.lists.set(
      key,
      (this.lists.get(key) ?? []).filter((item) => item !== value)
    )
  }

  async list(key: string) {
    return [...(this.lists.get(key) ?? [])]
  }
}

export interface Call {
  method: string
  args: any[]
}

/** Discord as the bot sees it: the server's roles, channels and members, and every call made. */
export class FakeDiscord implements DiscordApi {
  calls: Call[] = []
  roleList: DiscordRole[] = []
  channelList: DiscordChannel[] = []
  memberList: DiscordMember[] = []
  threads: DiscordThread[] = []
  archived: DiscordThread[] = []
  threadMessages = new Map<string, DiscordMessage[]>()
  /** People whose DMs are closed. */
  closedDms = new Set<string>()
  /** People who left the server. */
  gone = new Set<string>()
  #messages = 0

  #record(method: string, ...args: any[]) {
    this.calls.push({ method, args })
  }

  callsTo(method: string) {
    return this.calls.filter((call) => call.method === method)
  }

  async roles() {
    return this.roleList
  }

  async channels() {
    return this.channelList
  }

  async members() {
    return this.memberList
  }

  async addRole(guildId: string, userId: string, roleId: string) {
    this.#record('addRole', guildId, userId, roleId)
    if (this.gone.has(userId)) throw new DiscordError('Unknown Member', 404, 10007)
    const member = this.memberList.find((m) => m.user.id === userId)
    if (member && !member.roles.includes(roleId)) member.roles.push(roleId)
  }

  async removeRole(guildId: string, userId: string, roleId: string) {
    this.#record('removeRole', guildId, userId, roleId)
    const member = this.memberList.find((m) => m.user.id === userId)
    if (member) member.roles = member.roles.filter((id) => id !== roleId)
  }

  async send(channelId: string, body: object) {
    this.#record('send', channelId, body)
    return { id: String(1900000000000000000n + BigInt(++this.#messages)) }
  }

  async edit(channelId: string, messageId: string, body: object) {
    this.#record('edit', channelId, messageId, body)
  }

  async dm(userId: string, body: object) {
    this.#record('dm', userId, body)
    if (this.closedDms.has(userId)) {
      throw new DiscordError('Cannot send messages to this user', 403, 50007)
    }
  }

  async editOriginal(applicationId: string, token: string, body: object) {
    this.#record('editOriginal', applicationId, token, body)
  }

  async followUp(applicationId: string, token: string, body: object) {
    this.#record('followUp', applicationId, token, body)
  }

  async activeThreads() {
    return this.threads
  }

  async archivedThreads(channelId: string) {
    return this.archived.filter((thread) => thread.parent_id === channelId)
  }

  async messagesAfter(channelId: string, after: string) {
    this.#record('messagesAfter', channelId, after)
    return (this.threadMessages.get(channelId) ?? []).filter((m) => BigInt(m.id) > BigInt(after))
  }
}

/** What the site knows about applicants, set per test. */
export class FakeApplicants implements ApplicantLookup {
  known = new Map<string, ApplicantContext | null>()
  async of(discordId: string) {
    return this.known.has(discordId)
      ? this.known.get(discordId)!
      : { linked: false, handle: null, riotIds: [], games30d: 0 }
  }
}
