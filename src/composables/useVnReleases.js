import { computed, ref } from 'vue'
import { createAsyncResource } from '../utils/asyncResource.js'

const fields = 'id,title,alttitle,released,vns{id,rtype},languages{lang,main},platforms,official,patch,freeware,notes,uncensored,minage,extlinks{url,label,name},images{url,dims,type,languages,sexual,thumbnail,thumbnail_dims},resolution,voiced,engine,media{medium,qty},producers{id,name,original},catalog'
export const chineseLanguages = ['zh-Hans', 'zh-Hant', 'zh']
export const isChineseRelease = release => release.languages?.some(l => chineseLanguages.includes(l?.lang || l))

function newPage() {
  return { rows: [], next: 1, more: true, loading: false, error: null }
}

// Keep the two cursors independent. Switching filters never hides the unfiltered covers or changes the vote picker.
export function useVnReleases(getReleaseList) {
  const all = ref(newPage())
  const chinese = ref(newPage())
  const chineseOnly = ref(false)
  const selected = ref([])
  const current = computed(() => chineseOnly.value && all.value.more ? chinese.value : all.value)
  const releases = computed(() => all.value.rows)
  const visible = computed(() => chineseOnly.value ? current.value.rows.filter(isChineseRelease) : releases.value)
  let id
  // Independent cursors can fetch Chinese releases and covers concurrently.
  const request = (filters, params, { signal }) => getReleaseList(filters, params, { signal })
  const allRequest = createAsyncResource(request)
  const chineseRequest = createAsyncResource(request)

  async function loadMore(covers = false) {
    const page = covers ? all.value : current.value
    if (!id || page.loading || !page.more) return
    page.loading = true
    page.error = null
    const filter = ['vn', '=', ['id', '=', id]]
    const filters = page === chinese.value
      ? ['and', filter, ['or', ['lang', '=', 'zh-Hans'], ['lang', '=', 'zh-Hant']]]
      : filter
    try {
      const resource = page === chinese.value ? chineseRequest : allRequest
      const data = await resource.run(filters, { fields, sort: 'released', page: page.next, results: 50 })
      if (data === undefined || (page !== all.value && page !== chinese.value)) return
      if (!Array.isArray(data?.results)) throw new Error('Invalid release response')
      // A stale request only updates its own detached page after reset().
      const seen = new Set(page.rows.map(r => r.id))
      for (const row of data.results) {
        if (row?.id && !seen.has(row.id)) {
          page.rows.push(row)
          seen.add(row.id)
        }
      }
      page.more = !!data.more && data.results.length > 0
      page.next++
    } catch (err) {
      page.error = err
    } finally {
      page.loading = false
    }
  }

  function reset(vnId) {
    allRequest.cancel()
    chineseRequest.cancel()
    id = vnId
    all.value = newPage()
    chinese.value = newPage()
    chineseOnly.value = false
    selected.value = []
    return loadMore()
  }

  function toggleChinese() {
    chineseOnly.value = !chineseOnly.value
    if (current.value.next === 1) return loadMore()
  }

  function toggleCompare(row) {
    const index = selected.value.findIndex(r => r.id === row.id)
    if (index !== -1) selected.value.splice(index, 1)
    else if (selected.value.length < 3) selected.value.push(row)
  }

  return { all, current, releases, visible, selected, chineseOnly, reset, loadMore, toggleChinese, toggleCompare }
}
