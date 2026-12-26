<script setup>
import { computed } from 'vue'
import { homeModules } from '@/utils/homeLayout'
const props = defineProps({ layout: { type: Array, required: true } })
const sections = computed(() => props.layout.filter(row => row.enabled && homeModules[row.id]))
</script>
<template>
  <div class="space-y-4">
    <section v-for="section in sections" :key="section.id" class="min-w-0">
      <slot :name="section.id" :section="section" />
    </section>
  </div>
</template>
