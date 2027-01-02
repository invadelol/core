<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Icon from './ui/Icon.vue'
import { detectDesktopTarget } from '../lib/platform.js'
import '../css/app-nudge.css'

/**
 * The line above the header, on every page but the app's own: one sentence, the whole of it the
 * download of this computer's installer (the app's page on a phone, which cannot install it).
 * Its cross closes it for good in this browser: the layout reads the choice before the first
 * paint (`html.no-app-line`), so a closed line never flashes.
 */
const KEY = 'invade-app-line'
const href = ref('/download/windows')
onMounted(async () => {
  const target = await detectDesktopTarget()
  href.value = target ? `/download/${target}` : '/app'
})
function close() {
  try {
    localStorage.setItem(KEY, 'closed')
  } catch {
    /* Private mode: closed for this page only. */
  }
  document.documentElement.classList.add('no-app-line')
}
</script>

<template>
  <div class="app-line">
    <a :href="href" data-track="topline_download"
      ><b>Download Invade for free.</b
      ><span class="app-line-long">Your runes and build, set for you in champion select.</span
      ><span class="app-line-go">Get it<Icon name="chevr" :size="14" /></span
    ></a>
    <button type="button" class="app-line-x" aria-label="Close" @click="close">
      <Icon name="x" :size="15" />
    </button>
  </div>
</template>
