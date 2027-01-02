import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import communityGames from '#services/community/games'
import communityGroups from '#services/community/groups'
import { communityViews } from '#controllers/communities_controller'
import { accountOrigin } from '#services/accounts/session_service'
import { AccountSeed, pageProps, site, type Person } from '#tests/fixtures/accounts'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { TeamDecisions, moderationSchema } from '#tests/fixtures/moderation'
import type { MatchSummary } from '@invadelol/ui/logic'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const GUILD = '912345678901234567'
const CHANNEL = '923456789012345678'

const summary = (matchId: string) =>
  ({
    matchId,
    duration: 1800,
    queueId: 420,
    championId: 103,
    win: true,
    remake: false,
    kills: 8,
    deaths: 2,
    assists: 9,
  }) as unknown as MatchSummary

/**
 * A community's two pages on the site (docs/desktop-sync.md §15.13): who gets them, that a private
 * one answers exactly as one that does not exist, that nothing of the accounts, the Discord channel
 * or the owner is in the page, and each state of its challenge. ClickHouse is stood in; asking Riot
 * anything fails the test.
 */
test.group('Community pages', (group) => {
  group.tap((t) => t.tags(['@community']))
  const games = { ...communityGames }
  const stand = {
    views: communityViews.prefix,
    refreshRanks: communityGroups.refreshRanks,
    sync: communityGroups.sync,
    find: communityGroups.find,
  }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let team: TeamDecisions
  /** Solo/Duo games the challenges read: (match, puuid, when). */
  let starts: { puuid: string; matchId: string; at: number; championId: number }[]
  let riot: number

  group.setup(moderationSchema)
  group.each.setup(async () => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    team = new TeamDecisions()
    starts = []
    riot = 0
    communityViews.prefix = `community:view:test:${randomUUID()}:`
    const asked = async () => {
      riot++
      throw new Error('a page never asks Riot')
    }
    Object.assign(communityGroups, { refreshRanks: asked, sync: asked, find: asked })
    Object.assign(communityGames, {
      rankedOf: async (puuids: string[]) =>
        puuids.length
          ? [{ matchId: 'EUW1_7', puuid: puuids[0], at: Date.now() - HOUR, queueId: 420 }]
          : [],
      summaries: async (refs: { matchId: string; puuid: string }[]) =>
        new Map(refs.map((r) => [`${r.matchId}:${r.puuid}`, summary(r.matchId)] as const)),
      lpOf: async () => new Map(),
      duosOf: async () => ({ duos: [], stored: 0, oldest: null }),
      formOf: async (puuids: string[]) =>
        puuids.map((puuid, i) => ({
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
        })),
      gamesOf: async () => [],
      championsOf: async () => [],
      boardOf: async () => ({ forms: new Map(), last: new Map() }),
      startsOf: async (puuids: string[]) => starts.filter((s) => puuids.includes(s.puuid)),
    })
  })
  group.each.teardown(async () => {
    communityViews.prefix = stand.views
    Object.assign(communityGroups, {
      refreshRanks: stand.refreshRanks,
      sync: stand.sync,
      find: stand.find,
    })
    // The stubs sit on the instance: without them its class's own methods answer again.
    for (const key of Object.keys(communityGames)) delete (communityGames as never)[key]
    Object.assign(communityGames, games)
    await team.cleanup()
    await accounts.cleanup()
    await seed.cleanup()
  })

  const rank = (puuid: string, lp: number, at: number, division = 'III') =>
    db.table('riot_rank').insert({
      puuid,
      queue_type: 'RANKED_SOLO_5x5',
      tier: 'DIAMOND',
      division,
      league_points: lp,
      wins: 10,
      losses: 10,
      fetched_at: new Date(at),
    })

  /** A community of four fictional players, the first one its owner's. */
  async function community(visibility: 'public' | 'private') {
    const owner = await accounts.person('Harbour')
    const mark = Math.random().toString(36).slice(2, 7)
    const name = `Lantern ${mark}`
    const [row] = await db
      .table('invade_group')
      .insert({
        owner_id: owner.id,
        name,
        visibility,
        webhook_encrypted: 'sealed-webhook-address',
        discord_guild_id: GUILD,
        discord_guild_name: 'Lantern Server',
        discord_channel_id: CHANNEL,
        discord_channel_name: 'secret-channel',
      })
      .returning('id')
    const players = []
    for (const i of [0, 1, 2, 3]) {
      const player = await seed.player('EUW1', { game_name: `Wick${i}${mark}`, tag_line: 'LAMP' })
      await db.table('invade_group_member').insert({ group_id: row.id, puuid: player.puuid })
      await rank(player.puuid, 80 - i * 20, Date.now() - 20 * DAY)
      players.push(player)
    }
    await accounts.owned(owner, players[0].puuid)
    return { id: String(row.id), name, owner, players, path: `/community/${row.id}` }
  }
  type Made = Awaited<ReturnType<typeof community>>

  /** A challenge from `from` to `to`, in days from now. */
  async function challenge(made: Made, from: number, to: number, teams = false) {
    const [row] = await db
      .table('invade_group_challenge')
      .insert({
        group_id: made.id,
        starts_at: new Date(Date.now() + from * DAY),
        ends_at: new Date(Date.now() + to * DAY),
        time_zone: 'Europe/Paris',
        teams,
        team_a: teams ? 'Krugs' : null,
        team_b: teams ? 'Gromps' : null,
      })
      .returning('id')
    await db.table('invade_group_challenge_player').multiInsert(
      made.players.map((p, i) => ({
        challenge_id: row.id,
        puuid: p.puuid,
        team: teams ? (i % 2 ? 'b' : 'a') : null,
      }))
    )
    return String(row.id)
  }

  const component = (html: string) =>
    JSON.parse(
      /data-page="([^"]*)"/
        .exec(html)![1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
    ).component
  const props = (response: ApiResponse) => pageProps(response.text())

  /** What an answer says, the address it was asked at put aside. */
  const said = (response: ApiResponse, id: string) => ({
    status: response.status(),
    cache: response.header('cache-control'),
    robots: response.header('x-robots-tag'),
    component: component(response.text()),
    props: props(response),
    // A nonce and the like change on each answer; the words and the tags do not.
    head: /<head>[\s\S]*<\/head>/
      .exec(response.text())![0]
      .replaceAll(id, 'ID')
      .replaceAll(/nonce="[^"]*"/g, ''),
  })

  async function views(http: ApiClient, path: string, people: (Person | null)[]) {
    const out: number[] = []
    for (const person of people) {
      const response = await (person ? site(http, person).get(path) : http.get(path))
      out.push(response.status())
    }
    return out
  }

  test('a public one opens to anyone, with no secret in the page', async ({ client, assert }) => {
    const made = await community('public')
    await challenge(made, -3, 4, true)
    for (const path of [made.path, `${made.path}/challenge`, `${made.path}?period=season`]) {
      const response = await client.get(path)
      response.assertStatus(200)
      const html = response.text()
      assert.include(html, made.name)
      assert.include(html, 'noindex')
      assert.include(response.header('cache-control')!, 'private')
      assert.include(html, `content="${accountOrigin()}/og${path.split('?')[0]}.jpg`)
      for (const secret of [
        ...made.players.map((p) => p.puuid),
        GUILD,
        CHANNEL,
        'secret-channel',
        'sealed-webhook-address',
        made.owner.id,
        made.owner.handle,
        made.owner.name,
      ])
        assert.notInclude(html, secret)
      assert.notMatch(html, /puuid|webhook|guild/i)
    }
    const page = props(await client.get(made.path))
    assert.equal(page.community.server, 'Lantern Server')
    assert.equal(page.community.players, 4)
    assert.isFalse(page.community.mine)
    assert.deepEqual(
      page.players.map((p: { rank: { lp: number }; you: boolean }) => [p.rank.lp, p.you]),
      [
        [80, false],
        [60, false],
        [40, false],
        [20, false],
      ]
    )
    assert.deepEqual(
      page.board.rows.map((r: { gap: number | null }) => r.gap),
      [null, 20, 20, 20]
    )
    assert.equal(page.games[0].matchId, 'EUW1_7')
    assert.equal(riot, 0)
  })

  test('a private one answers like one that does not exist', async ({ client, assert }) => {
    const made = await community('private')
    await challenge(made, -3, 4)
    const stranger = await accounts.person('Passer')
    const nobody = randomUUID()
    for (const page of ['', '/challenge']) {
      for (const person of [null, stranger]) {
        const get = (id: string) => {
          const path = `/community/${id}${page}`
          return person ? site(client, person).get(path) : client.get(path)
        }
        const hidden = await get(made.id)
        const unknown = await get(nobody)
        hidden.assertStatus(404)
        assert.deepEqual(said(hidden, made.id), said(unknown, nobody))
        assert.equal(component(hidden.text()), 'communities/missing')
        assert.deepEqual(said(hidden, made.id), said(await get('not-an-id'), 'not-an-id'))
        for (const told of [made.name, 'Lantern', 'LAMP', made.owner.name])
          assert.notInclude(hidden.text(), told)
      }
    }
    // Its previews too, for anyone: they are drawn for the public ones only.
    for (const path of [`${made.path}.jpg`, `${made.path}/challenge.jpg`]) {
      const card = await client.get(`/og${path}`)
      card.assertStatus(404)
      assert.equal(card.header('cache-control'), 'no-store')
    }
  })

  test('a private one opens to its owner and its members', async ({ client, assert }) => {
    const made = await community('private')
    const member = await accounts.person('Member')
    await accounts.owned(member, made.players[2].puuid)
    assert.deepEqual(await views(client, made.path, [made.owner, member, null]), [200, 200, 404])
    assert.deepEqual(
      await views(client, `${made.path}/challenge`, [made.owner, member, null]),
      [200, 200, 404]
    )

    const response = await site(client, member).get(made.path)
    const page = props(response)
    assert.isTrue(page.community.private)
    assert.isFalse(page.community.mine)
    assert.deepEqual(
      page.players.map((p: { you: boolean }) => p.you),
      [false, false, true, false]
    )
    // No preview of a private one, even for who may see it: the link gets pasted elsewhere.
    assert.notInclude(response.text(), '/og/community/')
    assert.isTrue(props(await site(client, made.owner).get(made.path)).community.mine)

    // Out of the community, or the account unlinked: out of the page at once.
    await db.from('invade_owned_account').where('user_id', member.id).update({
      removed_at: new Date(),
    })
    assert.deepEqual(await views(client, made.path, [member]), [404])
  }).timeout(20_000)

  test('blocks, suspensions and a change of visibility count at once', async ({
    client,
    assert,
  }) => {
    const made = await community('public')
    const blocked = await accounts.person('Blocked')
    assert.deepEqual(await views(client, made.path, [blocked, null]), [200, 200])
    await db.table('invade_block').insert({ user_id: made.owner.id, blocked_id: blocked.id })
    assert.deepEqual(await views(client, made.path, [blocked, null]), [404, 200])

    await db.from('invade_group').where('id', made.id).update({ visibility: 'private' })
    assert.deepEqual(await views(client, made.path, [null, made.owner]), [404, 200])
    await db.from('invade_group').where('id', made.id).update({ visibility: 'public' })

    await team.ban(made.owner.id)
    assert.deepEqual(await views(client, made.path, [null]), [404])
  })

  test('each state of the challenge', async ({ client, assert }) => {
    const made = await community('public')
    const read = async () => props(await client.get(`${made.path}/challenge`))
    const wipe = () => db.from('invade_group_challenge').where('group_id', made.id).delete()
    const fresh = async () => {
      // The page keeps a challenge a minute, for the members it has: one more stands for that
      // minute passed.
      const player = await seed.player()
      await db.table('invade_group_member').insert({ group_id: made.id, puuid: player.puuid })
    }

    const none = await read()
    assert.isNull(none.challenge)
    assert.isTrue(none.read)
    assert.isNull(none.community.challenge)

    await challenge(made, 2, 9, true)
    await fresh()
    const upcoming = await read()
    assert.equal(upcoming.challenge.status, 'upcoming')
    assert.equal(upcoming.challenge.players.length, 4)
    assert.deepEqual(
      upcoming.challenge.players.map((p: { to: { lp: number } }) => p.to.lp),
      [80, 60, 40, 20],
      'the highest ranks first'
    )

    await wipe()
    await challenge(made, -3, 4, true)
    const [a, b] = made.players.map((p) => p.puuid)
    starts = [
      { puuid: a, matchId: 'EUW1_8', at: Date.now() - 2 * DAY, championId: 103 },
      { puuid: b, matchId: 'EUW1_9', at: Date.now() - 2 * DAY, championId: 64 },
    ]
    await rank(a, 99, Date.now() - 2 * DAY + HOUR)
    await rank(b, 90, Date.now() - 2 * DAY + HOUR)
    await fresh()
    const live = await read()
    assert.equal(live.challenge.status, 'live')
    assert.equal(live.challenge.teams.a.name, 'Krugs')
    assert.deepEqual([live.challenge.teams.a.gain, live.challenge.teams.b.gain], [19, 30])
    assert.deepEqual(
      live.challenge.players.slice(0, 2).map((p: any) => [p.gain, p.champion, p.played]),
      [
        [30, 64, 1],
        [19, 103, 1],
      ]
    )
    assert.equal(live.challenge.dates.length, live.challenge.ends.length + 1)
    assert.notProperty(live.challenge, 'id')

    await wipe()
    const id = await challenge(made, -6, -1)
    await fresh()
    const done = await read()
    assert.equal(done.challenge.status, 'done')
    assert.isFalse(done.challenge.finished)
    assert.isNull(done.challenge.teams)
    await db
      .from('invade_group_challenge')
      .where('id', id)
      .update({ finished_at: new Date(), cancelled: true })
    await fresh()
    const off = await read()
    assert.isNull(off.challenge, 'one called off is not shown')
  }).timeout(20_000)

  test('the previews of a public one', async ({ client, assert }) => {
    const made = await community('public')
    for (const path of [`/og${made.path}.jpg`, `/og${made.path}/challenge.jpg`]) {
      const card = await client.get(path)
      card.assertStatus(200)
      assert.equal(card.header('content-type'), 'image/jpeg')
    }
    for (const path of ['/og/community/nope.jpg', `/og/community/${randomUUID()}.jpg`]) {
      const card = await client.get(path)
      card.assertStatus(404)
    }
  }).timeout(20_000)

  test('a game store that is down leaves the ranks', async ({ client, assert }) => {
    const made = await community('public')
    const down = async () => {
      throw new Error('down')
    }
    Object.assign(communityGames, { rankedOf: down, boardOf: down, gamesOf: down, formOf: down })
    const response = await client.get(made.path)
    response.assertStatus(200)
    const page = props(response)
    assert.isFalse(page.board.read)
    assert.isNull(page.games)
    assert.equal(page.players.length, 4)
    assert.equal(page.players[0].rank.lp, 80)
  })

  test('one address opening too many pages waits', async ({ client, assert }) => {
    const made = await community('public')
    await Promise.all(
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].flatMap((ip) =>
        Array.from({ length: 120 }, () => communityViews.hit('page', ip, 120, 60))
      )
    )
    const response = await client.get(made.path)
    response.assertStatus(429)
    assert.exists(response.header('retry-after'))
    assert.notInclude(response.text(), made.name)
  })
})
