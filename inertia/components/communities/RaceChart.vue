<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import ChampArt from './ChampArt.vue'
import { monotone } from '../../lib/rd_curve.js'
import {
  lpSteps,
  rankWord,
  seriesOf,
  signedLp,
  spread,
  type Challenge,
  type ChallengePlayer,
} from '../../lib/community.js'

/**
 * The race: the LP each player won since the start, day by day. One line is violet, the visitor's
 * (else the leader's); the others stay grey until their name is pointed at. Names sit at the end
 * of their lines, spread so none covers another.
 */
const props = defineProps<{ challenge: Challenge; players: ChallengePlayer[]; now: number }>()

const box = ref<HTMLElement>()
const width = ref(0)
let watcher: ResizeObserver | undefined
onMounted(() => {
  watcher = new ResizeObserver(([entry]) => (width.value = Math.round(entry.contentRect.width)))
  if (box.value) watcher.observe(box.value)
})
onBeforeUnmount(() => watcher?.disconnect())

const fade = `race-${useId()}`
const keyOf = (p: ChallengePlayer) => `${p.name}#${p.tag}`
const pointed = ref<string | null>(null)

/** Names at the end of the lines: the first ones, and always the visitor's. */
const LABELS = 13
const TOP = 22
const FOOT = 34

const ranked = computed(() => props.players.filter((p) => p.gain !== null))
const main = computed(() => ranked.value.find((p) => p.you) ?? ranked.value[0] ?? null)

const chart = computed(() => {
  const phone = width.value < 700
  const c = props.challenge
  const list = ranked.value
  const named = list.filter((p, i) => i < LABELS || p.you).slice(0, LABELS + 1)
  const step = phone ? 32 : 44
  const height = Math.max(phone ? 380 : 480, named.length * step + 40)
  const right = width.value - (phone ? 74 : 270)
  const until = Math.max(c.startsAt + 1, Math.min(props.now, c.endsAt))
  const lines = list.map((p) => ({ p, key: keyOf(p), points: seriesOf(c, p, props.now) }))
  const values = lines.flatMap((l) => l.points.map((x) => x.lp))
  const lo = Math.min(0, ...values)
  const hi = Math.max(50, ...values)
  const pad = (hi - lo) * 0.04
  const x = (at: number) => ((at - c.startsAt) / (until - c.startsAt)) * right
  const y = (lp: number) =>
    TOP + ((hi + pad - lp) / (hi + pad - (lo - (lo < 0 ? pad : 0)))) * (height - TOP - FOOT)
  const zero = y(0)
  const drawn = lines.map((l) => {
    const points = l.points.map((v) => [x(v.at), y(v.lp)] as const)
    const end = points[points.length - 1]
    return {
      ...l,
      path: monotone(points),
      area: `${monotone(points)}L${end[0].toFixed(1)} ${zero.toFixed(1)}L0 ${zero.toFixed(1)}Z`,
      end: end[1],
    }
  })
  const ends = named
    .map((p) => drawn.find((l) => l.p === p)!)
    .sort((a, b) => a.end - b.end || (b.p.gain ?? 0) - (a.p.gain ?? 0))
  const at = spread(
    ends.map((l) => l.end),
    step,
    TOP,
    height - 16
  )
  // One date a few days apart, the last one said as today.
  const days = c.dates.length
  const shown = c.ends.filter((e) => e <= until).length
  const every = Math.max(1, Math.ceil(shown / (phone ? 3 : 7)))
  const dates = Array.from({ length: Math.ceil((shown + 1) / every) }, (_, i) => i * every)
    .filter((i) => i < days)
    .map((i) => ({ text: c.dates[i], x: i ? x(c.ends[i - 1]) : 0 }))
    .filter((d, i) => !i || d.x < right - 64)
  return {
    phone,
    height,
    right,
    zero,
    lines: drawn,
    labels: ends.map((l, i) => ({ ...l, at: at[i] })),
    steps: lpSteps(lo, hi, phone ? 4 : 6).map((lp) => ({ lp, y: y(lp) })),
    dates,
    join: phone ? 34 : 60,
  }
})
const last = computed(() => (props.challenge.status === 'done' ? 'The end' : 'Now'))
/** The grey lines first, the one that matters on top. */
const ordered = computed(() => {
  const top = (key: string) =>
    key === pointed.value ? 2 : main.value && key === keyOf(main.value) ? 1 : 0
  return [...chart.value.lines].sort((a, b) => top(a.key) - top(b.key))
})
</script>

<template>
  <div
    ref="box"
    class="cm-race"
    :class="{ ready: width > 0 }"
    :style="width ? { height: `${chart.height}px` } : undefined"
  >
    <template v-if="width > 0">
      <svg :viewBox="`0 0 ${width} ${chart.height}`" role="img" aria-label="LP won day by day">
        <defs>
          <linearGradient :id="fade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stop-color="var(--v500)" stop-opacity="0.26" />
            <stop offset="1" stop-color="var(--v500)" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g v-for="s in chart.steps" :key="s.lp">
          <path class="gr" :class="{ z: s.lp === 0 }" :d="`M0 ${s.y}H${chart.right}`" />
          <text v-if="s.lp !== 0" x="0" :y="s.y - 7">{{ signedLp(s.lp) }} LP</text>
        </g>
        <text
          v-for="(d, i) in chart.dates"
          :key="d.text"
          :x="d.x"
          :y="chart.height - 8"
          :text-anchor="i ? 'middle' : 'start'"
        >
          {{ d.text }}
        </text>
        <text :x="chart.right" :y="chart.height - 8" text-anchor="end">{{ last }}</text>
        <template v-for="l in ordered" :key="l.key">
          <path
            v-if="main && l.key === keyOf(main)"
            class="ar"
            :d="l.area"
            :fill="`url(#${fade})`"
          />
          <path
            class="ln"
            :class="{ me: main && l.key === keyOf(main), hi: l.key === pointed }"
            :d="l.path"
          />
        </template>
        <g v-for="l in chart.labels" :key="l.key">
          <path
            class="jo"
            :class="{ me: main && l.key === keyOf(main), hi: l.key === pointed }"
            :d="`M${chart.right} ${l.end}C${chart.right + chart.join * 0.45} ${l.end} ${chart.right + chart.join * 0.5} ${l.at} ${chart.right + chart.join - 6} ${l.at}`"
          />
          <circle
            :cx="chart.right"
            :cy="l.end"
            :r="main && l.key === keyOf(main) ? 4.5 : 3"
            :class="{ me: main && l.key === keyOf(main), hi: l.key === pointed }"
          />
        </g>
      </svg>
      <button
        v-for="l in chart.labels"
        :key="l.key"
        type="button"
        class="e"
        :class="{ me: main && l.key === keyOf(main), hi: l.key === pointed }"
        :style="{ left: `${chart.right + chart.join}px`, top: `${l.at}px` }"
        :aria-label="`${l.p.name}, ${signedLp(l.p.gain ?? 0)} LP`"
        @mouseenter="pointed = l.key"
        @mouseleave="pointed = null"
        @focus="pointed = l.key"
        @blur="pointed = null"
      >
        <ChampArt :champion="l.p.champion" :icon="l.p.icon" />
        <span v-if="!chart.phone">
          <b class="ell">{{ l.p.name }}</b>
          <small class="num ell"
            >{{ signedLp(l.p.gain ?? 0) }} LP<template v-if="l.p.to"
              >, {{ rankWord(l.p.to) }}</template
            ></small
          >
        </span>
      </button>
    </template>
  </div>
</template>
