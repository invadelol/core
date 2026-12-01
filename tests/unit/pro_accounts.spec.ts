import { test } from '@japa/runner'
import {
  ProService,
  gamesLimit,
  gamesWindow,
  movedIdentities,
  otherPros,
  type GameLine,
  type PlayedUnder,
  type StoredAccount,
  type StoredLink,
} from '#services/pro_service'
import playerIdentity, { identityKey, type RiotIdentity } from '#services/player_identity'
import { spanWords } from '../../inertia/lib/pro_pages.js'

/*
 * Fictional players only: the repository is public. How a pro's games are found when pro data
 * lags behind their accounts (a rename, a move to another server), what the page shows when the
 * month holds no game, and who else played their games.
 */

const DAY = 86_400_000
const T0 = Date.UTC(2026, 10, 3)
const id = (gameName: string, tagLine: string, platform = 'EUW1'): RiotIdentity => ({
  platform,
  gameName,
  tagLine,
})
const played = (who: RiotIdentity, lastMs: number): PlayedUnder => ({ ...who, lastMs })

test.group('Pro accounts after a rename or a move', () => {
  const lark = { id: 'acc-lark', ...id('Ember Lark', 'EUW') }

  test('follows a resolved account to the Riot ID it took after it was resolved', ({ assert }) => {
    const moved = movedIdentities(
      [lark],
      [{ accountId: lark.id, puuid: 'k1', resolvedAt: T0 }],
      new Map([
        [
          'k1',
          [
            played(id('Ember Lark', 'EUW'), T0 - DAY),
            played(id('Quiet Fern', 'EUW'), T0 + 5 * DAY),
          ],
        ],
      ])
    )
    assert.deepEqual(moved.get(lark.id), [id('Quiet Fern', 'EUW')])
  })

  test('follows a move to another server under the same Riot ID', ({ assert }) => {
    const north = { id: 'acc-north', ...id('Northwind', 'NA1', 'NA1') }
    const moved = movedIdentities(
      [north],
      [{ accountId: north.id, puuid: 'k4', resolvedAt: T0 }],
      new Map([['k4', [played(id('Northwind', 'NA1', 'EUW1'), T0 + DAY)]]])
    )
    assert.deepEqual(moved.get(north.id), [id('Northwind', 'NA1', 'EUW1')])
  })

  test('leaves a former name alone: games under it predate the resolution', ({ assert }) => {
    const moved = movedIdentities(
      [lark],
      [{ accountId: lark.id, puuid: 'k5', resolvedAt: T0 }],
      new Map([['k5', [played(id('Old Lark', 'EUW'), T0 - 20 * DAY)]]])
    )
    assert.equal(moved.size, 0)
  })

  test('leaves a former name alone: the account played under its own Riot ID since', ({
    assert,
  }) => {
    const moved = movedIdentities(
      [lark],
      [{ accountId: lark.id, puuid: 'k6', resolvedAt: 0 }],
      new Map([
        ['k6', [played(id('Old Lark', 'EUW'), T0 - 9 * DAY), played(id('Ember Lark', 'EUW'), T0)]],
      ])
    )
    assert.equal(moved.size, 0)
  })

  test('a key that resolved its own Riot ID later says the rename was undone', ({ assert }) => {
    const moved = movedIdentities(
      [lark],
      [
        { accountId: lark.id, puuid: 'k11', resolvedAt: T0 - 10 * DAY },
        { accountId: lark.id, puuid: 'k12', resolvedAt: T0 },
      ],
      new Map([['k11', [played(id('Quiet Fern', 'EUW'), T0 - 2 * DAY)]]])
    )
    assert.equal(moved.size, 0)
  })

  test('needs a known moment: no resolution time and no game under its own Riot ID', ({
    assert,
  }) => {
    const moved = movedIdentities(
      [lark],
      [{ accountId: lark.id, puuid: 'k7', resolvedAt: 0 }],
      new Map([['k7', [played(id('Quiet Fern', 'EUW'), T0)]]])
    )
    assert.equal(moved.size, 0)
  })

  test('a change of case is the same Riot ID, and two keys of one account give it once', ({
    assert,
  }) => {
    const moved = movedIdentities(
      [lark],
      [
        { accountId: lark.id, puuid: 'k8', resolvedAt: T0 },
        { accountId: lark.id, puuid: 'k9', resolvedAt: T0 },
        { accountId: lark.id, puuid: 'k10', resolvedAt: T0 },
      ],
      new Map([
        ['k8', [played(id('EMBER LARK', 'euw'), T0 + DAY)]],
        ['k9', [played(id('Quiet Fern', 'EUW'), T0 + DAY)]],
        ['k10', [played(id('quiet fern', 'euw'), T0 + 2 * DAY)]],
      ])
    )
    assert.lengthOf(moved.get(lark.id)!, 1)
    assert.equal(identityKey(moved.get(lark.id)![0]), identityKey(id('Quiet Fern', 'EUW')))
  })
})

test.group('A pro page finds every PUUID of their accounts', (group) => {
  const aliases = playerIdentity.aliases
  group.each.teardown(() => {
    playerIdentity.aliases = aliases
  })

  test('adds the other keys of a renamed or moved account, never by a name match alone', async ({
    assert,
  }) => {
    const account = (accountId: string, who: RiotIdentity): StoredAccount => ({
      id: accountId,
      player_id: 'pro-1',
      platform: who.platform,
      game_name: who.gameName,
      tag_line: who.tagLine,
    })
    const renamed = account('acc-a', id('Ember Lark', 'EUW'))
    const moved = account('acc-b', id('Northwind', 'NA1', 'NA1'))
    const old = account('acc-c', id('Slate', 'EUW'))
    const named = account('acc-d', id('Pale Reed', 'EUW'))
    const link = (a: StoredAccount, puuid: string, resolved: boolean): StoredLink => ({
      ...a,
      puuid,
      resolved,
      resolved_ms: resolved ? String(T0) : '0',
    })
    const service = new ProService()
    service.storedLinks = async () => ({
      accounts: [renamed, moved, old, named],
      found: [
        link(renamed, 'key-a', true),
        link(moved, 'key-b', true),
        link(old, 'key-c', true),
        // Tied by its name only: a former holder of the name could be anyone.
        link(named, 'name-d', false),
      ],
    })
    ;(service as any).playedUnder = async () =>
      new Map<string, PlayedUnder[]>([
        ['key-a', [played(id('Quiet Fern', 'EUW'), T0 + 3 * DAY)]],
        ['key-b', [played(id('Northwind', 'NA1', 'EUW1'), T0 + DAY)]],
        ['key-c', [played(id('Old Slate', 'EUW'), T0 - 30 * DAY)]],
        ['name-d', [played(id('Someone Else', 'EUW'), T0 + DAY)]],
      ])
    const asked: { ids: string[]; anchors: Record<string, readonly string[]> }[] = []
    const claimers: Record<string, string[]> = {
      [identityKey(id('Ember Lark', 'EUW'))]: ['alias-a-old'],
      [identityKey(id('Quiet Fern', 'EUW'))]: ['alias-a-new'],
      [identityKey(id('Northwind', 'NA1', 'EUW1'))]: ['alias-b-euw'],
      [identityKey(id('Old Slate', 'EUW'))]: ['stranger-c'],
      [identityKey(id('Someone Else', 'EUW'))]: ['stranger-d'],
    }
    playerIdentity.aliases = (async (ids: RiotIdentity[], anchors = new Map()) => {
      asked.push({ ids: ids.map(identityKey), anchors: Object.fromEntries(anchors) })
      return new Map(ids.map((i) => [identityKey(i), claimers[identityKey(i)] ?? []]))
    }) as typeof playerIdentity.aliases

    const found = await service.puuids(['pro-1'])
    const of = (accountId: string) =>
      found
        .filter((f) => f.id === accountId)
        .map((f) => f.puuid)
        .sort()
    assert.deepEqual(of('acc-a'), ['alias-a-new', 'alias-a-old', 'key-a'])
    assert.deepEqual(of('acc-b'), ['alias-b-euw', 'key-b'])
    assert.deepEqual(of('acc-c'), ['key-c'])
    assert.deepEqual(of('acc-d'), ['name-d'])
    // The Riot IDs they carry now are checked against the account's own PUUIDs (strangers).
    const followed = asked[1]
    assert.sameMembers(followed.ids, [
      identityKey(id('Quiet Fern', 'EUW')),
      identityKey(id('Northwind', 'NA1', 'EUW1')),
    ])
    assert.deepEqual(followed.anchors[identityKey(id('Quiet Fern', 'EUW'))], ['key-a'])
    // A page's reads share one answer.
    assert.strictEqual(await service.puuids(['pro-1']), found)
  })
})

test.group('A pro page without a game in the month', () => {
  test('shows their last four months, and says so', async ({ assert }) => {
    const asked: number[] = []
    const read = async (days: number) => (asked.push(days), days > 30 ? ['older game'] : [])
    assert.deepEqual(await gamesWindow(read, true), { games: ['older game'], windowDays: 120 })
    assert.deepEqual(asked, [30, 120])
  })

  test('a month with games reads once; a team never reaches back', async ({ assert }) => {
    const asked: number[] = []
    const read = async (days: number) => (asked.push(days), days === 30 ? [] : ['older'])
    assert.deepEqual(await gamesWindow(async () => ['new'], true), {
      games: ['new'],
      windowDays: 30,
    })
    assert.deepEqual(await gamesWindow(read, false), { games: [], windowDays: 30 })
    assert.deepEqual(asked, [30])
  })

  test('nothing in four months either: the month, empty', async ({ assert }) => {
    assert.deepEqual(await gamesWindow(async () => [], true), { games: [], windowDays: 30 })
  })

  test('names the span in words', ({ assert }) => {
    assert.equal(spanWords(30), '30 days')
    assert.equal(spanWords(120), '4 months')
    assert.equal(spanWords(undefined), '30 days')
  })
})

test.group('A team page adds up every game of the month', () => {
  test('reads 400 games a player, at most 4,000', ({ assert }) => {
    assert.equal(gamesLimit(1), 400)
    assert.equal(gamesLimit(6), 2400)
    assert.equal(gamesLimit(40), 4000)
    assert.equal(gamesLimit(0), 400)
  })
})

test.group('The other pros of a pro’s game', () => {
  const line = (
    puuid: string,
    team: number,
    champion: number,
    player: string | null
  ): GameLine => ({
    puuid,
    team,
    champion,
    player,
  })

  test('sides follow the PUUID the game was read by, even when it is no linked pro', ({
    assert,
  }) => {
    const lines = [
      line('self-alias', 100, 51, null),
      line('mate', 100, 64, 'pro-mate'),
      line('rival', 200, 238, 'pro-rival'),
      line('nobody', 200, 1, null),
    ]
    const pros = otherPros({ puuid: 'self-alias', champion: 51 }, lines, new Set(['pro-self']))
    assert.deepEqual(
      pros.map((p) => [p.player, p.ally]),
      [
        ['pro-mate', true],
        ['pro-rival', false],
      ]
    )
  })

  test('a pro behind two pro rows is not listed in their own game', ({ assert }) => {
    const lines = [
      line('self', 100, 51, 'pro-self-duplicate'),
      line('rival', 200, 238, 'pro-rival'),
    ]
    const pros = otherPros({ puuid: 'self', champion: 51 }, lines, new Set(['pro-self']))
    assert.deepEqual(
      pros.map((p) => p.player),
      ['pro-rival']
    )
  })

  test('without the PUUID, their champion among their own lines', ({ assert }) => {
    const lines = [line('self', 100, 51, 'pro-self'), line('rival', 200, 238, 'pro-rival')]
    const pros = otherPros({ champion: 51 }, lines, new Set(['pro-self']))
    assert.deepEqual(
      pros.map((p) => [p.player, p.ally]),
      [['pro-rival', false]]
    )
  })
})
