import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import rateLimiter from '#services/desktop/rate_limiter'
import replayGuard from '#services/desktop/signing'
import communityGames from '#services/community/games'
import communityGroups, { MAX_MEMBERS } from '#services/community/groups'
import groupPosts from '#services/community/group_posts'
import groupDiscord from '#services/community/group_discord'
import groupChallenges from '#services/community/group_challenges'
import { watchId } from '#services/community/challenge_messages'
import { ggId } from '#services/community/discord_webhooks'
import type { Delivery } from '#services/community/discord_webhooks'
import { AccountError } from '#services/accounts/errors'
import Summoner from '#models/summoner'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { storedClip } from '#tests/fixtures/clips'
import clipService from '#services/clips/clip_service'
import { AccountSeed, type Person } from '#tests/fixtures/accounts'
import { TeamDecisions, moderationSchema } from '#tests/fixtures/moderation'
import type { MatchSummary } from '@invadelol/ui/logic'
import { lastDue, recapDue } from '#services/community/group_recap'

const API = '/api/desktop/community'

function summary(matchId: string, championId: number): MatchSummary {
  return {
    gameId: Number(matchId.split('_')[1]),
    matchId,
    creation: Date.now() - 40 * 60_000,
    duration: 1800,
    queueId: 420,
    mapId: 11,
    championId,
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
  }
}

/**
 * Groups end to end (docs/desktop-sync.md §15.7), through the signed desktop routes: making one,
 * adding League accounts by Riot ID (Riot stood in), the ranking by rank, who sees a private or a
 * public group, only the owner changing it, the limits, and the ranked games of all members
 * together, paged (ClickHouse stood in).
 */
test.group('Community groups', (group) => {
  group.tap((t) => t.tags(['@community']))
  const stand = {
    limiter: rateLimiter.prefix,
    replay: replayGuard.prefix,
    find: communityGroups.find,
    sync: communityGroups.sync,
    refreshRanks: communityGroups.refreshRanks,
    rankedOf: communityGames.rankedOf,
    summaries: communityGames.summaries,
    lpOf: communityGames.lpOf,
    duosOf: communityGames.duosOf,
    formOf: communityGames.formOf,
    gamesOf: communityGames.gamesOf,
    championsOf: communityGames.championsOf,
    boardOf: communityGames.boardOf,
    deliver: groupPosts.deliver,
    postSync: groupPosts.sync,
    champions: groupPosts.champions,
  }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let team: TeamDecisions
  /** Riot IDs Riot knows, `name#tag` → puuid. */
  let riot: Map<string, string>
  /** Stored games: rows of (match, puuid), newest first. */
  let stored: { matchId: string; puuid: string; at: number; queueId: number }[]
  let synced: string[]
  /** What Discord was sent (address, message), and what it answers next. */
  let posts: { url: string; body: any }[]
  let discord: Delivery[]

  group.setup(moderationSchema)
  group.each.setup(async () => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    team = new TeamDecisions()
    riot = new Map()
    stored = []
    synced = []
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
    replayGuard.prefix = `desktop:sig:test:${randomUUID()}:`
    communityGroups.find = async (gameName: string, tagLine: string) => {
      const puuid = riot.get(`${gameName}#${tagLine}`.toLowerCase())
      if (!puuid) throw AccountError.notFound('No League account has this Riot ID.')
      return (await Summoner.findOrFail(puuid)) as Summoner
    }
    communityGroups.sync = async (player) => {
      synced.push(player.puuid)
    }
    communityGroups.refreshRanks = async () => {}
    communityGames.rankedOf = (async (
      puuids: string[],
      _q: unknown,
      before: number | null,
      limit: number,
      matchIds?: string[]
    ) =>
      stored
        .filter(
          (r) =>
            puuids.includes(r.puuid) &&
            (before === null || r.at < before) &&
            (!matchIds || matchIds.includes(r.matchId))
        )
        .slice(0, limit)) as never
    communityGames.summaries = (async (refs: { matchId: string; puuid: string }[]) =>
      new Map(
        refs.map((r) => [`${r.matchId}:${r.puuid}`, summary(r.matchId, 103)] as const)
      )) as never
    communityGames.lpOf = (async () => new Map()) as never
    posts = []
    discord = []
    groupPosts.deliver = async (url, body) => {
      posts.push({ url, body })
      return discord.shift() ?? { ok: true }
    }
    groupPosts.sync = async (player) => {
      synced.push(player.puuid)
    }
    groupPosts.champions = async () => ({ 103: 'Ahri' })
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = stand.limiter
    replayGuard.prefix = stand.replay
    Object.assign(communityGroups, {
      find: stand.find,
      sync: stand.sync,
      refreshRanks: stand.refreshRanks,
    })
    Object.assign(communityGames, {
      rankedOf: stand.rankedOf,
      summaries: stand.summaries,
      lpOf: stand.lpOf,
      duosOf: stand.duosOf,
      formOf: stand.formOf,
      gamesOf: stand.gamesOf,
      championsOf: stand.championsOf,
      boardOf: stand.boardOf,
    })
    Object.assign(groupPosts, {
      deliver: stand.deliver,
      sync: stand.postSync,
      champions: stand.champions,
    })
    await team.cleanup()
    await accounts.cleanup()
    await seed.cleanup()
  })

  interface Member {
    person: Person
    app: Awaited<ReturnType<AccountSeed['connected']>>['app']
    puuid: string
  }

  /** A person with a connected app and a League account they show. */
  async function member(http: ApiClient, name: string): Promise<Member> {
    const person = await accounts.person(name)
    const player = await seed.player()
    const { app } = await accounts.connected(http, person)
    await accounts.owned(person, player.puuid)
    return { person, app, puuid: player.puuid }
  }

  /** A League account Riot knows by a Riot ID (no Invade account), with its Solo/Duo rank. */
  async function league(name: string, solo?: [string, string, number]) {
    const player = await seed.player('EUW1', { game_name: name, tag_line: 'EUW' })
    riot.set(`${name}#EUW`.toLowerCase(), player.puuid)
    if (solo) {
      await db.table('riot_rank').insert({
        puuid: player.puuid,
        queue_type: 'RANKED_SOLO_5x5',
        tier: solo[0],
        division: solo[1],
        league_points: solo[2],
        wins: 30,
        losses: 20,
      })
    }
    return player.puuid
  }

  async function create(m: Member, body: Record<string, unknown>) {
    const response = await m.app.post(`${API}/groups`, body)
    response.assertStatus(201)
    return response.body()
  }

  async function add(m: Member, id: string, riotId: string) {
    const [gameName, tagLine] = riotId.split('#')
    return m.app.post(`${API}/groups/${id}/members`, { gameName, tagLine })
  }

  async function expectStatus(request: PromiseLike<{ assertStatus(n: number): void }>, n: number) {
    const response = await request
    response.assertStatus(n)
  }

  async function bodyOf(request: PromiseLike<{ body(): any }>) {
    const response = await request
    return response.body()
  }

  test('a group is made, filled by Riot ID and ranked by rank', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const silver = await league('Silverfox', ['SILVER', 'I', 80])
    const diamond = await league('Diamondo', ['DIAMOND', 'III', 12])
    await league('Unranky')

    const made = await create(ember, { name: '  Les   potes ', visibility: 'private' })
    assert.equal(made.name, 'Les potes')
    assert.equal(made.visibility, 'private')
    assert.isTrue(made.mine)
    assert.deepEqual(made.ranking, [])

    for (const riotId of ['Silverfox#EUW', 'unranky#euw', 'Diamondo#EUW']) {
      const added = await add(ember, made.id, riotId)
      added.assertStatus(200)
    }
    // Twice is once.
    const again = await add(ember, made.id, 'Silverfox#EUW')
    again.assertStatus(200)
    assert.equal(again.body().members, 3)
    assert.deepEqual(
      again.body().ranking.map((m: any) => m.name),
      ['Diamondo', 'Silverfox', 'Unranky']
    )
    const top = again.body().ranking[0]
    assert.equal(top.puuid, diamond)
    assert.deepEqual(top.solo, { tier: 'DIAMOND', division: 'III', lp: 12, wins: 30, losses: 20 })
    assert.isNull(top.flex)
    assert.isNull(top.person)
    assert.include(synced, silver)

    const unknown = await add(ember, made.id, 'Nobody#EUW')
    unknown.assertStatus(404)
    const bad = await ember.app.post(`${API}/groups/${made.id}/members`, { gameName: 'x' })
    bad.assertStatus(422)

    const removed = await ember.app.delete(`${API}/groups/${made.id}/members/${silver}`)
    removed.assertStatus(200)
    assert.equal(removed.body().members, 2)

    const list = await ember.app.get(`${API}/groups`)
    list.assertStatus(200)
    assert.deepEqual(
      list.body().mine.map((g: any) => [g.name, g.members]),
      [['Les potes', 2]]
    )
    assert.lengthOf(list.body().mine[0].faces, 2)
    assert.equal(list.header('cache-control'), 'no-store')
  })

  test('a private group is its owner’s and its members’; a public one everyone’s', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const cinder = await member(http, 'Cinder')
    riot.set('briarmain#euw', briar.puuid)
    await db
      .from('riot_player')
      .where('puuid', briar.puuid)
      .update({ game_name: 'BriarMain', tag_line: 'EUW' })

    const secret = await create(ember, { name: 'Duo' })
    assert.equal(secret.visibility, 'private')
    await expectStatus(add(ember, secret.id, 'BriarMain#EUW'), 200)

    // Briar owns one of its accounts: she sees it, and who shows it is her.
    const seen = await briar.app.get(`${API}/groups/${secret.id}`)
    seen.assertStatus(200)
    assert.isFalse(seen.body().mine)
    assert.equal(seen.body().ranking[0].person.id, briar.person.id)
    const briarList = await bodyOf(briar.app.get(`${API}/groups`))
    assert.deepEqual(
      briarList.mine.map((g: any) => g.id),
      [secret.id]
    )
    // Cinder does not.
    await expectStatus(cinder.app.get(`${API}/groups/${secret.id}`), 404)
    await expectStatus(cinder.app.get(`${API}/groups/${secret.id}/games`), 404)
    const cinderBefore = await bodyOf(cinder.app.get(`${API}/groups`))
    assert.deepEqual(cinderBefore.public, [])

    // Only the owner changes it, whoever sees it.
    await expectStatus(briar.app.put(`${API}/groups/${secret.id}`, { name: 'Mine now' }), 404)
    await expectStatus(add(briar, secret.id, 'BriarMain#EUW'), 404)
    await expectStatus(briar.app.delete(`${API}/groups/${secret.id}`), 404)

    const opened = await ember.app.put(`${API}/groups/${secret.id}`, { visibility: 'public' })
    opened.assertStatus(200)
    assert.equal(opened.body().visibility, 'public')
    await expectStatus(cinder.app.get(`${API}/groups/${secret.id}`), 200)
    const cinderAfter = await bodyOf(cinder.app.get(`${API}/groups`))
    assert.deepEqual(
      cinderAfter.public.map((g: any) => g.id),
      [secret.id]
    )
    const wrong = await ember.app.put(`${API}/groups/${secret.id}`, { visibility: 'friends' })
    wrong.assertStatus(422)

    // Blocks hide it both ways; a suspended owner's public group is gone for others.
    await db
      .table('invade_block')
      .insert({ user_id: cinder.person.id, blocked_id: ember.person.id })
    await expectStatus(cinder.app.get(`${API}/groups/${secret.id}`), 404)
    await db.from('invade_block').where('user_id', cinder.person.id).delete()
    await team.ban(ember.person.id)
    await expectStatus(cinder.app.get(`${API}/groups/${secret.id}`), 404)
  })

  test('names, members and groups are bounded', async ({ client: http, assert }) => {
    const ember = await member(http, 'Ember')
    const empty = await ember.app.post(`${API}/groups`, { name: '   ' })
    empty.assertStatus(422)
    const long = await ember.app.post(`${API}/groups`, { name: 'x'.repeat(41) })
    long.assertStatus(422)
    const made = await create(ember, { name: 'Full' })
    for (let i = 0; i < MAX_MEMBERS; i++) {
      const puuid = await league(`Mate${i}`)
      await db.table('invade_group_member').insert({ group_id: made.id, puuid })
    }
    await league('OneTooMany')
    const over = await add(ember, made.id, 'OneTooMany#EUW')
    over.assertStatus(422)
    assert.equal(over.body().errors[0].code, 'E_ACCOUNT_LIMIT')

    const gone = await ember.app.delete(`${API}/groups/${made.id}`)
    gone.assertStatus(204)
    await expectStatus(ember.app.get(`${API}/groups/${made.id}`), 404)
    await expectStatus(ember.app.get(`${API}/groups/not-a-uuid`), 404)
  })

  test('the history is every member’s ranked games together, newest first, paged', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const outsider = await league('Outsider')
    const made = await create(ember, { name: 'History', visibility: 'public' })
    await expectStatus(add(ember, made.id, 'Alpha#EUW'), 200)
    await expectStatus(add(ember, made.id, 'Bravo#EUW'), 200)

    const empty = await ember.app.get(`${API}/groups/${made.id}/games`)
    empty.assertStatus(200)
    assert.deepEqual(empty.body(), { games: [], next: null })

    const now = Date.now()
    stored = [
      { matchId: 'EUW1_1', puuid: a, at: now - 1000, queueId: 420 },
      { matchId: 'EUW1_1', puuid: b, at: now - 1000, queueId: 420 },
      { matchId: 'EUW1_9', puuid: outsider, at: now - 1500, queueId: 420 },
    ]
    for (let i = 2; i <= 25; i++) {
      stored.push({
        matchId: `EUW1_${i + 10}`,
        puuid: i % 2 ? a : b,
        at: now - i * 10_000,
        queueId: 440,
      })
    }
    const first = await ember.app.get(`${API}/groups/${made.id}/games`)
    first.assertStatus(200)
    const page = first.body()
    assert.lengthOf(page.games, 20)
    assert.equal(page.games[0].matchId, 'EUW1_1')
    assert.sameMembers(
      page.games[0].players.map((p: any) => p.puuid),
      [a, b]
    )
    assert.notInclude(
      page.games.map((g: any) => g.matchId),
      'EUW1_9'
    )
    assert.isNumber(page.next)

    const second = await ember.app.get(`${API}/groups/${made.id}/games?before=${page.next}`)
    second.assertStatus(200)
    assert.lengthOf(second.body().games, 5)
    assert.equal(second.body().games[4].matchId, 'EUW1_35')
  })

  test('a member’s games alone, still with the others who played them', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const outsider = await league('Outsider')
    const made = await create(ember, { name: 'One player', visibility: 'private' })
    await expectStatus(add(ember, made.id, 'Alpha#EUW'), 200)
    await expectStatus(add(ember, made.id, 'Bravo#EUW'), 200)

    const now = Date.now()
    stored = [
      { matchId: 'EUW1_1', puuid: a, at: now - 1000, queueId: 420 },
      { matchId: 'EUW1_1', puuid: b, at: now - 1000, queueId: 420 },
      { matchId: 'EUW1_2', puuid: b, at: now - 2000, queueId: 420 },
    ]
    for (let i = 3; i <= 24; i++) {
      stored.push({ matchId: `EUW1_${i}`, puuid: a, at: now - i * 1000, queueId: 440 })
    }

    const first = await ember.app.get(`${API}/groups/${made.id}/games?player=${b}`)
    first.assertStatus(200)
    const page = first.body()
    assert.deepEqual(
      page.games.map((g: any) => g.matchId),
      ['EUW1_1', 'EUW1_2']
    )
    assert.sameMembers(
      page.games[0].players.map((p: any) => p.puuid),
      [a, b]
    )
    assert.isNull(page.next)

    const alphaPage = await ember.app.get(`${API}/groups/${made.id}/games?player=${a}`)
    const alpha = alphaPage.body()
    assert.lengthOf(alpha.games, 20)
    assert.notInclude(
      alpha.games.map((g: any) => g.matchId),
      'EUW1_2'
    )
    assert.isNumber(alpha.next)
    const older = await ember.app.get(
      `${API}/groups/${made.id}/games?player=${a}&before=${alpha.next}`
    )
    assert.lengthOf(older.body().games, 3)

    await expectStatus(ember.app.get(`${API}/groups/${made.id}/games?player=${outsider}`), 404)
  })

  const HOOK = `https://discord.com/api/webhooks/123456789012345678/${'t'.repeat(68)}`

  test('only the owner gives a Discord webhook; it is tested, kept secret, removable', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const cinder = await member(http, 'Cinder')
    const made = await create(ember, { name: 'Discord', visibility: 'public' })
    const hook = `${API}/groups/${made.id}/webhook`

    const before = await bodyOf(ember.app.get(`${API}/groups/${made.id}`))
    assert.isNull(before.webhook)
    assert.notProperty(await bodyOf(cinder.app.get(`${API}/groups/${made.id}`)), 'webhook')

    await expectStatus(ember.app.put(hook, { url: 'https://example.com/hook' }), 422)
    await expectStatus(cinder.app.put(hook, { url: HOOK }), 404)
    assert.lengthOf(posts, 0)

    discord.push({ ok: false, gone: true })
    await expectStatus(ember.app.put(hook, { url: HOOK }), 422)

    const set = await ember.app.put(hook, { url: HOOK, locale: 'fr' })
    set.assertStatus(200)
    assert.isFalse(set.body().webhook.broken)
    assert.notInclude(JSON.stringify(set.body()), 'discord.com')
    assert.equal(posts.at(-1)?.url, HOOK)
    assert.include(posts.at(-1)?.body.embeds[0].description, 'Invade est connecté')
    const row = await db.from('invade_group').where('id', made.id).first()
    assert.notEqual(row.webhook_encrypted, HOOK)
    assert.notInclude(row.webhook_encrypted, 'discord')

    discord.push({ ok: false, gone: true })
    const tested = await ember.app.post(`${hook}/test`, {})
    tested.assertStatus(200)
    assert.isTrue(tested.body().webhook.broken)
    await expectStatus(cinder.app.post(`${hook}/test`, {}), 404)

    const cleared = await ember.app.delete(hook)
    cleared.assertStatus(200)
    assert.isNull(cleared.body().webhook)
    await expectStatus(ember.app.post(`${hook}/test`, {}), 404)
  })

  test('the owner adds Invade’s bot to a server, picks a channel, and games go there', async ({
    client: http,
    assert,
  }) => {
    const GUILD = '200000000000000001'
    const SOLOQ = '200000000000000002'
    const own = {
      discord: groupDiscord.discord,
      config: groupDiscord.config,
      exchange: groupDiscord.exchange,
      bot: groupPosts.bot,
    }
    const sent: { channel: string; body: any }[] = []
    let answer: Delivery = { ok: true }
    groupDiscord.config = () => ({ clientId: '200000000000000009', secret: 'secret' })
    groupDiscord.exchange = async () => ({ id: GUILD, name: 'La Cave' })
    groupDiscord.discord = {
      channels: async () => [
        { id: '200000000000000003', name: 'voice', type: 2 },
        { id: SOLOQ, name: 'soloq', type: 0, position: 1 },
      ],
    } as never
    groupPosts.bot = async (channel, body) => {
      sent.push({ channel, body })
      return answer
    }
    try {
      const ember = await member(http, 'Ember')
      const cinder = await member(http, 'Cinder')
      const a = await league('Alpha')
      const made = await create(ember, { name: 'La Cave', visibility: 'public' })
      await expectStatus(add(ember, made.id, 'Alpha#EUW'), 200)
      const base = `${API}/groups/${made.id}/discord`

      await expectStatus(cinder.app.post(`${base}/install`, {}), 404)
      const install = await bodyOf(ember.app.post(`${base}/install`, {}))
      const url = new URL(install.url)
      assert.equal(url.searchParams.get('scope'), 'identify bot')
      const state = String(url.searchParams.get('state'))
      assert.notInclude(state, made.id)

      // Before the server: no channel to list, nothing to pick.
      await expectStatus(ember.app.get(`${base}/channels`), 404)
      assert.deepEqual(await groupDiscord.installed(state, 'code'), {
        ok: true,
        group: 'La Cave',
        guild: 'La Cave',
      })
      const shown = await bodyOf(ember.app.get(`${API}/groups/${made.id}`))
      assert.deepEqual(shown.discord, {
        guildId: GUILD,
        guildName: 'La Cave',
        channelId: null,
        channelName: null,
      })
      assert.isNull(shown.webhook)
      assert.notProperty(await bodyOf(cinder.app.get(`${API}/groups/${made.id}`)), 'discord')

      const listed = await bodyOf(ember.app.get(`${base}/channels`))
      assert.deepEqual(listed.channels, [{ id: SOLOQ, name: 'soloq' }])
      await expectStatus(ember.app.put(`${base}/channel`, { channelId: '200000000000000003' }), 422)
      await expectStatus(cinder.app.put(`${base}/channel`, { channelId: SOLOQ }), 404)

      // The bot may not post there: nothing is kept.
      answer = { ok: false, gone: true }
      await expectStatus(ember.app.put(`${base}/channel`, { channelId: SOLOQ }), 422)
      answer = { ok: true }
      const chosen = await bodyOf(
        ember.app.put(`${base}/channel`, { channelId: SOLOQ, locale: 'fr' })
      )
      assert.equal(chosen.webhook.via, 'bot')
      assert.equal(chosen.discord.channelName, 'soloq')
      assert.equal(sent.at(-1)?.channel, SOLOQ)
      assert.equal(
        sent.at(-1)?.body.content,
        'Salut La Cave. Je poste ici les parties du seul membre.'
      )

      sent.length = 0
      const now = Date.now()
      stored = [{ matchId: 'EUW1_7', puuid: a, at: now + 3000, queueId: 420 }]
      const round = await groupPosts.round(now + 10_000)
      assert.equal(round.posted, 1)
      assert.lengthOf(posts, 0)
      const game = sent[0].body
      assert.notProperty(game, 'username')
      assert.equal(game.components[0].components[0].custom_id, ggId(made.id, 'EUW1_7'))

      // A GG under it, then the same person again: counted once, then taken back.
      const press = (user: string) =>
        groupDiscord.gg({
          type: 3,
          channel_id: SOLOQ,
          member: { user: { id: user } },
          data: { custom_id: ggId(made.id, 'EUW1_7') },
          message: { components: game.components },
        })
      assert.equal(
        ((await press('300000000000000001')) as any).data.components[0].components[0].label,
        'GG 1'
      )
      assert.equal(
        ((await press('300000000000000002')) as any).data.components[0].components[0].label,
        'GG 2'
      )
      assert.equal(
        ((await press('300000000000000001')) as any).data.components[0].components[0].label,
        'GG 1'
      )
      // From another channel: nothing changes.
      assert.deepEqual(
        await groupDiscord.gg({
          type: 3,
          channel_id: '200000000000000003',
          member: { user: { id: '300000000000000003' } },
          data: { custom_id: ggId(made.id, 'EUW1_7') },
          message: { components: game.components },
        }),
        { type: 6 }
      )

      const cleared = await bodyOf(ember.app.delete(`${API}/groups/${made.id}/webhook`))
      assert.isNull(cleared.webhook)
      assert.isNull(cleared.discord)
    } finally {
      Object.assign(groupDiscord, {
        discord: own.discord,
        config: own.config,
        exchange: own.exchange,
      })
      groupPosts.bot = own.bot
    }
  })

  test('a SoloQ challenge: its message kept up to date, called off, then a podium and who asked told', async ({
    client: http,
    assert,
  }) => {
    const SOLOQ = '200000000000000002'
    const WATCHER = '300000000000000001'
    const MINUTE = 60_000
    const own = {
      discord: groupDiscord.discord,
      bot: groupPosts.bot,
      ranks: groupChallenges.refreshRanks,
      startsOf: communityGames.startsOf,
    }
    const sent: any[] = []
    const edits: { id: string; body: any }[] = []
    const told: { user: string; body: any }[] = []
    const asked: { puuids: string[]; all: boolean }[] = []
    groupDiscord.discord = {
      send: async (_channel: string, body: any) => {
        sent.push(body)
        return { id: `40000000000000000${sent.length}` }
      },
      edit: async (_channel: string, id: string, body: any) => {
        edits.push({ id, body })
      },
      dm: async (user: string, body: any) => {
        told.push({ user, body })
      },
    } as never
    groupPosts.bot = async (_channel, body) => {
      sent.push(body)
      return { ok: true }
    }
    groupChallenges.refreshRanks = async (puuids, all = false) => {
      asked.push({ puuids, all })
    }
    communityGames.startsOf = (async () => []) as never
    try {
      const ember = await member(http, 'Ember')
      const cinder = await member(http, 'Cinder')
      const a = await league('Alpha', ['SILVER', 'I', 60])
      const b = await league('Bravo', ['SILVER', 'I', 90])
      const made = await create(ember, { name: 'La Cave', visibility: 'public' })
      assert.equal(made.maxMembers, MAX_MEMBERS)
      for (const riotId of ['Alpha#EUW', 'Bravo#EUW']) {
        await expectStatus(add(ember, made.id, riotId), 200)
      }
      await db.from('invade_group').where('id', made.id).update({
        discord_guild_id: '200000000000000001',
        discord_guild_name: 'La Cave',
        discord_channel_id: SOLOQ,
        discord_channel_name: 'soloq',
        webhook_since: new Date(),
        webhook_locale: 'en',
      })
      const url = `${API}/groups/${made.id}/challenge`
      const today = new Date().toISOString().slice(0, 10)
      const draft = {
        start: today,
        end: today,
        timeZone: 'UTC',
        maxGames: 30,
        teams: true,
        teamA: 'Krugs',
        teamB: 'Gromps',
        players: [
          { puuid: a, team: 'a' },
          { puuid: b, team: 'b' },
        ],
      }
      assert.isNull((await bodyOf(ember.app.get(url))).challenge)
      await expectStatus(cinder.app.post(url, draft), 404)
      const started = await ember.app.post(url, draft)
      started.assertStatus(201)
      const challenge = started.body().challenge
      assert.equal(challenge.status, 'live')
      // One at a time; anyone who sees the group sees it.
      await expectStatus(ember.app.post(url, draft), 422)
      assert.equal((await bodyOf(cinder.app.get(url))).challenge.id, challenge.id)

      // Its message, then the same one brought up to date, with every rank read first.
      assert.lengthOf(sent, 1)
      assert.equal(sent[0].embeds[0].title, 'SoloQ Challenge, Krugs vs Gromps')
      const now = Date.now()
      await groupChallenges.tick(challenge.id, now + 5 * MINUTE)
      assert.lengthOf(edits, 0)
      await groupChallenges.tick(challenge.id, now + 31 * MINUTE)
      assert.lengthOf(edits, 1)
      assert.equal(edits[0].id, '400000000000000001')
      assert.isTrue(asked.at(-1)!.all)

      // The owner's preview has it too.
      const preview = await bodyOf(ember.app.get(`${API}/groups/${made.id}/webhook/preview`))
      assert.equal(preview.challenge.embeds[0].title, 'SoloQ Challenge, Krugs vs Gromps')

      // Called off: the message says so and loses its button.
      await expectStatus(cinder.app.delete(url), 404)
      await expectStatus(ember.app.delete(url), 200)
      assert.equal(edits.at(-1)!.body.embeds[0].description, 'Called off.')
      assert.deepEqual(edits.at(-1)!.body.components, [])
      assert.equal(await groupChallenges.tick(challenge.id, now + 90 * MINUTE), 0)

      // Another one, to its end: Alpha climbs, someone asked to be told.
      const again = (await bodyOf(ember.app.post(url, draft))).challenge
      const press = (user: string) =>
        groupChallenges.watch({
          type: 3,
          channel_id: SOLOQ,
          member: { user: { id: user } },
          data: { custom_id: watchId(again.id) },
        })
      assert.include(((await press(WATCHER)) as any).data.content, 'You will get')
      await db.table('riot_rank').insert({
        puuid: a,
        queue_type: 'RANKED_SOLO_5x5',
        tier: 'GOLD',
        division: 'IV',
        league_points: 30,
        wins: 33,
        losses: 20,
        fetched_at: new Date(again.endsAt + 28 * MINUTE),
      })
      // Her last game starts in time and ends after: its LP, read later, count.
      communityGames.startsOf = (async () => [
        { puuid: a, matchId: 'EUW1_1', at: again.endsAt - 5 * MINUTE, championId: 103 },
      ]) as never
      const before = sent.length
      const over = again.endsAt + 31 * MINUTE
      await groupChallenges.tick(again.id, again.endsAt + 5 * MINUTE)
      await groupChallenges.tick(again.id, over)
      await groupChallenges.tick(again.id, over + MINUTE)
      const podiums = sent.slice(before).filter((m) => /wins the SoloQ/.test(m.embeds[0].title))
      assert.lengthOf(podiums, 1)
      assert.equal(podiums[0].embeds[0].title, 'Alpha wins the SoloQ Challenge')
      assert.include(podiums[0].embeds[0].description, 'Krugs won by 70 LP.')
      assert.isTrue(asked.at(-1)!.all)
      assert.deepEqual(
        told.map((t) => t.user),
        [WATCHER]
      )
      assert.include(((await press(WATCHER)) as any).data.content, 'is over')
    } finally {
      groupDiscord.discord = own.discord
      groupPosts.bot = own.bot
      groupChallenges.refreshRanks = own.ranks
      communityGames.startsOf = own.startsOf
    }
  })

  test('each new ranked game goes once to the channel, with every member in it', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const made = await create(ember, { name: 'Posts', visibility: 'private' })
    await expectStatus(add(ember, made.id, 'Alpha#EUW'), 200)
    await expectStatus(add(ember, made.id, 'Bravo#EUW'), 200)
    await expectStatus(ember.app.put(`${API}/groups/${made.id}/webhook`, { url: HOOK }), 200)
    posts = []
    synced = []

    const now = Date.now()
    stored = [
      { matchId: 'EUW1_3', puuid: a, at: now + 3000, queueId: 420 },
      { matchId: 'EUW1_2', puuid: a, at: now + 2000, queueId: 440 },
      { matchId: 'EUW1_2', puuid: b, at: now + 2000, queueId: 440 },
      // Before the webhook was given: never posted.
      { matchId: 'EUW1_1', puuid: b, at: now - 60_000, queueId: 420 },
    ]
    const first = await groupPosts.round(now + 10_000)
    assert.equal(first.posted, 2)
    assert.sameMembers(synced, [a, b])
    // Oldest first; the game played together is one message with both.
    assert.deepEqual(
      posts.map((p) => p.body.embeds[0].fields.length),
      [2, 1]
    )
    assert.match(posts[0].body.embeds[0].footer.text, /^Posts · Flex/)

    const again = await groupPosts.round(now + 20_000)
    assert.equal(again.posted, 0)
    assert.lengthOf(posts, 2)

    // Discord asks to wait: the game is posted on a later round.
    stored.unshift({ matchId: 'EUW1_4', puuid: b, at: now + 4000, queueId: 420 })
    discord.push({ ok: false, gone: false, retryAfter: 5000 })
    const busy = await groupPosts.round(now + 30_000)
    assert.equal(busy.posted, 0)
    const later = await groupPosts.round(now + 40_000)
    assert.equal(later.posted, 1)
    assert.lengthOf(posts, 4)

    // The webhook was deleted on Discord: marked broken, nothing more is sent.
    stored.unshift({ matchId: 'EUW1_5', puuid: a, at: now + 5000, queueId: 420 })
    stored.unshift({ matchId: 'EUW1_6', puuid: a, at: now + 6000, queueId: 420 })
    discord.push({ ok: false, gone: true })
    await groupPosts.round(now + 50_000)
    await groupPosts.round(now + 60_000)
    assert.lengthOf(posts, 5)
    const shown = await ember.app.get(`${API}/groups/${made.id}`)
    assert.isTrue(shown.body().webhook.broken)
  })
  test('a group’s feed: its insiders share clips there, and no one else sees them', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const briar = await member(http, 'Briar')
    const cinder = await member(http, 'Cinder')
    riot.set('briarmain#euw', briar.puuid)
    await db
      .from('riot_player')
      .where('puuid', briar.puuid)
      .update({ game_name: 'BriarMain', tag_line: 'EUW' })
    const made = await create(ember, { name: 'Les potes', visibility: 'public' })
    await expectStatus(add(ember, made.id, 'BriarMain#EUW'), 200)
    await expectStatus(ember.app.put(`${API}/groups/${made.id}/webhook`, { url: HOOK }), 200)
    posts = []

    const inside = await bodyOf(briar.app.get(`${API}/groups/${made.id}`))
    const outside = await bodyOf(cinder.app.get(`${API}/groups/${made.id}`))
    assert.isTrue(inside.insider)
    assert.isFalse(outside.insider)

    // Briar shares a clip kept to her friends: Ember is not one of them.
    const clip = await storedClip(briar.person, briar.puuid, { visibility: 'friends' })
    assert.isNull(await clipService.find(clip, ember.person.id))
    const shared = await briar.app.post(`${API}/items`, {
      text: 'regardez ça',
      clipId: clip,
      group: made.id,
    })
    shared.assertStatus(201)
    const item = shared.body()
    assert.equal(item.clip.id, clip)

    // To the group's channel too, just after the answer (which does not wait for Discord).
    for (let i = 0; i < 50 && !posts.length; i++) await new Promise((done) => setTimeout(done, 20))
    assert.lengthOf(posts, 1)
    assert.equal(posts[0].body.embeds[0].title, 'BriarMain#EUW shared a clip')
    assert.include(posts[0].body.embeds[0].description, 'regardez ça')

    // Ember reads it and may watch the clip; Cinder, outside, sees nothing (public or not).
    const feed = await bodyOf(ember.app.get(`${API}/groups/${made.id}/feed`))
    assert.deepEqual(
      feed.items.map((i: any) => i.id),
      [item.id]
    )
    assert.isNotNull(await clipService.find(clip, ember.person.id))
    assert.isNull(await clipService.find(clip, cinder.person.id))
    await expectStatus(cinder.app.get(`${API}/groups/${made.id}/feed`), 404)
    await expectStatus(cinder.app.get(`${API}/items/${item.id}`), 404)
    await expectStatus(cinder.app.post(`${API}/items`, { text: 'coucou', group: made.id }), 404)

    // Nowhere else: not in Briar's posts, not in her friends' feed.
    const own = await bodyOf(briar.app.get(`${API}/people/${briar.person.id}/items`))
    assert.deepEqual(own.items, [])
    const friends = await bodyOf(briar.app.get(`${API}/feed`))
    assert.notInclude(
      friends.items.map((i: any) => i.id),
      item.id
    )

    // Its own thread: what the group says stays off the clip's.
    const said = await ember.app.post(`${API}/comments`, { item: item.id, text: 'propre' })
    said.assertStatus(201)
    const thread = await db.from('invade_clip_comment').where('body', 'propre').first()
    assert.equal(String(thread.item_id), item.id)
    assert.isNull(thread.clip_id)
    await expectStatus(ember.app.post(`${API}/gg`, { item: item.id }), 200)

    // Shared again in the group: one item, its words changed.
    const again = await bodyOf(
      briar.app.post(`${API}/items`, { text: 'encore', clipId: clip, group: made.id })
    )
    assert.equal(again.id, item.id)

    // A private clip is not shared; the owner takes a post down.
    const hidden = await storedClip(briar.person, briar.puuid, {
      visibility: 'private',
      match_id: 'EUW1_7000000102',
    })
    await expectStatus(briar.app.post(`${API}/items`, { clipId: hidden, group: made.id }), 404)
    await expectStatus(cinder.app.delete(`${API}/items/${item.id}`), 404)
    await expectStatus(ember.app.delete(`${API}/items/${item.id}`), 204)
    const after = await bodyOf(briar.app.get(`${API}/groups/${made.id}/feed`))
    assert.deepEqual(after.items, [])
  })
  test('a group’s stats: its duos best first and its titles, over a period', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const cinder = await member(http, 'Cinder')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const c = await league('Charlie')
    const made = await create(ember, { name: 'Stats' })
    for (const riotId of ['Alpha#EUW', 'Bravo#EUW', 'Charlie#EUW']) {
      await expectStatus(add(ember, made.id, riotId), 200)
    }
    let asked: { since: number; queues: readonly number[]; offset?: number } | null = null
    communityGames.duosOf = (async (_p: string[], queues: readonly number[], since: number) => {
      asked = { since, queues }
      return {
        duos: [
          { a, b, games: 2, wins: 2, last: 1 },
          { a, b: c, games: 6, wins: 5, last: 2 },
          { a: b, b: c, games: 8, wins: 3, last: 3 },
        ],
        stored: 40,
        oldest: 1_700_000_000_000,
      }
    }) as never
    communityGames.formOf = (async (puuids: string[], _q: unknown, _s: number, offset: number) => {
      asked = { ...asked!, offset }
      return puuids.map((puuid, i) => ({
        puuid,
        games: 10,
        wins: 5,
        kills: 50 + i * 10,
        deaths: 50,
        assists: 50,
        damage: 200_000,
        cs: 1_800,
        vision: 300,
        minutes: 300,
        night: 0,
        oneChampion: 2,
        results: [],
      }))
    }) as never

    const at = Date.now() - 3_600_000
    communityGames.gamesOf = (async () => [
      {
        matchId: 'EUW1_9',
        puuid: a,
        at,
        win: true,
        championId: 103,
        minutes: 31,
        queueId: 420,
        kills: 6,
        assists: 6,
        teamKills: 24,
        foes: [53, 1, 2, 3, 4],
      },
      {
        matchId: 'EUW1_9',
        puuid: c,
        at,
        win: true,
        championId: 64,
        minutes: 31,
        queueId: 420,
        kills: 3,
        assists: 9,
        teamKills: 24,
        foes: [53, 1, 2, 3, 4],
      },
    ]) as never
    communityGames.lpOf = (async () => new Map([[`EUW1_9:${a}`, 21]])) as never

    const stats = await bodyOf(
      ember.app.get(`${API}/groups/${made.id}/stats?period=week&queue=solo&offset=60`)
    )
    assert.equal(stats.members.find((m: any) => m.puuid === a).kp, 0.5)
    assert.equal(
      stats.hours.flat().reduce((x: number, y: number) => x + y, 0),
      1
    )
    assert.deepEqual(stats.lengths[0].games, [0, 0, 0, 1, 0, 0])
    assert.lengthOf(stats.champions, 2)
    assert.isNull(stats.nemesis)
    assert.deepEqual(
      stats.days.find((d: any) => d.puuid === a),
      { puuid: a, day: new Date(at + 3_600_000).toISOString().slice(0, 10), games: 1, lp: 21 }
    )
    assert.deepEqual(
      stats.duos.map((d: any) => [d.players, d.games]),
      [
        [[a, c], 6],
        [[b, c], 8],
        [[a, b], 2],
      ]
    )
    assert.equal(stats.stored, 40)
    assert.deepEqual(asked!.queues, [420])
    assert.equal(asked!.offset, 60)
    assert.closeTo(asked!.since, Date.now() - 7 * 86_400_000, 60_000)
    assert.equal(stats.titles.find((t: any) => t.id === 'butcher').players[0], c)
    assert.deepEqual(stats.titles.find((t: any) => t.id === 'duo').players, [a, c])

    const all = await bodyOf(ember.app.get(`${API}/groups/${made.id}/stats?period=all`))
    assert.isNull(all.since)
    await expectStatus(ember.app.get(`${API}/groups/${made.id}/stats?period=year`), 422)
    await expectStatus(cinder.app.get(`${API}/groups/${made.id}/stats`), 404)
  })

  test('a group’s look: a crest and a colour, chosen and changed by its owner', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const plain = await create(ember, { name: 'Plain' })
    assert.isNull(plain.crest)
    assert.isNull(plain.color)
    const made = await create(ember, { name: 'Looks', crest: 4568, color: 'amber' })
    assert.equal(made.crest, 4568)
    assert.equal(made.color, 'amber')
    const changed = await bodyOf(ember.app.put(`${API}/groups/${made.id}`, { color: 'blue' }))
    assert.equal(changed.crest, 4568)
    assert.equal(changed.color, 'blue')
    const cleared = await bodyOf(ember.app.put(`${API}/groups/${made.id}`, { crest: null }))
    assert.isNull(cleared.crest)
    await expectStatus(ember.app.put(`${API}/groups/${made.id}`, { color: 'pink' }), 422)
    await expectStatus(ember.app.put(`${API}/groups/${made.id}`, { crest: -1 }), 422)
    await expectStatus(ember.app.put(`${API}/groups/${made.id}`, { crest: '12' }), 422)
  })

  test('a group’s board: LP won over a period, last games, and what happened since last evening', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const cinder = await member(http, 'Cinder')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const made = await create(ember, { name: 'Board' })
    for (const riotId of ['Alpha#EUW', 'Bravo#EUW']) {
      await expectStatus(add(ember, made.id, riotId), 200)
    }
    const hour = 3_600_000
    const now = Date.now()
    const snapshot = (puuid: string, tier: string, division: string, lp: number, at: number) =>
      db.table('riot_rank').insert({
        puuid,
        queue_type: 'RANKED_SOLO_5x5',
        tier,
        division,
        league_points: lp,
        wins: 30,
        losses: 20,
        fetched_at: new Date(at),
      })
    // Alpha climbs past Bravo into Gold since last evening; Bravo slips.
    await snapshot(a, 'SILVER', 'I', 60, now - 10 * 24 * hour)
    await snapshot(a, 'GOLD', 'IV', 30, now - 5 * 60_000)
    await snapshot(b, 'SILVER', 'I', 90, now - 10 * 24 * hour)
    await snapshot(b, 'SILVER', 'I', 70, now - 5 * 60_000)
    let asked: { since: number; last: number } | null = null
    communityGames.boardOf = (async (_p: string[], since: number, _s: number, last: number) => {
      asked = { since, last }
      return {
        forms: new Map([
          [
            a,
            {
              games: 3,
              wins: 3,
              kills: 20,
              deaths: 5,
              assists: 15,
              championId: 103,
              role: 'MIDDLE',
            },
          ],
        ]),
        last: new Map([
          [
            a,
            [0, 1, 2].map((i) => ({
              at: now - (i + 1) * hour,
              win: true,
              championId: 103,
              role: 'MIDDLE',
            })),
          ],
        ]),
      }
    }) as never

    const board = await bodyOf(
      ember.app.get(`${API}/groups/${made.id}/board?period=week&offset=60`)
    )
    assert.equal(board.period, 'week')
    assert.closeTo(board.since, now - 7 * 24 * hour, 60_000)
    assert.equal(asked!.last, 10)
    const alpha = board.members.find((m: any) => m.puuid === a)
    const bravo = board.members.find((m: any) => m.puuid === b)
    assert.equal(alpha.gain, 70)
    assert.equal(alpha.games, 3)
    assert.deepEqual(alpha.last, [true, true, true])
    assert.equal(alpha.championId, 103)
    assert.equal(bravo.gain, -20)
    assert.equal(bravo.games, 0)
    assert.includeMembers(
      board.events.map((e: any) => e.kind),
      ['promoted', 'streak', 'passed']
    )

    await expectStatus(ember.app.get(`${API}/groups/${made.id}/board?period=year`), 422)
    await expectStatus(ember.app.get(`${API}/groups/${made.id}/board?offset=2000`), 422)
    await expectStatus(cinder.app.get(`${API}/groups/${made.id}/board`), 404)
  })

  test('the week’s recap goes to the channel by hand, and by itself once on Monday', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const cinder = await member(http, 'Cinder')
    const a = await league('Alpha')
    const b = await league('Bravo')
    const made = await create(ember, { name: 'Recap' })
    for (const riotId of ['Alpha#EUW', 'Bravo#EUW']) {
      await expectStatus(add(ember, made.id, riotId), 200)
    }
    const recap = `${API}/groups/${made.id}/webhook/recap`
    const HOOK = `https://discord.com/api/webhooks/123456789012345678/${'r'.repeat(68)}`
    await expectStatus(ember.app.post(recap, {}), 404)
    await expectStatus(
      ember.app.put(`${API}/groups/${made.id}/webhook`, { url: HOOK, locale: 'fr' }),
      200
    )

    const day = 86_400_000
    const now = Date.now()
    await db.table('riot_rank').multiInsert([
      {
        puuid: a,
        queue_type: 'RANKED_SOLO_5x5',
        tier: 'SILVER',
        division: 'I',
        league_points: 70,
        wins: 10,
        losses: 10,
        fetched_at: new Date(now - 9 * day),
      },
      {
        puuid: a,
        queue_type: 'RANKED_SOLO_5x5',
        tier: 'GOLD',
        division: 'IV',
        league_points: 20,
        wins: 14,
        losses: 10,
        fetched_at: new Date(now - day),
      },
    ])
    communityGames.duosOf = (async () => ({
      duos: [{ a, b, games: 4, wins: 3, last: now }],
      stored: 12,
      oldest: now - 6 * day,
    })) as never
    communityGames.formOf = (async (puuids: string[]) =>
      puuids.map((puuid) => ({
        puuid,
        games: puuid === a ? 8 : 4,
        wins: puuid === a ? 6 : 1,
        kills: 0,
        deaths: 0,
        assists: 0,
        damage: 0,
        cs: 0,
        vision: 0,
        minutes: 100,
        night: 0,
        oneChampion: 0,
        results: puuid === a ? [true, true] : [false, false, false, true],
      }))) as never
    communityGames.championsOf = (async () => [{ championId: 103, games: 5, wins: 3 }]) as never

    await expectStatus(cinder.app.post(recap, {}), 404)
    posts = []
    const sent = await ember.app.post(recap, {})
    sent.assertStatus(200)
    const embed = posts.at(-1)!.body.embeds[0]
    assert.equal(embed.title, 'La semaine de Recap')
    assert.equal(embed.description, '12 parties classées jouées')
    const fields = Object.fromEntries(embed.fields.map((f: any) => [f.name, f.value]))
    assert.include(fields['🏆 Meilleur joueur'], 'Alpha')
    assert.include(fields['📈 Plus grosse montée'], '+50 LP')
    assert.include(fields['🥶 Pire série de défaites'], 'Bravo')
    assert.include(fields['⭐ Champion le plus joué'], 'Ahri')
    assert.include(fields['🤝 Meilleur duo'], 'Alpha')
    const marked = await db.from('invade_group').where('id', made.id).first()
    assert.isNotNull(marked.webhook_recap_at)

    // The Monday round: the webhook is older than this Monday and no recap went since, once.
    const due = recapDue(now)
    await db
      .from('invade_group')
      .where('id', made.id)
      .update({ webhook_since: new Date(due - 7 * day), webhook_recap_at: new Date(due - day) })
    posts = []
    const first = await groupPosts.round(due + 60_000)
    assert.equal(first.recaps, 1)
    assert.isTrue(posts.some((p) => p.body.embeds?.[0]?.title === 'La semaine de Recap'))
    const again = await groupPosts.round(due + 120_000)
    assert.equal(again.recaps, 0)
    const early = await groupPosts.round(due - 60_000)
    assert.equal(early.recaps, 0)
    await db.from('riot_rank').whereIn('puuid', [a, b]).delete()
  })

  test('the owner chooses what the channel gets; the day’s recap goes at its hour', async ({
    client: http,
    assert,
  }) => {
    const ember = await member(http, 'Ember')
    const cinder = await member(http, 'Cinder')
    const a = await league('Alpha')
    const made = await create(ember, { name: 'Cave' })
    await expectStatus(add(ember, made.id, 'Alpha#EUW'), 200)
    const hook = `${API}/groups/${made.id}/webhook`
    await expectStatus(ember.app.put(`${hook}/posts`, { games: false }), 404)
    const set = await ember.app.put(hook, { url: HOOK, locale: 'fr', timeZone: 'Europe/Paris' })
    set.assertStatus(200)
    assert.deepInclude(set.body().webhook, {
      games: true,
      dayHour: 23,
      weekDay: 1,
      timeZone: 'Europe/Paris',
    })

    await expectStatus(ember.app.put(`${hook}/posts`, { dayHour: 25 }), 422)
    await expectStatus(ember.app.put(`${hook}/posts`, { games: 'yes' }), 422)
    await expectStatus(ember.app.put(`${hook}/posts`, { timeZone: 'Mars/Olympus' }), 422)
    await expectStatus(cinder.app.put(`${hook}/posts`, { games: false }), 404)
    const chosen = await ember.app.put(`${hook}/posts`, {
      games: false,
      dayHour: 10,
      weekDay: null,
      timeZone: 'America/New_York',
    })
    chosen.assertStatus(200)
    assert.deepInclude(chosen.body().webhook, {
      games: false,
      dayHour: 10,
      weekDay: null,
      timeZone: 'America/New_York',
    })

    // Games off: none posted.
    const now = Date.now()
    stored = [{ matchId: 'EUW1_9', puuid: a, at: now + 1000, queueId: 420 }]
    posts = []
    const off = await groupPosts.round(now + 10_000)
    assert.equal(off.posted, 0)

    // The day's recap, at 10:00 in New York, once.
    const due = lastDue(now, 'America/New_York', 10)
    const played = (matchId: string) => ({
      matchId,
      puuid: a,
      at: due - 3_600_000,
      win: true,
      championId: 103,
      minutes: 30,
      queueId: 420,
      kills: 5,
      assists: 5,
      teamKills: 20,
      foes: [],
    })
    communityGames.gamesOf = (async () => [played('EUW1_7'), played('EUW1_8')]) as never
    await db
      .from('invade_group')
      .where('id', made.id)
      .update({ webhook_since: new Date(due - 86_400_000), webhook_day_at: null })
    posts = []
    const daily = await groupPosts.round(due + 60_000)
    assert.equal(daily.recaps, 1)
    assert.equal(posts.at(-1)?.body.embeds[0].title, "Le joueur du jour, c'est Alpha")
    const twice = await groupPosts.round(due + 120_000)
    assert.equal(twice.recaps, 0)

    // A day without games posts nothing.
    communityGames.gamesOf = (async () => []) as never
    await db.from('invade_group').where('id', made.id).update({ webhook_day_at: null })
    posts = []
    const quiet = await groupPosts.round(due + 60_000)
    assert.equal(quiet.recaps, 0)
    assert.isFalse(posts.some((p) => p.body.embeds?.[0]?.title?.includes('jour')))

    // The owner's preview: the last game, the day and the week, as Discord gets them.
    communityGames.gamesOf = (async () => [played('EUW1_7')]) as never
    communityGames.duosOf = (async () => ({ duos: [], stored: 0, oldest: null })) as never
    communityGames.formOf = (async () => []) as never
    communityGames.championsOf = (async () => []) as never
    const preview = await ember.app.get(`${hook}/preview?locale=en`)
    preview.assertStatus(200)
    assert.equal(preview.body().game.embeds[0].footer.text.split(' · ')[0], 'Cave')
    assert.property(preview.body().day.embeds[0], 'title')
    assert.equal(preview.body().week.embeds[0].title, 'La semaine de Cave')
    await expectStatus(cinder.app.get(`${hook}/preview`), 404)
  })
})
