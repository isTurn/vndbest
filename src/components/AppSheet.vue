<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { useOverlay } from '@/composables/useOverlay'
import { useWords } from '@/composables/useWords'

const props = defineProps({
  open: Boolean, title: { type: String, required: true }, description: { type: String, default: '' },
  size: { type: String, default: '' }, stable: Boolean, dismissible: { type: Boolean, default: true }
})
const emit = defineEmits(['close'])
const router = useRouter()
const w = useWords()
const panel = ref(null)
const viewport = ref({ height: window.innerHeight, top: 0 })
const drag = ref(0)
const gesture = ref(null)
const dismiss = () => { if (props.dismissible) emit('close') }
watch(() => router.currentRoute.value.fullPath, () => { if (props.open) emit('close') }, { flush: 'post' })
watch(() => props.open, () => { gesture.value = null; drag.value = 0 })
const { layer } = useOverlay(() => props.open, panel, dismiss)
const style = computed(() => ({ zIndex: layer.value, height: viewport.value.height + 'px', top: viewport.value.top + 'px' }))
function resize() {
  viewport.value = { height: window.visualViewport?.height || window.innerHeight, top: window.visualViewport?.offsetTop || 0 }
}
function start(event) {
  if (!props.dismissible || event.button !== 0) return
  gesture.value = { id: event.pointerId, y: event.clientY }
  event.currentTarget.setPointerCapture(event.pointerId)
}
function move(event) { if (gesture.value?.id === event.pointerId) drag.value = Math.max(0, event.clientY - gesture.value.y) }
function end(event) {
  if (gesture.value?.id !== event.pointerId) return
  if (event.type === 'pointerup' && drag.value > 84) dismiss()
  gesture.value = null
  drag.value = 0
}
onMounted(() => { resize(); window.visualViewport?.addEventListener('resize', resize); window.visualViewport?.addEventListener('scroll', resize); window.addEventListener('resize', resize) })
onUnmounted(() => { window.visualViewport?.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('scroll', resize); window.removeEventListener('resize', resize) })
</script>

<template>
  <Teleport to="body">
    <Transition name="app-sheet">
      <div v-if="open" class="ui-overlay" :style="style" @click.self="dismiss">
        <section ref="panel" class="ui-sheet" :class="[{ 'ui-sheet-stable': stable, 'ui-sheet-dragging': gesture }, size && 'ui-sheet-' + size]"
          :style="{ transform: drag ? 'translateY(' + drag + 'px)' : undefined }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
          <div class="ui-sheet-grip" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" aria-hidden="true"><span /></div>
          <header class="ui-sheet-header">
            <div class="min-w-0"><h2>{{ title }}</h2><p v-if="description">{{ description }}</p></div>
            <button type="button" class="ui-icon-button" :disabled="!dismissible" :aria-label="w('关闭','Close','閉じる')" @click="dismiss"><Icon icon="lucide:x" /></button>
          </header>
          <slot />
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
