import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'
import logger from '@adonisjs/core/services/logger'
import { AccountError } from '#services/accounts/errors'
import type { SignedIn } from '#services/accounts/session_service'
import matchRepository from '#services/analytics/match_repository'
import followService from '#services/social/follows'
import moderation from '#services/moderation/moderation'
import { UUID, absolute } from '#services/social/cards'
import profileService from '#services/profiles/profile_service'
import { appProfile, type AppProfile } from '#services/profiles/app_profile'
import communityPeople, {
  PERSON_COLUMNS,
  PERSON_JOIN,
  RELATION_COLUMNS,
  notBlocked,
  personOf,
} from '#services/community/people'
import privacyService, { reachSeen } from '#services/community/privacy'
import communityGames from '#services/community/games'
import communityItems from '#services/community/items'
import {
  COMMUNITY_LIMITS,
  type LeagueFriends,
  type PeopleRow,
  type Person,
} from '#services/community/types'

/**
 * The people around a person: who they follow and who follows them, who they play with, their
 * League friends on Invade, a person's hover card, who a post may mention, and who is in game.
 *
 * What a person played (their champions, their last game) is only told to someone their reach
 * lets see their games; presence only to those, and only while they allow it.
 */

type Row = Record<string, unknown>

const PRESENCE = 'community:presence:'
/** A game lasts this long at most: a presence never said over goes by itself. */
const PRESENCE_SECONDS = 3 * 3600

export interface Presence {
  champion: number
  queueId: number
  since: number
}

class CommunityCircle {
  /* ── Presence ───────────────────────────────────────────────────────── */

  /** The app says the person is in a game (champion, queue, start), or that it ended. */
  async setPresence(user: SignedIn, input: unknown) {
    if (input === null) {
      await redis.del(`${PRESENCE}${user.id}`).catch(() => {})
      return
    }
    const p = input as Record<string, unknown>
    const ok =
      Number.isInteger(p?.championId) &&
      (p.championId as number) > 0 &&
      (p.championId as number) < 10_000 &&
      Number.isInteger(p?.queueId) &&
      (p.queueId as number) >= 0 &&
      (p.queueId as number) < 10_000 &&
      Number.isInteger(p?.since) &&
      Math.abs((p.since as number) - Date.now()) < 6 * 3_600_000
    if (!ok) throw AccountError.invalid('A game needs a champion, a queue and a start.')
    const settings = await privacyService.of(user.id)
    // Off: nothing is kept, not even for later.
    if (!settings.presence) return
    const value: Presence = {
      champion: p.championId as number,
      queueId: p.queueId as number,
      since: p.since as number,
    }
    await redis
      .set(`${PRESENCE}${user.id}`, JSON.stringify(value), 'EX', PRESENCE_SECONDS)
      .catch((error) => logger.warn({ err: error }, 'presence not kept'))
  }

  /** Who of these people is in a game, as the viewer may see it. */
  async presenceOf(ids: string[], viewerId: string): Promise<Map<string, Presence>> {
    const out = new Map<string, Presence>()
    if (!ids.length) return out
    const raw = await redis
      .mget(...ids.map((id) => `${PRESENCE}${id}`))
      .catch(() => [] as (string | null)[])
    const live = ids.filter((_, i) => raw[i])
    if (!live.length) return out
    const result = await db.rawQuery(
      `SELECT u.id FROM invade_user u
       LEFT JOIN invade_social_settings ss ON ss.user_id = u.id
       WHERE u.id = ANY(:ids::uuid[]) AND COALESCE(ss.presence, true)
         AND (ss.private_until IS NULL OR ss.private_until < now())
         AND ${reachSeen('u.id')}`,
      { ids: live, viewer: viewerId }
    )
    const allowed = new Set(result.rows.map((r: { id: string }) => r.id))
    ids.forEach((id, i) => {
      if (!allowed.has(id) || !raw[i]) return
      try {
        out.set(id, JSON.parse(raw[i] as string) as Presence)
      } catch {
        // A value that is not ours is ignored.
      }
    })
    return out
  }

  /* ── Rows ───────────────────────────────────────────────────────────── */

  /**
   * People as People's lists draw them: the person, the three champions they played most lately
   * and their last game (or the game they are in), when the viewer may see their games.
   */
  async rows(people: Person[], viewerId: string): Promise<PeopleRow[]> {
    if (!people.length) return []
    const ids = people.map((p) => p.id)
    const seenResult = await db.rawQuery(
      `SELECT u.id FROM invade_user u LEFT JOIN invade_social_settings ss ON ss.user_id = u.id
       WHERE u.id = ANY(:ids::uuid[]) AND ${reachSeen('u.id')}`,
      { ids, viewer: viewerId }
    )
    const games = new Set(seenResult.rows.map((r: { id: string }) => r.id))
    const puuids = people.filter((p) => p.puuid && games.has(p.id)).map((p) => p.puuid as string)
    const [latest, presence] = await Promise.all([
      puuids.length
        ? matchRepository.getLatestOfPlayers(puuids, 10).catch(() => new Map())
        : Promise.resolve(new Map()),
      this.presenceOf(ids, viewerId),
    ])
    return people.map((p) => {
      const played = (p.puuid && latest.get(p.puuid)) || []
      const counts = new Map<number, number>()
      for (const g of played) counts.set(g.championId, (counts.get(g.championId) ?? 0) + 1)
      const plays = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([c]) => c)
      const now = presence.get(p.id)
      return {
        ...p,
        plays,
        last: now
          ? { state: 'game' as const, at: now.since }
          : { state: 'idle' as const, at: played[0]?.endedAtMs ?? 0 },
      }
    })
  }

  /** People's lists: following, followers, played with, League friends. */
  async people(user: SignedIn) {
    const visible = await moderation.visibility()
    const list = async (sql: string) => {
      const result = await db.rawQuery(
        `SELECT ${PERSON_COLUMNS}, ${RELATION_COLUMNS} FROM (${sql}) l
         JOIN invade_user u ON u.id = l.id ${PERSON_JOIN}
         WHERE ${visible.person('u.id')} AND ${notBlocked('u.id')}
         ORDER BY l.at DESC LIMIT ${COMMUNITY_LIMITS.people}`,
        { viewer: user.id }
      )
      return result.rows.map((r: Row) => personOf(r, user.id)) as Person[]
    }
    const [following, followers, requests, playWith, league] = await Promise.all([
      list(`SELECT target_id::uuid AS id, created_at AS at FROM invade_follow
            WHERE follower_id = :viewer AND target_kind = 'user'`),
      list(`SELECT follower_id AS id, created_at AS at FROM invade_follow
            WHERE target_kind = 'user' AND target_id = :viewer::text`),
      list(`SELECT follower_id AS id, created_at AS at FROM invade_follow_request
            WHERE target_id = :viewer`),
      this.playedWith(user.id),
      this.league(user.id),
    ])
    const [f, fs, rq] = await Promise.all([
      this.rows(following, user.id),
      this.rows(followers, user.id),
      this.rows(requests, user.id),
    ])
    return { following: f, followers: fs, requests: rq, playWith, league }
  }

  /**
   * People on Invade the person played with or against in their recent games (their League
   * accounts' last 20 stored games), most games first. Only people who show that League account.
   */
  async playedWith(userId: string): Promise<PeopleRow[]> {
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', userId)
      .whereNull('removed_at')
      .select('puuid')
    const mine = owned.map((o) => String(o.puuid))
    const recent = await communityGames.recentOf(mine, 20).catch(() => [])
    if (!recent.length) return []
    const counts = new Map<string, { together: number; against: number }>()
    const all = await communityGames.playersOf(recent.map((g) => g.matchId)).catch(() => [])
    for (const game of recent) {
      const players = all.filter((p) => p.matchId === game.matchId)
      const me = players.find((p) => p.puuid === game.puuid)
      for (const p of players) {
        if (mine.includes(p.puuid)) continue
        const c = counts.get(p.puuid) ?? { together: 0, against: 0 }
        if (me && p.teamId === me.teamId) c.together++
        else c.against++
        counts.set(p.puuid, c)
      }
    }
    if (!counts.size) return []
    const result = await db.rawQuery(
      `SELECT oa.user_id, oa.puuid FROM invade_owned_account oa
       WHERE oa.puuid = ANY(:puuids::text[]) AND oa.removed_at IS NULL AND oa.shown
         AND oa.user_id <> :me`,
      { puuids: [...counts.keys()], me: userId }
    )
    const byUser = new Map<string, { together: number; against: number }>()
    for (const row of result.rows) {
      const c = counts.get(row.puuid)!
      const total = byUser.get(row.user_id) ?? { together: 0, against: 0 }
      byUser.set(row.user_id, {
        together: total.together + c.together,
        against: total.against + c.against,
      })
    }
    const people = await communityPeople.byIds(byUser.keys(), userId)
    const ordered = [...byUser.entries()]
      .filter(([id]) => people.has(id))
      .sort((a, b) => b[1].together + b[1].against - (a[1].together + a[1].against))
      .slice(0, 20)
    const rows = await this.rows(
      ordered.map(([id]) => people.get(id)!),
      userId
    )
    return rows.map((row, i) => {
      const c = ordered[i][1]
      return {
        ...row,
        why:
          c.together >= c.against
            ? { kind: 'together' as const, n: c.together }
            : { kind: 'against' as const, n: c.against },
      }
    })
  }

  /**
   * What a hover card shows besides the person. `asked`: their account id, or the API PUUID of a
   * League account they show on their profile (another player's profile in the app).
   */
  async card(viewerId: string, asked: string) {
    // A League account's API PUUID names whoever shows it on their profile.
    const id = await communityPeople.resolve(asked)
    const person = id ? await communityPeople.one(id, viewerId) : null
    if (!id || !person) throw AccountError.notFound('This person is not on Invade.')
    const [counts, together, latest] = await Promise.all([
      followService.counts(id),
      this.together(viewerId, person),
      communityItems
        .ofPerson(id, viewerId)
        .then((page) => page.items.find((i) => i.kind === 'post' && i.text)),
    ])
    return {
      person,
      followers: counts.followers,
      following: counts.following,
      together,
      relation: together >= 10 ? ('duo' as const) : together >= 3 ? ('regular' as const) : null,
      latest: latest ? { text: String(latest.text), at: latest.at } : null,
    }
  }

  /**
   * The Invade profile of a person as the app draws it: its head and what the owner puts forward.
   * `asked` as in `card`. Their own profile reads as a visitor's, so it shows what others see.
   */
  async profile(viewer: SignedIn, asked: string): Promise<AppProfile> {
    const id = await communityPeople.resolve(asked)
    const person = id ? await communityPeople.one(id, viewer.id) : null
    const page = person?.handle
      ? await profileService.page(person.handle, 'overview', id === viewer.id ? null : viewer, {
          games: false,
        })
      : null
    if (!page) throw AccountError.notFound('This person is not on Invade.')
    const ids = page.overview?.friends.map((f) => f.id) ?? []
    const friends = await communityPeople.byIds(ids, viewer.id)
    return appProfile(
      page,
      ids.flatMap((friend) => friends.get(friend) ?? []),
      absolute
    )
  }

  /** Games the viewer played on the same side as the person lately (their shown account). */
  private async together(viewerId: string, person: Person) {
    if (!person.puuid || person.id === viewerId) return 0
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', viewerId)
      .whereNull('removed_at')
      .select('puuid')
    if (!owned.length) return 0
    const games = await matchRepository
      .getTogether(
        owned.map((o) => String(o.puuid)),
        person.puuid,
        { count: 50 }
      )
      .catch(() => [])
    return games.length
  }

  /** The people a post may mention: those the person follows and who follow them. */
  async mentionable(user: SignedIn) {
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT ${PERSON_COLUMNS}, ${RELATION_COLUMNS} FROM (
         SELECT target_id::uuid AS id FROM invade_follow WHERE follower_id = :viewer AND target_kind = 'user'
         UNION SELECT follower_id FROM invade_follow WHERE target_kind = 'user' AND target_id = :viewer::text
       ) r JOIN invade_user u ON u.id = r.id ${PERSON_JOIN}
       WHERE ${visible.person('u.id')} AND ${notBlocked('u.id')}
       LIMIT ${COMMUNITY_LIMITS.people}`,
      { viewer: user.id }
    )
    return result.rows.map((row: Row) => {
      const p = personOf(row, user.id)
      return {
        ...p,
        relation:
          p.following && p.followsYou
            ? ('mutual' as const)
            : p.following
              ? ('following' as const)
              : ('follower' as const),
      }
    })
  }

  /* ── League friends ─────────────────────────────────────────────────── */

  /**
   * The League client's friends, matched once: by Riot ID, and by the client's own id through the
   * aliases the app already proved. Only people who show that League account on their profile
   * are found. Nothing is kept about anyone else: not the list, not the misses.
   */
  async matchLeague(user: SignedIn, input: unknown): Promise<LeagueFriends> {
    const list = (input as { friends?: unknown })?.friends
    if (!Array.isArray(list) || list.length > COMMUNITY_LIMITS.leagueFriends) {
      throw AccountError.invalid(`Send up to ${COMMUNITY_LIMITS.leagueFriends} friends.`)
    }
    const names: string[] = []
    const tags: string[] = []
    const raws: string[] = []
    for (const entry of list) {
      const f = entry as Record<string, unknown>
      if (
        typeof f?.name === 'string' &&
        typeof f?.tag === 'string' &&
        f.name.length <= 32 &&
        f.tag.length <= 8 &&
        f.name &&
        f.tag
      ) {
        names.push(f.name)
        tags.push(f.tag)
      }
      if (typeof f?.puuid === 'string' && UUID.test(f.puuid)) raws.push(f.puuid.toLowerCase())
    }
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT DISTINCT oa.user_id FROM (
         SELECT p.puuid FROM unnest(:names::text[], :tags::text[]) f(name, tag)
         JOIN riot_player p ON p.game_name = f.name::citext AND p.tag_line = f.tag::citext
         UNION
         SELECT a.puuid FROM unnest(:raws::uuid[]) r(raw)
         JOIN riot_puuid_alias a ON a.raw_puuid = r.raw AND a.status <> 'conflict'
       ) found
       JOIN invade_owned_account oa ON oa.puuid = found.puuid AND oa.removed_at IS NULL AND oa.shown
       WHERE oa.user_id <> :viewer AND ${visible.person('oa.user_id')} AND ${notBlocked('oa.user_id')}`,
      { names, tags, raws, viewer: user.id }
    )
    const ids = result.rows.map((r: { user_id: string }) => r.user_id)
    await db.transaction(async (trx) => {
      await trx.from('invade_league_friend').where('user_id', user.id).delete()
      if (ids.length) {
        await trx
          .table('invade_league_friend')
          .multiInsert(ids.map((friend: string) => ({ user_id: user.id, friend_id: friend })))
      }
    })
    await privacyService.touch(user.id, {
      league_matched_at: new Date(),
      league_total: list.length,
    })
    return this.league(user.id)
  }

  async league(userId: string): Promise<LeagueFriends> {
    const settings = await db.from('invade_social_settings').where('user_id', userId).first()
    if (!settings?.league_matched_at) return { matched: null, total: 0, onInvade: [] }
    const rows = await db.from('invade_league_friend').where('user_id', userId).select('friend_id')
    const people = await communityPeople.byIds(
      rows.map((r) => String(r.friend_id)),
      userId
    )
    return {
      matched: new Date(settings.league_matched_at).getTime(),
      total: Number(settings.league_total ?? 0),
      onInvade: await this.rows([...people.values()], userId),
    }
  }

  async forgetLeague(userId: string) {
    await db.from('invade_league_friend').where('user_id', userId).delete()
    await privacyService.touch(userId, { league_matched_at: null, league_total: null })
  }
}

export default new CommunityCircle()
