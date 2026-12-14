<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Icon from './ui/Icon.vue'
import OsMark from './ui/OsMark.vue'
import { detectDesktopTarget, type DesktopPlatform } from '../lib/platform.js'
import '../css/app-nudge.css'

/**
 * The desktop app's two download buttons: the computer's installer in violet first, the other
 * system beside it. The server and the first paint assume Windows (most players); a Mac swaps
 * them once the page runs, an Intel Mac gets its own installer.
 *
 * A phone cannot install it: there the buttons become one that hands the page's link to the
 * phone's share sheet (or copies it), so the player opens it later on the computer. `facts` adds
 * the line that answers "is it safe" under the buttons; `solo` leaves the other system out where
 * room is short; `quiet` draws it as a plain button; `marks` names the systems by their marks
 * instead of their words ("Download" under the computer's mark, the other mark alone beside it).
 */
const props = withDefaults(
  defineProps<{
    size?: 'lg' | 'sm'
    track?: string
    facts?: boolean
    solo?: boolean
    quiet?: boolean
    marks?: boolean
  }>(),
  { size: 'lg', track: 'app', facts: false, solo: false, quiet: false, marks: false }
)

const target = ref<DesktopPlatform | null | undefined>(undefined)
const phone = ref(false)
const sent = ref<'copied' | null>(null)
onMounted(async () => {
  target.value = await detectDesktopTarget()
  phone.value = target.value === null && window.matchMedia('(pointer: coarse)').matches
})
const mac = computed(() => target.value === 'mac-arm' || target.value === 'mac-intel')
const macHref = computed(
  () => `/download/${target.value === 'mac-intel' ? 'mac-intel' : 'mac-arm'}`
)

/** The app's page, marked so these visits can be told from the others. */
async function send() {
  const url = `${location.origin}/app?ref=phone`
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Invade for desktop', url })
      return
    }
    await navigator.clipboard.writeText(url)
    sent.value = 'copied'
    setTimeout(() => (sent.value = null), 2400)
  } catch {
    /* The share sheet was closed: nothing to say. */
  }
}
/** The violet button, or a plain one. */
const main = computed(() => (props.quiet ? [] : ['pri']))
const FACTS = ['Free', 'No account', 'Nothing injected in the game']
</script>

<template>
  <span class="dl-wrap">
    <span v-if="phone" class="row dl-app">
      <button
        type="button"
        :class="['btn', size, ...main]"
        :data-track="`${props.track}_send_link`"
        @click="send"
      >
        <Icon :name="sent ? 'check' : 'share'" :size="16" />{{
          sent ? 'Link copied' : 'Send the link to my PC'
        }}
      </button>
    </span>
    <span v-else class="row dl-app">
      <template v-if="mac">
        <a
          :class="['btn', size, ...main]"
          :href="macHref"
          :data-track="`${props.track}_download_mac`"
          ><template v-if="marks"><OsMark os="mac" :size="17" />Download</template
          ><template v-else><Icon name="download" :size="16" />Download for macOS</template></a
        >
        <a
          v-if="!solo"
          :class="['btn', size, { ico: marks }]"
          href="/download/windows"
          :aria-label="marks ? 'Download for Windows' : undefined"
          :data-track="`${props.track}_download_windows`"
          ><OsMark v-if="marks" os="windows" :size="16" /><template v-else>Windows</template></a
        >
      </template>
      <template v-else>
        <a
          :class="['btn', size, ...main]"
          href="/download/windows"
          :data-track="`${props.track}_download_windows`"
          ><template v-if="marks"><OsMark os="windows" :size="16" />Download</template
          ><template v-else><Icon name="download" :size="16" />Download for Windows</template></a
        >
        <a
          v-if="!solo"
          :class="['btn', size, { ico: marks }]"
          :href="macHref"
          :aria-label="marks ? 'Download for macOS' : undefined"
          :data-track="`${props.track}_download_mac`"
          ><OsMark v-if="marks" os="mac" :size="17" /><template v-else>macOS</template></a
        >
      </template>
    </span>
    <span v-if="phone" class="dl-facts">Invade runs on Windows and macOS.</span>
    <span v-else-if="facts" class="dl-facts"
      ><span v-for="f in FACTS" :key="f"><Icon name="check" :size="13" />{{ f }}</span></span
    >
  </span>
</template>
