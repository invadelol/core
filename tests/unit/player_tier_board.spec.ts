import { test } from '@japa/runner'
import {
  addRow,
  boardOf,
  locate,
  moveRow,
  newBoard,
  place,
  removeRow,
  renameRow,
  searchKey,
  startOf,
  startWith,
  step,
  takeOut,
} from '../../inertia/lib/tier_board.js'
import { TierSaver, type SaveStore } from '../../inertia/lib/tier_saver.js'
import type { PlayerTierList, TierContent } from '../../inertia/lib/player_tiers.js'
import { cleanLine } from '#services/player_tiers/content'

const content = (...rows: number[][]): TierContent => ({
  name: 'Mids',
  role: null,
  rows: rows.map((champions, i) => ({ name: `Row ${i + 1}`, champions })),
})
const rows = (board: ReturnType<typeof boardOf>) => board.rows.map((r) => r.champions)

test.group('Player tier lists: the board', () => {
  test('a champion is on the board once, where it was put last', ({ assert }) => {
    let board = boardOf(content([1, 2, 3], [4], []))
    const [a, b, c] = board.rows.map((r) => r.key)
    board = place(board, 9, a)
    assert.deepEqual(rows(board), [[1, 2, 3, 9], [4], []])
    board = place(board, 9, a, 0)
    assert.deepEqual(rows(board), [[9, 1, 2, 3], [4], []])
    // The index counts the row's other champions, as a drop between two of them does.
    board = place(board, 9, a, 2)
    assert.deepEqual(rows(board), [[1, 2, 9, 3], [4], []])
    board = place(board, 2, b, 0)
    assert.deepEqual(rows(board), [[1, 9, 3], [2, 4], []])
    board = place(board, 3, c, 99)
    assert.deepEqual(rows(board), [[1, 9], [2, 4], [3]])
    assert.strictEqual(place(board, 3, c), board)
    assert.strictEqual(place(board, 3, -1), board)
    assert.deepEqual(rows(takeOut(board, 2)), [[1, 9], [4], [3]])
    assert.isNull(locate(takeOut(board, 2), 2))
  })

  test('the arrows move it along its row and between rows, and stop at the edges', ({ assert }) => {
    const board = boardOf(content([1, 2], [3], []))
    assert.deepEqual(rows(step(board, 1, 'right')), [[2, 1], [3], []])
    assert.strictEqual(step(board, 1, 'left'), board)
    assert.strictEqual(step(board, 1, 'up'), board)
    assert.deepEqual(rows(step(board, 1, 'down')), [[2], [3, 1], []])
    assert.strictEqual(step(board, 7, 'down'), board)
  })

  test('rows are named, added, moved and removed', ({ assert }) => {
    let board = boardOf(content([1], [2]))
    const [a, b] = board.rows.map((r) => r.key)
    assert.strictEqual(renameRow(board, a, '   '), board)
    assert.equal(renameRow(board, a, '  Only   these ').rows[0].name, 'Only these')
    const [grown, key] = addRow(board, a, 'New row')
    assert.deepEqual(
      grown.rows.map((r) => r.key),
      [a, key, b]
    )
    assert.deepEqual(rows(moveRow(board, a, 1)), [[2], [1]])
    assert.strictEqual(moveRow(board, a, -1), board)
    board = removeRow(board, a)
    assert.deepEqual(rows(board), [[2]])
    assert.strictEqual(removeRow(board, b), board)
    for (let i = 0; i < 20; i++) board = addRow(board, null, 'More')[0]
    assert.lengthOf(board.rows, 10)
  })

  test('the starting rows only change on an empty board', ({ assert }) => {
    const board = newBoard()
    assert.equal(startOf(board), 'ready')
    assert.equal(startOf(startWith(board, 'letters')), 'letters')
    const used = place(board, 1, board.rows[0].key)
    assert.strictEqual(startWith(used, 'letters'), used)
    assert.isNull(startOf(renameRow(board, board.rows[0].key, 'Mine')))
    assert.equal(searchKey('Kai’Sa'), searchKey("kai'sa"))
  })

  test('names lose what cannot be seen or turns the text around', ({ assert }) => {
    assert.equal(cleanLine('  My\tlist \u202E', 40), 'My list')
    assert.equal(cleanLine('Pêche 🍑', 7), 'Pêche 🍑')
    assert.isNull(cleanLine('\u200D\u200B', 40))
    assert.isNull(cleanLine('\u0000', 40))
    assert.isNull(cleanLine(12, 40))
    assert.isNull(cleanLine('abcdef', 5))
  })
})

/** An account in memory with the server's rules, and a switch for the network. */
function account() {
  let list: PlayerTierList | null = null
  let key = ''
  const calls: string[] = []
  const at = { fail: null as number | null, lose: false }
  const stored = (c: TierContent, revision: number): PlayerTierList => ({
    ...structuredClone(c),
    id: 'aaaaaaaaaa',
    visibility: 'private',
    pinned: false,
    revision,
    createdAt: '',
    updatedAt: '',
    url: '',
  })
  const same = (a: TierContent, b: TierContent) =>
    JSON.stringify([a.name, a.role, a.rows]) === JSON.stringify([b.name, b.role, b.rows])
  const gate = async (name: string) => {
    calls.push(name)
    await Promise.resolve()
    if (at.fail !== null) throw at.fail
  }
  return {
    at,
    calls,
    get list() {
      return list
    },
    elsewhere(c: TierContent) {
      list = stored(c, (list?.revision ?? 0) + 1)
    },
    transport: {
      async create(k: string, c: TierContent) {
        await gate('create')
        if (!list || key !== k) list = stored(c, 1)
        key = k
        if (at.lose) throw 0
        return structuredClone(list)
      },
      async save(_id: string, revision: number, c: TierContent) {
        await gate('save')
        if (!same(c, list!)) {
          if (revision !== list!.revision) throw 409
          list = stored(c, revision + 1)
        }
        if (at.lose) throw 0
        return structuredClone(list!)
      },
      async read() {
        await gate('read')
        return structuredClone(list!)
      },
      failure: (error: unknown) => ({ status: error as number, message: `no ${error}` }),
    },
  }
}

function device() {
  const kept = new Map<string, string>()
  const store: SaveStore = {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  }
  return { kept, store }
}

test.group('Player tier lists: saving', () => {
  let n = 0
  const open = (
    server: ReturnType<typeof account>,
    store: SaveStore,
    list: PlayerTierList | null = null
  ) =>
    new TierSaver({
      userId: 'me',
      list,
      transport: server.transport,
      store,
      newKey: () => `key-${++n}`,
      changed: () => {},
    })

  test('a new list is made once, then saved over itself', async ({ assert }) => {
    const server = account()
    const { kept, store } = device()
    const saver = open(server, store)
    saver.change(content([1]))
    assert.equal(kept.size, 1)
    assert.isTrue(saver.pending)
    assert.isTrue(await saver.flush())
    saver.change(content([1, 2]))
    await saver.flush()
    assert.deepEqual(server.calls, ['create', 'save'])
    assert.deepEqual(server.list!.rows[0].champions, [1, 2])
    assert.equal(saver.state, 'idle')
    assert.equal(kept.size, 0)
  })

  test('what changes during a save goes in the next one', async ({ assert }) => {
    const server = account()
    const saver = open(server, device().store)
    saver.change(content([1]))
    const done = saver.flush()
    saver.change(content([1, 2]))
    saver.change(content([1, 2, 3]))
    assert.isTrue(await done)
    assert.deepEqual(server.calls, ['create', 'save'])
    assert.deepEqual(server.list!.rows[0].champions, [1, 2, 3])
  })

  test('no network: kept on the device, found again and sent after a restart', async ({
    assert,
  }) => {
    const server = account()
    const { kept, store } = device()
    server.at.fail = 0
    const first = open(server, store)
    first.change(content([1, 2]))
    assert.isFalse(await first.flush())
    assert.equal(first.state, 'waiting')
    first.end()
    assert.equal(kept.size, 1)

    server.at.fail = null
    const second = open(server, store)
    assert.deepEqual(second.restore()?.rows[0].champions, [1, 2])
    assert.isTrue(await second.flush())
    assert.deepEqual(server.list!.rows[0].champions, [1, 2])
    assert.equal(kept.size, 0)
  })

  test('an answer lost on the way makes no second list and no conflict', async ({ assert }) => {
    const server = account()
    const saver = open(server, device().store)
    server.at.lose = true
    saver.change(content([1]))
    await saver.flush()
    assert.equal(saver.state, 'waiting')
    server.at.lose = false
    assert.isTrue(await saver.flush())
    server.at.lose = true
    saver.change(content([1, 2]))
    await saver.flush()
    server.at.lose = false
    assert.isTrue(await saver.flush())
    assert.equal(saver.state, 'idle')
    assert.equal(server.list!.revision, 2)
  })

  test('changed somewhere else: nothing is lost, the person chooses', async ({ assert }) => {
    const server = account()
    const { kept, store } = device()
    const saver = open(server, store)
    saver.change(content([1]))
    await saver.flush()

    server.elsewhere(content([7]))
    saver.change(content([1, 2]))
    assert.isFalse(await saver.flush())
    assert.equal(saver.state, 'conflict')
    assert.deepEqual(saver.theirs!.rows[0].champions, [7])
    // Still editing: kept here, nothing sent over the other version.
    saver.change(content([1, 2, 3]))
    assert.equal(kept.size, 1)
    assert.deepEqual(server.list!.rows[0].champions, [7])
    saver.keepMine()
    assert.isTrue(await saver.flush())
    assert.deepEqual(server.list!.rows[0].champions, [1, 2, 3])

    server.elsewhere(content([8]))
    saver.change(content([5]))
    await saver.flush()
    assert.deepEqual(saver.takeTheirs()!.rows[0].champions, [8])
    assert.equal(saver.state, 'idle')
    assert.equal(kept.size, 0)
    saver.change(content([8, 9]))
    assert.isTrue(await saver.flush())
  })

  test('a copy older than the account’s list asks before it replaces it', async ({ assert }) => {
    const server = account()
    const { store } = device()
    const saver = open(server, store)
    saver.change(content([1]))
    await saver.flush()
    server.at.fail = 0
    saver.change(content([1, 2]))
    await saver.flush()
    saver.end()
    server.at.fail = null
    server.elsewhere(content([7]))
    const again = open(server, store, structuredClone(server.list!))
    assert.deepEqual(again.restore()?.rows[0].champions, [1, 2])
    assert.equal(again.state, 'conflict')
    again.end()
  })

  test('coming back to the window takes a newer version, unless something waits here', async ({
    assert,
  }) => {
    const server = account()
    const saver = open(server, device().store)
    saver.change(content([1]))
    await saver.flush()
    assert.isNull(await saver.refresh())
    server.elsewhere(content([7]))
    assert.deepEqual((await saver.refresh())?.rows[0].champions, [7])
    saver.change(content([7, 8]))
    assert.isNull(await saver.refresh())
    assert.isTrue(await saver.flush())
    assert.deepEqual(server.list!.rows[0].champions, [7, 8])
  })

  test('refused is said, and the next change is sent', async ({ assert }) => {
    const server = account()
    const saver = open(server, device().store)
    server.at.fail = 422
    saver.change(content([1]))
    assert.isFalse(await saver.flush())
    assert.equal(saver.state, 'refused')
    assert.equal(saver.message, 'no 422')
    server.at.fail = null
    saver.change(content([1, 2]))
    assert.isTrue(await saver.flush())
  })
})
