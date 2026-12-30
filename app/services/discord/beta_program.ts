import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import {
  DiscordError,
  DiscordRest,
  botIdOf,
  type DiscordApi,
  type DiscordMember,
  type DiscordThread,
  type DiscordUser,
} from '#services/discord/discord_api'
import { redisBetaStore, type BetaStore } from '#services/discord/beta_store'
import {
  databaseApplicants,
  type ApplicantContext,
  type ApplicantLookup,
} from '#services/discord/applicant_context'
import {
  COMPUTERS,
  HOURS,
  PREPRODUCTION,
  declineDm,
  removedDm,
  say,
  welcomeDm,
  welcomeFallback,
  type ChannelIds,
} from '#services/discord/beta_copy'

/**
 * The beta program on the Invade Discord server, run by the bot through interactions
 * (POST /api/desktop/discord/interactions):
 *
 * - "Apply" in #join-the-beta opens a form; the answers become a review post in
 *   #beta-applications, with what the site knows about the person, and Accept / Decline buttons.
 * - Only the Team (or Admin) can press them. Accept gives the Beta Tester role and sends the
 *   welcome by DM; Decline asks for an optional reason and sends a kind no. A declined person can
 *   apply again after 30 days.
 * - Past `BETA_SEATS` testers, new applicants go on a waitlist and their post says so.
 * - `/beta list` shows the testers and their last post in the beta forums over 28 days;
 *   `/beta remove` takes the role back, with a polite DM.
 *
 * Roles and channels are found by name (the server is set up from scripts/discord in the app),
 * so nothing here needs their ids.
 */

export const INVADE_GUILD = '1559588693973409942'
export const DEFAULT_SEATS = 30

export const NAMES = {
  tester: 'Beta Tester',
  team: 'Team',
  admin: 'Admin',
  applications: 'beta-applications',
  announcements: 'beta-announcements',
  bugs: 'beta-bugs',
  feedback: 'beta-feedback',
  chat: 'beta-chat',
  join: 'join-the-beta',
} as const

export const CUSTOM_IDS = {
  apply: 'beta:apply',
  form: 'beta:form',
  accept: 'beta:accept:',
  decline: 'beta:decline:',
  declined: 'beta:declined:',
} as const

export const TYPES = { PING: 1, COMMAND: 2, COMPONENT: 3, MODAL_SUBMIT: 5 } as const
export const CALLBACKS = {
  PONG: 1,
  MESSAGE: 4,
  DEFERRED_MESSAGE: 5,
  DEFERRED_UPDATE: 6,
  MODAL: 9,
} as const
const EPHEMERAL = 1 << 6
const SUPPRESS_EMBEDS = 1 << 2

const DAY = 86_400
/** An application nobody reviewed stops blocking a new one after this. */
const PENDING_TTL = 90 * DAY
export const DECLINED_TTL = 30 * DAY
const LOCK_TTL = 120
const PLACES_TTL_MS = 10 * 60_000
export const ACTIVITY_DAYS = 28
const DISCORD_EPOCH = 1420070400000n

const COLORS = { pending: 0x7b6dff, waitlist: 0xf0b86e, accepted: 0x25a96c, declined: 0x80848e }

export interface Interaction {
  id?: string
  application_id: string
  type: number
  token: string
  guild_id?: string
  channel_id?: string
  member?: { user: DiscordUser & { avatar?: string | null }; roles: string[]; joined_at?: string }
  user?: DiscordUser
  data?: any
  message?: { id: string; channel_id: string; embeds?: any[] }
}

export interface Places {
  tester: string
  team: string | null
  admin: string | null
  applications: string
  ids: ChannelIds
}

export interface Answers {
  riotId: string
  computer: (typeof COMPUTERS)[number]['value']
  hours: (typeof HOURS)[number]['value']
  why: string
  earlier: string
}

const ephemeral = (content: string) => ({
  type: CALLBACKS.MESSAGE,
  data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
})

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text
const unix = (ms: number) => Math.floor(ms / 1000)
/** Shows names and Riot IDs as typed, without Discord reading them as formatting. */
const plain = (text: string) => text.replace(/[\\*_~`|[\]]/g, '\\$&')
const parse = (json: string) => {
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}
export const timeOf = (snowflake: string) => Number((BigInt(snowflake) >> 22n) + DISCORD_EPOCH)
export const snowflakeAt = (ms: number) => String((BigInt(Math.floor(ms)) - DISCORD_EPOCH) << 22n)

/** The form "Apply" opens: five questions, the most a Discord form holds. */
export function applicationForm() {
  return {
    custom_id: CUSTOM_IDS.form,
    title: 'Apply to the Invade beta',
    components: [
      {
        type: 18,
        label: 'Your Riot ID',
        description: 'The account you play on most.',
        component: {
          type: 4,
          custom_id: 'riot_id',
          style: 1,
          min_length: 3,
          max_length: 40,
          placeholder: 'Name#TAG',
          required: true,
        },
      },
      {
        type: 18,
        label: 'Your computer',
        component: {
          type: 3,
          custom_id: 'computer',
          placeholder: 'Windows or macOS',
          options: COMPUTERS.map(({ value, label, description }) => ({
            value,
            label,
            description,
          })),
          required: true,
        },
      },
      {
        type: 18,
        label: 'How much do you play each week?',
        component: {
          type: 3,
          custom_id: 'hours',
          placeholder: 'Pick one',
          options: HOURS.map(({ value, label }) => ({ value, label })),
          required: true,
        },
      },
      {
        type: 18,
        label: 'Why do you want to test?',
        description: 'And what would you look at first? A few sentences are enough.',
        component: {
          type: 4,
          custom_id: 'why',
          style: 2,
          min_length: 20,
          max_length: 1000,
          required: true,
        },
      },
      {
        type: 18,
        label: 'Feedback you already gave',
        description: 'Optional. A bug, idea or post you shared before, in the app or here.',
        component: { type: 4, custom_id: 'earlier', style: 2, max_length: 500, required: false },
      },
    ],
  }
}

/** The answers of a submitted form, whichever way Discord nests them; null when one is missing. */
export function readForm(data: any): Answers | null {
  const values = new Map<string, string>()
  for (const row of data?.components ?? []) {
    const fields = row?.type === 18 ? [row.component] : (row?.components ?? [])
    for (const field of fields) {
      if (!field?.custom_id) continue
      const value = Array.isArray(field.values) ? field.values[0] : field.value
      if (typeof value === 'string') values.set(field.custom_id, value.trim())
    }
  }
  const computer = COMPUTERS.find((c) => c.value === values.get('computer'))?.value
  const hours = HOURS.find((h) => h.value === values.get('hours'))?.value
  const riotId = values.get('riot_id') ?? ''
  const why = values.get('why') ?? ''
  if (!computer || !hours || !riotId || !why) return null
  return {
    riotId: clip(riotId, 40),
    computer,
    hours,
    why: clip(why, 1000),
    earlier: clip(values.get('earlier') ?? '', 500),
  }
}

const avatarOf = (user: { id: string; avatar?: string | null }) =>
  user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`

function contextFields(context: ApplicantContext | null) {
  if (!context) return [{ name: 'Invade account', value: 'Unknown', inline: true }]
  if (!context.linked) {
    return [{ name: 'Invade account', value: 'None linked to this Discord', inline: true }]
  }
  return [
    {
      name: 'Invade account',
      value: context.handle
        ? `[@${context.handle}](${PREPRODUCTION}/u/${context.handle})`
        : 'Linked',
      inline: true,
    },
    { name: 'Tracked games, 30 days', value: String(context.games30d), inline: true },
    ...(context.riotIds.length
      ? [{ name: 'League accounts', value: clip(context.riotIds.join(', '), 1024), inline: true }]
      : []),
  ]
}

/** The post the team reviews in #beta-applications. */
export function reviewPost(input: {
  member: NonNullable<Interaction['member']>
  answers: Answers
  context: ApplicantContext | null
  waitlist: boolean
  seats: { taken: number; total: number }
  now: number
}) {
  const { member, answers, context, waitlist, seats, now } = input
  const user = member.user
  const joined = member.joined_at ? Date.parse(member.joined_at) : Number.NaN
  const computer = COMPUTERS.find((c) => c.value === answers.computer)!
  const fields = [
    { name: 'Riot ID', value: plain(answers.riotId), inline: true },
    {
      name: 'Computer',
      value: answers.computer === 'macos' ? 'macOS (Nightly is Windows only)' : computer.label,
      inline: true,
    },
    { name: 'Plays', value: HOURS.find((h) => h.value === answers.hours)!.label, inline: true },
    { name: 'Why they want to test', value: answers.why },
    ...(answers.earlier ? [{ name: 'Feedback they already gave', value: answers.earlier }] : []),
    ...contextFields(context),
    {
      name: 'In the server since',
      value: Number.isNaN(joined) ? 'Unknown' : `<t:${unix(joined)}:D> (<t:${unix(joined)}:R>)`,
      inline: true,
    },
    {
      name: 'Status',
      value: waitlist
        ? `Waitlist: the wave is full (${seats.taken}/${seats.total} testers)`
        : 'Waiting for review',
    },
  ]
  return {
    embeds: [
      {
        title: 'Beta application',
        color: waitlist ? COLORS.waitlist : COLORS.pending,
        author: { name: clip(user.global_name || user.username, 256), icon_url: avatarOf(user) },
        description: `<@${user.id}> · ${plain(user.username)}`,
        fields,
        footer: { text: `Testers ${seats.taken}/${seats.total}` },
        timestamp: new Date(now).toISOString(),
      },
    ],
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: 'Accept', custom_id: `${CUSTOM_IDS.accept}${user.id}` },
          { type: 2, style: 4, label: 'Decline', custom_id: `${CUSTOM_IDS.decline}${user.id}` },
        ],
      },
    ],
    allowed_mentions: { parse: [] },
  }
}

/** The review post once decided: same answers, a new status and colour, no buttons. */
export function reviewedPost(message: Interaction['message'], status: string, color: number) {
  // Only the fields a request may carry: what Discord adds when it returns an embed stays out.
  const sent = message?.embeds?.[0] ?? {}
  const fields = (sent.fields ?? [])
    .filter((field: any) => field.name !== 'Status')
    .map(({ name, value, inline }: any) => ({ name, value, inline: !!inline }))
  const embed = {
    title: sent.title ?? 'Beta application',
    ...(sent.description ? { description: sent.description } : {}),
    ...(sent.author?.name
      ? { author: { name: sent.author.name, icon_url: sent.author.icon_url } }
      : {}),
    ...(sent.footer?.text ? { footer: { text: sent.footer.text } } : {}),
    ...(sent.timestamp ? { timestamp: sent.timestamp } : {}),
    color,
    fields: [...fields, { name: 'Status', value: clip(status, 1024) }],
  }
  return { embeds: [embed], components: [], allowed_mentions: { parse: [] } }
}

/** Whether the applicant said they play on a Mac, read back from the review post. */
function onMac(message: Interaction['message']) {
  const field = message?.embeds?.[0]?.fields?.find((f: any) => f.name === 'Computer')
  return typeof field?.value === 'string' && field.value.startsWith('macOS')
}

const dmRefused = (error: unknown) =>
  error instanceof DiscordError && (error.code === 50007 || error.status === 403)

export class BetaProgram {
  discord: DiscordApi = new DiscordRest()
  store: BetaStore = redisBetaStore
  applicants: ApplicantLookup = databaseApplicants
  prefix = 'discord:beta:'
  guildId = INVADE_GUILD
  clock = () => Date.now()

  #places: { at: number; value: Places | null } | null = null
  #work = new Set<Promise<void>>()
  #warnedAboutApp = false

  #seats: number | null = null

  /** Testers taken before applicants wait: `BETA_SEATS`, 30 by default (tests set their own). */
  get seats(): number {
    return this.#seats ?? env.get('BETA_SEATS') ?? DEFAULT_SEATS
  }

  set seats(value: number | null) {
    this.#seats = value
  }

  get ready() {
    return !!env.get('DISCORD_BOT_TOKEN')
  }

  /** Waits for the work answered interactions left running (tests). */
  async settled() {
    while (this.#work.size) await Promise.allSettled([...this.#work])
  }

  /** Drops the cached roles and channels (tests, or after a server change). */
  forget() {
    this.#places = null
  }

  #key(...parts: string[]) {
    return `${this.prefix}${parts.join(':')}`
  }

  async handle(interaction: Interaction): Promise<object> {
    if (interaction.type === TYPES.PING) return { type: CALLBACKS.PONG }
    this.#checkApplication(interaction)
    try {
      if (interaction.guild_id !== this.guildId || !interaction.member) {
        return ephemeral(say.onlyInServer)
      }
      const places = this.ready ? await this.places() : null
      if (!places) return ephemeral(say.notOpen)
      const id: string = interaction.data?.custom_id ?? ''
      if (interaction.type === TYPES.COMPONENT) {
        if (id === CUSTOM_IDS.apply) return await this.#apply(interaction, places)
        if (id.startsWith(CUSTOM_IDS.accept)) {
          return await this.#accept(interaction, places, id.slice(CUSTOM_IDS.accept.length))
        }
        if (id.startsWith(CUSTOM_IDS.decline)) {
          return this.#askReason(interaction, places, id.slice(CUSTOM_IDS.decline.length))
        }
      }
      if (interaction.type === TYPES.MODAL_SUBMIT) {
        if (id === CUSTOM_IDS.form) return await this.#submit(interaction, places)
        if (id.startsWith(CUSTOM_IDS.declined)) {
          return await this.#decline(interaction, places, id.slice(CUSTOM_IDS.declined.length))
        }
      }
      if (interaction.type === TYPES.COMMAND && interaction.data?.name === 'beta') {
        return await this.#command(interaction, places)
      }
      return ephemeral(say.unknown)
    } catch (error) {
      logger.error({ err: error }, 'beta: interaction failed')
      return ephemeral(say.error)
    }
  }

  /** The bot that posts and the application that receives interactions must be the same one. */
  #checkApplication(interaction: Interaction) {
    const bot = botIdOf(env.get('DISCORD_BOT_TOKEN'))
    if (bot && interaction.application_id && bot !== interaction.application_id) {
      if (!this.#warnedAboutApp) {
        logger.error(
          { bot, application: interaction.application_id },
          'beta: DISCORD_BOT_TOKEN belongs to another application than the interactions'
        )
      }
      this.#warnedAboutApp = true
    }
  }

  /** The roles and channels, found by name and kept a few minutes; null until the server has them. */
  async places(): Promise<Places | null> {
    const now = this.clock()
    if (this.#places?.value && now - this.#places.at < PLACES_TTL_MS) return this.#places.value
    const [roles, channels] = await Promise.all([
      this.discord.roles(this.guildId),
      this.discord.channels(this.guildId),
    ])
    const role = (name: string) => roles.find((r) => r.name === name)?.id ?? null
    const channel = (name: string) => channels.find((c) => c.name === name)?.id ?? null
    const tester = role(NAMES.tester)
    const applications = channel(NAMES.applications)
    const value =
      tester && applications
        ? {
            tester,
            team: role(NAMES.team),
            admin: role(NAMES.admin),
            applications,
            ids: {
              announcements: channel(NAMES.announcements),
              bugs: channel(NAMES.bugs),
              feedback: channel(NAMES.feedback),
              chat: channel(NAMES.chat),
              join: channel(NAMES.join),
            },
          }
        : null
    this.#places = { at: now, value }
    return value
  }

  /** The members holding Beta Tester. */
  async testers(places: Places): Promise<DiscordMember[]> {
    const members = await this.discord.members(this.guildId)
    return members.filter((m) => !m.user.bot && m.roles.includes(places.tester))
  }

  #isTeam(interaction: Interaction, places: Places) {
    const roles = interaction.member?.roles ?? []
    return roles.some((id) => id === places.team || id === places.admin)
  }

  /** Runs `task` after the answer went out; `fail` tells the person when it breaks. */
  #later(task: () => Promise<void>, fail: () => Promise<void>) {
    const run = task()
      .catch(async (error) => {
        logger.error({ err: error }, 'beta: follow-up work failed')
        await fail().catch((err) => logger.warn({ err }, 'beta: could not report the failure'))
      })
      .finally(() => this.#work.delete(run))
    this.#work.add(run)
  }

  /** Why this person can't apply now, or null when they can. */
  async #refusal(interaction: Interaction, places: Places) {
    const member = interaction.member!
    if (member.roles.includes(places.tester)) return say.alreadyTester(places.ids)
    const pending = await this.store.get(this.#key('pending', member.user.id))
    if (pending) return parse(pending)?.waitlist ? say.waitlisted : say.pending
    const declined = await this.store.ttl(this.#key('declined', member.user.id))
    if (declined) return say.declinedRecently(unix(this.clock()) + declined)
    return null
  }

  async #apply(interaction: Interaction, places: Places) {
    const refusal = await this.#refusal(interaction, places)
    if (refusal) return ephemeral(refusal)
    return { type: CALLBACKS.MODAL, data: applicationForm() }
  }

  async #submit(interaction: Interaction, places: Places) {
    const answers = readForm(interaction.data)
    if (!answers) return ephemeral(say.incomplete)
    const refusal = await this.#refusal(interaction, places)
    if (refusal) return ephemeral(refusal)
    const member = interaction.member!
    const pendingKey = this.#key('pending', member.user.id)
    const now = this.clock()
    const claimed = await this.store.put(pendingKey, JSON.stringify({ at: now }), PENDING_TTL, true)
    if (!claimed) return ephemeral(say.pending)

    this.#later(
      async () => {
        const taken = await this.testers(places).then((list) => list.length)
        const waitlist = taken >= this.seats
        const context = await this.applicants.of(member.user.id)
        const post = reviewPost({
          member,
          answers,
          context,
          waitlist,
          seats: { taken, total: this.seats },
          now,
        })
        const message = await this.discord.send(places.applications, post)
        if (waitlist) await this.store.listAdd(this.#key('waitlist'), member.user.id)
        await this.store.put(
          pendingKey,
          JSON.stringify({ at: now, message: message.id, waitlist }),
          PENDING_TTL
        )
        await this.discord.editOriginal(interaction.application_id, interaction.token, {
          content: say.thanks({ waitlist, mac: answers.computer === 'macos' }),
          allowed_mentions: { parse: [] },
        })
      },
      async () => {
        await this.store.del(pendingKey)
        await this.discord.editOriginal(interaction.application_id, interaction.token, {
          content: say.error,
        })
      }
    )
    return { type: CALLBACKS.DEFERRED_MESSAGE, data: { flags: EPHEMERAL } }
  }

  /** Takes the review of one post for a couple of minutes, so two presses don't both run. */
  async #lock(interaction: Interaction) {
    const message = interaction.message
    if (!message) return false
    return this.store.put(
      this.#key('review', message.id),
      interaction.member!.user.id,
      LOCK_TTL,
      true
    )
  }

  #failQuietly(interaction: Interaction) {
    return async () => {
      if (interaction.message) await this.store.del(this.#key('review', interaction.message.id))
      await this.discord.followUp(interaction.application_id, interaction.token, {
        content: say.error,
        flags: EPHEMERAL,
      })
    }
  }

  async #accept(interaction: Interaction, places: Places, applicant: string) {
    if (!this.#isTeam(interaction, places)) return ephemeral(say.teamOnly)
    if (!/^\d{17,20}$/.test(applicant)) return ephemeral(say.unknown)
    if (!(await this.#lock(interaction))) return ephemeral(say.inProgress)
    const message = interaction.message!
    const reviewer = interaction.member!.user.id

    this.#later(async () => {
      const at = unix(this.clock())
      try {
        await this.discord.addRole(this.guildId, applicant, places.tester)
      } catch (error) {
        // 10007: they left the server.
        if (error instanceof DiscordError && error.code === 10007) {
          await this.#clear(applicant)
          await this.discord.edit(
            message.channel_id,
            message.id,
            reviewedPost(
              message,
              `<@${applicant}> left the server before the review.`,
              COLORS.declined
            )
          )
          return
        }
        throw error
      }
      await this.#clear(applicant)
      await this.store.del(this.#key('declined', applicant))
      let note = 'Welcome DM sent.'
      try {
        await this.discord.dm(applicant, {
          content: welcomeDm(places.ids, onMac(message)),
          flags: SUPPRESS_EMBEDS,
          allowed_mentions: { parse: [] },
        })
      } catch (error) {
        if (!dmRefused(error) || !places.ids.announcements) throw error
        await this.discord.send(places.ids.announcements, {
          content: welcomeFallback(applicant),
          allowed_mentions: { users: [applicant] },
        })
        note = `DMs closed: pinged in <#${places.ids.announcements}>.`
      }
      await this.discord.edit(
        message.channel_id,
        message.id,
        reviewedPost(message, `Accepted by <@${reviewer}> <t:${at}:R>.\n${note}`, COLORS.accepted)
      )
    }, this.#failQuietly(interaction))
    return { type: CALLBACKS.DEFERRED_UPDATE }
  }

  #askReason(interaction: Interaction, places: Places, applicant: string) {
    if (!this.#isTeam(interaction, places)) return ephemeral(say.teamOnly)
    if (!/^\d{17,20}$/.test(applicant)) return ephemeral(say.unknown)
    return {
      type: CALLBACKS.MODAL,
      data: {
        custom_id: `${CUSTOM_IDS.declined}${applicant}`,
        title: 'Decline this application',
        components: [
          {
            type: 18,
            label: 'Reason (optional)',
            description: 'Sent to them in the DM. Leave it empty for the standard message.',
            component: { type: 4, custom_id: 'reason', style: 2, max_length: 500, required: false },
          },
        ],
      },
    }
  }

  async #decline(interaction: Interaction, places: Places, applicant: string) {
    if (!this.#isTeam(interaction, places)) return ephemeral(say.teamOnly)
    if (!/^\d{17,20}$/.test(applicant) || !interaction.message) return ephemeral(say.unknown)
    if (!(await this.#lock(interaction))) return ephemeral(say.inProgress)
    const message = interaction.message
    const reviewer = interaction.member!.user.id
    const reason = clip(
      (interaction.data?.components ?? [])
        .map((row: any) => (row?.type === 18 ? row.component : row?.components?.[0]))
        .find((field: any) => field?.custom_id === 'reason')
        ?.value?.trim() ?? '',
      500
    )

    this.#later(async () => {
      const now = this.clock()
      await this.store.put(this.#key('declined', applicant), String(now), DECLINED_TTL)
      await this.#clear(applicant)
      let note = 'DM sent.'
      try {
        await this.discord.dm(applicant, {
          content: declineDm(places.ids, unix(now) + DECLINED_TTL, reason),
          flags: SUPPRESS_EMBEDS,
          allowed_mentions: { parse: [] },
        })
      } catch (error) {
        if (!dmRefused(error)) throw error
        note = 'DM not delivered: their DMs are closed.'
      }
      const status = [
        `Declined by <@${reviewer}> <t:${unix(now)}:R>.`,
        reason ? `Reason: ${reason}` : '',
        note,
      ]
      await this.discord.edit(
        message.channel_id,
        message.id,
        reviewedPost(message, status.filter(Boolean).join('\n'), COLORS.declined)
      )
    }, this.#failQuietly(interaction))
    return { type: CALLBACKS.DEFERRED_UPDATE }
  }

  /** The application is decided: no longer pending, off the waitlist. */
  async #clear(applicant: string) {
    await this.store.del(this.#key('pending', applicant))
    await this.store.listRemove(this.#key('waitlist'), applicant)
  }

  async #command(interaction: Interaction, places: Places) {
    if (!this.#isTeam(interaction, places)) return ephemeral(say.teamCommand)
    const sub = interaction.data?.options?.[0]
    const reply = (body: object) =>
      this.discord.editOriginal(interaction.application_id, interaction.token, {
        allowed_mentions: { parse: [] },
        ...body,
      })
    const fail = async () => {
      await reply({ content: say.error })
    }

    if (sub?.name === 'list') {
      this.#later(async () => reply(await this.#listing(places)), fail)
      return { type: CALLBACKS.DEFERRED_MESSAGE, data: { flags: EPHEMERAL } }
    }

    if (sub?.name === 'remove') {
      const target: string | undefined = sub.options?.find((o: any) => o.name === 'user')?.value
      if (!target) return ephemeral(say.unknown)
      const resolved = interaction.data?.resolved?.members?.[target]
      if (!resolved?.roles?.includes(places.tester)) {
        return ephemeral(`<@${target}> isn't a Beta Tester.`)
      }
      this.#later(async () => {
        await this.discord.removeRole(this.guildId, target, places.tester)
        let note = 'They got a DM.'
        try {
          await this.discord.dm(target, {
            content: removedDm(places.ids),
            flags: SUPPRESS_EMBEDS,
            allowed_mentions: { parse: [] },
          })
        } catch (error) {
          if (!dmRefused(error)) throw error
          note = 'Their DMs are closed, so they got no message.'
        }
        await reply({ content: `Removed <@${target}> from the beta. ${note}` })
      }, fail)
      return { type: CALLBACKS.DEFERRED_MESSAGE, data: { flags: EPHEMERAL } }
    }

    return ephemeral(say.unknown)
  }

  /** The testers, the quiet ones first, with their last post in the beta forums. */
  async #listing(places: Places) {
    const [testers, activity, waitlist] = await Promise.all([
      this.testers(places),
      this.activity(places),
      this.store.list(this.#key('waitlist')),
    ])
    const rows = testers
      .map((member) => ({ id: member.user.id, last: activity.get(member.user.id) ?? null }))
      .sort((a, b) => (a.last?.at ?? 0) - (b.last?.at ?? 0))
    const lines = rows.map(({ id, last }) =>
      last
        ? `<@${id}> · last post <t:${unix(last.at)}:R> in <#${last.channel}>`
        : `<@${id}> · no post in ${ACTIVITY_DAYS} days`
    )
    let description = lines.length ? '' : 'No testers yet.'
    for (const [i, line] of lines.entries()) {
      if (description.length + line.length + 40 > 4000) {
        description += `\n…and ${lines.length - i} more`
        break
      }
      description += `${description ? '\n' : ''}${line}`
    }
    const quiet = rows.filter((row) => !row.last).length
    return {
      embeds: [
        {
          title: `Beta testers: ${testers.length}/${this.seats}`,
          color: COLORS.accepted,
          description,
          fields: [
            {
              name: 'Waitlist',
              value: waitlist.length
                ? clip(waitlist.map((id) => `<@${id}>`).join(' '), 1024)
                : 'Nobody',
            },
          ],
          footer: {
            text: `${quiet} without a post in #${NAMES.bugs} or #${NAMES.feedback} over ${ACTIVITY_DAYS} days`,
          },
        },
      ],
    }
  }

  /** Each person's last message in the beta forums over the last 28 days. */
  async activity(places: Places) {
    const forums = [places.ids.bugs, places.ids.feedback].filter((id): id is string => !!id)
    const since = this.clock() - ACTIVITY_DAYS * DAY * 1000
    const last = new Map<string, { at: number; channel: string }>()
    if (!forums.length) return last
    const [active, ...archived] = await Promise.all([
      this.discord.activeThreads(this.guildId),
      ...forums.map((forum) => this.discord.archivedThreads(forum)),
    ])
    const threads = new Map<string, DiscordThread>()
    for (const thread of [...active, ...archived.flat()]) {
      if (!forums.includes(thread.parent_id)) continue
      if (thread.last_message_id && timeOf(thread.last_message_id) < since) continue
      threads.set(thread.id, thread)
    }
    const queue = [...threads.values()]
    const worker = async () => {
      for (let thread = queue.shift(); thread; thread = queue.shift()) {
        let after = snowflakeAt(since)
        for (let page = 0; page < 5; page++) {
          const messages = await this.discord.messagesAfter(thread.id, after, 100)
          for (const message of messages) {
            if (message.author.bot) continue
            const at = Date.parse(message.timestamp)
            const seen = last.get(message.author.id)
            if (!seen || at > seen.at)
              last.set(message.author.id, { at, channel: thread.parent_id })
          }
          if (messages.length < 100) break
          after = messages.reduce((max, m) => (BigInt(m.id) > BigInt(max) ? m.id : max), after)
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
    return last
  }
}

export default new BetaProgram()
