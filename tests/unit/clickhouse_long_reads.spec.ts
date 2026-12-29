import { test } from '@japa/runner'
import clickhouseConfig from '#config/clickhouse'
import { TIER_LIST_LIMITS } from '#services/tier_lists_service'
import { STUDIO_LIMITS } from '#services/stats_explorer_service'

/**
 * ClickHouse sends nothing over HTTP until a read is done, and the client drops an idle request
 * after its `request_timeout`, while the server goes on reading to the end. A read allowed to run
 * longer than that must send progress headers, or it never answers and costs its full time anyway.
 */
test.group('Long ClickHouse reads', () => {
  test('every read allowed past the client timeout keeps its connection alive', ({ assert }) => {
    const connections = Object.values(clickhouseConfig.connections) as {
      request_timeout?: number
    }[]
    const timeout = Math.min(...connections.map((c) => c.request_timeout ?? 30_000)) / 1000
    for (const [name, settings] of Object.entries({ TIER_LIST_LIMITS, STUDIO_LIMITS })) {
      const limit = Number(settings.max_execution_time ?? 0)
      assert.isTrue(limit === 0 || limit > timeout, `${name} runs past the client timeout`)
      assert.equal(Number(settings.send_progress_in_http_headers), 1, name)
      const every = Number(settings.http_headers_progress_interval_ms)
      assert.isBelow(every / 1000, timeout, name)
    }
  })
})
