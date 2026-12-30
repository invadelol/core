<script setup lang="ts">
import { computed } from 'vue'
import { Head, Link } from '@inertiajs/vue3'
import { RoleIcon } from '@invadelol/ui'
import SiteLayout from '../../components/SiteLayout.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import Icon from '../../components/ui/Icon.vue'
import { champIconUrl } from '../../lib/champions.js'
import {
  TIER_VISIBILITY_WORDS,
  championsIn,
  type PlayerTierList,
  type TierAuthor,
} from '../../lib/player_tiers.js'
import '../../css/player-tiers.css'

/** `/u/<handle>/tier-lists`: a person's tier lists, those this visitor may see. */
const props = defineProps<{
  author: TierAuthor
  owner: boolean
  lists: PlayerTierList[]
  names: Record<number, string>
  /** Lists the owner can still make. */
  room: number
}>()
const title = computed(() =>
  props.owner ? 'Your tier lists' : `${props.author.name}’s tier lists`
)
const FACES = 8
const faces = (list: PlayerTierList) => list.rows.flatMap((r) => r.champions)
const path = (list: PlayerTierList) => `/u/${props.author.handle}/tierlist/${list.id}`
const line = (list: PlayerTierList) => {
  const n = championsIn(list.rows)
  return `${n} ${n === 1 ? 'champion' : 'champions'}`
}
</script>

<template>
  <Head :title="title" />
  <SiteLayout>
    <div class="wrap ptl">
      <header class="ptl-h">
        <div class="ptl-h-t">
          <h1 class="ptl-title">{{ title }}</h1>
          <div class="ptl-by">
            <Link class="ptl-author" :href="`/u/${author.handle}`">
              <img v-if="author.avatarUrl" :src="author.avatarUrl" alt="" />
              <span v-else class="none"><Icon name="user" :size="15" /></span>
              <b>{{ owner ? 'Back to your profile' : author.name }}</b>
            </Link>
          </div>
        </div>
        <div v-if="owner && room > 0 && lists.length" class="ptl-acts">
          <Link class="btn pri" href="/account/tier-lists/new"
            ><Icon name="plus" />New tier list</Link
          >
        </div>
      </header>
      <ul v-if="lists.length" class="ptl-lists">
        <li v-for="list in lists" :key="list.id">
          <Link :href="path(list)">
            <span class="ptl-l-t">
              <b class="ell"
                ><RoleIcon v-if="list.role" :lane="list.role" :size="15" />{{ list.name }}</b
              >
              <span class="meta"
                >{{ line(list)
                }}<template v-if="owner"
                  >, {{ TIER_VISIBILITY_WORDS[list.visibility].toLowerCase() }}</template
                ></span
              >
            </span>
            <span v-if="list.pinned" class="ptl-l-p">On {{ owner ? 'your' : 'the' }} profile</span>
            <span class="ptl-l-f">
              <img
                v-for="id in faces(list).slice(0, FACES)"
                :key="id"
                :src="champIconUrl(id)"
                :alt="names[id]"
                :title="names[id]"
                loading="lazy"
              />
            </span>
          </Link>
        </li>
      </ul>
      <EmptyState
        v-else
        :title="owner ? 'Show what you play' : 'No tier list to show'"
        :line="
          owner
            ? 'Put your champions in rows, share the list or pin it to your profile.'
            : `${author.name} has not shared a tier list.`
        "
        icon="list"
      >
        <Link v-if="owner" class="btn pri" href="/account/tier-lists/new">Make a tier list</Link>
      </EmptyState>
    </div>
  </SiteLayout>
</template>
