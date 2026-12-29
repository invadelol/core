<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * A window of the desktop app that turns through its screens: captures stacked in one frame, the
 * next one wiped in from the right, and a row of tabs under it whose hairline fills while a screen
 * waits its turn. It turns only while on screen and the tab is visible; a click on a tab takes
 * over for good. With reduced motion it waits for a click and swaps at once.
 */
export interface AppScreen {
  key: string
  label: string
  src: string
  srcset: string
  alt: string
}

const props = withDefaults(
  defineProps<{
    screens: AppScreen[]
    /** The first capture is the page's largest paint: load it first, at once. */
    priority?: boolean
    interval?: number
    sizes?: string
    label: string
  }>(),
  { priority: false, interval: 5200, sizes: '(max-width: 1180px) 100vw, 1120px' }
)

const active = ref(0)
/** The screen under the one wiping in, kept until the wipe ends. */
const under = ref<number | null>(null)
const playing = ref(false)
const held = ref(false)
const root = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
let io: IntersectionObserver | null = null
let visible = false
let still = false

const tabId = (i: number) => `${props.label.replace(/\W+/g, '-').toLowerCase()}-tab-${i}`
const panelId = computed(() => `${props.label.replace(/\W+/g, '-').toLowerCase()}-screen`)

function show(i: number) {
  if (i === active.value) return
  under.value = still ? null : active.value
  active.value = i
}
function schedule() {
  if (timer) clearTimeout(timer)
  timer = null
  if (held.value || still || !visible || document.hidden || props.screens.length < 2) {
    playing.value = false
    return
  }
  playing.value = true
  timer = setTimeout(() => {
    show((active.value + 1) % props.screens.length)
    schedule()
  }, props.interval)
}
function pick(i: number) {
  held.value = true
  show(i)
  schedule()
}
function onKey(e: KeyboardEvent) {
  const n = props.screens.length
  const i =
    e.key === 'ArrowRight'
      ? (active.value + 1) % n
      : e.key === 'ArrowLeft'
        ? (active.value - 1 + n) % n
        : -1
  if (i < 0) return
  e.preventDefault()
  pick(i)
  root.value?.querySelector<HTMLElement>(`#${tabId(i)}`)?.focus()
}
const onVisibility = () => schedule()

onMounted(() => {
  still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  io = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting
      schedule()
    },
    { threshold: 0.35 }
  )
  if (root.value) io.observe(root.value)
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  io?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div
    ref="root"
    class="ax-screens"
    :class="{ playing, held }"
    :style="{ '--wait': `${interval}ms` }"
  >
    <div :id="panelId" class="ax-win" role="tabpanel" :aria-labelledby="tabId(active)">
      <img
        v-for="(s, i) in screens"
        :key="s.key"
        :src="s.src"
        :srcset="s.srcset"
        :sizes="sizes"
        :alt="i === active ? s.alt : ''"
        :aria-hidden="i === active ? undefined : 'true'"
        :class="{ on: i === active, under: i === under }"
        :loading="priority && i === 0 ? 'eager' : 'lazy'"
        :fetchpriority="priority && i === 0 ? 'high' : 'low'"
        decoding="async"
        width="1280"
        height="800"
        @transitionend="i === active && (under = null)"
      />
    </div>
    <div class="ax-tabs" role="tablist" :aria-label="label" @keydown="onKey">
      <button
        v-for="(s, i) in screens"
        :id="tabId(i)"
        :key="s.key"
        type="button"
        role="tab"
        :aria-selected="i === active"
        :aria-controls="panelId"
        :tabindex="i === active ? 0 : -1"
        :class="{ on: i === active }"
        @click="pick(i)"
      >
        <span>{{ s.label }}</span
        ><i :key="`${s.key}-${active}`" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
