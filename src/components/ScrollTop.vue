<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { options } from '@/utils/storage/options'
import { useWords } from '@/composables/useWords'
const props = defineProps({ preview: Boolean })
const w = useWords()
const visible = ref(false)
let scroll, timer
function check() {
  visible.value = !!scroll && scroll.scrollTop > scroll.clientHeight * 1.5
}
function bind(attempt = 0) {
  clearTimeout(timer)
  scroll?.removeEventListener('scroll', check)
  visible.value = false
  timer = setTimeout(() => {
    const selector = props.preview ? '.detail-pane ion-content' : 'ion-router-outlet > .ion-page:not(.ion-page-hidden) > ion-content'
    scroll = document.querySelector(selector)?.shadowRoot?.querySelector('.inner-scroll')
    if (!scroll && attempt < 20) return bind(attempt + 1)
    scroll?.addEventListener('scroll', check, { passive: true })
    check()
  }, 400)
}
onMounted(bind)
watch(() => props.preview, () => bind())
onUnmounted(() => {
  clearTimeout(timer)
  scroll?.removeEventListener('scroll', check)
})
</script>
<template>
  <button v-if="visible" class="to-top" :aria-label="w('回到顶部','Back to top','先頭へ')"
    @click="scroll?.scrollTo({ top: 0, behavior: options.reduce ? 'instant' : 'smooth' })">
    <Icon icon="lucide:chevron-up" class="size-5" />
  </button>
</template>
<style scoped>
.to-top { position: fixed; bottom: calc(1rem + var(--tab-height) + var(--safe-area-inset-bottom, 0px)); right: max(1rem, var(--safe-right)); z-index: 35; display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 50%; background: var(--surface); color: var(--accent-ink); box-shadow: var(--card-shadow); border: 1px solid var(--line); }
.has-play-timer .to-top { margin-bottom: 4rem; }
</style>
