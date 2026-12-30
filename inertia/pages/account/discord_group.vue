<script setup lang="ts">
import { computed } from 'vue'
import { Head } from '@inertiajs/vue3'
import AuthScene from '../../components/account/AuthScene.vue'

/**
 * Back from Discord after adding Invade's bot to a server for a group: nothing to do here, the
 * app lists the server's channels on its own. Or why it did not go through.
 */
const props = defineProps<{
  error: 'expired' | 'denied' | 'failed' | 'busy' | null
  group: string | null
  guild: string | null
}>()

const text = computed(() => {
  if (!props.error) {
    return {
      title: `${props.guild} is plugged in`,
      sub: `Go back to Invade and pick the channel ${props.group} posts in.`,
    }
  }
  if (props.error === 'denied') {
    return { title: 'The bot was not added', sub: 'Nothing changed. Start again from the app.' }
  }
  if (props.error === 'expired') {
    return {
      title: 'This link has expired',
      sub: 'Links last ten minutes. Start again from the app.',
    }
  }
  return {
    title: 'That did not go through',
    sub: 'Discord did not answer in time. Try again from the app in a minute.',
  }
})
</script>

<template>
  <Head :title="text.title" />
  <AuthScene :mood="error ? 'ask' : 'done'">
    <h1 class="au-h">{{ text.title }}</h1>
    <p class="au-sub">{{ text.sub }}</p>
  </AuthScene>
</template>
