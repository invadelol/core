<script setup lang="ts">
import { computed, ref } from 'vue'
import { Link } from '@inertiajs/vue3'
import ChampArt from './ChampArt.vue'
import { profilePath } from '../../lib/format.js'
import { thousands, type CommunityPlayer, type StatRow } from '../../lib/community.js'

/**
 * Everyone's averages over the period, the best of each column underlined. A header sorts; on a
 * phone one measure shows at a time, chosen by the words above.
 */
const props = defineProps<{ rows: StatRow[]; players: CommunityPlayer[] }>()

type Key = 'win' | 'kda' | 'kills' | 'deaths' | 'assists' | 'damage' | 'cs' | 'kp' | 'vision'
const one = (v: number) => v.toFixed(1)
const share = (v: number) => `${Math.round(v * 100)}%`
const COLUMNS: { key: Key; label: string; long: string; of: (v: number) => string; low?: true }[] =
  [
    { key: 'win', label: 'Wins', long: 'Games won', of: share },
    { key: 'kda', label: 'KDA', long: 'Kills and assists per death', of: one },
    { key: 'kills', label: 'Kills', long: 'Kills a game', of: one },
    { key: 'deaths', label: 'Deaths', long: 'Deaths a game', of: one, low: true },
    { key: 'assists', label: 'Assists', long: 'Assists a game', of: one },
    { key: 'damage', label: 'Damage', long: 'Damage to champions a minute', of: thousands },
    { key: 'cs', label: 'CS', long: 'CS a minute', of: one },
    { key: 'kp', label: 'KP', long: 'Kill participation', of: share },
    { key: 'vision', label: 'Vision', long: 'Vision score a minute', of: one },
  ]
const key = ref<Key>('damage')
const column = computed(() => COLUMNS.find((c) => c.key === key.value)!)
const sorted = computed(() => {
  const sign = column.value.low ? 1 : -1
  return [...props.rows].sort((a, b) => {
    const x = a[key.value]
    const y = b[key.value]
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return (x - y) * sign || a.player - b.player
  })
})
/** Everyone's line is long in a large community: the first ones, and always the visitor's own. */
const FIRST = 15
const all = ref(false)
const shown = computed(() =>
  all.value || sorted.value.length <= FIRST + 5
    ? sorted.value
    : sorted.value.filter((r, i) => i < FIRST || props.players[r.player].you)
)
/** Each column's best figure; one player alone is the best of nothing. */
const best = computed(() => {
  const out = new Map<Key, number>()
  if (props.rows.length < 2) return out
  for (const c of COLUMNS) {
    const values = props.rows.flatMap((r) => (r[c.key] === null ? [] : [r[c.key] as number]))
    if (values.length) out.set(c.key, c.low ? Math.min(...values) : Math.max(...values))
  }
  return out
})
const text = (r: StatRow, c: (typeof COLUMNS)[number]) => {
  const v = r[c.key]
  return v === null ? '-' : c.of(v)
}
</script>

<template>
  <div class="cm-st">
    <div class="cm-words" role="group" aria-label="Measure">
      <button
        v-for="c in COLUMNS"
        :key="c.key"
        type="button"
        :class="{ on: c.key === key }"
        :aria-pressed="c.key === key"
        @click="key = c.key"
      >
        {{ c.label }}
      </button>
    </div>
    <table>
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col" class="num">Games</th>
          <th
            v-for="c in COLUMNS"
            :key="c.key"
            scope="col"
            :class="{ on: c.key === key }"
            :aria-sort="c.key === key ? (c.low ? 'ascending' : 'descending') : 'none'"
          >
            <button type="button" :title="c.long" @click="key = c.key">{{ c.label }}</button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in shown" :key="r.player" :class="{ me: players[r.player].you }">
          <th scope="row">
            <Link :href="profilePath(players[r.player].name, players[r.player].tag)">
              <ChampArt :champion="players[r.player].champion" :icon="players[r.player].icon" />
              <span class="ell">{{ players[r.player].name }}</span>
            </Link>
          </th>
          <td class="num gm">{{ r.games }}<i> games</i></td>
          <td v-for="c in COLUMNS" :key="c.key" class="num" :class="{ on: c.key === key }">
            <span :class="{ top: r[c.key] !== null && r[c.key] === best.get(c.key) }">{{
              text(r, c)
            }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <button v-if="shown.length < rows.length" type="button" class="btn cm-all" @click="all = true">
      Show all {{ rows.length }}
    </button>
  </div>
</template>
