<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { RoleIcon } from '@invadelol/ui'
import Icon from '../ui/Icon.vue'
import { ROLES, champIconUrl, type Lane } from '../../lib/champions.js'
import type { PickerChampion } from '../../lib/player_tiers.js'
import { searchKey } from '../../lib/tier_board.js'
import { neighbour } from '../../lib/tier_drag.js'

/**
 * Every champion, the person's own first, to put on the board: a click, a tap or Enter adds one to
 * the row chosen above, a digit to that row, a drag anywhere. Champions already on the board stay
 * in their place here, dimmed, so nothing moves under the pointer.
 */
const props = defineProps<{
  champions: PickerChampion[]
  played: number[]
  /** On the board already. */
  used: ReadonlySet<number>
  rows: { key: number; name: string }[]
}>()
const emit = defineEmits<{ add: [champion: number, row: number]; find: [champion: number] }>()
const row = defineModel<number>('row', { required: true })
const lane = defineModel<Lane | null>('lane', { required: true })

const query = ref('')
const root = ref<HTMLElement | null>(null)
const known = computed(() => new Map(props.champions.map((c) => [c.id, c])))
const hasLanes = computed(() => props.champions.some((c) => c.lanes.length))

const wanted = computed(() => searchKey(query.value))
const found = computed(() => {
  if (!wanted.value) return []
  const starts: PickerChampion[] = []
  const holds: PickerChampion[] = []
  for (const c of props.champions) {
    const name = searchKey(c.name)
    if (name.startsWith(wanted.value)) starts.push(c)
    else if (name.includes(wanted.value)) holds.push(c)
  }
  return [...starts, ...holds]
})
/** Without the roles (the statistics did not answer), everyone shows. */
const inLane = (c: PickerChampion) =>
  !lane.value || !hasLanes.value || c.lanes.includes(lane.value)
const own = computed(() =>
  props.played.flatMap((id) => {
    const c = known.value.get(id)
    return c && inLane(c) ? [c] : []
  })
)
const rest = computed(() => {
  const mine = new Set(own.value.map((c) => c.id))
  return props.champions.filter((c) => !mine.has(c.id) && inLane(c))
})
const groups = computed(() =>
  wanted.value
    ? [{ key: 'found', title: '', champions: found.value }]
    : [
        { key: 'own', title: 'Your champions', champions: own.value },
        {
          key: 'rest',
          title: own.value.length ? 'Everyone else' : 'Champions',
          champions: rest.value,
        },
      ].filter((g) => g.champions.length)
)

function pick(champion: number, key = row.value) {
  if (props.used.has(champion)) emit('find', champion)
  else emit('add', champion, key)
}
/** Enter in the search adds the first champion found and clears it for the next one. */
function first() {
  const next = found.value.find((c) => !props.used.has(c.id)) ?? found.value[0]
  if (!next) return
  pick(next.id)
  query.value = ''
}

/* One stop of the Tab key for the whole grid: the arrows move in it. */
const focused = ref<number | null>(null)
const stop = computed(() => {
  const all = groups.value.flatMap((g) => g.champions)
  return all.some((c) => c.id === focused.value) ? focused.value : (all[0]?.id ?? null)
})
async function onKey(event: KeyboardEvent, champion: number) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const digit = /^[1-9]$/.test(event.key) ? props.rows[Number(event.key) - 1] : undefined
  if (digit) {
    event.preventDefault()
    return pick(champion, digit.key)
  }
  const all = [...root.value!.querySelectorAll<HTMLElement>('.ptl-grid button')]
  const to = neighbour(all, event.currentTarget as HTMLElement, event.key)
  if (to) {
    event.preventDefault()
    focused.value = Number(to.dataset.champion)
    await nextTick()
    to.focus()
  }
}
</script>

<template>
  <section ref="root" class="ptl-pick" data-tier-picker aria-label="Champions">
    <div class="ptl-pick-top">
      <div class="ptl-to" role="radiogroup" aria-label="Row to add to">
        <span class="lab">Add to</span>
        <button
          v-for="r in rows"
          :key="r.key"
          type="button"
          role="radio"
          class="ell"
          :aria-checked="r.key === row"
          :class="{ on: r.key === row }"
          @click="row = r.key"
        >
          {{ r.name }}
        </button>
      </div>
      <div class="ptl-find">
        <label class="field">
          <Icon name="search" />
          <input
            v-model="query"
            type="search"
            placeholder="Search a champion"
            aria-label="Search a champion"
            autocomplete="off"
            enterkeyhint="done"
            @keydown.enter.prevent="first"
          />
        </label>
        <div v-if="hasLanes" class="ptl-lanes" role="radiogroup" aria-label="Role">
          <button
            type="button"
            role="radio"
            :aria-checked="!lane"
            :class="{ on: !lane }"
            @click="lane = null"
          >
            All
          </button>
          <button
            v-for="r in ROLES"
            :key="r.lane"
            type="button"
            role="radio"
            :aria-checked="lane === r.lane"
            :aria-label="r.label"
            :title="r.label"
            :class="{ on: lane === r.lane }"
            @click="lane = r.lane"
          >
            <RoleIcon :lane="r.lane" :size="18" />
          </button>
        </div>
      </div>
    </div>
    <div class="ptl-all">
      <div v-for="g in groups" :key="g.key" class="ptl-group">
        <h3 v-if="g.title" class="lab">{{ g.title }}</h3>
        <div class="ptl-grid">
          <button
            v-for="c in g.champions"
            :key="c.id"
            type="button"
            :data-champion="c.id"
            :class="{ used: used.has(c.id) }"
            :title="c.name"
            :aria-label="used.has(c.id) ? `${c.name}, on the board` : `Add ${c.name}`"
            :tabindex="c.id === stop ? 0 : -1"
            @focus="focused = c.id"
            @click="pick(c.id)"
            @keydown="onKey($event, c.id)"
          >
            <img :src="champIconUrl(c.id)" alt="" loading="lazy" draggable="false" />
          </button>
        </div>
      </div>
      <p v-if="wanted && !found.length" class="ptl-none">
        No champion called “{{ query.trim() }}”.
      </p>
      <p v-else-if="!champions.length" class="ptl-none">
        The champions are not loading. Reload the page in a moment.
      </p>
      <p v-else-if="!groups.length" class="ptl-none">No champion here.</p>
    </div>
  </section>
</template>
