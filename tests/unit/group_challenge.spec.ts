import { test } from '@japa/runner'
import {
  dateOf,
  dayEnds,
  draftOf,
  midnightIn,
  offsetIn,
  standingsOf,
  statusOf,
  teamScores,
  type ChallengeView,
} from '#services/community/group_challenge'
import {
  botChallengeMessage,
  challengeMessage,
  offMessage,
  podiumMessage,
  rankText,
  watchId,
  watchOf,
  watchReply,
} from '#services/community/challenge_messages'
import { fitLines, withPage } from '#services/community/discord_webhooks'
import type { RankSnapshot } from '#services/community/group_recap'

const PARIS = 'Europe/Paris'
const HOUR = 3_600_000
const DAY = 24 * HOUR
const CHALLENGE = '5e0c7a52-0f3b-4f0e-9d0c-2b8d1c6a7e11'
/** Monday 7 December 2026, 15:00 in Paris. */
const NOW = Date.UTC(2026, 11, 7, 14)
const MEMBERS = ['a', 'b', 'c', 'd']

const snap = (puuid: string, at: number, tier: string, division: string | null, lp: number) =>
  ({ puuid, at, tier, division, lp }) as RankSnapshot

const body = (over: Record<string, unknown> = {}) => ({
  start: '2026-12-07',
  end: '2026-12-13',
  timeZone: PARIS,
  maxGames: 50,
  teams: true,
  teamA: 'The Krugs',
  teamB: 'The Gromps',
  players: [
    { puuid: 'a', team: 'a' },
    { puuid: 'b', team: 'b' },
  ],
  ...over,
})

test.group('Group challenge: days', () => {
  test('midnight is the zone’s, summer or winter', ({ assert }) => {
    assert.equal(midnightIn(2026, 11, 7, PARIS), Date.UTC(2026, 11, 6, 23))
    assert.equal(midnightIn(2026, 6, 14, PARIS), Date.UTC(2026, 6, 13, 22))
    assert.equal(midnightIn(2026, 11, 7, 'UTC'), Date.UTC(2026, 11, 7))
    // Overflowing days roll over to the next month.
    assert.equal(midnightIn(2026, 11, 32, PARIS), Date.UTC(2026, 11, 31, 23))
    assert.equal(offsetIn(NOW, PARIS), 60)
  })

  test('a date is a real one, written YYYY-MM-DD', ({ assert }) => {
    assert.deepEqual(dateOf('2026-12-07'), { y: 2026, m: 11, d: 7 })
    for (const bad of ['2026-02-30', '2026-13-01', '7/12/2026', '', null, 20261207]) {
      assert.isNull(dateOf(bad), String(bad))
    }
  })

  test('each midnight after the start, up to the one past the end', ({ assert }) => {
    const start = Date.UTC(2026, 11, 7, 14)
    const end = Date.UTC(2026, 11, 9, 23) - 1
    assert.deepEqual(dayEnds(start, end, PARIS), [
      Date.UTC(2026, 11, 7, 23),
      Date.UTC(2026, 11, 8, 23),
      Date.UTC(2026, 11, 9, 23),
    ])
  })
})

test.group('Group challenge: a new one', () => {
  test('starts now when its first day is today, ends at the last day’s midnight', ({ assert }) => {
    const draft = draftOf(body(), MEMBERS, NOW)
    assert.equal(draft.startsAt, NOW)
    assert.equal(draft.endsAt, Date.UTC(2026, 11, 13, 23) - 1)
    assert.equal(draft.maxGames, 50)
    assert.deepEqual([draft.teamA, draft.teamB], ['The Krugs', 'The Gromps'])
    const later = draftOf(body({ start: '2026-12-09' }), MEMBERS, NOW)
    assert.equal(later.startsAt, Date.UTC(2026, 11, 8, 23))
    const free = draftOf(
      body({ teams: false, maxGames: null, players: [{ puuid: 'a' }, { puuid: 'c' }] }),
      MEMBERS,
      NOW
    )
    assert.isNull(free.maxGames)
    assert.isFalse(free.teams)
    assert.deepEqual(
      free.players.map((p) => p.team),
      [null, null]
    )
  })

  test('refuses what is not right', ({ assert }) => {
    const bad: Record<string, unknown>[] = [
      { timeZone: 'Mars/Olympus' },
      { start: '2026-12-06' },
      { start: '2026-12-10', end: '2026-12-09' },
      { start: '2027-02-01', end: '2027-02-02' },
      { end: '2027-02-08' },
      { maxGames: 0 },
      { maxGames: 501 },
      { maxGames: 2.5 },
      { teams: 'yes' },
      { teamA: '   ' },
      { teamB: 'A name far longer than any team' },
      { players: [{ puuid: 'a', team: 'a' }] },
      {
        players: [
          { puuid: 'a', team: 'a' },
          { puuid: 'z', team: 'b' },
        ],
      },
      {
        players: [
          { puuid: 'a', team: 'a' },
          { puuid: 'a', team: 'b' },
        ],
      },
      {
        players: [
          { puuid: 'a', team: 'a' },
          { puuid: 'b', team: 'a' },
        ],
      },
      {
        players: [
          { puuid: 'a', team: 'a' },
          { puuid: 'b', team: 'c' },
        ],
      },
      { teams: false },
      { players: 'a,b' },
    ]
    for (const over of bad) {
      let thrown = false
      try {
        draftOf(body(over), MEMBERS, NOW)
      } catch {
        thrown = true
      }
      assert.isTrue(thrown, JSON.stringify(over))
    }
  })

  test('is to come, going on, then over', ({ assert }) => {
    const c = { startsAt: 100, endsAt: 200 }
    assert.equal(statusOf(c, 99), 'upcoming')
    assert.equal(statusOf(c, 100), 'live')
    assert.equal(statusOf(c, 200), 'live')
    assert.equal(statusOf(c, 201), 'done')
  })
})

test.group('Group challenge: standings', () => {
  const start = Date.UTC(2026, 11, 7, 12)
  const end = Date.UTC(2026, 11, 13, 23) - 1
  const ends = dayEnds(start, end, PARIS)

  test('the last game, over after the end, counts; one started after the end does not', ({
    assert,
  }) => {
    const minute = 60_000
    const rank = (lp: number, at: number): RankSnapshot => ({
      puuid: 'a',
      tier: 'GOLD',
      division: 'IV',
      lp,
      at,
    })
    const game = (matchId: string, at: number) => ({ puuid: 'a', matchId, at, championId: 1 })
    const over = (games: ReturnType<typeof game>[], snapshots: RankSnapshot[]) =>
      standingsOf({
        players: [{ puuid: 'a', team: null }],
        startsAt: start,
        endsAt: end,
        maxGames: null,
        now: end + 30 * minute,
        evening: end - 5 * 60 * minute,
        snapshots,
        games,
        ends,
      })[0]
    const before = rank(10, start - minute)
    const last = game('EUW1_1', end - 10 * minute)
    const counted = over([last], [before, rank(32, end + 28 * minute)])
    assert.equal(counted.gain, 22)
    assert.equal(counted.played, 1)
    assert.equal(counted.days.at(-1), 22)
    const late = over(
      [last, game('EUW1_2', end + 20 * minute)],
      [before, rank(32, end + 18 * minute), rank(12, end + 29 * minute)]
    )
    assert.equal(late.gain, 22)
    assert.equal(late.played, 1)
  })

  test('LP won from the start, today’s part, each day, the games and the champion', ({
    assert,
  }) => {
    const now = Date.UTC(2026, 11, 9, 20)
    const evening = Date.UTC(2026, 11, 8, 17)
    const out = standingsOf({
      players: [
        { puuid: 'a', team: 'a' },
        { puuid: 'b', team: 'b' },
        { puuid: 'c', team: 'b' },
      ],
      startsAt: start,
      endsAt: end,
      maxGames: null,
      now,
      evening,
      snapshots: [
        snap('a', start - 2 * DAY, 'GOLD', 'IV', 10),
        snap('a', start + HOUR, 'GOLD', 'IV', 40),
        snap('a', Date.UTC(2026, 11, 8, 12), 'GOLD', 'III', 20),
        snap('a', Date.UTC(2026, 11, 9, 18), 'GOLD', 'II', 0),
        snap('b', start - DAY, 'SILVER', 'I', 80),
        snap('b', Date.UTC(2026, 11, 9, 19), 'SILVER', 'I', 60),
      ],
      games: [
        { puuid: 'a', at: start + 30 * 60_000, championId: 103 },
        { puuid: 'a', at: start + 3 * HOUR, championId: 103 },
        { puuid: 'a', at: Date.UTC(2026, 11, 9, 17), championId: 22 },
        { puuid: 'b', at: Date.UTC(2026, 11, 9, 18), championId: 81 },
        // Before the start: not counted.
        { puuid: 'b', at: start - HOUR, championId: 81 },
      ],
      ends,
    })
    assert.deepEqual(
      out.map((s) => s.puuid),
      ['a', 'b', 'c']
    )
    const [a, b, c] = out
    // Gold IV 10 (before the first game) to Gold II 0: 190.
    assert.equal(a.gain, 190)
    // Since last evening: Gold III 20 to Gold II 0.
    assert.equal(a.today, 80)
    assert.equal(a.played, 3)
    assert.isFalse(a.done)
    assert.equal(a.championId, 103)
    assert.deepEqual(a.from, { tier: 'GOLD', division: 'IV', lp: 10 })
    assert.deepEqual(a.to, { tier: 'GOLD', division: 'II', lp: 0 })
    // By midnight on the 7th, the 8th (Paris): two days passed.
    assert.deepEqual(a.days, [30, 110])
    assert.equal(b.gain, -20)
    assert.equal(b.today, -20)
    assert.equal(b.played, 1)
    assert.isNull(c.gain)
    assert.isNull(c.today)
    assert.isNull(c.to)
    assert.deepEqual(c.days, [null, null])
    const teams = teamScores(out, { a: 'Krugs', b: 'Gromps' })
    assert.deepEqual(teams, {
      a: { name: 'Krugs', gain: 190, today: 80 },
      b: { name: 'Gromps', gain: -20, today: -20 },
    })
  })

  test('only the games that count: LP read up to the next one', ({ assert }) => {
    const out = standingsOf({
      players: [{ puuid: 'a', team: null }],
      startsAt: start,
      endsAt: end,
      maxGames: 2,
      now: Date.UTC(2026, 11, 10),
      evening: Date.UTC(2026, 11, 9, 17),
      snapshots: [
        snap('a', start - DAY, 'GOLD', 'IV', 0),
        snap('a', start + 2 * HOUR, 'GOLD', 'IV', 40),
        // After the third game: does not count.
        snap('a', start + 5 * HOUR, 'GOLD', 'IV', 10),
      ],
      games: [
        { puuid: 'a', at: start + HOUR, championId: 1 },
        { puuid: 'a', at: start + 90 * 60_000, championId: 1 },
        { puuid: 'a', at: start + 4 * HOUR, championId: 2 },
      ],
      ends,
    })
    assert.equal(out[0].gain, 40)
    assert.equal(out[0].played, 2)
    assert.isTrue(out[0].done)
    assert.equal(out[0].today, 0)
  })
})

const view = (over: Partial<ChallengeView> = {}): ChallengeView => ({
  id: CHALLENGE,
  status: 'live',
  startsAt: NOW,
  endsAt: NOW + 3 * DAY,
  timeZone: PARIS,
  maxGames: 80,
  teams: {
    a: { name: 'Krugs', gain: 420, today: 60 },
    b: { name: 'Gromps', gain: 300, today: 10 },
  },
  evening: NOW - DAY,
  ends: [],
  players: [
    {
      puuid: 'a',
      team: 'a',
      gain: 420,
      today: 60,
      from: { tier: 'IRON', division: 'IV', lp: 0 },
      to: { tier: 'SILVER', division: 'IV', lp: 20 },
      played: 78,
      done: false,
      championId: 103,
      days: [],
      name: 'Lune',
      tag: 'EUW',
      icon: 1,
    },
    {
      puuid: 'b',
      team: 'b',
      gain: 300,
      today: 10,
      from: { tier: 'IRON', division: 'IV', lp: 0 },
      to: { tier: 'BRONZE', division: 'I', lp: 0 },
      played: 55,
      done: false,
      championId: 22,
      days: [],
      name: 'Poulet',
      tag: 'EUW',
      icon: 1,
    },
  ],
  finished: false,
  ...over,
})

test.group('Group challenge: Discord', () => {
  test('a "Notify me" button names its challenge, and nothing else is taken for one', ({
    assert,
  }) => {
    assert.equal(watchOf(watchId(CHALLENGE)), CHALLENGE)
    for (const bad of [null, 3, '', 'grp:ch:', `grp:ch:${CHALLENGE}:x`, `grp:gg:${CHALLENGE}`]) {
      assert.isNull(watchOf(bad), String(bad))
    }
    assert.deepEqual(watchReply('on', 'fr').data.flags, 64)
  })

  test('the message: teams, games left, the race; the bot’s has the button', ({ assert }) => {
    const message = challengeMessage(view(), 'fr', 'Les potes')
    const [embed] = message.embeds
    assert.equal(embed.title, 'SoloQ Challenge, Krugs contre Gromps')
    assert.include(embed.description, `<t:${Math.floor((NOW + 3 * DAY) / 1000)}:R>`)
    assert.include(embed.description, 'Il reste 2 parties à Lune et 25 à Poulet.')
    assert.include(embed.description, '**+420 LP** · Argent IV · Krugs')
    const bot = botChallengeMessage(view(), 'en', 'Pals')
    assert.notProperty(bot, 'username')
    assert.equal(bot.components[0].components[0].custom_id, watchId(CHALLENGE))
  })

  test('many players with long names: whole lines, every link closed', ({ assert }) => {
    const [first] = view().players
    const players = Array.from({ length: 50 }, (_, i) => ({
      ...first,
      puuid: `p${i}`,
      name: `Un nom très long${i}`,
      tag: 'ÉÉÉÉÉ',
    }))
    for (const message of [
      challengeMessage(view({ players }), 'fr', 'Les potes'),
      podiumMessage(view({ status: 'done', players }), 'fr', 'Les potes'),
    ]) {
      const text = message.embeds[0].description
      assert.isAtMost(text.length, 4096)
      const links = text.split('\n').filter((line) => line.includes(']('))
      assert.lengthOf(links, 15)
      for (const line of links) assert.match(line, /\[[^\]]+\]\(https?:[^)\s]+\)/)
    }
    assert.equal(fitLines(['abc', 'def', 'ghi'], 7), 'abc\ndef')
  })

  test('over: it says when it ended, and no game is left to play', ({ assert }) => {
    const [embed] = challengeMessage(view({ status: 'done' }), 'en', 'Pals').embeds
    assert.match(embed.description, /^Ended <t:\d+:R>\./)
    assert.notInclude(embed.description, 'left.')
  })

  test('a public group’s message leads to its challenge’s page, a private one’s nowhere', ({
    assert,
  }) => {
    const group = { id: CHALLENGE, visibility: 'public' }
    const page = new RegExp(`/community/${CHALLENGE}/challenge$`)
    const bot = withPage(botChallengeMessage(view(), 'en', 'Pals'), group, 'en', {
      challenge: true,
      bot: true,
    }) as any
    assert.match(bot.embeds[0].url, page)
    assert.lengthOf(bot.components, 1)
    assert.equal(bot.components[0].components[0].custom_id, watchId(CHALLENGE))
    assert.equal(bot.components[0].components[1].label, 'See the challenge')
    assert.match(bot.components[0].components[1].url, page)
    // A webhook has no buttons; a title that leads somewhere keeps its link.
    const hook = withPage(podiumMessage(view({ status: 'done' }), 'fr', 'Pals'), group, 'fr') as any
    assert.notProperty(hook, 'components')
    assert.include(hook.embeds[0].url, '/Lune-')
    const message = challengeMessage(view(), 'en', 'Pals')
    assert.strictEqual(withPage(message, { id: 'x', visibility: 'private' }, 'en'), message)
  })

  test('called off: the same title, nothing to press', ({ assert }) => {
    const message = offMessage(view(), 'fr', 'Les potes')
    assert.equal(message.embeds[0].description, 'Annulé.')
    assert.deepEqual(message.components, [])
  })

  test('the podium: the winner, the climb, the teams', ({ assert }) => {
    const [embed] = podiumMessage(view({ status: 'done' }), 'en', 'Pals').embeds
    assert.equal(embed.title, 'Lune wins the SoloQ Challenge')
    assert.include(embed.description, 'From Iron IV to Silver IV')
    assert.include(embed.description, '🥇')
    assert.include(embed.description, 'Krugs won by 120 LP.')
    assert.equal(rankText({ tier: 'MASTER', division: 'I', lp: 120 }, 'fr'), 'Maître 120 LP')
    assert.equal(rankText(null, 'en'), 'no rank yet')
  })
})
