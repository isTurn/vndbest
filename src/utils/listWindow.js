/** 偏移量包含行间距。首尾占位用容器 padding，不额外生成 grid 行。 */
export function rowOffsets(items, heights, estimate, gap, columns = 1) {
  const offsets = [0]
  for (let start = 0; start < items.length; start += columns) {
    let rowHeight = 0
    for (let i = start; i < Math.min(items.length, start + columns); i++) {
      const height = heights.get(items[i])
      rowHeight = Math.max(rowHeight, height > 0 && Number.isFinite(height) ? height : estimate)
    }
    offsets.push(offsets.at(-1) + rowHeight + gap)
  }
  return offsets
}

function rowAt(offsets, y) {
  let lo = 0, hi = offsets.length - 1
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (offsets[mid] <= y) lo = mid
    else hi = mid
  }
  return lo
}

export function listWindow(offsets, top, height, enabled = true, itemCount = offsets.length - 1) {
  const count = offsets.length - 1
  const valid = Number.isFinite(top) && Number.isFinite(height) && height > 0
  const first = valid ? rowAt(offsets, top) : 0
  if (!enabled || !valid || itemCount < 80) return { first, start: 0, end: count, before: 0, after: 0 }
  const start = Math.max(0, first - 8)
  const end = Math.min(count, rowAt(offsets, top + height) + 9)
  return { first, start, end, before: offsets[start], after: offsets[count] - offsets[end] }
}

/** 瀑布流各列高度不同，按实际卡片位置分别找首项，不假定等高。 */
export function waterfallStarts(columns, viewportTop) {
  return Array.from(columns, (column, index) => {
    const cards = column.children
    let lo = 0, hi = cards.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (cards[mid].getBoundingClientRect().bottom <= viewportTop) lo = mid + 1
      else hi = mid
    }
    return Math.min(lo, Math.max(0, cards.length - 1)) * columns.length + index
  })
}

/** 优先当前屏、新分页，再向前后扩展。只检查邻域，不能为凑满配额扫描全表。 */
export function nearbyItems(items, starts, appended) {
  const batch = new Set()
  if (!starts.length) starts = [0]
  const columns = starts.length
  function add(index) {
    if (index >= 0 && index < items.length) batch.add(items[index])
  }
  const screen = Math.ceil(10 / columns)
  for (let i = 0; i < screen; i++) for (const start of starts) add(start + i * columns)
  if (appended > 0) for (let i = 0; i < 20; i++) add(appended + i)
  for (let i = screen; i < screen * 2; i++) for (const start of starts) add(start + i * columns)
  for (let i = 1; i <= Math.ceil(4 / columns); i++) for (const start of starts) add(start - i * columns)
  return [...batch]
}
