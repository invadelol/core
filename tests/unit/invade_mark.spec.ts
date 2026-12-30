import { test } from '@japa/runner'
import { InvadeMark, KEEP_SECONDS, type MarkStore } from '#services/desktop/invade_mark'
import { LobbyGamesService, pickPlayers } from '#services/lobby_games_service'

/** Redis stood in for: the keys held, and what was asked of it. */
function memory() {
  const held = new Map<string, number>()
  const store: MarkStore = {
    set: async (key, seconds) => void held.set(key, seconds),
    del: async (key) => void held.delete(key),
    has: async (keys) => keys.map((key) => held.has(key)),
  }
  return { held, store }
}

test.group('Invade mark', () => {
  test('a device shows its accounts only once it said so, and hides them at once', async ({
    assert,
  }) => {
    const { held, store } = memory()
    const linked = async (): Promise<[string, string][]> => [
      ['p1', 'd1'],
      ['p2', 'd2'],
    ]
    const mark = new InvadeMark(store, linked)
    // Nobody said anything: an older app, or a device never pinged.
    assert.deepEqual([...(await mark.users(['p1', 'p2', 'p3']))], [])
    // A ping without the word changes nothing.
    await mark.said('d1', undefined)
    assert.equal(held.size, 0)
    await mark.said('d1', true)
    assert.deepEqual([...held.values()], [KEEP_SECONDS])
    assert.deepEqual([...(await mark.users(['p1', 'p2', 'p3']))], ['p1'])
    // The setting turned off: gone with the next ping.
    await mark.said('d1', false)
    assert.deepEqual([...(await mark.users(['p1', 'p2', 'p3']))], [])
  })

  test('an account on two devices is hidden as soon as one of them does not say it', async ({
    assert,
  }) => {
    const { store } = memory()
    const mark = new InvadeMark(store, async () => [
      ['p1', 'd1'],
      ['p1', 'd2'],
      ['p2', 'd3'],
    ])
    await mark.said('d1', true)
    await mark.said('d3', true)
    assert.deepEqual([...(await mark.users(['p1', 'p2']))], ['p2'])
    await mark.said('d2', true)
    assert.deepEqual([...(await mark.users(['p1', 'p2']))].sort(), ['p1', 'p2'])
  })

  test('an error never fails the lobby: nobody is marked', async ({ assert }) => {
    const broken: MarkStore = {
      set: async () => {
        throw new Error('down')
      },
      del: async () => {
        throw new Error('down')
      },
      has: async () => {
        throw new Error('down')
      },
    }
    const mark = new InvadeMark(broken, async () => [['p1', 'd1']])
    await mark.said('d1', true)
    assert.deepEqual([...(await mark.users(['p1']))], [])
  })

  test('the lobby answer says who uses Invade, under any of the player PUUIDs', async ({
    assert,
  }) => {
    const service = new LobbyGamesService(() => 1_000_000)
    service.storedPlayers = async () =>
      pickPlayers(
        [
          {
            puuid: 'p1',
            platform: 'EUW1',
            game_name: 'Northwind',
            tag_line: 'EUW',
            last_refresh_at: null,
          },
          {
            puuid: 'p2',
            platform: 'EUW1',
            game_name: 'Cinder',
            tag_line: '0001',
            last_refresh_at: null,
          },
        ],
        'EUW1'
      )
    service.aliases = async () => new Map()
    service.storedGames = async () => new Map()
    const asked: string[][] = []
    service.invadeUsers = async (puuids) => {
      asked.push([...puuids].sort())
      return new Set(['p2'])
    }
    const answer = await service.games(
      [
        { gameName: 'Northwind', tagLine: 'EUW' },
        { gameName: 'Cinder', tagLine: '0001' },
        { gameName: 'Nobody', tagLine: 'X' },
      ],
      'EUW1',
      5
    )
    assert.deepEqual(
      answer.map((p) => [p.gameName, p.invade]),
      [
        ['Northwind', false],
        ['Cinder', true],
        ['Nobody', false],
      ]
    )
    assert.deepEqual(asked, [['p1', 'p2']])
  })
})
