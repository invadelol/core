<script setup lang="ts">
import ChampArt from './ChampArt.vue'
import type { CommunityDuo, CommunityPlayer } from '../../lib/community.js'

/** The pairs who win the most together, three games or more over the period. */
defineProps<{ duos: CommunityDuo[]; players: CommunityPlayer[] }>()
</script>

<template>
  <section v-if="duos.length" class="cm-duos">
    <h2 class="cm-h">Best duos</h2>
    <ul>
      <li v-for="d in duos" :key="d.players.join()">
        <span class="fs"
          ><ChampArt
            v-for="p in d.players"
            :key="p"
            :champion="players[p].champion"
            :icon="players[p].icon"
        /></span>
        <span class="tx">
          <b class="ell">{{ players[d.players[0]].name }}</b>
          <b class="ell">{{ players[d.players[1]].name }}</b>
        </span>
        <span class="rate num">
          <strong>{{ Math.round((d.wins / d.games) * 100) }}%</strong>
          <small>{{ d.wins }} of {{ d.games }}</small>
        </span>
      </li>
    </ul>
  </section>
</template>
