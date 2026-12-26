<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { Capacitor } from '@capacitor/core'
defineProps([
  'showImageLightbox', 'closeLightbox', 'handleTouchStart', 'handleTouchMove',
  'handleTouchEnd', 'saveImageToPhone', 'savingImage', 'canSaveCurrentLightboxImage',
  'lightboxImagesList', 'prevImage', 'nextImage', 'handleScroll', 'lightboxImageIndex', 'vn',
  'handleLightboxReveal', 'setContainer'
])
const zoom = defineModel('zoom')
const x = ref(0), y = ref(0)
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
      class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 select-none"
      style="touch-action: none;"
      @click="closeLightbox()"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
    >
      <button
        @click.stop="closeLightbox()"
        class="absolute top-4 right-4 z-50 inline-flex h-10 w-10 items-center justify-center rounded-full bg-neutral-800/80 text-white hover:bg-neutral-700 hover:scale-105 active:scale-95 transition cursor-pointer"
      >
        <Icon icon="lucide:x" class="h-5 w-5" />
      </button>

      <!-- 保存到手机按钮 -->
      <button
        v-if="Capacitor.isNativePlatform()"
        @click.stop="saveImageToPhone"
        :disabled="savingImage || !canSaveCurrentLightboxImage"
        class="absolute top-4 right-16 z-50 inline-flex h-10 w-10 items-center justify-center rounded-full bg-neutral-800/80 text-white hover:bg-neutral-700 hover:scale-105 active:scale-95 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Icon v-if="!savingImage" icon="lucide:download" class="h-5 w-5" />
        <Icon v-else icon="lucide:loader" class="h-5 w-5 animate-spin" />
      </button>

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
        class="flex w-full h-[80vh] overflow-x-hidden snap-x snap-mandatory no-scrollbar"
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
          <div v-if="img.title" class="text-center max-w-lg px-4 text-xs text-neutral-300 truncate">
            {{ img.title }}
          </div>
        </div>
      </div>

      <div class="absolute bottom-6 text-[11px] text-neutral-500 text-center">
        <div>{{ lightboxImageIndex + 1 }} / {{ lightboxImagesList.length }}</div>
      </div>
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
</style>
