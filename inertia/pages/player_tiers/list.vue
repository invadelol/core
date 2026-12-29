<script setup lang="ts">
import { computed, ref } from 'vue'
import { Head, Link, router } from '@inertiajs/vue3'
import { RoleIcon } from '@invadelol/ui'
import SiteLayout from '../../components/SiteLayout.vue'
import ReportSheet from '../../components/clips/ReportSheet.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import FollowButton from '../../components/social/FollowButton.vue'
import Icon from '../../components/ui/Icon.vue'
import TierEditor from '../../components/player_tiers/TierEditor.vue'
import TierRows from '../../components/player_tiers/TierRows.vue'
import { signInHref, useViewer } from '../../lib/account.js'
import { ROLES } from '../../lib/champions.js'
import type { FollowState } from '../../lib/account_types.js'
import { tierApi } from '../../lib/player_tier_api.js'
import {
  championsIn,
  type PickerChampion,
  type PlayerTierList,
  type TierAuthor,
} from '../../lib/player_tiers.js'
import '../../css/clips.css'
import '../../css/player-tiers.css'

/**
 * `/u/<handle>/tierlist/<id>`: a player's own tier list. Its owner edits it in place; anyone else
 * who may see it reads it. What a person says they play, not the site's statistics.
 */
const props = defineProps<{
  list: PlayerTierList | null
  author: TierAuthor
  names: Record<number, string>
  follow: FollowState | null
  /** The owner's: every champion, and theirs first. */
  editor: { userId: string; champions: PickerChampion[]; played: number[] } | null
}>()
const { viewer } = useViewer()

/** The owner looking at it as others do. */
const preview = ref<PlayerTierList | null>(null)
const read = computed(() => (props.editor ? preview.value : props.list))
const named = computed(() =>
  props.editor ? Object.fromEntries(props.editor.champions.map((c) => [c.id, c.name])) : props.names
)
const role = computed(() => ROLES.find((r) => r.lane === read.value?.role) ?? null)
const when = computed(() =>
  read.value
    ? new Date(read.value.updatedAt).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : ''
)
/** Inertia writes the title into `<title>` as it is. */
const title = computed(() =>
  (props.list ? `${props.list.name}, ${props.author.name}’s tier list` : 'New tier list')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
)

const copied = ref(false)
async function share() {
  try {
    await navigator.clipboard.writeText(read.value!.url)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    // The address bar still has it.
  }
}
const reporting = ref(false)
function report() {
  if (!viewer.value) return router.visit(signInHref())
  reporting.value = true
}
const other = computed(() => ({
  title: 'Report this tier list',
  send: (body: Parameters<typeof tierApi.report>[1]) => tierApi.report(props.list!.id, body),
}))
</script>

<template>
  <Head :title="title" />
  <SiteLayout>
    <div class="wrap ptl">
      <TierEditor
        v-if="editor"
        v-show="!preview"
        :list="list"
        :author="author"
        :champions="editor.champions"
        :played="editor.played"
        :user-id="editor.userId"
        @preview="preview = $event"
      />
      <article v-if="read" class="ptl-page">
        <button v-if="preview" type="button" class="btn sm ptl-back" @click="preview = null">
          <Icon name="back" />Back to editing
        </button>
        <header class="ptl-h">
          <div class="ptl-h-t">
            <h1 class="ptl-title">{{ read.name }}</h1>
            <div class="ptl-by">
              <Link class="ptl-author" :href="`/u/${author.handle}`">
                <img v-if="author.avatarUrl" :src="author.avatarUrl" alt="" />
                <span v-else class="none"><Icon name="user" :size="15" /></span>
                <b>{{ author.name }}</b>
              </Link>
              <span v-if="role" class="ptl-role"
                ><RoleIcon :lane="role.lane" :size="15" />{{ role.label }}</span
              >
              <span class="meta">{{ when }}</span>
            </div>
          </div>
          <div class="ptl-acts">
            <FollowButton
              v-if="follow && !editor"
              kind="user"
              :id="author.id"
              :name="author.name"
              :state="follow"
            />
            <button type="button" class="btn" @click="share">
              <Icon :name="copied ? 'check' : 'share'" />{{ copied ? 'Link copied' : 'Share' }}
            </button>
            <button
              v-if="!editor"
              type="button"
              class="btn ico ghost"
              aria-label="Report this tier list"
              title="Report"
              @click="report"
            >
              <Icon name="flag" />
            </button>
          </div>
        </header>
        <TierRows v-if="championsIn(read.rows)" :rows="read.rows" :names="named" />
        <EmptyState v-else title="Nothing in this list yet" icon="list" />
        <Link v-if="!editor" class="more ptl-yours" href="/account/tier-lists/new"
          >Make your own tier list<Icon name="chevr"
        /></Link>
      </article>
    </div>
    <ReportSheet v-if="reporting" :other="other" @close="reporting = false" />
  </SiteLayout>
</template>
