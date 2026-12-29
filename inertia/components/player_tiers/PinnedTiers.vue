<script setup lang="ts">
import { Link } from '@inertiajs/vue3'
import { RoleIcon } from '@invadelol/ui'
import { champIconUrl } from '../../lib/champions.js'
import type { PinnedTierList } from '../../lib/player_tiers.js'
import '../../css/player-tiers.css'

/**
 * The tier list a person pinned on their profile: their first row big and named, the next ones a
 * line each. Read in a glance, in the profile's narrow column or on a phone; the whole list is
 * one click away. Needs nothing but its list.
 */
const props = defineProps<{ list: PinnedTierList }>()

/** The first row's portraits, and the small ones of a line, that always fit. */
const BIG = 5
const SMALL = 6
const cut = (row: PinnedTierList['rows'][number], max: number) => {
  const shown = row.champions.slice(0, row.total > max ? max - 1 : max)
  return { shown, rest: row.total - shown.length }
}
const path = () => new URL(props.list.url, 'https://invade.lol').pathname
</script>

<template>
  <section class="ptl-pin" :aria-label="`Tier list: ${list.name}`">
    <div class="ptl-pin-h">
      <h2>
        <Link :href="path()"
          ><RoleIcon v-if="list.role" :lane="list.role" :size="16" /><span class="ell">{{
            list.name
          }}</span></Link
        >
      </h2>
      <Link class="meta" :href="path()">Full tier list</Link>
    </div>
    <template v-for="(row, i) in list.rows" :key="i">
      <div v-if="i === 0" class="ptl-pin-first">
        <h3 class="ell">{{ row.name }}</h3>
        <ul>
          <li v-for="c in cut(row, BIG).shown" :key="c.id">
            <img :src="champIconUrl(c.id)" alt="" loading="lazy" />
            <span class="ell">{{ c.name }}</span>
          </li>
          <li v-if="cut(row, BIG).rest" class="more num">+{{ cut(row, BIG).rest }}</li>
        </ul>
      </div>
      <div v-else class="ptl-pin-row">
        <h3 class="ell">{{ row.name }}</h3>
        <ul>
          <li v-for="c in cut(row, SMALL).shown" :key="c.id">
            <img :src="champIconUrl(c.id)" :alt="c.name" :title="c.name" loading="lazy" />
          </li>
          <li v-if="cut(row, SMALL).rest" class="more num">+{{ cut(row, SMALL).rest }}</li>
        </ul>
      </div>
    </template>
  </section>
</template>
