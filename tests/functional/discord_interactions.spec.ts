import { test } from '@japa/runner'
import env from '#start/env'
import betaProgram, {
  CALLBACKS,
  CUSTOM_IDS,
  DECLINED_TTL,
  INVADE_GUILD,
  TYPES,
  reviewPost,
  snowflakeAt,
} from '#services/discord/beta_program'
import { publicKeyFrom } from '#services/discord/signature'
import { forwardGroupButton, interactionKey } from '#controllers/discord_interactions_controller'
import {
  FakeApplicants,
  FakeDiscord,
  INTERACTIONS_PATH,
  MemoryStore,
  discordKeys,
  postInteraction,
} from '#tests/fixtures/discord'

const APP = '1559594170128142406'
const ROLES = {
  tester: '1700000000000000001',
  team: '1700000000000000002',
  admin: '1700000000000000003',
  ping: '1700000000000000004',
}
const CHANNELS = {
  applications: '1710000000000000001',
  announcements: '1710000000000000002',
  bugs: '1710000000000000003',
  feedback: '1710000000000000004',
  chat: '1710000000000000005',
  join: '1710000000000000006',
}
const APPLICANT = '1720000000000000001'
const REVIEWER = '1720000000000000002'
const TESTER = '1720000000000000003'
const ADMIN = '1720000000000000004'
const DAY = 86_400_000

const EPHEMERAL = 64

function member(id: string, roles: string[] = []) {
  return {
    user: { id, username: `player${id.slice(-2)}`, global_name: null, avatar: null },
    roles,
    joined_at: '2026-10-14T12:00:00.000Z',
  }
}

function interaction(type: number, who: ReturnType<typeof member>, data?: object, extra = {}) {
  return {
    id: '1730000000000000001',
    application_id: APP,
    type,
    token: 'interaction-token',
    guild_id: INVADE_GUILD,
    channel_id: CHANNELS.join,
    member: who,
    data,
    ...extra,
  }
}

function form(computer = 'windows', earlier = '') {
  return {
    custom_id: CUSTOM_IDS.form,
    components: [
      {
        type: 18,
        id: 1,
        component: { type: 4, id: 2, custom_id: 'riot_id', value: 'Test Player#0000' },
      },
      { type: 18, id: 3, component: { type: 3, id: 4, custom_id: 'computer', values: [computer] } },
      { type: 18, id: 5, component: { type: 3, id: 6, custom_id: 'hours', values: ['10to20'] } },
      {
        type: 18,
        id: 7,
        component: {
          type: 4,
          id: 8,
          custom_id: 'why',
          value: 'I play every day and want the feed.',
        },
      },
      { type: 18, id: 9, component: { type: 4, id: 10, custom_id: 'earlier', value: earlier } },
    ],
  }
}

test.group('Discord interactions: the beta program', (group) => {
  group.tap((t) => t.tags(['@discord']))
  const keys = discordKeys()
  let fake: FakeDiscord
  let store: MemoryStore
  let applicants: FakeApplicants
  let now: number

  group.each.setup(() => {
    const saved = {
      discord: betaProgram.discord,
      store: betaProgram.store,
      applicants: betaProgram.applicants,
      clock: betaProgram.clock,
      token: env.get('DISCORD_BOT_TOKEN'),
    }
    now = Date.UTC(2026, 11, 2, 12)
    fake = new FakeDiscord()
    fake.roleList = [
      { id: ROLES.tester, name: 'Beta Tester' },
      { id: ROLES.team, name: 'Team' },
      { id: ROLES.admin, name: 'Admin' },
      { id: ROLES.ping, name: 'Beta news' },
    ]
    fake.channelList = Object.entries(CHANNELS).map(([key, id]) => ({
      id,
      name: key === 'join' ? 'join-the-beta' : `beta-${key}`,
      type: 0,
    }))
    fake.memberList = [
      member(APPLICANT, [ROLES.ping]),
      member(REVIEWER, [ROLES.team]),
      member(TESTER, [ROLES.tester]),
      member(ADMIN, [ROLES.admin]),
    ]
    store = new MemoryStore(() => now)
    applicants = new FakeApplicants()
    interactionKey.current = publicKeyFrom(keys.hex)
    betaProgram.discord = fake
    betaProgram.store = store
    betaProgram.applicants = applicants
    betaProgram.clock = () => now
    betaProgram.seats = 30
    betaProgram.forget()
    // A token whose first part is the application's id, like the real one.
    env.set('DISCORD_BOT_TOKEN', `${Buffer.from(APP).toString('base64')}.x.y`)
    return () => {
      betaProgram.discord = saved.discord
      betaProgram.store = saved.store
      betaProgram.applicants = saved.applicants
      betaProgram.clock = saved.clock
      betaProgram.seats = null
      betaProgram.forget()
      interactionKey.current = undefined
      env.set('DISCORD_BOT_TOKEN', saved.token ?? '')
    }
  })

  /** Sends one interaction and waits for the work it left running. */
  async function send(client: any, payload: object) {
    const response = await postInteraction(client, keys.privateKey, payload)
    await betaProgram.settled()
    return response
  }

  /** Applies as APPLICANT and returns the review post the bot made. */
  async function apply(client: any, computer = 'windows') {
    await send(
      client,
      interaction(TYPES.MODAL_SUBMIT, member(APPLICANT, [ROLES.ping]), form(computer))
    )
    const post = fake.callsTo('send').at(-1)!
    return { channel: post.args[0], body: post.args[1], id: '1900000000000000001' }
  }

  test('refuses requests Discord did not sign', async ({ client }) => {
    const unsigned = await client.post(INTERACTIONS_PATH).json({ type: 1 })
    unsigned.assertStatus(401)

    const other = discordKeys()
    const forged = await postInteraction(client, other.privateKey, { type: 1 })
    forged.assertStatus(401)

    const stale = await postInteraction(
      client,
      keys.privateKey,
      { type: 1 },
      Math.floor(Date.now() / 1000) - 3600
    )
    stale.assertStatus(401)
  })

  test('answers a signed PING with a PONG', async ({ client }) => {
    const response = await postInteraction(client, keys.privateKey, {
      type: TYPES.PING,
      application_id: APP,
    })
    response.assertStatus(200)
    response.assertBody({ type: CALLBACKS.PONG })
  })

  test('Apply opens the five-question form', async ({ client, assert }) => {
    const response = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    response.assertStatus(200)
    const body = response.body()
    assert.equal(body.type, CALLBACKS.MODAL)
    assert.equal(body.data.custom_id, CUSTOM_IDS.form)
    assert.isAtMost(body.data.title.length, 45)
    assert.lengthOf(body.data.components, 5)
    for (const label of body.data.components) {
      assert.equal(label.type, 18)
      assert.isAtMost(label.label.length, 45)
    }
    assert.deepEqual(
      body.data.components.map((label: any) => label.component.custom_id),
      ['riot_id', 'computer', 'hours', 'why', 'earlier']
    )
    assert.isFalse(body.data.components[4].component.required)
  })

  test('Apply refuses testers, pending applicants and people declined in the last 30 days', async ({
    client,
    assert,
  }) => {
    const tester = await send(
      client,
      interaction(TYPES.COMPONENT, member(TESTER, [ROLES.tester]), { custom_id: CUSTOM_IDS.apply })
    )
    assert.equal(tester.body().type, CALLBACKS.MESSAGE)
    assert.equal(tester.body().data.flags, EPHEMERAL)
    assert.include(tester.body().data.content, 'already a Beta Tester')
    assert.include(tester.body().data.content, `<#${CHANNELS.announcements}>`)

    await apply(client)
    const again = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    assert.include(again.body().data.content, 'Your application is in')

    await store.del('discord:beta:pending:' + APPLICANT)
    await store.put('discord:beta:declined:' + APPLICANT, String(now), DECLINED_TTL)
    now += 10 * DAY
    const declined = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    const until = Math.floor((now + 20 * DAY) / 1000)
    assert.include(declined.body().data.content, `<t:${until}:D>`)

    now += 21 * DAY
    const later = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    assert.equal(later.body().type, CALLBACKS.MODAL)
  })

  test('a sent form becomes a review post for the team, and the applicant is thanked', async ({
    client,
    assert,
  }) => {
    applicants.known.set(APPLICANT, {
      linked: true,
      handle: 'tester',
      riotIds: ['Test Player#0000'],
      games30d: 42,
    })
    const response = await send(
      client,
      interaction(
        TYPES.MODAL_SUBMIT,
        member(APPLICANT, [ROLES.ping]),
        form('windows', 'The clip bug')
      )
    )
    assert.deepEqual(response.body(), {
      type: CALLBACKS.DEFERRED_MESSAGE,
      data: { flags: EPHEMERAL },
    })

    const [post] = fake.callsTo('send')
    assert.equal(post.args[0], CHANNELS.applications)
    const embed = post.args[1].embeds[0]
    const field = (name: string) => embed.fields.find((f: any) => f.name === name)?.value
    assert.equal(field('Riot ID'), 'Test Player#0000')
    assert.equal(field('Computer'), 'Windows')
    assert.equal(field('Plays'), '10 to 20 hours')
    assert.equal(field('Why they want to test'), 'I play every day and want the feed.')
    assert.equal(field('Feedback they already gave'), 'The clip bug')
    assert.include(field('Invade account'), '@tester')
    assert.equal(field('Tracked games, 30 days'), '42')
    assert.equal(field('League accounts'), 'Test Player#0000')
    assert.include(
      field('In the server since'),
      `<t:${Date.parse('2026-10-14T12:00:00Z') / 1000}:D>`
    )
    assert.equal(field('Status'), 'Waiting for review')
    assert.deepEqual(post.args[1].allowed_mentions, { parse: [] })
    assert.deepEqual(
      post.args[1].components[0].components.map((button: any) => button.custom_id),
      [`${CUSTOM_IDS.accept}${APPLICANT}`, `${CUSTOM_IDS.decline}${APPLICANT}`]
    )

    const [thanks] = fake.callsTo('editOriginal')
    assert.equal(thanks.args[1], 'interaction-token')
    assert.include(thanks.args[2].content, "you'll get a DM")
    assert.notInclude(thanks.args[2].content, 'Windows only')
    assert.isNotNull(await store.get('discord:beta:pending:' + APPLICANT))

    const twice = await send(
      client,
      interaction(TYPES.MODAL_SUBMIT, member(APPLICANT, [ROLES.ping]), form())
    )
    assert.include(twice.body().data.content, 'Your application is in')
    assert.lengthOf(fake.callsTo('send'), 1)
  })

  test('a Mac applicant is told Nightly is Windows only, and the post says so', async ({
    client,
    assert,
  }) => {
    const { body } = await apply(client, 'macos')
    const computer = body.embeds[0].fields.find((f: any) => f.name === 'Computer').value
    assert.equal(computer, 'macOS (Nightly is Windows only)')
    const [thanks] = fake.callsTo('editOriginal')
    assert.include(thanks.args[2].content, 'Windows only for now')
  })

  test('a form with a missing answer is refused', async ({ client, assert }) => {
    const incomplete = form()
    incomplete.components = incomplete.components.slice(1)
    const response = await send(
      client,
      interaction(TYPES.MODAL_SUBMIT, member(APPLICANT), incomplete)
    )
    assert.include(response.body().data.content, 'Some answers were missing')
    assert.lengthOf(fake.callsTo('send'), 0)
  })

  test('past the seat cap, applicants go on the waitlist', async ({ client, assert }) => {
    betaProgram.seats = 1
    const { body } = await apply(client)
    const embed = body.embeds[0]
    assert.include(embed.fields.find((f: any) => f.name === 'Status').value, 'Waitlist')
    assert.deepEqual(await store.list('discord:beta:waitlist'), [APPLICANT])
    const [thanks] = fake.callsTo('editOriginal')
    assert.include(thanks.args[2].content, 'waitlist')

    const again = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    assert.include(again.body().data.content, 'on the waitlist')
  })

  test('only the team can accept or decline', async ({ client, assert }) => {
    const { body, id } = await apply(client)
    const message = { id, channel_id: CHANNELS.applications, embeds: body.embeds }
    for (const customId of [
      `${CUSTOM_IDS.accept}${APPLICANT}`,
      `${CUSTOM_IDS.decline}${APPLICANT}`,
    ]) {
      const response = await send(
        client,
        interaction(
          TYPES.COMPONENT,
          member(TESTER, [ROLES.tester]),
          { custom_id: customId },
          { message }
        )
      )
      assert.equal(response.body().data.content, 'Only the team can review applications.')
    }
    const submitted = await send(
      client,
      interaction(
        TYPES.MODAL_SUBMIT,
        member(APPLICANT, [ROLES.ping]),
        { custom_id: `${CUSTOM_IDS.declined}${APPLICANT}`, components: [] },
        { message }
      )
    )
    assert.equal(submitted.body().data.content, 'Only the team can review applications.')
    assert.lengthOf(fake.callsTo('addRole'), 0)
    assert.lengthOf(fake.callsTo('edit'), 0)
  })

  test('Accept gives the role, sends the welcome by DM and marks the post', async ({
    client,
    assert,
  }) => {
    betaProgram.seats = 1
    const { body, id } = await apply(client)
    const message = { id, channel_id: CHANNELS.applications, embeds: body.embeds }
    const response = await send(
      client,
      interaction(
        TYPES.COMPONENT,
        member(REVIEWER, [ROLES.team]),
        { custom_id: `${CUSTOM_IDS.accept}${APPLICANT}` },
        { message }
      )
    )
    assert.deepEqual(response.body(), { type: CALLBACKS.DEFERRED_UPDATE })
    assert.deepEqual(fake.callsTo('addRole')[0].args, [INVADE_GUILD, APPLICANT, ROLES.tester])

    const [dm] = fake.callsTo('dm')
    assert.equal(dm.args[0], APPLICANT)
    assert.include(dm.args[1].content, 'Invade-Nightly-Setup.exe')
    assert.include(dm.args[1].content, 'nightly.invade.lol')
    assert.include(dm.args[1].content, `<#${CHANNELS.bugs}>`)
    assert.include(dm.args[1].content, `<#${CHANNELS.feedback}>`)

    const [edit] = fake.callsTo('edit')
    assert.deepEqual(edit.args.slice(0, 2), [CHANNELS.applications, id])
    const status = edit.args[2].embeds[0].fields.find((f: any) => f.name === 'Status').value
    assert.include(status, `Accepted by <@${REVIEWER}>`)
    assert.include(status, 'Welcome DM sent')
    assert.deepEqual(edit.args[2].components, [])
    assert.equal(
      edit.args[2].embeds[0].fields.find((f: any) => f.name === 'Riot ID').value,
      'Test Player#0000'
    )

    assert.isNull(await store.get('discord:beta:pending:' + APPLICANT))
    assert.deepEqual(await store.list('discord:beta:waitlist'), [])
  })

  test('Accept works for an Admin, and pings in the announcements when DMs are closed', async ({
    client,
    assert,
  }) => {
    fake.closedDms.add(APPLICANT)
    const { body, id } = await apply(client)
    const message = { id, channel_id: CHANNELS.applications, embeds: body.embeds }
    await send(
      client,
      interaction(
        TYPES.COMPONENT,
        member(ADMIN, [ROLES.admin]),
        { custom_id: `${CUSTOM_IDS.accept}${APPLICANT}` },
        { message }
      )
    )
    const ping = fake.callsTo('send').at(-1)!
    assert.equal(ping.args[0], CHANNELS.announcements)
    assert.include(ping.args[1].content, `<@${APPLICANT}>`)
    assert.deepEqual(ping.args[1].allowed_mentions, { users: [APPLICANT] })
    const status = fake
      .callsTo('edit')[0]
      .args[2].embeds[0].fields.find((f: any) => f.name === 'Status').value
    assert.include(status, 'DMs closed')
  })

  test('a second press on the same post is turned away while the first runs', async ({
    client,
    assert,
  }) => {
    const { body, id } = await apply(client)
    const message = { id, channel_id: CHANNELS.applications, embeds: body.embeds }
    await store.put(`discord:beta:review:${id}`, REVIEWER, 120)
    const response = await send(
      client,
      interaction(
        TYPES.COMPONENT,
        member(ADMIN, [ROLES.admin]),
        { custom_id: `${CUSTOM_IDS.accept}${APPLICANT}` },
        { message }
      )
    )
    assert.include(response.body().data.content, 'already handling')
    assert.lengthOf(fake.callsTo('addRole'), 0)
  })

  test('Decline asks for a reason, then sends a kind DM and blocks applying for 30 days', async ({
    client,
    assert,
  }) => {
    const { body, id } = await apply(client)
    const message = { id, channel_id: CHANNELS.applications, embeds: body.embeds }
    const ask = await send(
      client,
      interaction(
        TYPES.COMPONENT,
        member(REVIEWER, [ROLES.team]),
        { custom_id: `${CUSTOM_IDS.decline}${APPLICANT}` },
        { message }
      )
    )
    assert.equal(ask.body().type, CALLBACKS.MODAL)
    assert.equal(ask.body().data.custom_id, `${CUSTOM_IDS.declined}${APPLICANT}`)
    assert.isFalse(ask.body().data.components[0].component.required)

    const response = await send(
      client,
      interaction(
        TYPES.MODAL_SUBMIT,
        member(REVIEWER, [ROLES.team]),
        {
          custom_id: `${CUSTOM_IDS.declined}${APPLICANT}`,
          components: [
            { type: 18, component: { type: 4, custom_id: 'reason', value: 'Full for now.' } },
          ],
        },
        { message }
      )
    )
    assert.deepEqual(response.body(), { type: CALLBACKS.DEFERRED_UPDATE })
    const [dm] = fake.callsTo('dm')
    assert.include(dm.args[1].content, 'Full for now.')
    assert.include(dm.args[1].content, `<t:${Math.floor(now / 1000) + DECLINED_TTL}:D>`)
    const status = fake
      .callsTo('edit')[0]
      .args[2].embeds[0].fields.find((f: any) => f.name === 'Status').value
    assert.include(status, `Declined by <@${REVIEWER}>`)
    assert.include(status, 'Reason: Full for now.')
    assert.lengthOf(fake.callsTo('addRole'), 0)
    assert.equal(await store.ttl('discord:beta:declined:' + APPLICANT), DECLINED_TTL)
    assert.isNull(await store.get('discord:beta:pending:' + APPLICANT))

    const again = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    assert.include(again.body().data.content, "wasn't accepted")
  })

  test('/beta list shows the testers, the quiet ones first, and the waitlist', async ({
    client,
    assert,
  }) => {
    const QUIET = '1720000000000000005'
    fake.memberList.push(member(QUIET, [ROLES.tester]))
    const thread = String((BigInt(now - 2 * DAY - 1420070400000) << 22n) + 1n)
    fake.threads = [{ id: thread, parent_id: CHANNELS.bugs, last_message_id: thread }]
    fake.threadMessages.set(thread, [
      { id: thread, author: { id: TESTER }, timestamp: new Date(now - 2 * DAY).toISOString() },
    ])
    fake.archived = [
      {
        id: snowflakeAt(now - 60 * DAY),
        parent_id: CHANNELS.feedback,
        last_message_id: snowflakeAt(now - 60 * DAY),
      },
    ]
    await store.listAdd('discord:beta:waitlist', APPLICANT)

    const response = await send(
      client,
      interaction(TYPES.COMMAND, member(REVIEWER, [ROLES.team]), {
        name: 'beta',
        options: [{ name: 'list', type: 1 }],
      })
    )
    assert.deepEqual(response.body(), {
      type: CALLBACKS.DEFERRED_MESSAGE,
      data: { flags: EPHEMERAL },
    })
    const embed = fake.callsTo('editOriginal')[0].args[2].embeds[0]
    assert.equal(embed.title, 'Beta testers: 2/30')
    const lines = embed.description.split('\n')
    assert.equal(lines[0], `<@${QUIET}> · no post in 28 days`)
    assert.include(lines[1], `<@${TESTER}> · last post <t:${Math.floor((now - 2 * DAY) / 1000)}:R>`)
    assert.include(lines[1], `<#${CHANNELS.bugs}>`)
    assert.equal(embed.fields[0].value, `<@${APPLICANT}>`)
    // Only the recent post is read, from 28 days back; the old archived one is skipped.
    assert.deepEqual(
      fake.callsTo('messagesAfter').map((call) => call.args),
      [[thread, snowflakeAt(now - 28 * DAY)]]
    )
  })

  test('/beta remove takes the role back with a polite DM', async ({ client, assert }) => {
    const response = await send(
      client,
      interaction(TYPES.COMMAND, member(REVIEWER, [ROLES.team]), {
        name: 'beta',
        options: [{ name: 'remove', type: 1, options: [{ name: 'user', type: 6, value: TESTER }] }],
        resolved: { members: { [TESTER]: { roles: [ROLES.tester] } } },
      })
    )
    assert.equal(response.body().type, CALLBACKS.DEFERRED_MESSAGE)
    assert.deepEqual(fake.callsTo('removeRole')[0].args, [INVADE_GUILD, TESTER, ROLES.tester])
    assert.include(fake.callsTo('dm')[0].args[1].content, 'apply again')
    assert.include(fake.callsTo('editOriginal')[0].args[2].content, `Removed <@${TESTER}>`)

    const notTester = await send(
      client,
      interaction(TYPES.COMMAND, member(REVIEWER, [ROLES.team]), {
        name: 'beta',
        options: [
          { name: 'remove', type: 1, options: [{ name: 'user', type: 6, value: APPLICANT }] },
        ],
        resolved: { members: { [APPLICANT]: { roles: [] } } },
      })
    )
    assert.include(notTester.body().data.content, "isn't a Beta Tester")
    assert.lengthOf(fake.callsTo('removeRole'), 1)
  })

  test('/beta is for the team only', async ({ client, assert }) => {
    const response = await send(
      client,
      interaction(TYPES.COMMAND, member(TESTER, [ROLES.tester]), {
        name: 'beta',
        options: [{ name: 'list', type: 1 }],
      })
    )
    assert.equal(response.body().data.content, 'Only the team can use this command.')
    assert.lengthOf(fake.calls, 0)
  })

  test('outside the Invade server, or before the server has the role, nothing happens', async ({
    client,
    assert,
  }) => {
    const elsewhere = await send(client, {
      ...interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply }),
      guild_id: '1740000000000000001',
    })
    assert.equal(elsewhere.body().data.content, 'This only works in the Invade server.')

    fake.roleList = fake.roleList.filter((role) => role.name !== 'Beta Tester')
    betaProgram.forget()
    const closed = await send(
      client,
      interaction(TYPES.COMPONENT, member(APPLICANT), { custom_id: CUSTOM_IDS.apply })
    )
    assert.include(closed.body().data.content, "aren't open")
  })

  test('the review post keeps every answer within Discord limits', ({ assert }) => {
    const post = reviewPost({
      member: member(APPLICANT),
      answers: {
        riotId: 'Test Player#0000',
        computer: 'windows',
        hours: 'over20',
        why: 'x'.repeat(1000),
        earlier: 'y'.repeat(500),
      },
      context: null,
      waitlist: false,
      seats: { taken: 3, total: 30 },
      now: Date.UTC(2026, 11, 2),
    })
    for (const field of post.embeds[0].fields) {
      assert.isAtMost(field.name.length, 256)
      assert.isAtMost(field.value.length, 1024)
    }
    assert.equal(post.embeds[0].fields.find((f) => f.name === 'Invade account')!.value, 'Unknown')
  })
})

test.group('Discord interactions: groups’ buttons', (group) => {
  group.tap((t) => t.tags(['@discord']))
  const keys = discordKeys()
  const own = { send: forwardGroupButton.send, origin: env.get('ACCOUNT_ORIGIN') }
  group.each.setup(() => {
    interactionKey.current = publicKeyFrom(keys.hex)
    return () => {
      interactionKey.current = undefined
      forwardGroupButton.send = own.send
      env.set('ACCOUNT_ORIGIN', own.origin as never)
    }
  })

  test('go to the site that has groups, as Discord signed them; only from invade.lol', async ({
    client,
    assert,
  }) => {
    const passed: { raw: string; signature: string; timestamp: string }[] = []
    forwardGroupButton.send = async (raw, signature, timestamp) => {
      passed.push({ raw, signature, timestamp })
      return { type: 7, data: { components: [] } }
    }
    const press = interaction(3, member(APPLICANT), { component_type: 2, custom_id: 'grp:gg:x' })

    env.set('ACCOUNT_ORIGIN', 'https://invade.lol' as never)
    const answer = await postInteraction(client, keys.privateKey, press)
    answer.assertStatus(200)
    assert.equal(answer.body().type, 7)
    assert.lengthOf(passed, 1)
    assert.deepEqual(JSON.parse(passed[0].raw), press)
    assert.match(passed[0].signature, /^[0-9a-f]{128}$/)

    // A forged one goes nowhere; the site that has groups never sends them on.
    const forged = await postInteraction(client, discordKeys().privateKey, press)
    forged.assertStatus(401)
    env.set('ACCOUNT_ORIGIN', 'https://nightly.invade.lol' as never)
    await postInteraction(client, keys.privateKey, press)
    assert.lengthOf(passed, 1)
  })
})
