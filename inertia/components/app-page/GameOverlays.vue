<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '../ui/Icon.vue'
import type { IconName } from '../../lib/icons.js'

/**
 * The in-game overlays on a still of the Rift, with a tab for each under it: a click brings that
 * overlay forward and dims the others, and the scouting sheet (which covers the game) takes the
 * stage alone. It steps through the tabs by itself while on screen, each tab's hairline filling
 * while it waits, until a visitor picks one. With reduced motion it waits for a click.
 */
export interface GameOverlay {
  key: string
  icon: IconName
  title: string
  text: string
  src: string
  srcset: string
  /** Covers the whole game: shown alone. */
  full?: boolean
}

const props = withDefaults(
  defineProps<{
    overlays: GameOverlay[]
    still: { src: string; srcset: string }
    interval?: number
  }>(),
  { interval: 3400 }
)

const root = ref<HTMLElement | null>(null)
const active = ref(0)
const held = ref(false)
const playing = ref(false)
const alone = computed(() => !!props.overlays[active.value]?.full)

let timer: ReturnType<typeof setTimeout> | null = null
let io: IntersectionObserver | null = null
let visible = false
let calm = false

function schedule() {
  if (timer) clearTimeout(timer)
  timer = null
  if (held.value || calm || !visible || document.hidden) {
    playing.value = false
    return
  }
  playing.value = true
  timer = setTimeout(() => {
    active.value = (active.value + 1) % props.overlays.length
    schedule()
  }, props.interval)
}
function pick(i: number) {
  held.value = true
  active.value = i
  schedule()
}
function onKey(e: KeyboardEvent) {
  const n = props.overlays.length
  const i =
    e.key === 'ArrowRight'
      ? (active.value + 1) % n
      : e.key === 'ArrowLeft'
        ? (active.value - 1 + n) % n
        : -1
  if (i < 0) return
  e.preventDefault()
  pick(i)
  root.value?.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus()
}
const onVisibility = () => schedule()

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!root.value) return
  io = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting
      schedule()
    },
    { threshold: 0.45 }
  )
  io.observe(root.value)
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  io?.disconnect()
  if (timer) clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div ref="root" :class="['ax-stage', { playing }]" :style="{ '--wait': `${interval}ms` }">
    <div id="game-scene" :class="['ax-scene', { alone }]" role="tabpanel" :aria-label="overlays[active].title">
      <img
        class="ax-still"
        :src="still.src"
        :srcset="still.srcset"
        sizes="(max-width: 1280px) 100vw, 1216px"
        alt="A game of League of Legends on Summoner's Rift"
        width="1920"
        height="1080"
        loading="lazy"
        decoding="async"
      />
      <img
        v-for="(o, i) in overlays"
        :key="o.key"
        :class="['ax-ov', `ax-g-${o.key}`, { on: i === active, full: o.full }]"
        :src="o.src"
        :srcset="o.srcset"
        :alt="`The ${o.title} overlay`"
        loading="lazy"
        decoding="async"
      />
    </div>
    <div class="ax-steps" role="tablist" aria-label="Overlays" @keydown="onKey">
      <button
        v-for="(o, i) in overlays"
        :key="o.key"
        type="button"
        role="tab"
        aria-controls="game-scene"
        :aria-selected="i === active"
        :tabindex="i === active ? 0 : -1"
        :class="{ on: i === active }"
        @click="pick(i)"
      >
        <i />
        <Icon :name="o.icon" :size="20" />
        <b>{{ o.title }}</b>
        <span>{{ o.text }}</span>
      </button>
    </div>
  </div>
</template>
