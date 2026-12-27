<script setup>
import { computed } from 'vue'
import { homeModules } from '@/utils/homeLayout'
const props = defineProps({ layout: { type: Array, required: true } })
const sections = computed(() => props.layout.filter(row => row.enabled && homeModules[row.id]))
</script>
<template>
  <div class="home-feed">
    <section v-for="section in sections" :key="section.id" class="min-w-0" :class="{ 'col-span-full': section.id === 'stats' || section.id === 'saved' }">
      <slot :name="section.id" :section="section" />
    </section>
  </div>
</template>

<style scoped>
.home-feed { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
@media (min-width: 48rem) {
  .home-feed { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .home-feed section:only-child { grid-column: 1 / -1; }
  .home-feed section > :deep(.panel) { height: 100%; }
}
</style>
