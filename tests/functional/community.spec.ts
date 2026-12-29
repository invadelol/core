import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'
import rateLimiter from '#services/desktop/rate_limiter'
import replayGuard from '#services/desktop/signing'
import riotAssets from '#services/riot/assets'
import matchRepository from '#services/analytics/match_repository'
import clipService from '#services/clips/clip_service'
import { LocalClipStore, useClipStore } from '#services/clips/storage'
import communityGames from '#services/community/games'
import recommend from '#services/community/recommend'
import discover from '#services/community/discover'
import generator from '#services/community/generator'
import championStatsService from '#services/champion_stats_service'
import { COMMUNITY_RATES } from '#controllers/desktop_community_controller'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { desktopClient } from '#tests/fixtures/desktop_http'
import { AccountSeed, site, type Person } from '#tests/fixtures/accounts'
import { TeamDecisions, moderationSchema } from '#tests/fixtures/moderation'
import type { MatchSummary } from '@invadelol/ui/logic'

const API = '/api/desktop/community'
const MATCH = 'EUW1_7000000201'

/** A game row as the feed draws it, for the stood-in game reads. */
function summary(matchId: string, overrides: Partial<MatchSummary> = {}): MatchSummary {
  return {
    gameId: Number(matchId.split('_')[1]),
    matchId,
    creation: Date.now() - 40 * 60_000,
    duration: 1800,
    queueId: 420,
    mapId: 11,
    championId: 103,
    win: true,
    remake: false,
    kills: 8,
    deaths: 2,
    assists: 9,
    cs: 210,
    csMin: 7,
    gold: 12_000,
    damage: 24_000,
    vision: 20,
    level: 16,
    items: [],
    spells: [4, 14],
    keystone: 8112,
    primaryStyle: 8100,
    subStyle: 8300,
    lane: 'MID',
    placement: 0,
    score: { score: 72 } as never,
    ...overrides,
  }
}

/**
 * The community end to end (docs/desktop-sync.md §15), through the signed desktop routes: who may
 * call them, posts and the Friends feed with its pages and "new", privacy (reach, audience,
 * switches) on every read, Recommended, GGs, comments with one level of replies, mentions,
 * notifications, follow requests, blocks, League friends matched once, presence and the rail,
 * search, a game's thread, clips for friends, the one-clip-per-game rule (with a race), moderation,
 * and the write limits. ClickHouse game reads are stood in for.
 */
test.group('Community', (group) => {
  group.tap((t) => t.tags(['@community']))
  const stand = {
    limiter: rateLimiter.prefix,
    replay: replayGuard.prefix,
    names: riotAssets.names,
    summary: matchRepository.getSummaryById,
    findGame: clipService.findGame,
    recap: clipService.recap,
    summaries: communityGames.summaries,
    lpOf: communityGames.lpOf,
    players: communityGames.players,
    seats: communityGames.seats,
    recentOf: communityGames.recentOf,
    playersOf: communityGames.playersOf,
    latest: matchRepository.getLatestOfPlayers,
  }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let team: TeamDecisions
  let dir: string
  /** The games the stood-in reads know, by `matchId:puuid`. */
  let games: Map<string, MatchSummary>

  group.setup(moderationSchema)
  group.each.setup(async () => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    team = new TeamDecisions()
    games = new Map()
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
    replayGuard.prefix = `desktop:sig:test:${randomUUID()}:`
    dir = await mkdtemp(join(tmpdir(), 'community-'))
    useClipStore(new LocalClipStore(dir))
    recommend.reset()
    discover.reset()
    clipService.recap = async () => {}
    riotAssets.names = (async () => ({ 81: 'Ezreal', 64: 'Lee Sin', 103: 'Ahri' })) as never
    communityGames.summaries = (async (refs: { matchId: string; puuid: string }[]) => {
      const out = new Map<string, MatchSummary>()
      for (const r of refs) {
        const found = games.get(`${r.matchId}:${r.puuid}`)
        if (found) out.set(`${r.matchId}:${r.puuid}`, found)
      }
      return out
    }) as never
    communityGames.lpOf = (async () => new Map()) as never
    communityGames.recentOf = (async (puuids: string[]) =>
      [...games.keys()]
        .map((k) => ({ matchId: k.split(':')[0], puuid: k.split(':')[1] }))
        .filter((r) => puuids.includes(r.puuid))) as never
    matchRepository.getLatestOfPlayers = (async () => new Map()) as never
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = stand.limiter
    replayGuard.prefix = stand.replay
    riotAssets.names = stand.names
    matchRepository.getSummaryById = stand.summary
    matchRepository.getLatestOfPlayers = stand.latest
    Object.assign(clipService, { findGame: stand.findGame, recap: stand.recap })
    Object.assign(communityGames, {
      summaries: stand.summaries,
      lpOf: stand.lpOf,
      players: stand.players,
      seats: stand.seats,
      recentOf: stand.recentOf,
      playersOf: stand.playersOf,
    })
    useClipStore(null)
    await team.cleanup()
    await accounts.cleanup()
    await seed.cleanup()
    await rm(dir, { recursive: true, force: true })
  })

  type App = ReturnType<typeof desktopClient>
  interface Member {
    person: Person
    app: App
    puuid: string
    gameName: string
  }

  /** A person with a connected app and a League account they show. */
  async function member(http: ApiClient, name: string, settings: Record<string, unknown> = {}) {
    const person = await accounts.person(name)
    const player = await seed.player()
    const { app } = await accounts.connected(http, person)
    await accounts.owned(person, player.puuid)
    if (Object.keys(settings).length) {
      const set = await app.put(`${API}/privacy`, settings)
      set.assertStatus(200)
    }
    return { person, app, puuid: player.puuid, gameName: player.game_name } as Member
  }

  async function follow(a: Member, b: Member) {
    const response = await a.app.put(`${API}/follows/${b.person.id}`, {})
    response.assertStatus(204)
  }

  async function friends(a: Member, b: Member) {
    await follow(a, b)
    await follow(b, a)
  }

  async function say(m: Member, text: string, extra: Record<string, unknown> = {}) {
    const response = await m.app.post(`${API}/items`, { text, ...extra })
    response.assertStatus(201)
    return response.body()
  }

  const feed = async (m: Member, query = '') => {
    const response = await m.app.get(`${API}/feed?tab=friends${query}`)
    response.assertStatus(200)
    return response.body() as { items: any[]; next: string | null }
  }
  const texts = (page: { items: any[] }) => page.items.map((i) => i.text)
  const first = (m: Member) => feed(m).then((page) => page.items[0])
  const kinds = (m: Member) => feed(m).then((page) => page.items.map((i) => i.kind))

  test('only a signed app connected to an Invade account is answered', async ({
    client: http,
    assert,
  }) => {
    const anonymous = await http.get(`${API}/feed`)
    anonymous.assertStatus(401)
    const { device, token, secret } = await seed.device()
    const lone = desktopClient(http, { token, secret })
    const refused = await lone.get(`${API}/feed`)
    refused.assertStatus(403)
    assert.equal(refused.body().errors[0].code, 'E_NOT_CONNECTED')
    assert.ok(device.id)

    const ember = await member(http, 'Ember')
    const me = await ember.app.get(`${API}/me`)
    me.assertStatus(200)
    assert.equal(me.body().id, ember.person.id)
    assert.equal(me.body().name, ember.gameName)
    assert.isTrue(me.body().you)
    assert.equal(me.body().unread, 0)
    assert.equal(me.header('cache-control'), 'no-store')

    await team.ban(ember.person.id)
    const suspended = await ember.app.get(`${API}/feed`)
    suspended.assertStatus(403)
    assert.equal(suspended.body().errors[0].code, 'E_ACCOUNT_SUSPENDED')
  })

  test('Friends shows the people one follows; friends-only posts reach friends only', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar')
    const cinder = await member(http, 'Cinder')
    await say(ember, 'open to everyone', { audience: 'everyone' })
    await say(ember, 'only my friends', { audience: 'friends' })

    // Nobody followed yet: only one's own.
    assert.deepEqual(texts(await feed(briar)), [])
    assert.deepEqual(texts(await feed(ember)), ['only my friends', 'open to everyone'])

    // A follower sees what is for everyone; a friend (both ways) sees all.
    await follow(briar, ember)
    assert.deepEqual(texts(await feed(briar)), ['open to everyone'])
    await follow(ember, briar)
    assert.deepEqual(texts(await feed(briar)), ['only my friends', 'open to everyone'])
    // Someone who follows nobody sees none of it.
    assert.deepEqual(texts(await feed(cinder)), [])

    // Their posts on their profile, as each may see them.
    const asCinder = await cinder.app.get(`${API}/people/${ember.person.id}/items`)
    assert.deepEqual(texts(asCinder.body()), ['open to everyone'])
    const asBriar = await briar.app.get(`${API}/people/${ember.person.id}/items`)
    assert.deepEqual(texts(asBriar.body()), ['only my friends', 'open to everyone'])

    // An item names its author as the viewer sees them.
    const item = await first(briar)
    assert.equal(item.author.id, ember.person.id)
    assert.isTrue(item.author.following)
    assert.isTrue(item.author.followsYou)
    assert.deepEqual(item.reactions, { gg: 0, mine: false, faces: [], comments: 0 })
  })

  test('reach caps everything: friends by default, no one hides all but from oneself', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    await follow(briar, ember)
    await say(ember, 'for everyone', { audience: 'everyone' })
    // The default reach is friends: a follower who is not a friend sees nothing.
    assert.deepEqual(texts(await feed(briar)), [])
    await follow(ember, briar)
    assert.deepEqual(texts(await feed(briar)), ['for everyone'])

    const none = await ember.app.put(`${API}/privacy`, { reach: 'none' })
    none.assertStatus(200)
    assert.equal(none.body().reach, 'none')
    assert.deepEqual(texts(await feed(briar)), [])
    assert.deepEqual(texts(await feed(ember)), ['for everyone'])
    const own = await first(ember)
    const direct = await briar.app.get(`${API}/items/${own.id}`)
    direct.assertStatus(404)

    const bad = await ember.app.put(`${API}/privacy`, { reach: 'nobody' })
    bad.assertStatus(422)
    const kept = await ember.app.get(`${API}/privacy`)
    assert.equal(kept.body().reach, 'none')
    // "Play privately" lasts until tomorrow at most.
    const later = await ember.app.put(`${API}/privacy`, {
      privateUntil: Date.now() + 7 * 86_400_000,
    })
    assert.isBelow(later.body().privateUntil, Date.now() + 37 * 3_600_000)
  })

  test('the Friends feed pages by cursor without repeats, and says what is new', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar')
    await follow(briar, ember)
    const rows = Array.from({ length: 45 }, (_, i) => ({
      author_id: ember.person.id,
      kind: 'post',
      facet: 'post',
      audience: 'everyone',
      text: `post ${i}`,
      // Several share a time: the id breaks ties.
      created_at: new Date(Date.now() - 3_600_000 + Math.floor(i / 3) * 1000),
    }))
    await db.table('invade_feed_item').multiInsert(rows)
    const seen: string[] = []
    let cursor: string | null = null
    const sizes: number[] = []
    do {
      const page: { items: any[]; next: string | null } = await feed(
        briar,
        cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      )
      sizes.push(page.items.length)
      seen.push(...page.items.map((i) => i.id))
      cursor = page.next
    } while (cursor)
    assert.deepEqual(sizes, [20, 20, 5])
    assert.lengthOf(new Set(seen), 45)
    // Newest first.
    const newest = await first(briar)
    assert.equal(newest.text, 'post 44')

    const since = Date.now()
    await say(ember, 'fresh one', { audience: 'everyone' })
    const fresh = await feed(briar, `&since=${since - 1}`)
    assert.deepEqual(texts(fresh), ['fresh one'])
    const filtered = await feed(briar, '&filter=clips')
    assert.lengthOf(filtered.items, 0)
    // A cursor that is not ours is the first page.
    const odd = await feed(briar, '&cursor=nonsense')
    assert.lengthOf(odd.items, 20)
  })

  test('GGs and comments: one level of replies, mentions, notifications, read marks', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const cinder = await member(http, 'Cinder')
    await friends(ember, briar)
    await friends(ember, cinder)
    await friends(briar, cinder)
    const post = await say(ember, 'that baron steal', { audience: 'friends' })

    // A GG: counted, the giver's face, the author told.
    const gg = await briar.app.post(`${API}/gg`, { item: post.id, on: true })
    gg.assertStatus(200)
    assert.deepEqual(gg.body(), { gg: 1, mine: true })
    const twice = await briar.app.post(`${API}/gg`, { item: post.id, on: true })
    assert.equal(twice.body().gg, 1)
    const own = await ember.app.post(`${API}/gg`, { item: post.id, on: true })
    own.assertStatus(422)

    // A comment, a reply, and a reply to a reply refused (one level).
    const comment = await briar.app.post(`${API}/comments`, {
      item: post.id,
      text: `insane, @${cinder.gameName} look`,
    })
    comment.assertStatus(201)
    assert.equal(comment.body().text, `insane, @${cinder.gameName} look`)
    assert.deepEqual(
      comment.body().mentions.map((m: { id: string }) => m.id),
      [cinder.person.id]
    )
    const reply = await ember.app.post(`${API}/comments`, {
      item: post.id,
      text: 'flash was up',
      parent: comment.body().id,
    })
    reply.assertStatus(201)
    assert.isTrue(reply.body().owner)
    const deep = await briar.app.post(`${API}/comments`, {
      item: post.id,
      text: 'no',
      parent: reply.body().id,
    })
    deep.assertStatus(404)

    const thread = await cinder.app.get(`${API}/comments?item=${post.id}`)
    thread.assertStatus(200)
    assert.lengthOf(thread.body(), 1)
    assert.equal(thread.body()[0].replies[0].text, 'flash was up')

    const item = await first(cinder)
    assert.equal(item.reactions.gg, 1)
    assert.equal(item.reactions.comments, 2)
    assert.equal(item.reactions.faces[0].id, briar.person.id)
    assert.equal(item.comments[0].replies[0].text, 'flash was up')

    // Who was told what.
    const forEmber = await ember.app.get(`${API}/notifications`)
    assert.deepEqual(
      forEmber.body().items.map((n: any) => [n.kind, n.actors[0].id]),
      [
        ['comment', briar.person.id],
        ['gg', briar.person.id],
        ['follow', cinder.person.id],
        ['follow', briar.person.id],
      ]
    )
    assert.equal(forEmber.body().unread, 4)
    assert.equal(forEmber.body().items[0].target.item, post.id)
    const forBriar = await briar.app.get(`${API}/notifications`)
    assert.deepEqual(
      forBriar
        .body()
        .items.slice(0, 1)
        .map((n: any) => [n.kind, n.text]),
      [['reply', 'flash was up']]
    )
    const forCinder = await cinder.app.get(`${API}/notifications`)
    assert.equal(forCinder.body().items[0].kind, 'mention')

    const unread = await ember.app.get(`${API}/notifications/unread`)
    assert.equal(unread.body().count, 4)
    // One line read on its own: the others stay unread, and nobody reads someone else's.
    const line = forEmber.body().items[0]
    const notMine = await briar.app.post(`${API}/notifications/${line.id}/read`, {})
    notMine.assertStatus(204)
    assert.equal((await ember.app.get(`${API}/notifications/unread`)).body().count, 4)
    const one = await ember.app.post(`${API}/notifications/${line.id}/read`, {})
    one.assertStatus(204)
    const partly = await ember.app.get(`${API}/notifications`)
    assert.isTrue(partly.body().items.find((n: any) => n.id === line.id).read)
    assert.isTrue(partly.body().items.some((n: any) => !n.read))
    assert.isBelow(partly.body().unread, 4)
    const read = await ember.app.post(`${API}/notifications/read`, {})
    read.assertStatus(204)
    const after = await ember.app.get(`${API}/notifications`)
    assert.equal(after.body().unread, 0)
    assert.isTrue(after.body().items.every((n: any) => n.read))

    // A GG taken back takes its notification; a deleted comment takes its own.
    await briar.app.post(`${API}/gg`, { item: post.id, on: false })
    const del = await briar.app.delete(`${API}/comments/${comment.body().id}`)
    del.assertStatus(204)
    const left = await ember.app.get(`${API}/notifications`)
    assert.deepEqual(
      left.body().items.map((n: any) => n.kind),
      ['follow', 'follow']
    )

    // A GG on a comment, and on its own comment refused.
    const another = await cinder.app.post(`${API}/comments`, { item: post.id, text: 'gg' })
    const ggComment = await ember.app.post(`${API}/gg`, {
      item: post.id,
      comment: another.body().id,
      on: true,
    })
    assert.deepEqual(ggComment.body(), { gg: 1, mine: true })
    const ownComment = await cinder.app.post(`${API}/gg`, {
      item: post.id,
      comment: another.body().id,
      on: true,
    })
    ownComment.assertStatus(422)

    // Deleting the post takes its comments, GGs and notifications.
    const removed = await ember.app.delete(`${API}/items/${post.id}`)
    removed.assertStatus(204)
    const ggs = await db.from('invade_gg').where('target_id', another.body().id)
    assert.lengthOf(ggs, 0)
    const gone = await cinder.app.get(`${API}/comments?item=${post.id}`)
    gone.assertStatus(404)
  })

  test('mentions name only people one follows or is followed by', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const stranger = await member(http, 'Stranger')
    await friends(ember, briar)
    const post = await say(ember, 'duo tonight', {
      audience: 'friends',
      mentions: [briar.person.id, stranger.person.id],
    })
    assert.deepEqual(
      post.mentions.map((m: { id: string }) => m.id),
      [briar.person.id]
    )
    const mentionable = await ember.app.get(`${API}/mentionable`)
    assert.deepEqual(
      mentionable.body().map((m: any) => [m.id, m.relation]),
      [[briar.person.id, 'mutual']]
    )
    const told = await stranger.app.get(`${API}/notifications`)
    assert.lengthOf(told.body().items, 0)
  })

  test('Recommended: public posts of people one does not follow, best first', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar', { reach: 'everyone' })
    const viewer = await member(http, 'Cinder')
    const shy = await member(http, 'Shy')
    const quiet = await say(ember, 'quiet one', { audience: 'everyone' })
    const loud = await say(briar, 'loud one', { audience: 'everyone' })
    await say(briar, 'for friends', { audience: 'friends' })
    await say(shy, 'reach is friends', { audience: 'everyone' })
    for (const m of [ember, shy]) {
      await m.app.post(`${API}/gg`, { item: loud.id, on: true })
    }
    const page = await viewer.app.get(`${API}/feed?tab=recommended`)
    page.assertStatus(200)
    assert.deepEqual(texts(page.body()), ['loud one', 'quiet one'])
    assert.isNull(page.body().next)
    assert.equal(page.body().items[0].reactions.gg, 2)
    // Someone followed is in Friends instead; nothing is "new" in Recommended.
    await follow(viewer, briar)
    recommend.reset()
    const after = await viewer.app.get(`${API}/feed?tab=recommended`)
    assert.deepEqual(texts(after.body()), ['quiet one'])
    const fresh = await viewer.app.get(`${API}/feed?tab=recommended&since=${Date.now() - 60_000}`)
    assert.deepEqual(fresh.body(), { items: [], next: null })
    assert.ok(quiet.id)
  })

  test('blocks hide both ways and end follows; follow requests wait for a yes', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar', { reach: 'everyone' })
    await friends(ember, briar)
    const post = await say(ember, 'hello', { audience: 'everyone' })
    const block = await briar.app.put(`${API}/blocks/${ember.person.id}`, {})
    block.assertStatus(204)
    assert.deepEqual(texts(await feed(briar)), [])
    const direct = await briar.app.get(`${API}/items/${post.id}`)
    direct.assertStatus(404)
    const back = await ember.app.put(`${API}/follows/${briar.person.id}`, {})
    back.assertStatus(404)
    const follows = await db
      .from('invade_follow')
      .whereIn('follower_id', [ember.person.id, briar.person.id])
      .where('target_kind', 'user')
    assert.lengthOf(follows, 0)
    const comment = await briar.app.post(`${API}/comments`, { item: post.id, text: 'hi' })
    comment.assertStatus(404)
    // The people one blocked, listed for Settings > Privacy; the card stays closed meanwhile.
    const blocked = await briar.app.get(`${API}/blocks`)
    blocked.assertStatus(200)
    assert.deepEqual(
      blocked.body().map((p: { id: string; puuid: string }) => [p.id, p.puuid]),
      [[ember.person.id, ember.puuid]]
    )
    const hidden = await briar.app.get(`${API}/people/${ember.puuid}/card`)
    hidden.assertStatus(404)
    const closed = await briar.app.get(`${API}/people/${ember.person.id}/profile`)
    closed.assertStatus(404)
    const theirs = await ember.app.get(`${API}/blocks`)
    assert.deepEqual(theirs.body(), [])
    await briar.app.delete(`${API}/blocks/${ember.person.id}`)
    const none = await briar.app.get(`${API}/blocks`)
    assert.deepEqual(none.body(), [])
    // A League account one shows names its owner's card (another player's profile in the app).
    const byAccount = await briar.app.get(`${API}/people/${ember.puuid}/card`)
    byAccount.assertStatus(200)
    assert.equal(byAccount.body().person.id, ember.person.id)
    await db.from('invade_owned_account').where('puuid', ember.puuid).update({ shown: false })
    const notShown = await briar.app.get(`${API}/people/${ember.puuid}/card`)
    notShown.assertStatus(404)
    // Their profile keeps the hidden account out, asked by account id or by that account.
    const noProfile = await briar.app.get(`${API}/people/${ember.puuid}/profile`)
    noProfile.assertStatus(404)
    for (const reader of [briar, ember]) {
      const profile = await reader.app.get(`${API}/people/${ember.person.id}/profile`)
      profile.assertStatus(200)
      assert.equal(profile.body().handle, ember.person.handle)
      assert.deepEqual(profile.body().accounts, [])
      assert.notInclude(JSON.stringify(profile.body()), ember.puuid)
    }

    // Approving new followers: a follow is asked, then answered.
    const shy = await member(http, 'Shy', { approve: true })
    await follow(ember, shy)
    const pending = await db
      .from('invade_follow')
      .where({ follower_id: ember.person.id, target_id: shy.person.id })
    assert.lengthOf(pending, 0)
    const people = await shy.app.get(`${API}/people`)
    assert.deepEqual(
      people.body().requests.map((p: { id: string }) => p.id),
      [ember.person.id]
    )
    const card = await ember.app.get(`${API}/people/${shy.person.id}/card`)
    assert.isTrue(card.body().person.requested)
    const yes = await shy.app.put(`${API}/requests/${ember.person.id}`, {})
    yes.assertStatus(204)
    const now = await shy.app.get(`${API}/people`)
    assert.deepEqual(
      now.body().followers.map((p: { id: string }) => p.id),
      [ember.person.id]
    )
    assert.lengthOf(now.body().requests, 0)
  })

  test('League friends: matched once, only people who show that account, nothing else kept', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const hidden = await member(http, 'Hidden')
    await db
      .from('invade_owned_account')
      .where('user_id', hidden.person.id)
      .update({ shown: false })
    const answer = await ember.app.post(`${API}/league-friends`, {
      friends: [
        { name: briar.gameName.toUpperCase(), tag: 'tst' },
        { name: hidden.gameName, tag: 'TST' },
        { name: 'Nobody Here', tag: 'EUW' },
        { name: ember.gameName, tag: 'TST' },
      ],
    })
    answer.assertStatus(200)
    assert.equal(answer.body().total, 4)
    assert.isAbove(answer.body().matched, Date.now() - 60_000)
    assert.deepEqual(
      answer.body().onInvade.map((p: { id: string }) => p.id),
      [briar.person.id]
    )
    const kept = await db.from('invade_league_friend').where('user_id', ember.person.id)
    assert.deepEqual(
      kept.map((r) => r.friend_id),
      [briar.person.id]
    )
    const people = await ember.app.get(`${API}/people`)
    assert.equal(people.body().league.onInvade[0].id, briar.person.id)
    const tooMany = await ember.app.post(`${API}/league-friends`, {
      friends: Array.from({ length: 1001 }, () => ({ name: 'a', tag: 'b' })),
    })
    tooMany.assertStatus(422)
    const forget = await ember.app.delete(`${API}/league-friends`)
    forget.assertStatus(204)
    const after = await ember.app.get(`${API}/people`)
    assert.deepEqual(after.body().league, { matched: null, total: 0, onInvade: [] })
  })

  test('presence and the rail: friends in game, LP since Monday, the circle’s champions', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const stranger = await member(http, 'Stranger')
    await friends(ember, briar)
    await follow(stranger, ember)
    const since = Date.now() - 5 * 60_000
    const set = await ember.app.put(`${API}/presence`, { championId: 103, queueId: 420, since })
    set.assertStatus(204)
    const rail = await briar.app.get(`${API}/rail`)
    rail.assertStatus(200)
    assert.deepEqual(
      rail.body().playing.map((p: any) => [p.person.id, p.champion, p.since]),
      [[ember.person.id, 103, since]]
    )
    // A follower who is not a friend: Ember's reach is friends.
    const other = await stranger.app.get(`${API}/rail`)
    assert.lengthOf(other.body().playing, 0)
    // Playing privately hides it.
    await ember.app.put(`${API}/privacy`, { privateUntil: Date.now() + 3_600_000 })
    discover.reset()
    const hiddenRail = await briar.app.get(`${API}/rail`)
    assert.lengthOf(hiddenRail.body().playing, 0)
    await ember.app.delete(`${API}/presence`)
    assert.isNull(await redis.get(`community:presence:${ember.person.id}`))
    // The person who follows nobody is offered people.
    assert.isArray(other.body().suggested)
    const bad = await ember.app.put(`${API}/presence`, { championId: 'Ahri' })
    bad.assertStatus(422)
  })

  test('search finds people, posts and comments the searcher may see', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar')
    await friends(ember, briar)
    const post = await say(ember, 'Kaisa evolve timings are everything', { audience: 'everyone' })
    await say(ember, 'secret kaisa tech', { audience: 'friends' })
    await briar.app.post(`${API}/comments`, { item: post.id, text: 'kaisa main here' })
    const stranger = await member(http, 'Stranger')
    const found = await stranger.app.get(`${API}/search?q=kais`)
    found.assertStatus(200)
    assert.deepEqual(
      found.body().posts.map((p: any) => p.text),
      ['Kaisa evolve timings are everything']
    )
    assert.deepEqual(
      found.body().comments.map((c: any) => c.text),
      ['kaisa main here']
    )
    const friend = await briar.app.get(`${API}/search?q=kaisa`)
    assert.lengthOf(friend.body().posts, 2)
    const people = await stranger.app.get(`${API}/search?q=${ember.person.handle.slice(0, 4)}`)
    assert.include(
      people.body().people.map((p: { id: string }) => p.id),
      ember.person.id
    )
    const short = await stranger.app.get(`${API}/search?q=k`)
    assert.equal(short.body().total, 0)
  })

  test('a posted game is the poster’s own; a game’s thread is its players’ only', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const outsider = await member(http, 'Outsider')
    await friends(ember, briar)
    games.set(`${MATCH}:${ember.puuid}`, summary(MATCH))
    const posted = await say(ember, 'carried', { game: { matchId: MATCH, puuid: ember.puuid } })
    assert.equal(posted.game.game.matchId, MATCH)
    assert.equal(posted.game.player, ember.person.id)
    const notMine = await ember.app.post(`${API}/items`, {
      text: 'x',
      game: { matchId: MATCH, puuid: briar.puuid },
    })
    notMine.assertStatus(422)

    communityGames.players = (async () => [
      { puuid: ember.puuid, championId: 103, teamId: 100 },
      { puuid: briar.puuid, championId: 64, teamId: 100 },
    ]) as never
    communityGames.seats = (async (_m: string, puuids: string[]) =>
      [
        { puuid: ember.puuid, championId: 103, teamId: 100 },
        { puuid: briar.puuid, championId: 64, teamId: 100 },
      ].filter((s) => puuids.includes(s.puuid))) as never
    matchRepository.getSummaryById = (async () => ({
      matchId: MATCH,
      participants: [
        { puuid: ember.puuid, championId: 103 },
        { puuid: briar.puuid, championId: 64 },
      ],
    })) as never
    const thread = await ember.app.get(`${API}/games/${MATCH}`)
    thread.assertStatus(200)
    assert.deepEqual(
      thread.body().players.map((p: any) => [p.id, p.champion, p.duo]),
      [[briar.person.id, 64, true]]
    )
    const said = await briar.app.post(`${API}/comments`, {
      item: thread.body().item,
      text: 'gg wp',
    })
    said.assertStatus(201)
    assert.equal(said.body().champion, 64)
    const again = await ember.app.get(`${API}/games/${MATCH}`)
    assert.equal(again.body().item, thread.body().item)
    assert.equal(again.body().comments[0].text, 'gg wp')
    const refused = await outsider.app.get(`${API}/games/${MATCH}`)
    refused.assertStatus(403)
    const sneaky = await outsider.app.get(`${API}/comments?item=${thread.body().item}`)
    sneaky.assertStatus(403)
    // A game's thread is never in a feed.
    const listed = await feed(ember)
    assert.notInclude(
      listed.items.map((i) => i.id),
      thread.body().item
    )
  })

  test('sittings and promotions are made once from uploaded games', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const base = Date.now() - 3 * 3_600_000
    const ids = ['EUW1_7000000301', 'EUW1_7000000302', 'EUW1_7000000303']
    ids.forEach((id, i) =>
      games.set(
        `${id}:${ember.puuid}`,
        summary(id, {
          creation: base + i * 40 * 60_000,
          duration: 1800,
          win: i !== 1,
          score: { score: 50 + i * 10 } as never,
        })
      )
    )
    seed.matchIds.push(ids[2])
    await db.table('lp_change').insert({
      match_id: ids[2],
      puuid: ember.puuid,
      queue: 'RANKED_SOLO_5x5',
      before_tier: 'EMERALD',
      before_division: 'IV',
      before_lp: 90,
      before_wins: 10,
      before_losses: 9,
      before_at: new Date(base),
      after_tier: 'EMERALD',
      after_division: 'III',
      after_lp: 8,
      after_wins: 11,
      after_losses: 9,
      after_at: new Date(base + 2 * 40 * 60_000 + 1_800_000),
      delta: 18,
    })
    for (const id of [...ids, ids[0]]) await generator.onGame(ember.puuid, id)
    const items = await db
      .from('invade_feed_item')
      .where('author_id', ember.person.id)
      .orderBy('id')
    assert.deepEqual(
      items.map((i) => i.kind),
      ['sitting', 'rank']
    )
    const sitting = items[0].data
    assert.lengthOf(sitting.games, 3)
    assert.equal(sitting.won, 2)
    assert.equal(sitting.games[0].game.matchId, ids[2])
    assert.equal(items[1].data.rank.division, 'III')
    assert.isTrue(items[1].data.peak)

    // Promotions off: hidden from others, kept for oneself.
    const briar = await member(http, 'Briar')
    await friends(ember, briar)
    assert.sameMembers(await kinds(briar), ['sitting', 'rank'])
    await ember.app.put(`${API}/privacy`, { promotions: false })
    assert.deepEqual(await kinds(briar), ['sitting'])
    const ranks = await feed(ember, '&filter=ranks')
    assert.deepEqual(
      ranks.items.map((i) => i.kind),
      ['rank']
    )
  })

  test('patch moves come from the tier list, once per patch, in Recommended', async ({
    client: http,
    assert,
  }) => {
    const viewer = await member(http, 'Cinder')
    const stats = {
      filter: championStatsService.filter,
      tierList: championStatsService.tierList,
      previous: championStatsService.previous,
    }
    championStatsService.filter = (async () => ({ patch: '16.23', patches: ['16.23'] })) as never
    championStatsService.tierList = (async () => ({
      patch: '16.23',
      previousPatch: '16.22',
      roles: [
        { champion: 103, position: 'MIDDLE', rank: 3, previousRank: 37, games: 34_687, win: 0.524 },
        { champion: 64, position: 'JUNGLE', rank: 20, previousRank: 9, games: 20_000, win: 0.49 },
      ],
    })) as never
    championStatsService.previous = (async () => ({
      roles: [{ champion: 103, position: 'MIDDLE', win: 0.5 }],
    })) as never
    try {
      assert.equal(await generator.patchMoves(), 1)
      assert.equal(await generator.patchMoves(), 0)
    } finally {
      Object.assign(championStatsService, stats)
      recommend.reset()
    }
    const page = await viewer.app.get(`${API}/feed?tab=recommended`)
    const patch = page.body().items.find((i: { kind: string }) => i.kind === 'patch')
    assert.include(patch.move, {
      champion: 103,
      role: 'MID',
      from: 37,
      to: 3,
      winRate: 0.524,
      previous: 0.5,
    })
    assert.deepEqual(patch.reason, { why: 'patch', role: 'MID' })
    assert.equal(patch.author.id, 'invade')
    await db.from('invade_feed_item').where('dedupe', 'patch:16.23:103:MIDDLE').delete()
  })

  test('the write limits answer 429 with Retry-After', async ({ client: http, assert }) => {
    const ember = await member(http, 'Ember')
    for (let i = 0; i < COMMUNITY_RATES.post.limit; i++) await say(ember, `post ${i}`)
    const over = await ember.app.post(`${API}/items`, { text: 'one too many' })
    over.assertStatus(429)
    assert.equal(over.body().errors[0].code, 'E_RATE_LIMITED')
    assert.isAbove(Number(over.header('retry-after')), 0)
    const tooLong = await ember.app.get(`${API}/feed`)
    tooLong.assertStatus(200)
    const long = await ember.app.post(`${API}/comments`, { item: '1', text: 'x'.repeat(501) })
    assert.oneOf(long.status(), [404, 422])
  })

  test('items taken down and suspended authors are hidden everywhere', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember', { reach: 'everyone' })
    const briar = await member(http, 'Briar')
    await friends(ember, briar)
    const post = await say(ember, 'to be removed', { audience: 'everyone' })
    await say(ember, 'stays', { audience: 'everyone' })
    await team.remove({ kind: 'item' as never, id: post.id, clipId: '', authorId: ember.person.id })
    assert.deepEqual(texts(await feed(briar)), ['stays'])
    const kept = await first(briar)
    const report = await briar.app.post(`${API}/reports`, {
      item: kept.id,
      reason: 'spam',
    })
    report.assertStatus(201)
    const again = await briar.app.post(`${API}/reports`, {
      item: kept.id,
      reason: 'spam',
    })
    again.assertStatus(409)
    // A person is reported by their account or a League account they show, once, never oneself.
    const person = await briar.app.post(`${API}/reports`, {
      person: ember.puuid,
      reason: 'cheating',
      note: '  scripts   in ranked ',
    })
    person.assertStatus(201)
    const stored = await db
      .from('invade_report')
      .where({ reporter_id: briar.person.id, target_kind: 'user' })
      .first()
    assert.equal(stored.target_id, ember.person.id)
    assert.equal(stored.author_id, ember.person.id)
    assert.isNull(stored.clip_id)
    assert.equal(stored.note, 'scripts in ranked')
    assert.match(stored.excerpt, /^Ember @/)
    const twice = await briar.app.post(`${API}/reports`, {
      person: ember.person.id,
      reason: 'spam',
    })
    twice.assertStatus(409)
    const self = await briar.app.post(`${API}/reports`, {
      person: briar.person.id,
      reason: 'spam',
    })
    self.assertStatus(403)
    const nobody = await briar.app.post(`${API}/reports`, { person: randomUUID(), reason: 'spam' })
    nobody.assertStatus(404)
    await team.ban(ember.person.id)
    assert.deepEqual(texts(await feed(briar)), [])
    const search = await briar.app.get(`${API}/search?q=stays`)
    assert.lengthOf(search.body().posts, 0)
  })
})

/**
 * Clips in the community: an audience of friends, the feed item a shared clip gets, comments and
 * GGs on it from the app, and the one-online-clip-per-game rule, raced.
 */
test.group('Community clips', (group) => {
  group.tap((t) => t.tags(['@community', '@clips']))
  const stand = {
    limiter: rateLimiter.prefix,
    replay: replayGuard.prefix,
    findGame: clipService.findGame,
    recap: clipService.recap,
    names: riotAssets.names,
    summary: matchRepository.getSummaryById,
  }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let dir: string

  group.each.setup(async () => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
    replayGuard.prefix = `desktop:sig:test:${randomUUID()}:`
    dir = await mkdtemp(join(tmpdir(), 'community-clips-'))
    useClipStore(new LocalClipStore(dir))
    recommend.reset()
    clipService.recap = async () => {}
    riotAssets.names = (async () => ({ 81: 'Ezreal' })) as never
    matchRepository.getSummaryById = (async () => ({ matchId: MATCH, participants: [] })) as never
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = stand.limiter
    replayGuard.prefix = stand.replay
    Object.assign(clipService, { findGame: stand.findGame, recap: stand.recap })
    riotAssets.names = stand.names
    matchRepository.getSummaryById = stand.summary
    useClipStore(null)
    await accounts.cleanup()
    await seed.cleanup()
    await rm(dir, { recursive: true, force: true })
  })

  const mp4 = () => {
    const bytes = Buffer.alloc(4096, 0)
    bytes.write('ftypisom', 4, 'latin1')
    bytes.write('avc1', 64, 'latin1')
    return bytes
  }
  const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)])
  const details = (overrides: Record<string, unknown> = {}) => ({
    matchId: MATCH,
    gameStartedAt: 1_791_873_000_000,
    championId: 81,
    title: 'the dive',
    visibility: 'everyone',
    comments: 'everyone',
    clipStartMs: 541_000,
    durationMs: 21_000,
    replace: false,
    events: [],
    ...overrides,
  })

  async function poster(http: ApiClient, name: string) {
    const person = await accounts.person(name)
    const player = await seed.player()
    const { app } = await accounts.connected(http, person)
    await accounts.owned(person, player.puuid)
    clipService.findGame = (async () => ({
      matchId: MATCH,
      puuid: player.puuid,
      championId: 81,
      platform: 'EUW1',
    })) as never
    return { person, app, puuid: player.puuid }
  }

  async function upload(http: ApiClient, app: ReturnType<typeof desktopClient>, extra = {}) {
    const created = await app.post('/api/desktop/clips', details(extra))
    if (created.status() !== 201) return created
    const { clip, upload: to } = created.body()
    for (const [url, bytes] of [
      [to.video, mp4()],
      [to.poster, jpeg()],
    ] as const) {
      const address = new URL(url)
      const put = http
        .put(address.pathname + address.search)
        .header('content-type', 'application/octet-stream')
      put.request.serialize((body: Buffer) => body as unknown as string).send(bytes)
      const sent = await put
      sent.assertStatus(200)
    }
    const done = await app.post(`/api/desktop/clips/${clip.id}/complete`, {})
    done.assertStatus(200)
    return done
  }

  test('one online clip per game: a second asks replace or keep, a race keeps one', async ({
    client: http,
    assert,
  }) => {
    const { person, app } = await poster(http, 'Ember')
    const first = await upload(http, app)
    first.assertStatus(200)
    const second = await app.post('/api/desktop/clips', details({ title: 'another angle' }))
    second.assertStatus(409)
    assert.equal(second.body().code, 'E_CLIP_EXISTS')
    assert.equal(second.body().existing.id, first.body().id)
    assert.equal(second.body().existing.title, 'the dive')
    // Keep: nothing changed. Replace: the old one goes with its feed item.
    const replaced = await upload(http, app, { title: 'another angle', replace: true })
    replaced.assertStatus(200)
    const rows = await db.from('invade_clip').where('user_id', person.id)
    assert.deepEqual(
      rows.map((r) => r.title),
      ['another angle']
    )
    const items = await db.from('invade_feed_item').where('author_id', person.id)
    assert.deepEqual(
      items.map((i) => i.clip_id),
      [replaced.body().id]
    )

    // Two posts of one game at the same moment: never two clips of it.
    await db.from('invade_clip').where('user_id', person.id).delete()
    const answers = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        app.post('/api/desktop/clips', details({ title: `race ${i}` }))
      )
    )
    for (const answer of answers) assert.oneOf(answer.status(), [201, 409])
    const left = await db.from('invade_clip').where({ user_id: person.id, match_id: MATCH })
    assert.lengthOf(left, 1)
  })

  test('a clip for friends: its page, the feed item, comments and GGs from the app', async ({
    client: http,
    assert,
  }) => {
    const ember = await poster(http, 'Ember')
    const clip = await upload(http, ember.app, { visibility: 'friends' })
    clip.assertStatus(200)
    const briar = await accounts.person('Briar')
    const { app: briarApp } = await accounts.connected(http, briar)
    const stranger = await accounts.person('Stranger')
    const { app: strangerApp } = await accounts.connected(http, stranger)
    for (const [a, b] of [
      [briarApp, ember.person.id],
      [ember.app, briar.id],
    ] as const) {
      const followed = await a.put(`${API}/follows/${b}`, {})
      followed.assertStatus(204)
    }
    const fan = await strangerApp.put(`${API}/follows/${ember.person.id}`, {})
    fan.assertStatus(204)

    const item = await db.from('invade_feed_item').where('clip_id', clip.body().id).first()
    assert.equal(item.audience, 'friends')
    const friendFeed = await briarApp.get(`${API}/feed?tab=friends`)
    assert.equal(friendFeed.body().items[0].clip.id, clip.body().id)
    const strangerFeed = await strangerApp.get(`${API}/feed?tab=friends`)
    assert.lengthOf(strangerFeed.body().items, 0)
    const page = await http.get(`/clip/${clip.body().id}`)
    page.assertStatus(404)

    // Comments and GGs land on the clip, the same on its page and in the feed.
    const said = await briarApp.post(`${API}/comments`, {
      item: `clip:${clip.body().id}`,
      text: 'clean',
    })
    said.assertStatus(201)
    const viaItem = await briarApp.post(`${API}/gg`, { item: String(item.id), on: true })
    assert.deepEqual(viaItem.body(), { gg: 1, mine: true })
    const stored = await db.from('invade_clip_comment').where('clip_id', clip.body().id)
    assert.lengthOf(stored, 1)
    const told = await ember.app.get(`${API}/notifications`)
    assert.includeMembers(
      told.body().items.map((n: any) => n.kind),
      ['gg', 'comment']
    )
    const desktop = await ember.app.get('/api/desktop/notifications')
    assert.includeMembers(
      desktop.body().items.map((n: any) => n.kind),
      ['gg', 'comment', 'follow']
    )
    const strangerRead = await strangerApp.get(`${API}/comments?item=clip:${clip.body().id}`)
    strangerRead.assertStatus(404)

    // A profile's Clips: friends see a clip for friends, others do not.
    const ofFriend = await briarApp.get(`${API}/clips?puuid=${ember.puuid}`)
    assert.deepEqual(
      ofFriend.body().map((c: { id: string; gg: number }) => [c.id, c.gg]),
      [[clip.body().id, 1]]
    )
    const ofStranger = await strangerApp.get(`${API}/clips?puuid=${ember.puuid}`)
    assert.lengthOf(ofStranger.body(), 0)

    // The clip's page in the app: its comments with their moments, its GGs; its owner changes
    // who may watch.
    const atMoment = await briarApp.post(`${API}/comments`, {
      item: `clip:${clip.body().id}`,
      text: 'that kick',
      atMs: 7000,
    })
    atMoment.assertStatus(201)
    assert.equal(atMoment.body().atMs, 7000)
    const thread = await briarApp.get(`${API}/clips/${clip.body().id}/thread`)
    thread.assertStatus(200)
    assert.deepEqual(
      thread.body().comments.map((c: { text: string }) => c.text),
      ['clean', 'that kick']
    )
    assert.deepEqual([thread.body().gg, thread.body().mine], [1, true])
    // Its poster and video for the app's player: a friend gets addresses (the site's when the
    // store signs none), a stranger gets nothing for a clip shared with friends.
    const media = await briarApp.get(`${API}/clips/${clip.body().id}/media`)
    media.assertStatus(200)
    assert.match(media.body().video, new RegExp(`/clips/${clip.body().id}\\.mp4$`))
    assert.match(media.body().poster, new RegExp(`/clips/${clip.body().id}\\.jpg$`))
    assert.isNull(media.body().expires)
    const strangerMedia = await strangerApp.get(`${API}/clips/${clip.body().id}/media`)
    strangerMedia.assertStatus(404)
    const notOwner = await briarApp.put(`${API}/clips/${clip.body().id}/audience`, {
      visibility: 'everyone',
    })
    notOwner.assertStatus(404)
    const everyone = await ember.app.put(`${API}/clips/${clip.body().id}/audience`, {
      visibility: 'everyone',
    })
    everyone.assertStatus(204)
    const widened = await db.from('invade_feed_item').where('clip_id', clip.body().id).first()
    assert.equal(widened.audience, 'everyone')
    const nope = await ember.app.put(`${API}/clips/${clip.body().id}/audience`, {
      visibility: 'private',
    })
    nope.assertStatus(422)

    // Link only: out of the feed.
    const edited = await site(http, ember.person)
      .patch(`/api/clips/${clip.body().id}`)
      .json({ visibility: 'link' })
    assert.oneOf(edited.status(), [200, 204])
    const gone = await db.from('invade_feed_item').where('clip_id', clip.body().id)
    assert.lengthOf(gone, 0)
  })
})
