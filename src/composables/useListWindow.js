import { computed, onMounted, onUnmounted, ref, shallowRef, triggerRef, watch, watchEffect } from 'vue'
import { cancelPrefetch, prefetchFromItems } from '../utils/imagePrefetch.js'
import { listWindow, nearbyItems, rowOffsets, waterfallStarts } from '../utils/listWindow.js'

/** 列表只读取滚动位置；恢复 scrollTop 的时机仍由路由管理。 */
export function useListWindow({ items, layout, pickCover, props, loadMore }) {
  const listRoot = ref(null)
  const sentinel = ref(null)
  const active = ref(false)
  const owner = Symbol('list')
  const waterfall = computed(() => layout.value === 'waterfall')
  const hasCovers = computed(() => layout.value !== 'text')
  const heights = shallowRef(new WeakMap())
  const gap = ref(0)
  // 等待 getScrollElement 时先给长列表留足高度，不在首次渲染创建所有卡片。
  const top = ref(0)
  const height = ref(800)
  const offsets = computed(() => {
    const estimate = layout.value === 'text' ? 64 : layout.value === 'list_compact' ? 98 : 130
    return rowOffsets(items.value, heights.value, estimate, gap.value)
  })
  const range = computed(() => waterfall.value ? null : listWindow(offsets.value, top.value, height.value))
  const start = computed(() => range.value?.start ?? 0)
  const end = computed(() => range.value?.end ?? items.value.length)
  const renderedItems = computed(() => items.value.slice(start.value, end.value))
  const windowStyle = computed(() => ({
    paddingTop: `${range.value?.before || 0}px`, paddingBottom: `${range.value?.after || 0}px`
  }))

  const columns = ref([0])
  const first = computed(() => range.value?.first ?? 0)
  const appended = ref(null)
  watch(items, (rows, previous) => {
    const n = previous.length
    appended.value = n && rows.length > n && previous.every((row, i) => row.id === rows[i].id) ? n : null
  })
  watchEffect(() => {
    if (!active.value || !hasCovers.value) {
      cancelPrefetch(owner)
      return
    }
    const starts = waterfall.value ? columns.value : [first.value]
    const nearby = nearbyItems(items.value, starts, appended.value)
    prefetchFromItems(nearby, pickCover, nearby.length, { owner, replace: true, priority: true })
  })

  let page, scroll, resize, frame, width, disposed = false
  function measure() {
    frame = null
    if (!active.value || !scroll) return
    const root = listRoot.value
    if (!root) return
    const rect = root.getBoundingClientRect()
    // Ionic 隐藏的缓存页面尺寸为零，不能用它覆盖上次的窗口及占位高度。
    if (!scroll.clientHeight || !rect.width) return
    const viewportTop = scroll.getBoundingClientRect().top + scroll.clientTop
    top.value = viewportTop - rect.top
    height.value = scroll.clientHeight
    const grid = root.firstElementChild
    if (!grid) return
    if (waterfall.value) {
      const starts = waterfallStarts(grid.children, viewportTop)
      if (starts.join() !== columns.value.join()) columns.value = starts
      return
    }
    if (width !== rect.width) {
      width = rect.width
      heights.value = new WeakMap()
    }
    gap.value = parseFloat(getComputedStyle(grid).rowGap) || 0
    // 当前 DOM 对应上一次渲染的窗口，而不是本次 scroll 刚算出的切片。
    let changed = false
    for (const card of grid.children) {
      const item = items.value[Number(card.dataset.index)]
      const size = card.getBoundingClientRect().height
      if (!item || !size || heights.value.get(item) === size) continue
      heights.value.set(item, size)
      changed = true
    }
    if (changed) triggerRef(heights)
  }
  function schedule() {
    if (active.value && scroll && frame == null) frame = requestAnimationFrame(measure)
  }
  watch(layout, () => {
    gap.value = 0
    heights.value = new WeakMap()
    columns.value = [0]
    appended.value = null
  })
  watch([items, layout, start, end], schedule, { flush: 'post' })

  // 哨兵始终位于完整高度之后。请求结束后重新观察，防止追加页全隐藏时丢失触底事件。
  watch([active, items, () => props.hasMore, () => props.isLoading, () => props.errorMsg], (_, __, cleanup) => {
    if (!active.value || !sentinel.value || !props.hasMore || props.isLoading || props.errorMsg) return
    if (!items.value.length && props.items.length) return loadMore()
    let current = true
    const observer = new IntersectionObserver(entries => {
      if (current && active.value && entries.some(entry => entry.isIntersecting)) loadMore()
    }, { rootMargin: '400px' })
    observer.observe(sentinel.value)
    cleanup(() => { current = false; observer.disconnect() })
  }, { flush: 'post' })

  function leave() {
    active.value = false
    cancelPrefetch(owner)
    scroll?.removeEventListener('scroll', schedule)
    resize?.disconnect()
    window.removeEventListener('resize', schedule)
    if (frame != null) cancelAnimationFrame(frame)
    frame = null
  }
  function enter() {
    if (disposed || !listRoot.value) return
    active.value = true
    if (!scroll) return
    scroll.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    resize?.observe(scroll)
    resize?.observe(listRoot.value)
    resize?.observe(listRoot.value.parentElement)
    measure()
    schedule()
  }
  onMounted(async () => {
    const root = listRoot.value
    if (!root) return
    page = root.closest('.ion-page')
    // Ionic 的 Vue 路由钩子只调用页面本身；子列表订阅实际页面的 DOM 生命周期。
    page?.addEventListener('ionViewWillLeave', leave)
    page?.addEventListener('ionViewDidEnter', enter)
    const content = root.closest('ion-content')
    let element
    try { element = await content?.getScrollElement?.() } catch { /* 尚未升级的 Web Component */ }
    if (disposed) return
    scroll = element || content?.shadowRoot?.querySelector('.inner-scroll')
    if (!scroll) height.value = 0 // 无法可靠定位滚动容器，完整渲染
    if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(schedule)
    if (!page?.classList.contains('ion-page-hidden')) enter()
  })
  onUnmounted(() => {
    disposed = true
    leave()
    page?.removeEventListener('ionViewWillLeave', leave)
    page?.removeEventListener('ionViewDidEnter', enter)
  })
  return { listRoot, sentinel, start, renderedItems, windowStyle }
}
