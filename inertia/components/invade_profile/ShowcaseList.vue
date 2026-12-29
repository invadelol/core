<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import Icon from '../ui/Icon.vue'
import Frame from '../ui/Frame.vue'
import { champIcon } from '../../lib/assets.js'
import { dayOf } from '../../lib/profile_games.js'
import {
  bestGame,
  filled,
  fold,
  moveShowcase,
  pickShowcase,
  switchShowcase,
} from '../../lib/profile_view.js'
import {
  PLUS_SHOWCASES,
  PROFILE_LIMITS,
  SHOWCASE_NAMES,
  type CustomizeData,
  type OverviewData,
  type Showcase,
  type ShowcaseKey,
} from '../../lib/invade_profile.js'

/**
 * What the profile puts forward: the showcases on it, in the owner's order (drag one, or the grip
 * and the arrow keys; two buttons on a touch screen), then the ones to add. The first one leads
 * the page. The favourite champion and the best game are picked under their line.
 */
const props = defineProps<{
  customize: CustomizeData
  overview: OverviewData
  names: Record<number, string>
  premium: boolean
}>()
const list = defineModel<Showcase[]>({ required: true })
const emit = defineEmits<{ show: [key: ShowcaseKey]; skins: [] }>()

/** Why a showcase on the profile does not show yet, in the owner's words. */
const EMPTY: Record<ShowcaseKey, string> = {
  games: 'Shows after your next game',
  tierList: 'Shows once you pin a tier list',
  pinned: 'Shows once you post a clip',
  favorites: 'Pick your four skins',
  signature: 'Shows after a few ranked games',
  friends: 'Shows once someone follows you back',
  champion: 'Pick a champion',
  match: 'Shows after your next game',
  clips: 'Shows from your fourth clip',
  builds: 'Shows once you share a build',
  season: 'Shows after a few ranked games',
}

const on = computed(() => list.value.filter((s) => s.on))
const off = computed(() => list.value.filter((s) => !s.on))
const order = computed(() => on.value.map((s) => s.key))
const has = (key: ShowcaseKey) =>
  filled(key, props.overview, order.value.includes(key) ? order.value : [...order.value, key])
const locked = (key: ShowcaseKey) => PLUS_SHOWCASES.has(key) && !props.premium
/** The first showcase that has something to show leads the page. */
const leading = computed(() => order.value.find(has))

const announce = ref('')
function place(key: ShowcaseKey, to: number) {
  if (to < 0 || to >= on.value.length) return
  list.value = moveShowcase(list.value, key, to)
  announce.value = `${SHOWCASE_NAMES[key]}, place ${to + 1} of ${on.value.length}`
  emit('show', key)
}

/* Drag: the line follows the pointer from place to place, the page with it once dropped. */
const dragging = ref<ShowcaseKey | null>(null)
function over(key: ShowcaseKey) {
  if (!dragging.value || dragging.value === key) return
  list.value = moveShowcase(list.value, dragging.value, order.value.indexOf(key))
}
function dropped() {
  if (dragging.value) emit('show', dragging.value)
  dragging.value = null
}

const root = ref<HTMLElement | null>(null)
/** The picked game may sit far down its list: it opens on it. */
async function toPicked() {
  await nextTick()
  const picked = root.value?.querySelector<HTMLElement>('.pf-games-pick [aria-checked="true"]')
  if (picked) picked.parentElement!.scrollTop = picked.offsetTop - picked.parentElement!.offsetTop
}
onMounted(toPicked)
const focus = async (selector: string) => {
  await nextTick()
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}
function gripKey(event: KeyboardEvent, key: ShowcaseKey) {
  const at = order.value.indexOf(key)
  const to =
    event.key === 'ArrowUp'
      ? at - 1
      : event.key === 'ArrowDown'
        ? at + 1
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? on.value.length - 1
            : null
  if (to === null) return
  event.preventDefault()
  place(key, to)
  void focus(`[data-grip="${key}"]`)
}

function add(key: ShowcaseKey) {
  const entry = list.value.find((s) => s.key === key)
  const pick: Partial<Showcase> = {}
  // Something to look at from the start: the most played champion, the best game lately.
  if (key === 'champion' && !entry?.champion) {
    pick.champion =
      props.customize.champions[0]?.championId ?? props.customize.fallbackChampion ?? undefined
  }
  if (key === 'match' && !entry?.match) pick.match = bestGame(props.overview.games)?.matchId
  list.value = switchShowcase(list.value, key, true, pick)
  announce.value = `${SHOWCASE_NAMES[key]} added`
  emit('show', key)
  if (key === 'favorites' && !props.overview.favorites.length) emit('skins')
  void focus(`[data-grip="${key}"]`)
  if (key === 'match') void toPicked()
}
function remove(key: ShowcaseKey) {
  list.value = switchShowcase(list.value, key, false)
  announce.value = `${SHOWCASE_NAMES[key]} taken off`
  void focus(`[data-add="${key}"]`)
}
function choose(key: ShowcaseKey, pick: Partial<Showcase>, look = true) {
  list.value = pickShowcase(list.value, key, pick)
  if (look) emit('show', key)
}

/* The favourite champion: the ones they play first, any other through the search. */
const query = ref('')
const champions = computed(() => {
  const words = query.value.split(/\s+/).map(fold).filter(Boolean)
  if (!words.length) {
    const own = props.customize.champions.slice(0, 14).map((c) => c.championId)
    const picked = list.value.find((s) => s.key === 'champion')?.champion
    return picked && !own.includes(picked) ? [picked, ...own.slice(0, 13)] : own
  }
  return Object.entries(props.names)
    .filter(([, name]) => words.every((w) => fold(name).includes(w)))
    .slice(0, 14)
    .map(([id]) => Number(id))
})
/* The best game: the latest ones, with the one picked before, however old. */
const games = computed(() => {
  const latest = props.overview.games?.games ?? []
  const picked = props.overview.match
  const all =
    picked && !latest.some((g) => g.matchId === picked.matchId) ? [picked, ...latest] : latest
  return all.filter((g) => !g.durationSec || g.durationSec >= 300)
})
</script>

<template>
  <div ref="root" class="pf-list">
    <ul class="pf-shows" aria-label="On your profile">
      <li
        v-for="(s, i) in on"
        :key="s.key"
        class="pf-show"
        :class="{ dragging: dragging === s.key }"
        @dragover.prevent="over(s.key)"
        @drop.prevent="dropped"
      >
        <div class="pf-row" draggable="true" @dragstart="dragging = s.key" @dragend="dropped">
          <button
            type="button"
            class="pf-grip"
            :data-grip="s.key"
            :aria-label="`Move ${SHOWCASE_NAMES[s.key]}, place ${i + 1} of ${on.length}: arrow up or down`"
            @keydown="gripKey($event, s.key)"
          >
            <Icon name="grip" :size="15" />
          </button>
          <span class="pf-sl">
            {{ SHOWCASE_NAMES[s.key] }}
            <small v-if="!has(s.key)">{{ EMPTY[s.key] }}</small>
            <small v-else-if="s.key === leading">Leads your profile</small>
          </span>
          <button v-if="s.key === 'favorites'" type="button" class="btn sm" @click="emit('skins')">
            Choose
          </button>
          <span class="pf-nudge">
            <button
              type="button"
              class="btn sm ico"
              :disabled="i === 0"
              :aria-label="`Move ${SHOWCASE_NAMES[s.key]} up`"
              @click="place(s.key, i - 1)"
            >
              <Icon name="up" />
            </button>
            <button
              type="button"
              class="btn sm ico"
              :disabled="i === on.length - 1"
              :aria-label="`Move ${SHOWCASE_NAMES[s.key]} down`"
              @click="place(s.key, i + 1)"
            >
              <Icon name="down" />
            </button>
          </span>
          <button
            type="button"
            class="pf-x"
            :aria-label="`Take ${SHOWCASE_NAMES[s.key]} off your profile`"
            title="Take off"
            @click="remove(s.key)"
          >
            <Icon name="x" :size="16" />
          </button>
        </div>

        <div v-if="s.key === 'champion'" class="pf-pick">
          <label class="skn-search pf-bd-find">
            <Icon name="search" />
            <span class="skn-vh">Search a champion</span>
            <input
              v-model="query"
              type="search"
              placeholder="Search a champion"
              maxlength="40"
              autocomplete="off"
              spellcheck="false"
              @keydown.esc.stop="query = ''"
            />
          </label>
          <div v-if="champions.length" class="pf-champs">
            <button
              v-for="id in champions"
              :key="id"
              type="button"
              :aria-pressed="s.champion === id"
              :aria-label="names[id]"
              :title="names[id]"
              @click="choose('champion', { champion: id })"
            >
              <img :src="champIcon(id)" alt="" width="40" height="40" loading="lazy" />
            </button>
          </div>
          <p v-else-if="query.trim()" class="pf-note">No champion by that name.</p>
          <label class="pf-in">
            <span class="pf-el"
              ><span class="meta">Why this one?</span
              ><span class="meta num"
                >{{ (s.note ?? '').length }} / {{ PROFILE_LIMITS.note }}</span
              ></span
            >
            <input
              :value="s.note ?? ''"
              :maxlength="PROFILE_LIMITS.note"
              autocomplete="off"
              @input="
                choose('champion', { note: ($event.target as HTMLInputElement).value }, false)
              "
            />
          </label>
        </div>

        <div v-else-if="s.key === 'match' && games.length" class="pf-pick">
          <div class="pf-games-pick" role="radiogroup" aria-label="Best game">
            <button
              v-for="g in games"
              :key="g.matchId"
              type="button"
              role="radio"
              :aria-checked="s.match === g.matchId"
              @click="choose('match', { match: g.matchId })"
            >
              <Frame :src="champIcon(g.champion)" size="xs" :width="28" :height="28" />
              <b class="num">{{ g.kills }} / {{ g.deaths }} / {{ g.assists }}</b>
              <span :class="g.win ? 'w' : 'l'">{{ g.win ? 'Win' : 'Loss' }}</span>
              <span class="meta num">{{ dayOf(g.startMs) }}</span>
              <Icon v-if="s.match === g.matchId" name="check" :size="16" />
            </button>
          </div>
        </div>
      </li>
    </ul>

    <section v-if="off.length" class="pf-es" aria-labelledby="pf-add-label">
      <div class="pf-el"><b id="pf-add-label">Add to your profile</b></div>
      <ul class="pf-adds">
        <li v-for="s in off" :key="s.key">
          <span class="pf-sl">
            {{ SHOWCASE_NAMES[s.key] }}
            <small
              v-if="!locked(s.key) && s.key !== 'champion' && !has(s.key) && s.key !== 'match'"
              >{{ EMPTY[s.key] }}</small
            >
          </span>
          <span v-if="PLUS_SHOWCASES.has(s.key)" class="pf-plus">Invade+</span>
          <button
            type="button"
            class="btn sm"
            :data-add="s.key"
            :disabled="locked(s.key)"
            :aria-label="`Add ${SHOWCASE_NAMES[s.key]}`"
            @click="add(s.key)"
          >
            Add
          </button>
        </li>
      </ul>
    </section>
    <p class="skn-vh" aria-live="polite">{{ announce }}</p>
  </div>
</template>
