<script setup lang="ts">
import { computed } from 'vue'
import Frame from '../ui/Frame.vue'
import { assetUrl, champIcon } from '../../lib/assets.js'
import { clock, dayOf, gamePath, kdaOf, queueName } from '../../lib/profile_games.js'
import type { ProfileGame } from '../../lib/invade_profile.js'

/** The one game the owner picked: what they played, the score, the build, and the way to it. */
const props = defineProps<{
  game: ProfileGame
  names: Record<number, string>
  /** The profile shows several League accounts: the game says which one played it. */
  several: boolean
}>()
const href = computed(() => gamePath(props.game))
const nameOf = (id: number | null) => (id ? (props.names[id] ?? '') : '')
const line = computed(() =>
  [
    queueName(props.game.queueId),
    dayOf(props.game.startMs),
    props.several ? `on ${props.game.account.split('#')[0]}` : null,
  ]
    .filter(Boolean)
    .join(', ')
)
</script>

<template>
  <component
    :is="href ? 'a' : 'div'"
    class="pf-bg"
    :class="game.win ? 'w' : 'l'"
    :href="href ?? undefined"
  >
    <Frame
      :src="champIcon(game.champion)"
      :width="64"
      :height="64"
      size="s"
      :alt="nameOf(game.champion)"
    />
    <span class="pf-bg-k">
      <span class="kda num"
        >{{ game.kills }}<span class="sl">/</span><span class="d">{{ game.deaths }}</span
        ><span class="sl">/</span>{{ game.assists }}</span
      >
      <span class="meta num">{{ kdaOf(game) }} KDA</span>
    </span>
    <span class="pf-bg-i">
      <b
        >{{ game.win ? 'Won' : 'Lost' }} as {{ nameOf(game.champion)
        }}<template v-if="game.opponent"> against {{ nameOf(game.opponent) }}</template></b
      >
      <span class="meta">{{ line }}</span>
    </span>
    <span class="pf-bg-b">
      <span class="sq-it">
        <template v-for="(it, k) in game.items.slice(0, 6)" :key="k"
          ><img v-if="it" :src="assetUrl('item', it)" alt="" loading="lazy" /><i v-else></i
        ></template>
      </span>
      <span v-if="game.durationSec" class="meta num"
        >{{ (game.cs / (game.durationSec / 60)).toFixed(1) }} CS/min,
        {{ clock(game.durationSec) }}</span
      >
    </span>
  </component>
</template>
