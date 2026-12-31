<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { computed, nextTick, ref, watch, onUnmounted } from 'vue'
import { useOverlay } from '@/composables/useOverlay'
import { useWords } from '@/composables/useWords'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import { useI18n } from 'vue-i18n'
import { getImageAction } from '@/composables/usePrivacy'
import { prefetchImages, cancelPrefetch } from '@/utils/imagePrefetch'
import { wifi } from '@/utils/network'
import { options } from '@/utils/storage/options'
import expandIcon from '@iconify-icons/lucide/expand'
import { Icon } from '@iconify/vue'
import { Capacitor } from '@capacitor/core'
const props = defineProps([
  'showImageLightbox', 'closeLightbox', 'handleTouchStart', 'handleTouchMove',
  'handleTouchEnd', 'saveImageToPhone', 'savingImage', 'canSaveCurrentLightboxImage',
  'lightboxImagesList', 'prevImage', 'nextImage', 'handleScroll', 'lightboxImageIndex', 'vn',
  'handleLightboxReveal', 'setContainer', 'selectImage'
])
const viewer = ref(null)
const { layer } = useOverlay(() => props.showImageLightbox, viewer, () => props.closeLightbox())
const zoom = defineModel('zoom')
const x = ref(0), y = ref(0)
const w = useWords()
const { t } = useI18n()
const { copyText } = useClipboard()
const { showToast } = useToast()
const shareAvailable = !!navigator.share
const thumbnails = ref(null)
const immersive = ref(false)
const current = computed(() => props.lightboxImagesList[props.lightboxImageIndex])
const size = computed(() => current.value?.dims?.join(' × '))
const prefetch = ref(1)
try { prefetch.value = [0, 1, 2].find(n => String(n) === localStorage.getItem('vndbest_gallery_prefetch')) ?? 1 } catch { /* default */ }
const owner = Symbol('gallery')
const visible = item => getImageAction(item.image || item, item.image ? { type: 'release' } : { context: 'screenshot' }) === 'show'
watch(prefetch, value => {
  try { localStorage.setItem('vndbest_gallery_prefetch', String(value)) } catch { /* session only */ }
})
watch([() => props.showImageLightbox, () => props.lightboxImageIndex, prefetch, wifi, () => options.hdWifi], async ([open, index, count]) => {
  if (!open) {
    immersive.value = false
    cancelPrefetch(owner)
    return
  }
  const urls = !isWindowsClient && options.hdWifi && !wifi.value ? [] : props.lightboxImagesList.slice(index + 1, index + 1 + count).filter(visible).map(item => item.url)
  prefetchImages(urls, { replace: true, owner })
  await nextTick()
  thumbnails.value?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'center' })
})
onUnmounted(() => cancelPrefetch(owner))
async function copy() {
  if (!props.canSaveCurrentLightboxImage) return
  showToast(t(await copyText(current.value.url) ? 'common.copied' : 'common.copy_failed'))
}
async function share() {
  if (!props.canSaveCurrentLightboxImage) return
  try { await navigator.share({ title: current.value.title || props.vn.title, url: current.value.url }) }
  catch (error) { if (error.name !== 'AbortError') await copy() }
}
let origin
watch(zoom, () => { x.value = y.value = 0 })
function startPan(event) {
  const touch = event.touches[0]
  origin = { x: touch.clientX - x.value, y: touch.clientY - y.value }
}
function pan(event) {
  if (!origin || zoom.value <= 1 || event.touches.length !== 1) return
  const touch = event.touches[0]
  const limit = (distance, size) => {
    const max = (zoom.value - 1) * size / 2
    return Math.max(-max, Math.min(max, distance))
  }
  x.value = limit(touch.clientX - origin.x, event.currentTarget.clientWidth)
  y.value = limit(touch.clientY - origin.y, event.currentTarget.clientHeight)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showImageLightbox"
      ref="viewer" tabindex="-1" :style="{ zIndex: layer }" role="dialog" aria-modal="true" :aria-label="w('图片浏览','Gallery','画像ビューア')"
      class="fixed inset-0 flex flex-col items-center justify-center bg-black/95 select-none"

      @click="closeLightbox()"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
    >
      <header class="viewer-bar" @click.stop @touchstart.stop @touchmove.stop @touchend.stop>
        <button class="ml-auto" :aria-pressed="immersive" :aria-label="w('沉浸模式','Immersive mode','全画面')" @click="immersive = !immersive"><Icon :icon="expandIcon" /></button>
        <template v-if="!immersive">
          <button :aria-label="w('复制图片链接','Copy image link','リンクをコピー')" :disabled="!canSaveCurrentLightboxImage" @click="copy"><Icon icon="lucide:copy" /></button>
          <button v-if="shareAvailable" :aria-label="w('分享图片链接','Share image link','リンクを共有')" :disabled="!canSaveCurrentLightboxImage" @click="share"><Icon icon="lucide:share-2" /></button>
          <button v-if="isWindowsClient || Capacitor.isNativePlatform()" :aria-label="w('保存图片','Save image','画像を保存')" @click="saveImageToPhone" :disabled="savingImage || !canSaveCurrentLightboxImage">
            <Icon :icon="savingImage ? 'lucide:loader' : 'lucide:download'" :class="{ 'animate-spin': savingImage }" />
          </button>
        </template>
        <button :aria-label="w('关闭','Close','閉じる')" @click="closeLightbox()"><Icon icon="lucide:x" /></button>
      </header>

      <button 
        v-if="lightboxImagesList.length > 1"
        @click.stop="prevImage"
        class="absolute left-4 z-40 hidden sm:inline-flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800/60 text-white hover:bg-neutral-700 transition"
      >
        <Icon icon="lucide:chevron-left" class="h-6 w-6" />
      </button>

      <button 
        v-if="lightboxImagesList.length > 1"
        @click.stop="nextImage"
        class="absolute right-4 z-40 hidden sm:inline-flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800/60 text-white hover:bg-neutral-700 transition"
      >
        <Icon icon="lucide:chevron-right" class="h-6 w-6" />
      </button>

      <div 
        :ref="setContainer"
        @scroll="handleScroll"
        :class="{ immersive }" class="touch-none flex w-full h-[80vh] overflow-x-hidden snap-x snap-mandatory no-scrollbar"
        @click.stop
      >
        <div
          v-for="(img, idx) in lightboxImagesList"
          :key="idx"
          class="relative flex-shrink-0 w-full h-full flex flex-col items-center justify-center snap-center p-6 space-y-2"
        >
          <!-- 大图容器（overflow-hidden 防止模糊溢出） -->
          <div @dblclick="zoom = zoom === 1 ? 2 : 1" @touchstart="startPan" @touchmove="pan"
            :style="{ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')' }" class="relative max-w-full max-h-[72vh] overflow-hidden rounded-lg border border-neutral-800 shadow-2xl">
            <PrivacyImage v-if="idx === lightboxImageIndex" :key="img.url" :image="img.image || img" :src="img.url" :context="img.image ? 'card' : 'screenshot'" :type="img.image ? 'release' : 'vn'" :alt="img.title || vn.title || 'cover'" class="detail-lightbox-image max-w-full max-h-[72vh] min-w-32 min-h-32" @reveal="handleLightboxReveal" />
          </div>
          <div v-if="img.title && !immersive" class="text-center max-w-lg px-4 text-xs text-neutral-300 truncate">
            {{ img.title }}
          </div>
        </div>
      </div>

      <footer v-if="!immersive" class="viewer-footer" @click.stop @touchstart.stop @touchmove.stop @touchend.stop>
        <div v-if="lightboxImagesList.length > 1" ref="thumbnails" class="viewer-thumbnails">
          <button type="button" v-for="(img, index) in lightboxImagesList" :key="img.url" :aria-label="String(index + 1)" :aria-current="index === lightboxImageIndex" @click="selectImage(index)">
            <img v-if="img.thumbnail && visible(img)" alt="" :src="img.thumbnail" loading="lazy" />
            <span v-else>{{ index + 1 }}</span>
          </button>
        </div>
        <div class="flex justify-center gap-3 items-center flex-wrap">
          <span>{{ lightboxImageIndex + 1 }} / {{ lightboxImagesList.length }}</span><span>{{ size }}</span>
          <label>{{ w('预载','Preload','先読み') }} <select v-model.number="prefetch" class="bg-neutral-800 rounded p-1"><option v-for="n in [0,1,2]" :key="n" :value="n">{{ n }}</option></select></label>
        </div>
      </footer>
    </div>
  </Teleport>
</template>
<style scoped>
.detail-lightbox-image :deep(img) {
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 72vh;
  object-fit: contain;
}
.viewer-bar, .viewer-footer { position: absolute; z-index: 50; color: white; left: var(--safe-left); right: var(--safe-right); padding: .5rem; }
.viewer-bar { top: var(--safe-top, 0); display: flex; gap: .4rem; }
.viewer-bar button { display: grid; place-items: center; height: 2.75rem; width: 2.75rem; background: #222b; border-radius: 50%; cursor: pointer; }
.viewer-bar button:disabled { opacity: .45; }
.viewer-footer { bottom: var(--safe-bottom, 0); font-size: .8rem; background: linear-gradient(transparent, #000b); }
.viewer-thumbnails { display: flex; gap: .5rem; max-width: 100%; width: fit-content; margin: auto auto .5rem; overflow-x: auto; touch-action: pan-x; }
.viewer-thumbnails button { border-radius: .45rem; border: 2px solid transparent; overflow: hidden; width: 3rem; height: 2.75rem; flex-shrink: 0; background: #222; }
.viewer-thumbnails button[aria-current=true] { border-color: white; }
.viewer-thumbnails img { width: 100%; height: 100%; object-fit: cover; }
.immersive { height: 100%; }
.immersive > div { padding: 0; }
.immersive > div > div, .immersive .detail-lightbox-image, .immersive .detail-lightbox-image :deep(img) { max-height: 100dvh; }
@media (max-height: 480px) { .viewer-thumbnails { display: none; } }
</style>
