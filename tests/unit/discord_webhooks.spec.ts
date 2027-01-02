import { test } from '@japa/runner'
import type { MatchSummary } from '@invadelol/ui/logic'
import {
  COLORS,
  gameMessage,
  postLocale,
  webhookOf,
  type PostPlayer,
} from '#services/community/discord_webhooks'
import { GroupPosts, gamesOf } from '#services/community/group_posts'

const TOKEN = 'a'.repeat(68)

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

const player = (name: string, over: Partial<MatchSummary> = {}, lp: number | null = null) =>
  ({ puuid: name, name, tag: 'EUW', game: played(over), lp }) as PostPlayer

test.group('Discord webhooks', () => {
  test('past a round’s limit, every account gets its turn', ({ assert }) => {
    const posts = new GroupPosts()
    const players = [1, 2, 3, 4, 5]
    assert.deepEqual(posts.turnOf(players, 9), players)
    const rounds = [posts.turnOf(players, 2), posts.turnOf(players, 2), posts.turnOf(players, 2)]
    assert.deepEqual(rounds, [
      [1, 2],
      [3, 4],
      [5, 1],
    ])
  })

  test('only a Discord webhook address is taken, written one way', ({ assert }) => {
    const id = '123456789012345678'
    const one = `https://discord.com/api/webhooks/${id}/${TOKEN}`
    assert.equal(webhookOf(one), one)
    assert.equal(webhookOf(` https://discordapp.com/api/webhooks/${id}/${TOKEN}/ `), one)
    assert.equal(webhookOf(`https://canary.discord.com/api/v10/webhooks/${id}/${TOKEN}`), one)
    for (const bad of [
      null,
      42,
      '',
      `http://discord.com/api/webhooks/${id}/${TOKEN}`,
      `https://discord.com.evil.io/api/webhooks/${id}/${TOKEN}`,
      `https://evil.io/discord.com/api/webhooks/${id}/${TOKEN}`,
      `https://discord.com/api/webhooks/abc/${TOKEN}`,
      `https://discord.com/api/webhooks/${id}/short`,
      `https://discord.com/api/webhooks/${id}/${TOKEN}?thread_id=1`,
    ]) {
      assert.isNull(webhookOf(bad), String(bad))
    }
  })

  test('a game is one embed: its result, each member’s line, its link', ({ assert }) => {
    const message = gameMessage(
      { matchId: 'EUW1_1', queueId: 420, players: [player('Moonfox', {}, 21)] },
      { 103: 'Ahri' },
      'fr',
      'Les potes'
    )
    const [embed] = message.embeds
    assert.equal(embed.title, 'Moonfox a gagné en Solo/Duo')
    assert.equal(embed.color, COLORS.win)
    assert.match(embed.url, /\/Moonfox-EUW\/match\/EUW1_1$/)
    assert.match(embed.thumbnail.url, /\/cdn\/champion\/103\.png$/)
    assert.equal(embed.fields[0].name, 'Moonfox#EUW · Ahri Milieu')
    assert.include(embed.fields[0].value, '**7/2/9**')
    assert.include(embed.fields[0].value, 'KDA 8,00')
    assert.include(embed.fields[0].value, '7,1 CS/min')
    assert.include(embed.fields[0].value, '23,5k dégâts')
    assert.include(embed.fields[0].value, '**+21 LP**')
    assert.equal(embed.footer.text, 'Les potes · Solo/Duo · 31:12')
    assert.deepEqual(message.allowed_mentions, { parse: [] })
  })

  test('members together: the winners named, each one’s own result', ({ assert }) => {
    const both = gameMessage(
      {
        matchId: 'EUW1_2',
        queueId: 440,
        players: [player('Moonfox', { win: false }), player('Kite', { championId: 64 })],
      },
      { 103: 'Ahri', 64: 'Lee Sin' },
      'en',
      'Crew'
    )
    assert.equal(both.embeds[0].title, 'Kite won in Flex')
    assert.equal(both.embeds[0].color, COLORS.win)
    assert.match(both.embeds[0].fields[0].name, /❌$/)
    assert.match(both.embeds[0].fields[1].name, /Lee Sin Mid ✅$/)
    assert.include(both.embeds[0].footer.text, 'Together')
    assert.notInclude(both.embeds[0].fields[0].value, 'LP')

    const lost = gameMessage(
      {
        matchId: 'EUW1_3',
        queueId: 420,
        players: [player('A', { win: false }), player('B', { win: false })],
      },
      {},
      'fr',
      'x'
    )
    assert.equal(lost.embeds[0].title, 'A et B ont perdu en Solo/Duo')
    assert.equal(lost.embeds[0].color, COLORS.loss)
    assert.match(lost.embeds[0].fields[0].name, /#103/)

    const remake = gameMessage(
      { matchId: 'EUW1_4', queueId: 420, players: [player('A', { remake: true, win: false })] },
      {},
      'en',
      'x'
    )
    assert.equal(remake.embeds[0].title, 'Remake for A in Solo/Duo')
    assert.equal(remake.embeds[0].color, COLORS.remake)
  })

  test('posts are in French for a French app, else English', ({ assert }) => {
    assert.equal(postLocale('fr'), 'fr')
    assert.equal(postLocale('fr-CA'), 'fr')
    assert.equal(postLocale('de'), 'en')
    assert.equal(postLocale(undefined), 'en')
  })

  test('rows of (game, member) become each game once with its members', ({ assert }) => {
    const games = gamesOf([
      { matchId: 'M2', puuid: 'a', at: 20, queueId: 420 },
      { matchId: 'M2', puuid: 'b', at: 20, queueId: 420 },
      { matchId: 'M1', puuid: 'a', at: 10, queueId: 440 },
    ])
    assert.deepEqual(games, [
      { matchId: 'M2', at: 20, queueId: 420, puuids: ['a', 'b'] },
      { matchId: 'M1', at: 10, queueId: 440, puuids: ['a'] },
    ])
  })
})
