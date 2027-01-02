import { test } from '@japa/runner'
import type { MatchSummary } from '@invadelol/ui/logic'
import {
  botGameMessage,
  botMessage,
  ggId,
  ggLabel,
  ggOf,
  helloMessage,
  testMessage,
  withGgCount,
  type PostPlayer,
} from '#services/community/discord_webhooks'
import {
  BOT_PERMISSIONS,
  deliveryOf,
  GroupDiscord,
  INSTALL_STATE,
  textChannels,
} from '#services/community/group_discord'
import { GroupPosts } from '#services/community/group_posts'
import { DiscordError } from '#services/discord/discord_api'

const GROUP = '0b6f6c1e-7d2a-4a59-9a43-5d1c7e2f9a10'

function played(over: Partial<MatchSummary> = {}): MatchSummary {
  return {
    gameId: 1,
    matchId: 'EUW1_1',
    creation: Date.UTC(2026, 11, 4, 20, 0),
    duration: 1872,
    queueId: 420,
    mapId: 11,
    championId: 103,
    win: true,
    remake: false,
    kills: 7,
    deaths: 2,
    assists: 9,
    cs: 220,
    csMin: 7.05,
    gold: 12_000,
    damage: 23_450,
    vision: 31,
    level: 16,
    items: [],
    spells: [],
    keystone: 0,
    primaryStyle: 0,
    subStyle: 0,
    lane: 'MIDDLE' as never,
    placement: 0,
    score: null,
    ...over,
  }
}

const player = (name: string) =>
  ({ puuid: name, name, tag: 'EUW', game: played(), lp: 18 }) as PostPlayer

test.group('Group Discord bot', () => {
  test('a GG button names its group and game, and nothing else is taken for one', ({ assert }) => {
    const id = ggId(GROUP, 'EUW1_7998180573')
    assert.isAtMost(id.length, 100)
    assert.deepEqual(ggOf(id), { groupId: GROUP, matchId: 'EUW1_7998180573' })
    for (const bad of [
      null,
      42,
      '',
      'grp:gg:',
      `grp:gg:${GROUP}`,
      `grp:gg:not-a-group:EUW1_1`,
      `grp:gg:${GROUP}:EUW1_1:more`,
      `grp:gg:${GROUP}:euw1_1`,
      `beta:apply:${GROUP}:EUW1_1`,
    ]) {
      assert.isNull(ggOf(bad), String(bad))
    }
    assert.equal(ggLabel(0), 'GG')
    assert.equal(ggLabel(3), 'GG 3')
  })

  test('the bot posts a game with its share card, a GG button and a link to it', ({ assert }) => {
    const message = botGameMessage(
      GROUP,
      { matchId: 'EUW1_1', queueId: 420, players: [player('Croquette')] },
      { 103: 'Ahri' },
      'fr',
      'La Cave'
    ) as Record<string, any>
    assert.notProperty(message, 'username')
    const [embed] = message.embeds
    assert.match(embed.image.url, /\/og\/match\/EUW1_1\/Croquette-EUW\.jpg$/)
    const [row] = message.components
    assert.equal(row.type, 1)
    const [gg, link] = row.components
    assert.deepInclude(gg, { type: 2, style: 3, label: 'GG', custom_id: ggId(GROUP, 'EUW1_1') })
    assert.deepInclude(link, { type: 2, style: 5, label: 'Voir la partie', url: embed.url })
  })

  test('a webhook message loses its name for the bot; buttons only when given', ({ assert }) => {
    const plain = botMessage(testMessage('La Cave', 'en'))
    assert.notProperty(plain, 'username')
    assert.notProperty(plain, 'components')
    assert.property(plain, 'embeds')
    const withRow = botMessage({ username: 'Invade', content: 'hi' }, [{ type: 1, components: [] }])
    assert.deepEqual(withRow, { content: 'hi', components: [{ type: 1, components: [] }] })
  })

  test('the hello names the group and how many it follows', ({ assert }) => {
    assert.equal(
      helloMessage('La Cave', 12, 'fr').content,
      'Salut La Cave. Je poste ici les parties des 12 membres.'
    )
    assert.equal(
      helloMessage('La Cave', 1, 'en').content,
      'Hi La Cave. I follow the one member, and post here.'
    )
    assert.deepEqual(helloMessage('x', 2, 'en').allowed_mentions, { parse: [] })
  })

  test('a GG changes the count of its own button only', ({ assert }) => {
    const id = ggId(GROUP, 'EUW1_1')
    const rows = [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: 'GG', custom_id: id },
          { type: 2, style: 5, label: 'Voir la partie', url: 'https://invade.lol/x' },
        ],
      },
    ]
    const next = withGgCount(rows, id, 2)
    assert.equal(next[0].components[0].label, 'GG 2')
    assert.deepEqual(next[0].components[1], rows[0].components[1])
    assert.deepEqual(withGgCount(null, id, 1), [])
  })

  test('the channels the bot can post in, in the server order', ({ assert }) => {
    const list = textChannels([
      { id: '100000000000000001', name: 'voice', type: 2, position: 0 },
      { id: '100000000000000002', name: 'Games', type: 4, position: 1 },
      {
        id: '100000000000000003',
        name: 'soloq',
        type: 0,
        position: 1,
        parent_id: '100000000000000002',
      },
      { id: '100000000000000004', name: 'général', type: 0, position: 0 },
      {
        id: '100000000000000005',
        name: 'clash',
        type: 0,
        position: 0,
        parent_id: '100000000000000002',
      },
      { id: '100000000000000006', name: 'news', type: 5, position: 2 },
      { id: 'nope', name: 'bad', type: 0, position: 3 },
    ])
    assert.deepEqual(
      list.map((c) => c.name),
      ['général', 'news', 'clash', 'soloq']
    )
  })

  test('the bot asks only what it needs, and a refusal stops a channel', ({ assert }) => {
    // View, send, embed links, attach files, read history.
    assert.equal(BOT_PERMISSIONS, 117_760)
    assert.deepEqual(deliveryOf(new DiscordError('x', 403, 50_013)), { ok: false, gone: true })
    assert.deepEqual(deliveryOf(new DiscordError('x', 404, 10_003)), { ok: false, gone: true })
    assert.deepEqual(deliveryOf(new DiscordError('x', 500, null)), {
      ok: false,
      gone: false,
      retryAfter: 60_000,
    })
    assert.deepEqual(deliveryOf(new Error('offline')), {
      ok: false,
      gone: false,
      retryAfter: 60_000,
    })
  })

  test('a channel of the bot comes first, then a webhook', async ({ assert }) => {
    const posts = new GroupPosts()
    assert.deepEqual(posts.channelOf({ discord_channel_id: '100000000000000003' }), {
      bot: '100000000000000003',
    })
    assert.isNull(posts.channelOf({ discord_channel_id: null, webhook_encrypted: null }))
    assert.isNull(posts.channelOf(null))

    const sent: [string, unknown][] = []
    posts.bot = async (channel, body) => {
      sent.push([channel, body])
      return { ok: true }
    }
    posts.deliver = async () => {
      throw new Error('not the webhook')
    }
    await posts.send({ bot: '100000000000000003' }, testMessage('La Cave', 'en'))
    assert.lengthOf(sent, 1)
    assert.notProperty(sent[0][1] as object, 'username')
  })

  test('a forged or old install state is refused before anything', async ({ assert }) => {
    const discord = new GroupDiscord()
    discord.exchange = async () => {
      throw new Error('not called')
    }
    assert.deepEqual(await discord.installed(`${INSTALL_STATE}forged`, 'code'), {
      ok: false,
      error: 'expired',
    })
  })
})
