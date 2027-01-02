<script setup lang="ts">
import { computed, ref } from 'vue'
import { Link } from '@inertiajs/vue3'
import Icon from '../ui/Icon.vue'
import Tabs from '../ui/Tabs.vue'
import DiscordMark from '../header/DiscordMark.vue'
import { profileIcon } from '../../lib/assets.js'
import { daysWord, type CommunityHead } from '../../lib/community.js'

/**
 * The top of a community's pages: its crest and name, who it is (players, its Discord server,
 * the lock of a private one), its two pages, and what a visitor can do: share it, get the app.
 */
const props = defineProps<{ community: CommunityHead; active: 'ranking' | 'challenge' }>()

const path = computed(() => `/community/${props.community.id}`)
const note = computed(() => {
  const c = props.community.challenge
  if (!c) return null
  if (c.status === 'done') return 'over'
  return c.status === 'live' ? daysWord(c.days) : `in ${daysWord(c.days)}`
})
const tabs = computed(() => [
  { key: 'ranking', label: 'Ranking', href: path.value },
  {
    key: 'challenge',
    label: 'Challenge',
    href: `${path.value}/challenge`,
    count: note.value,
  },
])
const letter = computed(() => [...(props.community.name.trim() || '?')][0].toUpperCase())

const copied = ref(false)
async function share() {
  const url = `${location.origin}${props.active === 'challenge' ? `${path.value}/challenge` : path.value}`
  try {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: props.community.name, url })
      return
    }
    await navigator.clipboard.writeText(url)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch {
    // The share sheet was closed, or the clipboard is not allowed: the address bar has it.
  }
}
</script>

<template>
  <header class="cm-bar">
    <span class="cm-crest" :class="community.color ?? 'grey'" aria-hidden="true">
      <img
        v-if="community.crest !== null"
        :src="profileIcon(community.crest)"
        alt=""
        width="56"
        height="56"
      />
      <b v-else>{{ letter }}</b>
    </span>
    <div class="cm-id">
      <h1 :class="{ long: community.name.length > 22 }">{{ community.name }}</h1>
      <p class="meta">
        <span v-if="community.private" class="row"
          ><Icon name="lock" :size="13" />Members only</span
        >
        <span>{{ community.players }} {{ community.players === 1 ? 'player' : 'players' }}</span>
        <span v-if="community.server" class="row cm-srv"
          ><DiscordMark :size="15" /><span class="ell">{{ community.server }}</span></span
        >
      </p>
    </div>
    <Tabs :items="tabs" :active="active" label="Community pages" />
    <span class="cm-acts">
      <button type="button" class="btn" data-track="community_share" @click="share">
        <Icon :name="copied ? 'check' : 'share'" :size="16" />{{ copied ? 'Link copied' : 'Share' }}
      </button>
      <Link class="btn pri" href="/app" prefetch data-track="community_get_app">Get the app</Link>
    </span>
  </header>
</template>
