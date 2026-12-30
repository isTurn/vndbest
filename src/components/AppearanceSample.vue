<script setup>
import { options } from '@/utils/storage/options'
import { useWords } from '@/composables/useWords'
import { Icon } from '@iconify/vue'
const w = useWords()
</script>
<template>
  <div class="sample" :aria-label="w('外观预览','Preview','プレビュー')">
    <div class="card">
      <div class="jacket"><Icon icon="lucide:book-open" class="size-6" /></div>
      <div class="min-w-0">
        <small>{{ w('卡片预览','Card preview','カードプレビュー') }}</small>
        <h3>{{ w('星海彼岸','Beyond the Stars','星の海の向こう') }}</h3>
        <div v-if="options.subtitles">{{ w('星の海の向こう','星の海の向こう','Beyond the Stars') }}</div>
        <div class="facts">
          <span v-if="options.rating">★ 8.42</span><span v-if="options.personalRating">♡ 9.0</span>
          <span v-if="options.length">12 h</span><span v-if="options.date">2025-08-29</span>
          <small v-if="options.badges">{{ w('游玩中','Playing','プレイ中') }}</small>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.card { -webkit-backdrop-filter: var(--panel-filter, none); backdrop-filter: var(--panel-filter, none); }
.sample { padding: clamp(.45rem, 3cqi, var(--space)); border-radius: 1.1rem; background: linear-gradient(rgb(0 0 0 / var(--bg-shade)),rgb(0 0 0 / var(--bg-shade))), linear-gradient(120deg, var(--accent-soft),var(--accent)); }
.card { display: flex; gap: clamp(.45rem, 3cqi, var(--space)); align-items: center; padding: clamp(.55rem, 3cqi, var(--card-pad)); border-radius: var(--card-radius, .95rem); background: var(--surface); background: color-mix(in srgb, var(--surface) var(--panel-opacity), transparent); font-size: .82rem; line-height: var(--text-space); font-weight: var(--text-weight); color: var(--muted); overflow-wrap: anywhere; }
.jacket { width: min(30%, calc(4.5rem * var(--cover-scale))); flex: none; display: grid; place-items: center; aspect-ratio: 3/4; background: linear-gradient(140deg, var(--accent-soft) 30%, var(--accent)); color: var(--accent-ink); border-radius: .6rem; }
h3 { font-size: 1rem; color: var(--ink); font-weight: 650; }
.facts { display: flex; gap: .55rem; flex-wrap: wrap; margin-top: .4rem; }
small { color: var(--accent-ink); font-weight: 600; font-size: .75rem; }
@container settings (max-width: 17rem) {
  .jacket { width: 22%; align-self: start; }
  .card { line-height: 1.4; }
  .facts { gap: .15rem .5rem; }
}
</style>
