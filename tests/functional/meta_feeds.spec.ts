import { test } from '@japa/runner'

test.group('Meta feeds', () => {
  test('/api/patch-notes answers the newest notes, then any patch by its name', async ({
    client,
    assert,
  }) => {
    const newest = await client.get('/api/patch-notes')
    newest.assertStatus(200)
    const body = newest.body()
    assert.equal(body.current, body.patches[0])
    assert.isAbove(body.notes.champions.length, 0)

    const named = await client.get('/api/patch-notes/26.23')
    named.assertStatus(200)
    assert.equal(named.body().current, '26.23')
  }).timeout(60_000)

  test('a patch without notes is not found', async ({ client }) => {
    const response = await client.get('/api/patch-notes/12.1')
    response.assertStatus(404)
  }).timeout(60_000)

  test('/api/stats answers the studio as JSON', async ({ client, assert }) => {
    const response = await client.get('/api/stats?role=mid')
    response.assertStatus(200)
    assert.properties(response.body(), ['position', 'patches', 'filter', 'rows', 'game', 'lane'])
  }).timeout(60_000)
})
