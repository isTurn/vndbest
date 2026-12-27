import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, triggerRef, watch, watchEffect } from 'vue'
import { cancelPrefetch, prefetchFromItems } from '../utils/imagePrefetch.js'
import { listWindow, nearbyItems, rowOffsets, waterfallStarts } from '../utils/listWindow.js'

/** 路由负责页面间的滚动恢复，列表只在当前页面重排时定位。 */
export function useListWindow({ items, layout, pickCover, props, loadMore, preferredColumns, coverScale }) {
  const listRoot = ref(null)
  const sentinel = ref(null)
  const active = ref(false)
  const owner = Symbol('list')
  const waterfall = computed(() => layout.value === 'waterfall')
  const hasCovers = computed(() => layout.value !== 'text')
  const heights = shallowRef(new WeakMap())
  const gap = ref(0)
  const availableRem = ref(22)
  const columnCount = computed(() => {
    if (waterfall.value) {
      if (preferredColumns?.value) return Math.min(preferredColumns.value, Math.max(2, Math.floor(availableRem.value / 5.25)))
      if (availableRem.value < 19) return 2
      return Math.min(7, Math.max(3, Math.floor(availableRem.value / (9 * (coverScale?.value || 1)))))
    }
    if (!hasCovers.value) return 1
    return Math.min(3, Math.max(1, Math.floor(availableRem.value / 21)))
  })
  const gridStyle = computed(() => ({ gridTemplateColumns: `repeat(${columnCount.value}, minmax(0, 1fr))` }))
  const waterfallColumns = computed(() => {
    const groups = Array.from({ length: columnCount.value }, () => [])
    items.value.forEach((item, index) => groups[index % groups.length].push(item))
    return groups
  })
  // 等待 getScrollElement 时先给长列表留足高度，不在首次渲染创建所有卡片。
  const top = ref(0)
  const height = ref(800)
  const offsets = computed(() => {
    const estimate = layout.value === 'text' ? 64 : layout.value === 'list_compact' ? 98 : 130
    return rowOffsets(items.value, heights.value, estimate, gap.value, columnCount.value)
  })
  const range = computed(() => waterfall.value ? null : listWindow(offsets.value, top.value, height.value, true, items.value.length))
  // 以完整网格行为单位切片，末行允许不足一整行。
  const start = computed(() => range.value ? range.value.start * columnCount.value : 0)
  const end = computed(() => range.value ? range.value.end * columnCount.value : items.value.length)
  const renderedItems = computed(() => items.value.slice(start.value, end.value))
  const windowStyle = computed(() => ({
    paddingTop: `${range.value?.before || 0}px`, paddingBottom: `${range.value?.after || 0}px`
  }))

  const columns = ref([0])
  const first = computed(() => range.value ? range.value.first * columnCount.value : 0)
  const appended = ref(null)
  watch(items, (rows, previous) => {
    const n = previous.length
    appended.value = n && rows.length > n && previous.every((row, i) => row.id === rows[i].id) ? n : null
    if (!appended.value) anchor = null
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

  let page, scroll, resize, frame, width, anchor, disposed = false

  function waterfallCard(grid, index) {
    const count = grid.children.length
    return grid.children[index % count]?.children[Math.floor(index / count)]
  }

  // 先让虚拟窗口包含目标行，再用真实卡片位置校正估算高度和上方工具栏的变化。
  async function restoreAnchor(grid, saved) {
    const { index, offset } = saved
    if (!waterfall.value) top.value = offsets.value[Math.floor(index / columnCount.value)] - offset
    await nextTick()
    if (!active.value || anchor !== saved) return
    if (!waterfall.value) {
      measureCards(grid)
      await nextTick()
      if (!active.value || anchor !== saved) return
    }
    const element = waterfall.value ? waterfallCard(grid, index) : grid.children[index - start.value]
    const card = element?.getBoundingClientRect()
    if (card?.height) {
      const viewportTop = scroll.getBoundingClientRect().top + scroll.clientTop
      scroll.scrollTop += card.top - viewportTop - Math.max(offset, 1 - card.height)
      // 连续拖动分屏或来回旋转时，避免每次都改为新行的第一项。
      saved.restoredTop = scroll.scrollTop
    }
    schedule()
  }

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
    const rem = rect.width / parseFloat(getComputedStyle(document.documentElement).fontSize)
    const resized = width !== rect.width || availableRem.value !== rem
    if (resized) {
      width = rect.width
      availableRem.value = rem
      heights.value = new WeakMap()
    }
    const grid = root.firstElementChild
    if (!grid) { anchor = null; return }
    if (resized && anchor && items.value[anchor.index]?.id === anchor.id) {
      restoreAnchor(grid, anchor)
      return
    }
    if (anchor?.restoredTop !== scroll.scrollTop) anchor = null
    if (waterfall.value) {
      const starts = waterfallStarts(grid.children, viewportTop)
      if (starts.join() !== columns.value.join()) columns.value = starts
      const index = starts[0]
      const card = waterfallCard(grid, index)?.getBoundingClientRect()
      if (!anchor && top.value > 0 && card?.bottom > viewportTop) {
        anchor = { index, id: items.value[index].id, offset: card.top - viewportTop }
      }
    } else {
      measureCards(grid, viewportTop)
    }
  }

  function measureCards(grid, viewportTop) {
    gap.value = parseFloat(getComputedStyle(grid).rowGap) || 0
    // 当前 DOM 对应上一次渲染的窗口，而不是本次 scroll 刚算出的切片。
    let changed = false
    for (const card of grid.children) {
      const index = Number(card.dataset.index)
      const item = items.value[index]
      const rect = card.getBoundingClientRect()
      if (!anchor && item && top.value > 0 && rect.bottom > viewportTop && rect.top < viewportTop + height.value) {
        anchor = { index, id: item.id, offset: rect.top - viewportTop }
      }
      const size = rect.height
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
    anchor = null
    gap.value = 0
    heights.value = new WeakMap()
    columns.value = [0]
    appended.value = null
  })
  watch([items, layout, columnCount, start, end], schedule, { flush: 'post' })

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
    anchor = null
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
  return { listRoot, sentinel, start, renderedItems, windowStyle, gridStyle, waterfallColumns }
}
