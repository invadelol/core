<script setup lang="ts">
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'
import type { FavoriteChampion } from '../../lib/invade_profile.js'

/** The champion the owner puts forward: its art, their words about it, their ranked season on it. */
const props = defineProps<{ champion: FavoriteChampion; puuidPath: string | null }>()
const rate = computed(() =>
  Math.round((props.champion.wins / Math.max(1, props.champion.games)) * 100)
)
</script>

<template>
  <div class="pf-fc">
    <img :src="`/cdn/centered/${champion.championId}.jpg?w=960`" alt="" />
    <div class="pf-fc-t">
      <b>{{ champion.name }}</b>
      <p v-if="champion.note">{{ champion.note }}</p>
      <component
        :is="puuidPath ? Link : 'span'"
        v-if="champion.games"
        class="pf-fc-n num"
        :href="puuidPath ? `${puuidPath}/champions` : undefined"
        ><b>{{ champion.games }}</b> ranked {{ champion.games === 1 ? 'game' : 'games' }} this
        season, <b>{{ rate }}%</b> won</component
      >
    </div>
  </div>
</template>
