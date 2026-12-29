<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * The Invade score as a big dial to play with: a few example games under it, the dial turning to
 * each one (the arc, its colour and the figure counting to it), drawn like the app's own dial
 * (PerfDial in @invadelol/ui: open at the bottom, red through a muted violet to blue, gold from 80).
 * It steps through the examples by itself while on screen, until a visitor picks one.
 */
const props = defineProps<{
  games: { score: number; label: string; line: string }[]
}>()

const root = ref<HTMLElement | null>(null)
const active = ref(Math.min(1, props.games.length - 1))
const held = ref(false)
const shown = ref(props.games[active.value].score)
const game = computed(() => props.games[active.value])

/** The arc: 250° of a circle of radius 15 on a 40 × 40 box, open at the bottom. */
const R = 15
const LEN = (250 / 360) * 2 * Math.PI * R
const pt = (a: number) => {
  const r = (a * Math.PI) / 180
  return `${(20 + R * Math.cos(r)).toFixed(2)} ${(20 + R * Math.sin(r)).toFixed(2)}`
}
const PATH = `M${pt(145)}A${R} ${R} 0 1 1 ${pt(395)}`
const dash = computed(() => `${(Math.max(3, game.value.score) / 100) * LEN} ${LEN}`)
const STOPS: [number, number[]][] = [
  [12, [255, 93, 110]],
  [42, [134, 124, 200]],
  [76, [76, 155, 255]],
]
const color = computed(() => {
  const s = game.value.score
  if (s >= 80) return 'var(--gold-rgb)'
  if (s <= STOPS[0][0]) return STOPS[0][1].join(' ')
  if (s >= STOPS[2][0]) return STOPS[2][1].join(' ')
  const [[a, c1], [b, c2]] = s < STOPS[1][0] ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]]
  const t = (s - a) / (b - a)
  return c1.map((v, i) => Math.round(v + (c2[i] - v) * t)).join(' ')
})

/** The figure counts from the last score to the new one. */
let raf = 0
watch(
  () => game.value.score,
  (to, from) => {
    cancelAnimationFrame(raf)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.value = to
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700)
      const e = 1 - Math.pow(1 - t, 3)
      shown.value = Math.round(from + (to - from) * e)
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }
)

function pick(i: number) {
  held.value = true
  active.value = i
}

let timer = 0
let seen = false
let io: IntersectionObserver | null = null
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value) return
  io = new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.5 })
  io.observe(root.value)
  timer = window.setInterval(() => {
    if (held.value || !seen || document.visibilityState !== 'visible') return
    active.value = (active.value + 1) % props.games.length
  }, 2600)
})
onBeforeUnmount(() => {
  io?.disconnect()
  window.clearInterval(timer)
  cancelAnimationFrame(raf)
})
</script>

<template>
  <div ref="root" class="ax-dial" :class="{ gold: game.score >= 80 }" :style="{ '--c': color }">
    <div class="ax-dial-face" role="img" :aria-label="`Invade score ${game.score}: ${game.label}`">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <path class="ax-dial-track" :d="PATH" />
        <path class="ax-dial-arc" :d="PATH" :stroke-dasharray="dash" />
      </svg>
      <b>{{ shown }}</b>
      <span class="ax-dial-line">{{ game.line }}</span>
    </div>
    <div class="ax-dial-picks" role="group" aria-label="Example games">
      <button
        v-for="(g, i) in games"
        :key="g.label"
        type="button"
        :class="{ on: i === active }"
        :aria-pressed="i === active"
        @click="pick(i)"
      >
        <span class="n">{{ g.score }}</span>{{ g.label }}
      </button>
    </div>
  </div>
</template>
