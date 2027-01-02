<script setup lang="ts">
import { championName, profileIcon } from '../../lib/assets.js'

/**
 * A player drawn as the champion they play most: its square (`tile`), its tall loading picture
 * (`tall`) or its wide splash (`wide`), whichever fits the frame. Without a stored game, their
 * profile icon takes the frame. The frame's size comes from the stylesheet.
 */
withDefaults(
  defineProps<{
    champion: number | null
    icon: number
    shape?: 'tile' | 'tall' | 'wide'
    eager?: boolean
  }>(),
  { shape: 'tile', eager: false }
)
const SRC = {
  tile: (id: number) => `/cdn/tile/${id}.jpg`,
  tall: (id: number) => `/cdn/loading/${id}.jpg`,
  wide: (id: number) => `/cdn/centered/${id}.jpg?w=960`,
}
</script>

<template>
  <span class="cm-art" :class="[shape, { icon: !champion }]">
    <img
      :src="champion ? SRC[shape](champion) : profileIcon(icon)"
      :alt="champion ? championName(champion) : ''"
      :loading="eager ? undefined : 'lazy'"
      decoding="async"
    />
  </span>
</template>
