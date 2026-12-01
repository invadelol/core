import { escapeClickhouseString } from '#utils/clickhouse'

/**
 * One player in a ClickHouse read: their PUUID, or every PUUID of theirs under each Riot key
 * (`player_identity.ts`), the first being the one their games are shown under.
 */
export type PlayerPuuids = string | readonly string[]

/** The player's PUUIDs, canonical first, without repeats or blanks. */
export function puuidsOf(who: PlayerPuuids): string[] {
  return [...new Set(typeof who === 'string' ? [who] : who)].filter(Boolean)
}

/** The PUUID a player's games are shown under. */
export function canonicalPuuid(who: PlayerPuuids): string {
  return puuidsOf(who)[0] ?? ''
}

const list = (who: PlayerPuuids) =>
  puuidsOf(who)
    .map((puuid) => `'${escapeClickhouseString(puuid)}'`)
    .join(',') || "''"

/** The player's own rows: `puuid = '…'`, or `puuid IN (…)` for several PUUIDs. */
export function isPlayerSql(who: PlayerPuuids, column = 'puuid'): string {
  const all = puuidsOf(who)
  return all.length === 1
    ? `${column} = '${escapeClickhouseString(all[0])}'`
    : `${column} IN (${list(who)})`
}

/** Everyone else's rows. */
export function notPlayerSql(who: PlayerPuuids, column = 'puuid'): string {
  const all = puuidsOf(who)
  return all.length === 1
    ? `${column} != '${escapeClickhouseString(all[0])}'`
    : `${column} NOT IN (${list(who)})`
}

/**
 * The matches with the player's line under their canonical PUUID: a game stored by another Riot
 * key carries that key's PUUID, and the pages find the player's line by PUUID. One line per game
 * at most: two of the PUUIDs in one game are two people (`withoutStrangers` keeps that from
 * happening), and the line kept is the canonical PUUID's, else the first alias's in order.
 */
export function asCanonical<T>(matches: T[], who: PlayerPuuids): T[] {
  const all = puuidsOf(who)
  if (all.length < 2) return matches
  const canonical = all[0]
  const rank = new Map(all.map((puuid, i) => [puuid, i]))
  for (const match of matches as { participants?: { puuid?: unknown }[] }[]) {
    const lines = (match?.participants ?? []).filter(
      (p) => typeof p.puuid === 'string' && rank.has(p.puuid)
    )
    if (!lines.length || lines.some((p) => p.puuid === canonical)) continue
    const mine = lines.sort(
      (a, b) => rank.get(a.puuid as string)! - rank.get(b.puuid as string)!
    )[0]
    mine.puuid = canonical
  }
  return matches
}
