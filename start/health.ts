import { getHeapStatistics } from 'node:v8'
import { HealthChecks, DiskSpaceCheck, MemoryHeapCheck } from '@adonisjs/health'
import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'
import { DbCheck } from '@adonisjs/lucid/database'
import { RedisCheck } from '@adonisjs/redis'

/**
 * The heap is judged against the process's own limit, not the package's 250 / 300 MB: the site
 * keeps about a gigabyte of caches on purpose, so those figures made `/api/health` answer 503 all
 * day while nothing was wrong. A heap near its limit is about to run out of memory.
 */
const heapLimit = getHeapStatistics().heap_size_limit

/**
 * The disk: the package's 75 / 80 % kept the check red for weeks on a server that runs at 80 to
 * 90 % with ClickHouse, so nobody could tell when it was really filling. Warned past 85 %,
 * failing past 90 %.
 */
export const healthChecks = new HealthChecks().register([
  new DiskSpaceCheck().warnWhenExceeds(85).failWhenExceeds(90),
  new MemoryHeapCheck()
    .warnWhenExceeds(Math.floor(heapLimit * 0.75))
    .failWhenExceeds(Math.floor(heapLimit * 0.9)),
  new DbCheck(db.connection()),
  new RedisCheck(redis.connection()),
])
