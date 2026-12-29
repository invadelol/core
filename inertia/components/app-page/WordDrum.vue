<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * A word drum: a fixed lead ("Invade") and a column of phrases that rolls one step up every
 * `interval`, the front phrase big and bright, its neighbours dim above and below. Each phrase is a
 * link to its section. It rolls only while it is on screen and the tab is visible; with reduced
 * motion it stands still on the first phrase, and every phrase stays in the page as a link.
 *
 * The lead and the front phrase stay centred together: the row slides by half of what the front
 * phrase leaves empty in its column, so a short phrase does not push the line to the left.
 */
const props = withDefaults(
  defineProps<{
    lead: string
    words: { label: string; href: string }[]
    interval?: number
  }>(),
  { interval: 1900 }
)

const root = ref<HTMLElement | null>(null)
const active = ref(0)
const n = computed(() => props.words.length)
/** Where each phrase stands from the front one: -1 above, 0 front, 1 below, beyond that hidden. */
const place = (i: number) => {
  let d = (i - active.value + n.value) % n.value
  if (d > n.value / 2) d -= n.value
  return d
}

/** How far the row slides right so the lead and the front phrase sit in the middle, in px. */
const shift = ref(0)
const ready = ref(false)
function centre() {
  const col = root.value?.querySelector<HTMLElement>('.ax-drum-col')
  const front = root.value?.querySelectorAll<HTMLElement>('.ax-drum-w')[active.value]
  if (col && front) shift.value = Math.max(0, (col.offsetWidth - front.offsetWidth) / 2)
}
watch(active, centre, { flush: 'post' })

let timer = 0
let seen = false
let io: IntersectionObserver | null = null
const tick = () => {
  if (seen && document.visibilityState === 'visible') active.value = (active.value + 1) % n.value
}
onMounted(() => {
  centre()
  document.fonts?.ready.then(centre)
  window.addEventListener('resize', centre, { passive: true })
  nextTick(() => requestAnimationFrame(() => (ready.value = true)))
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value) return
  io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.4 })
  io.observe(root.value)
  timer = window.setInterval(tick, props.interval)
})
onBeforeUnmount(() => {
  io?.disconnect()
  window.clearInterval(timer)
  window.removeEventListener('resize', centre)
})
</script>

<template>
  <div ref="root" :class="['ax-drum', { ready }]" :style="{ '--shift': `${shift}px` }">
    <span class="ax-drum-lead">{{ lead }}</span>
    <nav class="ax-drum-col" aria-label="What the app does">
      <a
        v-for="(w, i) in words"
        :key="w.href + w.label"
        :href="w.href"
        :class="['ax-drum-w', `d${Math.max(-2, Math.min(2, place(i)))}`]"
        >{{ w.label }}</a
      >
    </nav>
  </div>
</template>
