<script setup lang="ts">
import { computed } from 'vue'
import ChampArt from './ChampArt.vue'
import { TITLES, photoOf, type CommunityPlayer, type CommunityTitle } from '../../lib/community.js'

/** The class photo: who holds which title over the period, each as the champion they play. */
const props = defineProps<{ titles: CommunityTitle[]; players: CommunityPlayer[] }>()
/** Two titles each at most on average: two friends are not seven people. */
const list = computed(() => photoOf(props.titles, Math.min(7, props.players.length * 2)))
</script>

<template>
  <ul class="cm-photo" :style="{ '--n': list.length }">
    <li v-for="t in list" :key="t.id">
      <span class="t-pic">
        <ChampArt
          shape="tall"
          :champion="players[t.player].champion"
          :icon="players[t.player].icon"
        />
        <span class="t-fig">
          <strong class="num">{{ TITLES[t.id].figure(t.value) }}</strong>
          <small>{{ TITLES[t.id].of }}</small>
        </span>
      </span>
      <b>{{ TITLES[t.id].name }}</b>
      <span class="ell" :class="{ me: players[t.player].you }">{{ players[t.player].name }}</span>
    </li>
  </ul>
</template>
