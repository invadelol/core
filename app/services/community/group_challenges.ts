import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import Summoner from '#models/summoner'
import communityGames from '#services/community/games'
import groupPosts from '#services/community/group_posts'
import { inBackground } from '#services/riot/client'
import groupDiscord, { deliveryOf } from '#services/community/group_discord'
import { eveningBefore } from '#services/community/group_board'
import {
  botMessage,
  postLocale,
  withPage,
  type Delivery,
} from '#services/community/discord_webhooks'
import type { RankSnapshot } from '#services/community/group_recap'
import { AccountError } from '#services/accounts/errors'
import {
  CHALLENGE_QUEUE,
  dayEnds,
  draftOf,
  EDIT_EVERY_MS,
  offsetIn,
  PODIUM_AFTER_MS,
  standingsOf,
  statusOf,
  teamScores,
  type ChallengeView,
  type Team,
} from '#services/community/group_challenge'
import {
  botChallengeMessage,
  challengeMessage,
  offMessage,
  overMessage,
  podiumMessage,
  watchOf,
  watchReply,
} from '#services/community/challenge_messages'

/**
 * A group's SoloQ challenges, stored and looked after (docs/desktop-sync.md §15.12): the latest
 * one with its standings, a new one, one cancelled; and in each round of the group posts, the
 * players' ranks asked of Riot at the start, the message in the group's Discord channel kept up
 * to date, then the podium, and a direct message to whoever asked for one.
 */

const SNOWFLAKE = /^\d{15,22}$/
/** Direct messages sent at the end of one challenge at most. */
const DMS_PER_CHALLENGE = 100
/** Ranks a round asks of Riot at once (background work may have 4 requests of a kind waiting). */
const RANKS_AT_ONCE = 4

type Row = Record<string, unknown>

const ms = (value: unknown) => new Date(value as string).getTime()

export class GroupChallenges {
  /**
   * Asks Riot for these accounts' ranks when stale. Shortly waited for while someone waits for the
   * answer; a round (`all`) waits for every one of them, a few at a time and behind the website's
   * visitors: a podium told from half the ranks would name the wrong winner. Tests stand it in.
   */
  refreshRanks = async (puuids: string[], all = false) => {
    if (!puuids.length) return
    const players = await Summoner.query().whereIn('puuid', puuids)
    const { default: groups } = await import('#services/community/groups')
    if (!all) return groups.refreshRanks(players)
    await inBackground(async () => {
      for (let i = 0; i < players.length; i += RANKS_AT_ONCE) {
        await groups.refreshRanks(players.slice(i, i + RANKS_AT_ONCE))
      }
    })
  }

  /** The challenge's rows: its players with their Riot IDs. */
  private async playersOf(challengeId: string) {
    return (await db
      .from('invade_group_challenge_player as cp')
      .leftJoin('riot_player as p', 'p.puuid', 'cp.puuid')
      .where('cp.challenge_id', challengeId)
      .select('cp.puuid', 'cp.team', 'p.game_name', 'p.tag_line', 'p.profile_icon_id')) as Row[]
  }

  /** Their Solo/Duo snapshots: the last one before `from`, and all of them up to `to`. */
  private async snapshots(puuids: string[], from: number, to: number): Promise<RankSnapshot[]> {
    if (!puuids.length) return []
    const ranks = await db.rawQuery(
      `SELECT puuid, tier, division, league_points, fetched_at FROM riot_rank
       WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
         AND fetched_at >= :from AND fetched_at <= :to
       UNION
       SELECT * FROM (
         SELECT DISTINCT ON (puuid) puuid, tier, division, league_points, fetched_at
         FROM riot_rank
         WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
           AND fetched_at < :from
         ORDER BY puuid, fetched_at DESC
       ) b
       ORDER BY puuid, fetched_at`,
      { puuids, from: new Date(from), to: new Date(to) }
    )
    return (ranks.rows as Row[]).map((r) => ({
      puuid: String(r.puuid),
      tier: String(r.tier),
      division: r.division === null ? null : String(r.division),
      lp: Number(r.league_points),
      at: ms(r.fetched_at),
    }))
  }

  /** A stored challenge with its standings now; `offset`: the viewer's minutes from UTC. */
  async view(row: Row, now: number, offset?: number): Promise<ChallengeView> {
    const id = String(row.id)
    const startsAt = ms(row.starts_at)
    const endsAt = ms(row.ends_at)
    const zone = String(row.time_zone)
    const maxGames = row.max_games === null ? null : Number(row.max_games)
    const players = await this.playersOf(id)
    const puuids = players.map((p) => String(p.puuid))
    const until = Math.min(now, endsAt + PODIUM_AFTER_MS)
    const [snapshots, found] = await Promise.all([
      this.snapshots(puuids, startsAt, until),
      now >= startsAt
        ? communityGames.startsOf(puuids, [CHALLENGE_QUEUE], startsAt, until)
        : Promise.resolve([]),
    ])
    // One row per game and player, whatever the store holds twice.
    const seen = new Set<string>()
    const games = found.filter((g) => {
      const key = `${g.matchId}:${g.puuid}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    const ends = dayEnds(startsAt, endsAt, zone)
    const evening = eveningBefore(now, offset ?? offsetIn(now, zone))
    const standings = standingsOf({
      players: players.map((p) => ({
        puuid: String(p.puuid),
        team: p.team === 'a' || p.team === 'b' ? (p.team as Team) : null,
      })),
      startsAt,
      endsAt,
      maxGames,
      now,
      evening,
      snapshots,
      games,
      ends,
    })
    const who = new Map(players.map((p) => [String(p.puuid), p] as const))
    const teams = Boolean(row.teams)
    return {
      id,
      status: statusOf({ startsAt, endsAt }, now),
      startsAt,
      endsAt,
      timeZone: zone,
      maxGames,
      teams: teams
        ? teamScores(standings, { a: String(row.team_a ?? 'A'), b: String(row.team_b ?? 'B') })
        : null,
      evening,
      ends,
      players: standings.map((s) => {
        const p = who.get(s.puuid)
        return {
          ...s,
          name: p?.game_name ? String(p.game_name) : '?',
          tag: p?.tag_line ? String(p.tag_line) : '',
          icon:
            p?.profile_icon_id === null || p?.profile_icon_id === undefined
              ? 29
              : Number(p.profile_icon_id),
        }
      }),
      finished: row.finished_at !== null && row.finished_at !== undefined,
    }
  }

  /** The group's latest challenge (one cancelled left out), or null. */
  async latest(groupId: string, now = Date.now(), offset?: number) {
    const row = await db
      .from('invade_group_challenge')
      .where({ group_id: groupId, cancelled: false })
      .orderBy('created_at', 'desc')
      .first()
    return row ? this.view(row, now, offset) : null
  }

  /** The group's challenge not over yet (going on, or to come), or null. */
  private open(groupId: string, now: number, client: any = db) {
    return client
      .from('invade_group_challenge')
      .where({ group_id: groupId, cancelled: false })
      .whereNull('finished_at')
      .where('ends_at', '>=', new Date(now - PODIUM_AFTER_MS))
      .first()
  }

  /**
   * A new challenge (see `draftOf`), one at a time per group. One that starts now gets its
   * players' ranks first; the group's channel is told at once when it takes challenges.
   */
  async create(groupId: string, body: Row, members: string[], now = Date.now(), offset?: number) {
    const draft = draftOf(body, members, now)
    const id = await db.transaction(async (trx) => {
      await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(:key))', {
        key: `group-challenge:${groupId}`,
      })
      if (await this.open(groupId, now, trx)) {
        throw AccountError.limit('This group already has a challenge going on.')
      }
      const [created] = await trx
        .table('invade_group_challenge')
        .insert({
          group_id: groupId,
          starts_at: new Date(draft.startsAt),
          ends_at: new Date(draft.endsAt),
          time_zone: draft.timeZone,
          max_games: draft.maxGames,
          teams: draft.teams,
          team_a: draft.teamA,
          team_b: draft.teamB,
          ranked_at: draft.startsAt <= now ? new Date(now) : null,
        })
        .returning('id')
      const challengeId = String(created.id ?? created)
      await trx
        .table('invade_group_challenge_player')
        .insert(
          draft.players.map((p) => ({ challenge_id: challengeId, puuid: p.puuid, team: p.team }))
        )
      return challengeId
    })
    if (draft.startsAt <= now) await this.refreshRanks(draft.players.map((p) => p.puuid))
    await this.tick(id, now).catch((error) =>
      logger.warn({ err: error, challenge: id }, 'group challenge announce failed')
    )
    return this.latest(groupId, now, offset)
  }

  /** The owner calls off the challenge going on (or to come); the latest one back. */
  async cancel(groupId: string, now = Date.now(), offset?: number) {
    const open = await this.open(groupId, now)
    if (!open) throw AccountError.notFound('This group has no challenge going on.')
    await db
      .from('invade_group_challenge')
      .where('id', String(open.id))
      .update({ cancelled: true, finished_at: new Date(now) })
    await this.calledOff(groupId, open, now).catch((error) =>
      logger.warn({ err: error, challenge: open.id }, 'group challenge message not updated')
    )
    return this.latest(groupId, now, offset)
  }

  /** The bot's message of a challenge called off says so, without its button. */
  private async calledOff(groupId: string, row: Row, now: number) {
    if (!row.discord_message_id) return
    const group = await db
      .from('invade_group')
      .where('id', groupId)
      .select('name', 'discord_channel_id', 'webhook_locale')
      .first()
    if (!group?.discord_channel_id) return
    await this.edit(
      String(group.discord_channel_id),
      String(row.discord_message_id),
      offMessage(await this.view(row, now), postLocale(group.webhook_locale), String(group.name))
    )
  }

  /** One round: each challenge not over yet looked after (see `tick`); how many messages went. */
  async round(now = Date.now()) {
    const open = (await db
      .from('invade_group_challenge')
      .where('cancelled', false)
      .whereNull('finished_at')
      .where('starts_at', '<=', new Date(now + EDIT_EVERY_MS))
      .select('id')) as Row[]
    let sent = 0
    for (const { id } of open) {
      sent += await this.tick(String(id), now).catch((error) => {
        logger.warn({ err: error, challenge: id }, 'group challenge round failed')
        return 0
      })
    }
    return sent
  }

  /**
   * One challenge at `now`: its players' ranks asked of Riot once it starts; its message posted
   * to the group's channel (when it takes challenges), then the bot's brought up to date every
   * `EDIT_EVERY_MS`; past its end and `PODIUM_AFTER_MS`, the podium, once, and the direct
   * messages. Each step is claimed first, so two servers do not both do it. Messages sent.
   */
  async tick(challengeId: string, now = Date.now()) {
    const row = (await db
      .from('invade_group_challenge as c')
      .join('invade_group as g', 'g.id', 'c.group_id')
      .where('c.id', challengeId)
      .select(
        'c.*',
        'g.name as group_name',
        'g.visibility as group_visibility',
        'g.discord_channel_id',
        'g.webhook_encrypted',
        'g.webhook_broken_at',
        'g.webhook_locale',
        'g.webhook_challenge'
      )
      .first()) as Row | undefined
    if (!row || row.cancelled || row.finished_at) return 0
    const startsAt = ms(row.starts_at)
    const endsAt = ms(row.ends_at)
    const players = async () => {
      const rows = await this.playersOf(challengeId)
      return rows.map((p) => String(p.puuid))
    }
    const claim = async (column: string, was: unknown) => {
      const done = await db
        .from('invade_group_challenge')
        .where('id', challengeId)
        .where((q) => (was === null ? q.whereNull(column) : q.where(column, was as Date)))
        .update({ [column]: new Date(now) })
      return Boolean(Number(done))
    }

    if (now >= startsAt && row.ranked_at === null) {
      if (await claim('ranked_at', null)) await this.refreshRanks(await players(), true)
    }

    const channel = row.webhook_broken_at ? null : groupPosts.channelOf(row)
    const posts = channel && row.webhook_challenge !== false ? channel : null
    const locale = postLocale(row.webhook_locale)
    const groupName = String(row.group_name)
    const group = { id: String(row.group_id), visibility: row.group_visibility }
    const linked = <T extends object>(message: T, bot: boolean) =>
      withPage(message, group, locale, { challenge: true, bot })
    let sent = 0

    if (now >= endsAt + PODIUM_AFTER_MS) {
      if (!(await claim('finished_at', null))) return 0
      await this.refreshRanks(await players(), true)
      const view = await this.view({ ...row, finished_at: new Date(now) }, now)
      if (posts) {
        if ('bot' in posts && row.discord_message_id) {
          // Its standings at the end, without the button.
          await this.edit(
            posts.bot,
            String(row.discord_message_id),
            linked({ ...botChallengeMessage(view, locale, groupName), components: [] }, true)
          )
        }
        const podium = podiumMessage(view, locale, groupName)
        const delivery = await groupPosts.send(
          posts,
          linked(podium, false),
          linked(botMessage(podium), true)
        )
        if (delivery.ok) sent++
        else if (delivery.gone) await this.broken(String(row.group_id), now)
      }
      await this.tellWatchers(challengeId, view, locale, groupName)
      return sent
    }

    if (!posts) return 0
    const editedAt = row.edited_at ? ms(row.edited_at) : null
    if (editedAt === null) {
      if (!(await claim('edited_at', null))) return 0
      const view = await this.view(row, now)
      const delivery = await this.post(
        posts,
        linked(challengeMessage(view, locale, groupName), false),
        linked(botChallengeMessage(view, locale, groupName), true)
      )
      if (delivery.ok) {
        sent++
        if (delivery.id) {
          await db
            .from('invade_group_challenge')
            .where('id', challengeId)
            .update({ discord_message_id: delivery.id })
        }
      } else {
        await db.from('invade_group_challenge').where('id', challengeId).update({ edited_at: null })
        if (delivery.gone) await this.broken(String(row.group_id), now)
      }
      return sent
    }

    // Only the bot's message is kept up to date (a webhook's is not ours to change).
    if (!('bot' in posts) || !row.discord_message_id || now - editedAt < EDIT_EVERY_MS) return 0
    if (now < startsAt && startsAt - now > EDIT_EVERY_MS) return 0
    if (!(await claim('edited_at', row.edited_at))) return 0
    await this.refreshRanks(await players(), true)
    const view = await this.view(row, now)
    const edited = await this.edit(
      posts.bot,
      String(row.discord_message_id),
      linked(botChallengeMessage(view, locale, groupName), true)
    )
    if (!edited.ok && edited.gone) {
      // The message was deleted, or the channel changed: a new one next round.
      await db
        .from('invade_group_challenge')
        .where('id', challengeId)
        .update({ discord_message_id: null, edited_at: null })
    }
    return edited.ok ? 1 : 0
  }

  /** The challenge's first message: the bot's (its id kept, to change it), or the webhook's. */
  private async post(
    channel: NonNullable<ReturnType<typeof groupPosts.channelOf>>,
    message: object,
    bot: object
  ): Promise<Delivery & { id?: string }> {
    if (!('bot' in channel)) {
      return groupPosts.deliver(channel.webhook, message)
    }
    try {
      const sent = await groupDiscord.discord.send(channel.bot, bot)
      return { ok: true, id: SNOWFLAKE.test(String(sent?.id)) ? String(sent.id) : undefined }
    } catch (error) {
      return deliveryOf(error)
    }
  }

  private async edit(channelId: string, messageId: string, body: object): Promise<Delivery> {
    try {
      await groupDiscord.discord.edit(channelId, messageId, body)
      return { ok: true }
    } catch (error) {
      return deliveryOf(error)
    }
  }

  private async broken(groupId: string, now: number) {
    await db
      .from('invade_group')
      .where('id', groupId)
      .update({ webhook_broken_at: new Date(now) })
  }

  /** Whoever pressed "Notify me" gets the podium in a direct message (those who take them). */
  private async tellWatchers(
    challengeId: string,
    view: ChallengeView,
    locale: ReturnType<typeof postLocale>,
    groupName: string
  ) {
    const watchers = await db
      .from('invade_group_challenge_watch')
      .where('challenge_id', challengeId)
      .orderBy('created_at')
      .limit(DMS_PER_CHALLENGE)
      .select('discord_user_id')
    const message = overMessage(view, locale, groupName)
    for (const w of watchers) {
      await groupDiscord.discord.dm(String(w.discord_user_id), message).catch(() => undefined)
    }
  }

  /**
   * Someone pressed "Notify me" under a challenge's message: they will get its podium in a
   * direct message, or no longer when they press it again; told only to them. Only in the group's
   * own channel, while the challenge is not over.
   */
  async watch(interaction: Row) {
    const data = interaction.data as Row | undefined
    const challengeId = watchOf(data?.custom_id)
    const member = interaction.member as { user?: { id?: unknown } } | undefined
    const user = member?.user?.id ?? (interaction.user as { id?: unknown } | undefined)?.id
    const nothing = { type: 6 }
    if (!challengeId || typeof user !== 'string' || !SNOWFLAKE.test(user)) return nothing
    const row = await db
      .from('invade_group_challenge as c')
      .join('invade_group as g', 'g.id', 'c.group_id')
      .where('c.id', challengeId)
      .select('c.finished_at', 'g.discord_channel_id', 'g.webhook_locale')
      .first()
    if (!row?.discord_channel_id || row.discord_channel_id !== interaction.channel_id) {
      return nothing
    }
    const locale = postLocale(row.webhook_locale)
    if (row.finished_at) return watchReply('over', locale)
    const key = { challenge_id: challengeId, discord_user_id: user }
    const added = await db.rawQuery(
      `INSERT INTO invade_group_challenge_watch (challenge_id, discord_user_id)
       VALUES (:challenge_id::uuid, :discord_user_id)
       ON CONFLICT DO NOTHING RETURNING challenge_id`,
      key
    )
    if (added.rows.length) return watchReply('on', locale)
    await db.from('invade_group_challenge_watch').where(key).delete()
    return watchReply('off', locale)
  }
}

const groupChallenges = new GroupChallenges()
export default groupChallenges
