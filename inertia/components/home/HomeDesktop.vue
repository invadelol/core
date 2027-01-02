<script setup lang="ts">
import Glyph from '../ui/Glyph.vue'
import DownloadApp from '../DownloadApp.vue'
import '../../css/app-nudge.css'

/**
 * The desktop app on the home, right under the search, in one card: what it is, the way to it,
 * and the app's own window with one in-game overlay over its corner (css/app-nudge.css).
 */
</script>

<template>
  <section class="hd" aria-labelledby="hd-title">
    <div class="hd-t">
      <Glyph :h="22" />
      <h2 id="hd-title">Invade for desktop</h2>
      <p>Live stats over your game, scouting in champ select, and every game scored as it ends.</p>
      <DownloadApp track="home_top" marks />
      <p class="hd-free">Free, no account needed</p>
    </div>
    <div class="hd-art" aria-hidden="true">
      <span class="hd-win iv-dark"
        ><img
          :src="'/app-page/home-0313-1280.webp'"
          :srcset="'/app-page/home-0313-1280.webp 1280w, /app-page/home-0313-2560.webp 2560w'"
          sizes="(max-width: 767px) 600px, 700px"
          width="1280"
          height="800"
          alt=""
          decoding="async"
      /></span>
      <img
        class="hd-ov"
        :src="'/app-page/v2/ov-perf@2x.webp'"
        width="496"
        height="490"
        alt=""
        decoding="async"
      />
    </div>
  </section>
</template>
