<script setup lang="ts">
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'
import Icon from '../ui/Icon.vue'
import ProfileGames from './ProfileGames.vue'
import ClipCards from './ClipCards.vue'
import FavoriteFour from './FavoriteFour.vue'
import SignatureChampions from './SignatureChampions.vue'
import FavoriteChampion from './FavoriteChampion.vue'
import BestGame from './BestGame.vue'
import BuildList from './BuildList.vue'
import FriendRows from './FriendRows.vue'
import SeasonLine from './SeasonLine.vue'
import PinnedTiers from '../player_tiers/PinnedTiers.vue'
import { overviewClips } from '../../lib/profile_view.js'
import {
  SHOWCASE_NAMES,
  type OverviewData,
  type ProfileHead,
  type ShowcaseKey,
} from '../../lib/invade_profile.js'

/**
 * One thing the profile puts forward, under its title. `size` is the room it has: `lead` across
 * the page (the owner's first choice), `wide` or `narrow` in the columns under it. While the owner
 * edits, it can be put first or taken off from here, as from the panel.
 */
const props = defineProps<{
  showcase: ShowcaseKey
  size: 'lead' | 'wide' | 'narrow'
  head: ProfileHead
  overview: OverviewData
  names: Record<number, string>
  /** The main League account's page, for the champions. */
  mainPath: string | null
  editing: boolean
  first: boolean
}>()
const emit = defineEmits<{ front: []; off: [] }>()

const name = computed(() => SHOWCASE_NAMES[props.showcase])
const clips = computed(() => overviewClips(props.overview, props.overview.showcases))
/** Its own tab, when it shows only a part of it. */
const all = computed(() => {
  const { counts, handle } = props.head
  switch (props.showcase) {
    case 'pinned':
      return { href: `/u/${handle}/clips`, count: counts.clips }
    case 'builds':
      return { href: `/u/${handle}/builds`, count: counts.builds }
    case 'friends':
      return { href: `/u/${handle}/friends`, count: counts.friends }
    default:
      return null
  }
})
</script>

<template>
  <section
    :id="`pf-s-${showcase}`"
    class="pf-sec"
    :class="[size, { edit: editing }]"
    :aria-label="name"
  >
    <div v-if="(showcase !== 'games' && showcase !== 'tierList') || editing" class="pf-hr">
      <h2 class="pf-h">{{ name }}</h2>
      <span v-if="editing" class="pf-ctl">
        <button v-if="!first" type="button" class="btn sm" @click="emit('front')">Put first</button>
        <button
          type="button"
          class="btn sm ico"
          :aria-label="`Take ${name} off your profile`"
          title="Take off"
          @click="emit('off')"
        >
          <Icon name="x" />
        </button>
      </span>
      <Link v-else-if="all" class="meta" :href="all.href">All {{ all.count }}</Link>
    </div>

    <ProfileGames
      v-if="showcase === 'games' && overview.games"
      :data="overview.games"
      :names="names"
      :accounts="head.plates.length"
      :owner="head.owner"
      :champions-path="mainPath ? `${mainPath}/champions` : null"
    />
    <PinnedTiers
      v-else-if="showcase === 'tierList' && overview.tierList"
      :list="overview.tierList"
    />
    <ClipCards
      v-else-if="showcase === 'pinned'"
      :clips="clips.pinned"
      :names="names"
      :feature="size"
    />
    <ClipCards v-else-if="showcase === 'clips'" :clips="clips.clips" :names="names" />
    <FavoriteFour
      v-else-if="showcase === 'favorites'"
      :skins="overview.favorites"
      :big="size !== 'narrow'"
    />
    <SignatureChampions
      v-else-if="showcase === 'signature'"
      :champions="overview.signature"
      :puuid-path="mainPath"
    />
    <FavoriteChampion
      v-else-if="showcase === 'champion' && overview.champion"
      :champion="overview.champion"
      :puuid-path="mainPath"
    />
    <BestGame
      v-else-if="showcase === 'match' && overview.match"
      :game="overview.match"
      :names="names"
      :several="head.plates.length > 1"
    />
    <BuildList
      v-else-if="showcase === 'builds'"
      :builds="overview.builds"
      :names="names"
      :compact="size === 'narrow'"
    />
    <FriendRows v-else-if="showcase === 'friends'" :friends="overview.friends" :names="names" />
    <SeasonLine
      v-else-if="showcase === 'season' && overview.season"
      :season="overview.season"
      :height="size === 'lead' ? 150 : 84"
    />
  </section>
</template>
