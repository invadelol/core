<script setup lang="ts">
import { computed } from 'vue'
import { Link, usePage } from '@inertiajs/vue3'
import ErrorPage from '../../components/ErrorPage.vue'
import { signInHref, useViewer } from '../../lib/account.js'
import '../../css/communities.css'

/**
 * What anyone but its members gets for a private community, and everyone for an address that names
 * none: the same page, which does not say which of the two it is. `busy`: too many views at once.
 */
const props = defineProps<{ why: 'missing' | 'busy' }>()
const { viewer } = useViewer()
const page = usePage()
const here = computed(() => page.url)
const words = computed(() =>
  props.why === 'busy'
    ? {
        status: 429,
        title: 'Too many visits at once',
        line: 'This address asked for too many community pages. Try again in a minute.',
      }
    : {
        status: 404,
        title: 'This community is private or doesn’t exist',
        line: viewer.value
          ? 'A private one is for its members. Link the League account that is in it to your Invade account, then come back.'
          : 'A private one is for its members. If you are in it, sign in to see it.',
      }
)
</script>

<template>
  <ErrorPage :status="words.status" :title="words.title" :line="words.line">
    <div v-if="why === 'missing'" class="er-acts cm-er">
      <Link v-if="viewer" class="btn pri lg" href="/account/settings">My League accounts</Link>
      <a v-else class="btn pri lg" :href="signInHref(here)">Sign in</a>
    </div>
  </ErrorPage>
</template>
