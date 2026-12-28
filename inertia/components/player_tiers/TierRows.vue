<script setup lang="ts">
import { computed } from 'vue'
import { champIconUrl } from '../../lib/champions.js'
import type { TierRow } from '../../lib/player_tiers.js'

/**
 * A player's tier list as anyone reads it: each row's name and its champions in order, named. What
 * comes first is bigger; empty rows are left out.
 */
const props = defineProps<{ rows: TierRow[]; names: Record<number, string> }>()
const shown = computed(() => props.rows.filter((row) => row.champions.length))
</script>

<template>
  <div class="ptl-read">
    <section v-for="(row, i) in shown" :key="i" class="ptl-r" :data-size="Math.min(i, 3)">
      <h2 class="ptl-rn">{{ row.name }}</h2>
      <ul class="ptl-cs">
        <li v-for="id in row.champions" :key="id" class="ptl-c">
          <img :src="champIconUrl(id)" alt="" loading="lazy" />
          <span class="ell">{{ names[id] }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>
