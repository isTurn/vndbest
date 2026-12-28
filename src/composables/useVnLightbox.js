import { ref, computed, nextTick, onUnmounted, watch } from 'vue'
import { Capacitor, registerPlugin } from '@capacitor/core'

const PhotoGallery = registerPlugin('PhotoGallery')

export function useVnLightbox({ getImageAction, privacySettings, t, showToast, overlay }) {
  // 控制大图查看器的展示
  const showImageLightbox = ref(false)
  const lightboxImageIndex = ref(0) // 记录当前查看的图片索引
  const lightboxImagesList = ref([]) // 大图画廊的数据列表（可以是截图，也可以是封面等）
  const scrollContainer = ref(null) // 滚动容器的 DOM 引用
  const ionContentRef = ref(null) // ion-content 的 DOM 引用
  const lightboxImageOptions = (img) => ({
    context: img?.image ? 'card' : 'screenshot',
    type: img?.image ? 'release' : 'vn'
  })

  const getLightboxImageAction = (img) => getImageAction(img?.image || img, lightboxImageOptions(img))

  // 获取当前大图的 URL
  const currentLightboxImage = computed(() => lightboxImagesList.value[lightboxImageIndex.value] || null)

  const currentLightboxImageUrl = computed(() => currentLightboxImage.value?.url || '')

  // Explicit reveal is scoped to this image, index and current privacy policy.
  const lightboxRevealKey = computed(() => {
    const img = currentLightboxImage.value
    if (!img) return ''
    return `${lightboxImageIndex.value}|${img.url || ''}|${img.image ? 'card:release' : 'screenshot:vn'}|${getLightboxImageAction(img)}|${JSON.stringify(privacySettings)}`
  })

  const revealedLightboxKey = ref('')
  watch(lightboxRevealKey, () => { revealedLightboxKey.value = '' }, { flush: 'sync' })

  const handleLightboxReveal = () => {
    const img = currentLightboxImage.value
    if (!showImageLightbox.value || !img || getLightboxImageAction(img) === 'hide') return
    revealedLightboxKey.value = lightboxRevealKey.value
  }

  const canSaveCurrentLightboxImage = computed(() => {
    const img = currentLightboxImage.value
    if (!img?.url) return false
    const action = getLightboxImageAction(img)
    if (action === 'hide') return false
    if (action === 'show') return true
    return !!revealedLightboxKey.value && revealedLightboxKey.value === lightboxRevealKey.value
  })

  // 点开大图查看器
  const openLightbox = (index, imagesArray) => {
    if (showImageLightbox.value) return
    const selected = imagesArray[index]
    const allowed = imagesArray.filter(img => getLightboxImageAction(img) !== 'hide')
    const selectedIndex = allowed.indexOf(selected)
    if (!selected || selectedIndex < 0) return
    lightboxImagesList.value = allowed
    lightboxImageIndex.value = selectedIndex
    revealedLightboxKey.value = ''
    window.history.pushState({ vnLightbox: true }, '')
    showImageLightbox.value = true

    // 锁定背景滚动（同时处理 body 和 ion-content）
    document.body.style.overflow = 'hidden'
    // Ionic 的实际滚动容器在 ion-content 内部，需要单独禁用
    nextTick(() => {
      if (!showImageLightbox.value) return
      const ionContent = ionContentRef.value?.$el || ionContentRef.value
      if (ionContent) {
        ionContent.style.setProperty('--overflow', 'hidden')
        // 同时禁用 ion-content 内部的滚动容器
        const scrollEl = ionContent.querySelector?.('.inner-scroll, ion-scroll, [class*="scroll"]')
        if (scrollEl) {
          scrollEl.style.overflow = 'hidden'
        }
      }
    })

    // 绑定键盘监听
    window.addEventListener('keydown', handleKeyDown)

    // 等待 DOM 渲染完成后，滚动到过滤后列表中的对应位置
    nextTick(() => {
      scrollToIndex(selectedIndex, 'auto')
    })
  }

  // 关闭大图查看器
  const closeLightbox = (fromPopState = false) => {
    if (!showImageLightbox.value) return

    if (!fromPopState) {
      overlay.ignoreNextPop = true
    }

    showImageLightbox.value = false
    cancelPendingScroll()
    revealedLightboxKey.value = ''
    // 恢复背景滚动
    document.body.style.overflow = ''
    const ionContent = ionContentRef.value?.$el || ionContentRef.value
    if (ionContent) {
      ionContent.style.removeProperty('--overflow')
      const scrollEl = ionContent.querySelector?.('.inner-scroll, ion-scroll, [class*="scroll"]')
      if (scrollEl) {
        scrollEl.style.overflow = ''
      }
    }
    window.removeEventListener('keydown', handleKeyDown)

    if (!fromPopState) {
      window.history.back()
    }
  }

  const getImageSaveInfo = (url) => {
    try {
      const urlPath = new URL(url).pathname
      const rawName = decodeURIComponent(urlPath.split('/').pop() || '')
      const hasExtension = /\.(jpe?g|png|webp|gif)$/i.test(rawName)
      const fileName = hasExtension ? rawName : `vndbest_${Date.now()}.jpg`
      const extension = fileName.split('.').pop()?.toLowerCase()
      const mimeTypeMap = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif'
      }

      return {
        fileName,
        mimeType: mimeTypeMap[extension] || 'image/jpeg'
      }
    } catch {
      return {
        fileName: `vndbest_${Date.now()}.jpg`,
        mimeType: 'image/jpeg'
      }
    }
  }

  // 保存当前截图到手机相册
  const savingImage = ref(false)
  const saveImageToPhone = async () => {
    const url = currentLightboxImageUrl.value
    if (!url || savingImage.value || !canSaveCurrentLightboxImage.value) return

    // 仅在原生平台（Android/iOS）上可用
    if (!Capacitor.isNativePlatform()) {
      showToast(t('vn.lightbox.save_not_supported'), 'error')
      return
    }

    savingImage.value = true
    try {
      const { fileName, mimeType } = getImageSaveInfo(url)
      await PhotoGallery.saveImage({
        url,
        fileName,
        mimeType
      })

      showToast(t('vn.lightbox.save_success'), 'success')
    } catch (err) {
      console.error('保存图片失败:', err)
      showToast(t('vn.lightbox.save_failed'), 'error')
    } finally {
      savingImage.value = false
    }
  }

  // 将容器滚动到对应的图片索引
  // 注意：弹层刚挂载时容器可能还没有布局（clientWidth 为 0），此时滚动会被
  // 忽略，画面停在第一张，等布局完成后再滚动就会看到「从第一张快速翻页过去」
  // 的动画。所以这里用 rAF 轮询等布局就绪，并且用直接赋值 scrollLeft 的方式
  // 做无动画跳转（容器上的 scroll-smooth 会让 scrollTo({behavior:'auto'}) 也走动画）。
  let pendingScrollRaf = 0
  let scrollTimer
  let isProgrammaticScroll = false
  function cancelPendingScroll() {
    cancelAnimationFrame(pendingScrollRaf)
    clearTimeout(scrollTimer)
    isProgrammaticScroll = false
  }
  const scrollToIndex = (index, behavior = 'smooth', attempt = 0) => {
    if (!showImageLightbox.value || !scrollContainer.value) return
    cancelPendingScroll()
    const el = scrollContainer.value
    const containerWidth = el.clientWidth

    if (containerWidth <= 0) {
      // 最多等约 30 帧（约 0.5s），避免异常情况下无限重试
      if (attempt > 30) return
      pendingScrollRaf = requestAnimationFrame(() => scrollToIndex(index, behavior, attempt + 1))
      return
    }

    isProgrammaticScroll = true

    if (behavior === 'auto') {
      // 容器带 scroll-smooth，CSS 的 scroll-behavior 会连 scrollLeft 直接赋值
      // 也走动画，所以这里临时把 scroll-behavior 关掉做真正的瞬时跳转。
      const prevBehavior = el.style.scrollBehavior
      el.style.scrollBehavior = 'auto'
      el.scrollLeft = index * containerWidth
      // 强制读一次布局，确保跳转已经生效
      void el.scrollLeft
      el.style.scrollBehavior = prevBehavior
      pendingScrollRaf = requestAnimationFrame(() => {
        isProgrammaticScroll = false
      })
    } else {
      el.scrollTo({ left: index * containerWidth, behavior })
      scrollTimer = setTimeout(() => {
        isProgrammaticScroll = false
      }, 350)
    }
  }

  // 监听容器滚动事件，实时更新当前图片索引
  const handleScroll = () => {
    if (isProgrammaticScroll || !scrollContainer.value) return
    const scrollLeft = scrollContainer.value.scrollLeft
    const containerWidth = scrollContainer.value.clientWidth
    if (containerWidth > 0) {
      const index = Math.round(scrollLeft / containerWidth)
      if (index !== lightboxImageIndex.value && index >= 0 && index < lightboxImagesList.value.length) {
        lightboxImageIndex.value = index
      }
    }
  }

  // 切换下一张图片
  const nextImage = () => {
    if (lightboxImagesList.value.length === 0) return
    const nextIdx = (lightboxImageIndex.value + 1) % lightboxImagesList.value.length
    lightboxImageIndex.value = nextIdx
    scrollToIndex(nextIdx, 'smooth')
  }

  // 切换上一张图片
  const prevImage = () => {
    if (lightboxImagesList.value.length === 0) return
    const prevIdx = (lightboxImageIndex.value - 1 + lightboxImagesList.value.length) % lightboxImagesList.value.length
    lightboxImageIndex.value = prevIdx
    scrollToIndex(prevIdx, 'smooth')
  }

  // 处理键盘快捷键
  const handleKeyDown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'Right') {
      nextImage()
    } else if (e.key === 'ArrowLeft' || e.key === 'Left') {
      prevImage()
    } else if (e.key === 'Escape') {
      closeLightbox()
    }
  }

  // 触摸滑动控制：一次只能滑动一格
  let touchStartX = 0
  let touchStartY = 0
  let isScrolling = false
  const zoom = ref(1)
  let pinchDistance = 0, initialZoom = 1
  function distance(touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
  }
  watch([lightboxImageIndex, showImageLightbox], () => { zoom.value = 1 })

  const handleTouchStart = (e) => {
    pinchDistance = e.touches.length === 2 ? distance(e.touches) : 0
    initialZoom = zoom.value
    touchStartX = e.touches[0].clientX
    touchStartY = e.touches[0].clientY
    isScrolling = false
  }

  const handleTouchMove = (e) => {
    if (pinchDistance && e.touches.length === 2) {
      zoom.value = Math.max(1, Math.min(4, initialZoom * distance(e.touches) / pinchDistance))
      return e.preventDefault()
    }
    const deltaX = Math.abs(e.touches[0].clientX - touchStartX)
    const deltaY = Math.abs(e.touches[0].clientY - touchStartY)
    if (deltaX > deltaY) {
      isScrolling = true
    }
    // 始终阻止默认触摸行为，防止 Android 上背景页面滚动
    e.preventDefault()
  }

  const handleTouchEnd = (e) => {
    if (pinchDistance || zoom.value > 1) return
    if (!isScrolling && e.changedTouches[0].clientY - touchStartY > 100) return closeLightbox()
    if (!isScrolling) return

    const touchEndX = e.changedTouches[0].clientX
    const deltaX = touchEndX - touchStartX

    if (deltaX > 40) {
      prevImage()
    } else if (deltaX < -40) {
      nextImage()
    } else {
      scrollToIndex(lightboxImageIndex.value, 'smooth')
    }
  }

  onUnmounted(() => {
    if (showImageLightbox.value) closeLightbox(true)
    else cancelPendingScroll()
  })

  return {
    showImageLightbox, lightboxImageIndex, lightboxImagesList, scrollContainer, ionContentRef,
    handleLightboxReveal, canSaveCurrentLightboxImage, openLightbox, closeLightbox, savingImage,
    saveImageToPhone, handleScroll, nextImage, prevImage, zoom, handleTouchStart, handleTouchMove,
    handleTouchEnd
  }
}
