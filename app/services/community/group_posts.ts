import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import encryption from '@adonisjs/core/services/encryption'
import matchService from '#services/matches_service'
import riotApiService from '#services/riot/api'
import { inBackground } from '#services/riot/client'
import riotAssets from '#services/riot/assets'
import communityGames from '#services/community/games'
import { lastDue, RECAP_ZONE, WEEK_HOUR, zoneOf } from '#services/community/group_recap'
import groupDiscord from '#services/community/group_discord'
import {
  botGameMessage,
  botMessage,
  deliver,
  gameMessage,
  postLocale,
  postMessage,
  type Delivery,
  type PostGame,
  type PostLocale,
  type PostPlayer,
  type SharedPost,
} from '#services/community/discord_webhooks'

/**
 * A group's ranked games in its Discord channel (docs/desktop-sync.md §15.7): every few minutes,
 * the recent games of the members of the groups that have a webhook are asked from Riot (friends
 * without Invade included), and each ranked game started since the webhook was given is posted
 * there once, with every member who played it. A game core cannot read yet waits for the next
 * round; Discord asking to wait stops that group's round; a webhook Discord no longer knows is
 * marked broken and gets nothing more until its owner gives one again.
 */

/** How often the members' games are looked at. */
export const POST_EVERY_MS = 3 * 60_000
/** Ranked Solo/Duo and Flex. */
const QUEUES = [420, 440] as const
/** Games further back than this are never posted (a webhook given long ago, core down a while). */
export const POST_LOOKBACK_MS = 6 * 3_600_000
/** Games posted to one channel in one round at most (the rest follow next round). */
export const POSTS_PER_ROUND = 5
/** A day's recap later than this after its hour is skipped (core was down): the next one goes. */
export const DAY_LATE_MS = 3 * 3_600_000
/** League accounts asked of Riot in one round at most. */
const SYNCS_PER_ROUND = 200

type Row = Record<string, unknown>

/** Where a group's posts go: a channel through Invade's bot, or a webhook. */
export type GroupChannel = { bot: string } | { webhook: string }

/** The groups that have a channel, either way (`webhook_*` columns are the channel's settings). */
export const withChannel = (q: any) =>
  q.where((w: any) =>
    w
      .whereNotNull('invade_group.discord_channel_id')
      .orWhereNotNull('invade_group.webhook_encrypted')
  )

/** The rows of (match, member) of a group, newest first → its games, each with its members. */
export function gamesOf(rows: { matchId: string; puuid: string; at: number; queueId: number }[]) {
  const games: { matchId: string; at: number; queueId: number; puuids: string[] }[] = []
  const byId = new Map<string, (typeof games)[number]>()
  for (const row of rows) {
    const known = byId.get(row.matchId)
    if (known) {
      if (!known.puuids.includes(row.puuid)) known.puuids.push(row.puuid)
      continue
    }
    const game = { matchId: row.matchId, at: row.at, queueId: row.queueId, puuids: [row.puuid] }
    games.push(game)
    byId.set(row.matchId, game)
  }
  return games
}

export class GroupPosts {
  /** Posts to Discord. Tests stand it in. */
  deliver: (url: string, body: unknown) => Promise<Delivery> = deliver

  /** Asks Riot for a League account's recent games and stores the new ones. Tests stand it in. */
  sync = async (player: { puuid: string; platform: string }) => {
    // Behind the website's visitors: nobody waits for this round.
    await inBackground(() =>
      matchService.update(
        player.puuid,
        riotApiService.platformToRegion(player.platform as never) as never
      )
    )
  }

  /** Posts to a channel as Invade's bot. Tests stand it in. */
  bot: (channelId: string, body: object) => Promise<Delivery> = (channelId, body) =>
    groupDiscord.send(channelId, body)

  /** Champion names by id, for the messages. Tests stand it in. */
  champions = () => riotAssets.names('champion').catch(() => ({}) as Record<string, string>)

  /** The address of a group's webhook, from what is stored. */
  urlOf(stored: unknown) {
    return typeof stored === 'string' ? encryption.decrypt<string>(stored) : null
  }

  /** Where a group's posts go, from its row (the bot's channel first), or null. */
  channelOf(row: Row | undefined | null): GroupChannel | null {
    if (!row) return null
    if (typeof row.discord_channel_id === 'string' && row.discord_channel_id) {
      return { bot: row.discord_channel_id }
    }
    const url = this.urlOf(row.webhook_encrypted)
    return url ? { webhook: url } : null
  }

  /**
   * A message to a group's channel: the webhook's as it is, the bot's without the webhook's name
   * (`bot`, when the bot sends its own, with buttons).
   */
  send(channel: GroupChannel, message: object, bot?: object) {
    return 'bot' in channel
      ? this.bot(channel.bot, bot ?? botMessage(message))
      : this.deliver(channel.webhook, message)
  }

  /** A post of a group's feed, to its channel when it has a working one; whether it went. */
  async shared(groupId: string, post: SharedPost) {
    const group = await withChannel(db.from('invade_group').where('id', groupId))
      .whereNull('webhook_broken_at')
      .select('name', 'webhook_encrypted', 'discord_channel_id', 'webhook_locale')
      .first()
    const channel = this.channelOf(group)
    if (!group || !channel) return false
    const sent = await this.send(
      channel,
      postMessage(post, postLocale(group.webhook_locale), String(group.name))
    )
    if (!sent.ok && sent.gone) {
      await db.from('invade_group').where('id', groupId).update({ webhook_broken_at: new Date() })
    }
    return sent.ok
  }

  /** Looks after the groups' challenges (§15.12). Tests stand it in (it imports this). */
  challenges = async (now: number) => {
    const { default: challenges } = await import('#services/community/group_challenges')
    return challenges.round(now)
  }

  /**
   * One round: the members' new games asked of Riot, then each group's new ranked games posted,
   * its recaps, and its challenges.
   */
  async round(now = Date.now()) {
    const groups = (await withChannel(db.from('invade_group'))
      .whereNull('webhook_broken_at')
      .select(
        'id',
        'name',
        'webhook_encrypted',
        'discord_channel_id',
        'webhook_since',
        'webhook_locale',
        'webhook_recap_at',
        'webhook_games',
        'webhook_day_hour',
        'webhook_day_at',
        'webhook_week_day',
        'webhook_tz'
      )) as Row[]
    if (!groups.length) {
      return { posted: 0, recaps: 0, challenges: await this.challenges(now) }
    }
    const members = (await db
      .from('invade_group_member as gm')
      .join('riot_player as p', 'p.puuid', 'gm.puuid')
      .whereIn(
        'gm.group_id',
        groups.map((g) => String(g.id))
      )
      .select('gm.group_id', 'gm.puuid', 'p.platform', 'p.game_name', 'p.tag_line')) as Row[]

    const players = new Map<string, { puuid: string; platform: string }>()
    for (const m of members) {
      players.set(String(m.puuid), { puuid: String(m.puuid), platform: String(m.platform) })
    }
    for (const player of this.turnOf([...players.values()])) {
      await this.sync(player).catch((error) =>
        logger.warn({ err: error, puuid: player.puuid }, 'group post sync failed')
      )
    }

    let champions: Record<string, string> | null = null
    let posted = 0
    for (const group of groups) {
      const own = members.filter((m) => String(m.group_id) === String(group.id))
      if (!own.length || group.webhook_games === false) continue
      champions ??= await this.champions()
      posted += await this.post(group, own, champions, now)
    }
    const recaps = await this.recaps(groups, now)
    return { posted, recaps, challenges: await this.challenges(now) }
  }

  private turn = 0

  /** The accounts asked of Riot this round: past `SYNCS_PER_ROUND`, each round takes the next ones. */
  turnOf<T>(players: T[], most = SYNCS_PER_ROUND) {
    if (players.length <= most) return players
    const from = this.turn % players.length
    this.turn = (from + most) % players.length
    return [...players.slice(from), ...players.slice(0, from)].slice(0, most)
  }

  /** Sends a group's recap (the week's or the day's). Tests stand it in (groups imports this). */
  recap = async (groupId: string, now: number, kind: 'week' | 'day' = 'week') => {
    const { default: groups } = await import('#services/community/groups')
    return groups.deliverRecap(groupId, now, kind, kind === 'week')
  }

  /**
   * Each group's recaps once their time has passed, in its owner's time zone: the week's on its
   * weekday at 10:00, the day's at its hour (not when more than `DAY_LATE_MS` late). A group gets
   * one when its webhook was given before that time and none went since (one sent by hand
   * counts). A day without games posts nothing.
   */
  private async recaps(groups: Row[], now: number) {
    let sent = 0
    for (const group of groups) {
      const zone = zoneOf(group.webhook_tz) ?? RECAP_ZONE
      const since = new Date(group.webhook_since as string).getTime()
      if (group.webhook_week_day !== null && group.webhook_week_day !== undefined) {
        const due = lastDue(now, zone, WEEK_HOUR, Number(group.webhook_week_day))
        if (await this.recapDue(group, 'webhook_recap_at', due, since, now, 'week')) sent++
      }
      if (group.webhook_day_hour !== null && group.webhook_day_hour !== undefined) {
        const due = lastDue(now, zone, Number(group.webhook_day_hour))
        if (now - due <= DAY_LATE_MS) {
          if (await this.recapDue(group, 'webhook_day_at', due, since, now, 'day')) sent++
        }
      }
    }
    return sent
  }

  /** One recap when it is due and was not sent: whether it went. */
  private async recapDue(
    group: Row,
    column: 'webhook_recap_at' | 'webhook_day_at',
    due: number,
    since: number,
    now: number,
    kind: 'week' | 'day'
  ) {
    const last = group[column] ? new Date(group[column] as string).getTime() : 0
    if (last >= due || since >= due) return false
    // Claimed first, so two servers do not both send it; given back when it did not go.
    const claimed = await db
      .from('invade_group')
      .where('id', String(group.id))
      .where((q) => q.whereNull(column).orWhere(column, '<', new Date(due)))
      .update({ [column]: new Date(now) })
    if (!Number(claimed)) return false
    const done = await this.recap(String(group.id), now, kind).catch((error) => {
      logger.warn({ err: error, group: group.id, kind }, 'group recap failed')
      return 'busy' as const
    })
    if (done === 'ok') return true
    // A day without games stays claimed: nothing to tell, nothing to send again.
    if (done !== 'empty') {
      await db
        .from('invade_group')
        .where('id', String(group.id))
        .update({ [column]: group[column] ?? null })
    }
    return false
  }

  /** A group's new ranked games, oldest first, to its channel; how many were posted. */
  private async post(group: Row, members: Row[], champions: Record<string, string>, now: number) {
    const id = String(group.id)
    const since = Math.max(
      new Date(group.webhook_since as string).getTime(),
      now - POST_LOOKBACK_MS
    )
    const rows = await communityGames.rankedOf(
      members.map((m) => String(m.puuid)),
      QUEUES,
      null,
      60
    )
    const recent = gamesOf(rows.filter((r) => r.at >= since))
    if (!recent.length) return 0
    const done = await db
      .from('invade_group_post')
      .where('group_id', id)
      .whereIn(
        'match_id',
        recent.map((g) => g.matchId)
      )
      .select('match_id')
    const seen = new Set(done.map((r) => String(r.match_id)))
    const todo = recent
      .filter((g) => !seen.has(g.matchId))
      .reverse()
      .slice(0, POSTS_PER_ROUND)
    if (!todo.length) return 0

    const refs = todo.flatMap((g) => g.puuids.map((puuid) => ({ matchId: g.matchId, puuid })))
    const [summaries, lp] = await Promise.all([
      communityGames.summaries(refs),
      communityGames.lpOf(refs),
    ])
    const who = new Map(members.map((m) => [String(m.puuid), m] as const))
    const channel = this.channelOf(group)
    if (!channel) return 0
    const locale = postLocale(group.webhook_locale)

    let posted = 0
    for (const g of todo) {
      const players = playersOf(g, summaries, lp, who)
      // Not readable yet (being stored): next round.
      if (!players.length) continue
      const game: PostGame = { matchId: g.matchId, queueId: g.queueId, players }

      // Claimed first: a game is posted once to a channel, whichever server gets there first.
      const claimed = await db.rawQuery(
        `INSERT INTO invade_group_post (group_id, match_id) VALUES (:id::uuid, :match)
         ON CONFLICT DO NOTHING RETURNING match_id`,
        { id, match: g.matchId }
      )
      if (!claimed.rows.length) continue

      const name = String(group.name)
      const sent = await this.send(
        channel,
        gameMessage(game, champions, locale, name),
        botGameMessage(id, game, champions, locale, name)
      )
      if (sent.ok) {
        posted++
        continue
      }
      if (sent.gone) {
        await db
          .from('invade_group')
          .where('id', id)
          .update({ webhook_broken_at: new Date(now) })
      } else {
        await db.from('invade_group_post').where({ group_id: id, match_id: g.matchId }).delete()
      }
      break
    }
    return posted
  }

  /**
   * The message of the group's last stored ranked game, as its channel would get it (the owner's
   * preview; `bot`: as Invade's bot posts it), or null when it has none.
   */
  async lastGame(groupId: string, locale: PostLocale, groupName: string, bot = false) {
    const members = (await db
      .from('invade_group_member as gm')
      .join('riot_player as p', 'p.puuid', 'gm.puuid')
      .where('gm.group_id', groupId)
      .select('gm.puuid', 'p.game_name', 'p.tag_line')) as Row[]
    if (!members.length) return null
    const rows = await communityGames.rankedOf(
      members.map((m) => String(m.puuid)),
      QUEUES,
      null,
      20
    )
    const g = gamesOf(rows)[0]
    if (!g) return null
    const refs = g.puuids.map((puuid) => ({ matchId: g.matchId, puuid }))
    const [summaries, lp] = await Promise.all([
      communityGames.summaries(refs),
      communityGames.lpOf(refs),
    ])
    const who = new Map(members.map((m) => [String(m.puuid), m] as const))
    const players = playersOf(g, summaries, lp, who)
    if (!players.length) return null
    const game = { matchId: g.matchId, queueId: g.queueId, players }
    const champions = await this.champions()
    return bot
      ? botGameMessage(groupId, game, champions, locale, groupName)
      : gameMessage(game, champions, locale, groupName)
  }
}

/** A game's members as its message tells them (those core can read). */
function playersOf(
  g: { matchId: string; puuids: string[] },
  summaries: Map<string, PostPlayer['game']>,
  lp: Map<string, number>,
  who: Map<string, Row>
): PostPlayer[] {
  return g.puuids.flatMap((puuid) => {
    const game = summaries.get(`${g.matchId}:${puuid}`)
    const m = who.get(puuid)
    if (!game || !m) return []
    return [
      {
        puuid,
        name: String(m.game_name),
        tag: String(m.tag_line),
        game,
        lp: lp.get(`${g.matchId}:${puuid}`) ?? null,
      },
    ]
  })
}

const groupPosts = new GroupPosts()
export default groupPosts

/** Runs a round half a minute after the server starts, then every three minutes, one at a time. */
export function startGroupPosts() {
  let running = false
  const run = () => {
    if (running) return
    running = true
    groupPosts
      .round()
      .then((done) => {
        if (done.posted || done.recaps || done.challenges)
          logger.info(done, 'group games posted to Discord')
      })
      .catch((error) => logger.warn({ err: error }, 'group posts round failed'))
      .finally(() => {
        running = false
      })
  }
  setTimeout(run, 30_000).unref()
  setInterval(run, POST_EVERY_MS).unref()
}
