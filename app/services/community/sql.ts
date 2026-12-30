import db from '@adonisjs/lucid/services/db'

/**
 * A read Postgres must not compile with JIT. The feed's queries are many short index ranges
 * (one per author, per thread) whose estimated cost crosses `jit_above_cost`: compiling them takes
 * longer than running them (measured: 600 ms of JIT for a 150 ms query). Off for this statement
 * only (`SET LOCAL`), whatever the server's setting.
 */
export function plainQuery(sql: string, bindings: Record<string, unknown> | unknown[]) {
  return db.transaction(async (trx) => {
    await trx.rawQuery('SET LOCAL jit = off')
    return trx.rawQuery(sql, bindings as never)
  })
}
