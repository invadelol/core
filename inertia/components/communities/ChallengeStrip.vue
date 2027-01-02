<script setup lang="ts">
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'
import ChampArt from './ChampArt.vue'
import { daysWord, signedLp, type ChallengeStrip } from '../../lib/community.js'

/** The latest SoloQ challenge on the community's page: both sides, the days left, the way in. */
const props = defineProps<{ id: string; challenge: ChallengeStrip }>()

const c = computed(() => props.challenge)
/** Two teams, or the first two players when each plays alone. */
const sides = computed(() => {
  const list = c.value.players
  if (c.value.teams) {
    return (['a', 'b'] as const).map((t) => ({
      name: c.value.teams![t].name,
      gain: c.value.teams![t].gain,
      faces: list.filter((p) => p.team === t),
    }))
  }
  return list.slice(0, 2).map((p, i) => ({
    name: p.name,
    gain: p.gain,
    faces: list.filter((_, k) => k % 2 === i),
  }))
})
const head = computed(() => {
  if (c.value.status === 'done') return 'It’s over'
  return c.value.status === 'live'
    ? `${daysWord(c.value.days)} left`
    : `Starts in ${daysWord(c.value.days)}`
})
const go = computed(
  () =>
    ({ upcoming: 'See who plays', live: 'See the race', done: 'See the podium' })[c.value.status]
)
</script>

<template>
  <section class="cm-ch" :class="{ solo: !c.teams }" aria-label="SoloQ challenge">
    <div
      v-for="(side, i) in sides"
      :key="i"
      class="cs"
      :class="{ r: i === 1, few: side.faces.length < 4 }"
    >
      <span class="fs">
        <ChampArt
          v-for="p in side.faces"
          :key="p.name"
          shape="tall"
          :champion="p.champion"
          :icon="p.icon"
        />
      </span>
      <span class="tx">
        <b class="ell">{{ side.name }}</b>
        <strong v-if="c.status !== 'upcoming'" class="num"
          >{{ side.gain === null ? '-' : signedLp(side.gain) }}<small>LP</small></strong
        >
      </span>
    </div>
    <div class="mid">
      <h2>{{ head }}</h2>
      <Link class="btn" :href="`/community/${id}/challenge`" prefetch>{{ go }}</Link>
    </div>
  </section>
</template>
