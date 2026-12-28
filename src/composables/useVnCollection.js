import { ref, computed } from 'vue'
import { captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { getVnListItem, patchVnListItem, getUserListLabels } from '@/api/vndb'
import { manualLabelIds, labelSelectionPatch } from '@/utils/collection/collection'
import { getLabelName, getLabelIcon, getLabelColor, isVotedLabel, SYSTEM_LABEL_MAX_ID } from '@/utils/collection/ulistLabels'

export function useVnCollection({ requests, vn, router, t, setStatusLabels, showToast, showImageLightbox, overlay }) {
  // 用户收藏列表条目（null 表示不在列表中）
  const collectionEntry = ref(null)
  const collectionLoading = ref(true)
  const statusLoading = ref(false)

  // 收藏状态加载标记：用于区分"尚未加载"和"加载完毕但无数据"
  const collectionLoaded = ref(false)

  // 预定义标签 ID 到原名的映射（VNDB 默认标签，用户可自定义）
  const LABEL_NAMES = {
    1: 'Playing',
    2: 'Finished',
    3: 'Stalled',
    4: 'Dropped',
    5: 'Wishlist',
    6: 'Blacklist',
    7: 'Voted'
  }

  // 预定义标签的多语言 i18n 映射
  const getLabelI18n = (id, fallback) => {
    return getLabelName(id, fallback, t)
  }

  // 用户所有的标签列表（包括系统预定义与自定义）
  const userLabels = ref([])
  const userLabelsLoading = ref(false)

  // 加载用户的全部标签
  const loadUserLabels = async () => {
    if (!requests.activeId()) return
    const scope = captureAccountScope()
    const currentRequest = requests.begin('userLabels')
    const owns = () => currentRequest() && isCurrentAccountScope(scope)
    const token = localStorage.getItem('vndb_api_token')
    if (!token) {
      userLabels.value = []
      return
    }
    userLabelsLoading.value = true
    try {
      const data = await getUserListLabels()
      if (!owns()) return
      if (Array.isArray(data?.labels)) {
        userLabels.value = data.labels.map(label => ({ ...label, id: Number(label.id) }))
      }
    } catch (err) {
      if (!owns()) return
      console.error('获取用户全部标签失败:', err)
    } finally {
      if (owns()) userLabelsLoading.value = false
    }
  }

  // 当前 VN 的状态标签 ID 数组
  const currentLabelIds = computed(() => {
    if (!collectionEntry.value?.labels) return []
    return collectionEntry.value.labels.map(l => Number(l.id))
  })
  const editableLabelIds = computed(() => manualLabelIds(currentLabelIds.value))

  // 获取当前所有选中的标签展示信息列表
  const currentSelectedLabels = computed(() => {
    if (currentLabelIds.value.length === 0) return []
    return currentLabelIds.value.map(id => {
      const userLbl = userLabels.value.find(l => l.id === id)
      const entryLbl = collectionEntry.value?.labels?.find(l => l.id === id)
      const rawName = userLbl?.label || entryLbl?.label || entryLbl?.name || LABEL_NAMES[id] || ''
      const name = getLabelI18n(id, rawName)
      return {
        id,
        name,
        isSystem: id <= SYSTEM_LABEL_MAX_ID,
        icon: getLabelIcon(id, 'lucide:tag'),
        color: getLabelColor(id, 'text-neutral-400 dark:text-neutral-500')
      }
    })
  })

  // 获取当前主要状态（展示在详情页主按钮文字）
  const currentStatusLabel = computed(() => {
    if (currentSelectedLabels.value.length === 0) return null
    // 如果有多个标签，拼接显示或显示主要标签
    if (currentSelectedLabels.value.length === 1) {
      return currentSelectedLabels.value[0]
    }
    // 多个标签时，优先找优先级最高的主标签，并附带计数，例如 "Playing (+2)"
    const priority = [1, 2, 3, 4, 5, 6]
    for (const id of priority) {
      const found = currentSelectedLabels.value.find(l => l.id === id)
      if (found) {
        return {
          id: found.id,
          icon: found.icon,
          color: found.color,
          name: `${found.name} (+${currentSelectedLabels.value.length - 1})`
        }
      }
    }
    const first = currentSelectedLabels.value[0]
    return {
      id: first.id,
      icon: first.icon,
      color: first.color,
      name: `${first.name} (+${currentSelectedLabels.value.length - 1})`
    }
  })

  // 控制 ActionSheet 状态选择器的展示
  const showStatusActionSheet = ref(false)

  // 状态选项列表（供 ActionSheet / 弹窗使用）
  const statusOptions = computed(() => {
    const options = []

    // 1. "从列表移除 / 无" 选项
    options.push({
      value: 0,
      label: t('vn.status.none'),
      icon: 'lucide:trash-2',
      destructive: true
    })

    // Include existing assignments even when the label endpoint omits one.
    const available = userLabels.value.length ? userLabels.value :
      Object.entries(LABEL_NAMES).map(([id, label]) => ({ id: Number(id), label }))
    const seen = new Set()
    for (const row of [...available, ...(collectionEntry.value?.labels || [])]) {
      const id = Number(row.id)
      if (!Number.isSafeInteger(id) || id <= 0 || isVotedLabel(id) || seen.has(id)) continue
      seen.add(id)
      options.push({
        value: id,
        label: getLabelI18n(id, row.label || row.name),
        count: row.count,
        icon: getLabelIcon(id, 'lucide:tag'),
        color: getLabelColor(id, null),
        description: row.private ? t('vn.status.private') : ''
      })
    }

    return options
  })

  // 加载当前 VN 的收藏状态
  const loadCollectionStatus = async (vnId) => {
    if (requests.activeId() !== vnId) return
    const scope = captureAccountScope()
    const currentRequest = requests.begin('collection')
    const owns = () => currentRequest() && isCurrentAccountScope(scope)
    const token = localStorage.getItem('vndb_api_token')
    if (!token) {
      collectionLoading.value = false
      collectionLoaded.value = true
      return
    }
    collectionLoading.value = true
    collectionLoaded.value = false
    try {
      const data = await getVnListItem(vnId)
      if (!owns()) return
      if (!Array.isArray(data?.results)) throw new Error('Invalid collection response')
      if (data && data.results && data.results.length > 0) {
        collectionEntry.value = data.results[0]
        // 顺手把收藏标签与评分写进 VnList 的状态缓存，相关作品列表就能立刻显示状态与自己的评分
        setStatusLabels(vnId, data.results[0].labels || [], data.results[0].vote ?? null, scope)
      } else {
        collectionEntry.value = null
        setStatusLabels(vnId, [], null, scope)
      }
      collectionLoaded.value = true
    } catch (err) {
      if (!owns()) return
      console.error('获取收藏状态失败:', err)
    } finally {
      if (owns()) collectionLoading.value = false
    }
  }

  // Clearing manual labels must not delete the entry's vote, notes or dates.
  const handleMultipleLabelsChange = async (selectedLabelIds) => {
    const id = vn.value?.id
    if (!id || requests.activeId() !== id || statusLoading.value || editSaving.value || !collectionLoaded.value) return
    if (!localStorage.getItem('vndb_api_token')) {
      router.push('/login')
      return
    }
    const scope = captureAccountScope()
    const currentRequest = requests.begin('collectionWrite')
    const owns = () => currentRequest() && isCurrentAccountScope(scope)
    const selected = manualLabelIds(selectedLabelIds || [])
    const payload = collectionEntry.value
      ? labelSelectionPatch(currentLabelIds.value, selected)
      : selected.length ? { labels: selected } : {}
    statusLoading.value = true
    try {
      if (Object.keys(payload).length) {
        const response = await patchVnListItem(id, payload)
        const succeeded = response?._status === 204
        // The write belongs to the captured account, not to this Ionic view.
        // Notify other views even after navigation; UI/toast/reload stay view-owned.
        if (succeeded) notifyCollection(id, scope)
        if (!owns()) return
        if (!succeeded) throw new Error('Invalid collection response')
      }
      if (!owns()) return
      await Promise.all([loadCollectionStatus(id), loadUserLabels()])
      if (!owns()) return
      showToast(t(selected.length ? 'vn.status.update_success' : 'vn.status.remove_success'), 'success')
    } catch (err) {
      if (!owns()) return
      console.error('更新多标签状态失败:', err)
      const unauthorized = err?.status === 401 || err?.message?.includes('401')
      showToast(t(unauthorized ? 'vn.status.no_permission' : 'vn.status.update_error'), 'error')
    } finally {
      if (owns()) statusLoading.value = false
    }
  }

  // ==================== 收藏编辑弹窗 ====================

  const showEditModal = ref(false)
  const editSaving = ref(false)

  // 弹窗表单数据
  const editForm = ref({
    selectedLabelIds: [], // 状态标签 ID 列表
    vote: '',            // 评分 1-10（支持小数），空字符串表示未评分
    notes: '',           // 笔记
    started: '',         // 开始日期 YYYY-MM-DD
    finished: ''         // 结束日期 YYYY-MM-DD
  })

  // 星星悬停预览
  const hoverVote = ref(null)

  // 设置评分（点击星星）
  const setVote = (val) => {
    const current = editForm.value.vote === '' ? null : Number(editForm.value.vote)
    if (current !== null && current === val) {
      // 再次点击同一个星星 = 取消评分
      editForm.value.vote = ''
    } else {
      editForm.value.vote = val
    }
  }

  // 清除评分
  const clearVote = () => {
    editForm.value.vote = ''
  }

  // 把表单里的 1-10（可含小数）换算成 API 需要的 10-100 整数
  const voteToApi = (raw) => {
    if (raw === '' || raw === null || raw === undefined) return null
    const num = Number(raw)
    if (!Number.isFinite(num)) return null
    return Math.min(100, Math.max(10, Math.round(num * 10)))
  }

  // 手写评分输入归一：支持小数，限制在 1-10，保留一位小数
  const normalizeVoteInput = () => {
    const raw = editForm.value.vote
    if (raw === '' || raw === null || raw === undefined) {
      editForm.value.vote = ''
      return
    }
    const num = Number(raw)
    if (!Number.isFinite(num)) {
      editForm.value.vote = ''
      return
    }
    editForm.value.vote = Math.min(10, Math.max(1, Math.round(num * 10) / 10))
  }

  // 切换编辑弹窗内的标签勾选状态
  const toggleEditModalLabel = (opt) => {
    if (opt.value === 0 || opt.destructive) {
      editForm.value.selectedLabelIds = []
      return
    }
    const current = [...editForm.value.selectedLabelIds]
    const idx = current.indexOf(opt.value)
    if (idx >= 0) {
      current.splice(idx, 1)
    } else {
      current.push(opt.value)
    }
    editForm.value.selectedLabelIds = current
  }

  // 格式化评分显示
  const formattedVote = computed(() => {
    const vote = collectionEntry.value?.vote
    if (!vote) return null
    return vote / 10  // API 返回 10-100，显示为 1.0-10.0
  })

  // 打开编辑弹窗，用当前收藏数据填充表单
  const openEditModal = () => {
    if (showEditModal.value || !collectionLoaded.value || statusLoading.value || editSaving.value) return
    const rawVote = collectionEntry.value?.vote
    editForm.value = {
      selectedLabelIds: [...editableLabelIds.value],
      vote: rawVote ? rawVote / 10 : '',
      notes: collectionEntry.value?.notes || '',
      started: collectionEntry.value?.started || '',
      finished: collectionEntry.value?.finished || ''
    }
    hoverVote.value = null
    window.history.pushState({ vnEditModal: true }, '')
    showEditModal.value = true
    document.body.style.overflow = 'hidden'
  }

  // 关闭编辑弹窗
  const closeEditModal = (fromPopState = false) => {
    if (!showEditModal.value) return

    if (!fromPopState) {
      overlay.ignoreNextPop = true
    }

    showEditModal.value = false
    document.body.style.overflow = showImageLightbox.value ? 'hidden' : ''

    if (!fromPopState) {
      window.history.back()
    }
  }

  // 保存编辑弹窗表单
  const saveEditForm = async () => {
    const id = vn.value?.id
    if (!id || requests.activeId() !== id || editSaving.value || statusLoading.value || !collectionLoaded.value) return
    const scope = captureAccountScope()
    const currentRequest = requests.begin('editWrite')
    const owns = () => currentRequest() && isCurrentAccountScope(scope)

    const token = localStorage.getItem('vndb_api_token')
    if (!token) {
      router.push('/login')
      return
    }

    editSaving.value = true
    try {
      const form = editForm.value
      let patchResponse = null

      // 处理状态标签变更
      const newSelectedLabelIds = manualLabelIds(form.selectedLabelIds || [])

      if (!collectionEntry.value) {
        // 不在列表中 → 创建新条目
        const patchData = {}
        if (newSelectedLabelIds.length > 0) {
          patchData.labels = newSelectedLabelIds
        }
        const createdVote = voteToApi(form.vote)
        if (createdVote !== null) {
          patchData.vote = createdVote
        }
        if (form.notes) {
          patchData.notes = form.notes
        }
        if (form.started) {
          patchData.started = form.started
        }
        if (form.finished) {
          patchData.finished = form.finished
        }
        if (Object.keys(patchData).length > 0) {
          patchResponse = await patchVnListItem(id, patchData, { timeout: 15000 })
        }
      } else {
        // 已在列表中 → 更新（仅发送实际变更的字段）
        const entry = collectionEntry.value
        const patchData = labelSelectionPatch(currentLabelIds.value, newSelectedLabelIds)

        // 评分变更（仅在实际变更时发送）
        const oldVote = entry.vote  // 原始值为整数 10-100 或 null
        const newVote = voteToApi(form.vote)
        if (oldVote !== newVote) {
          patchData.vote = newVote
        }

        // 笔记变更（仅在实际变更时发送）
        const oldNotes = entry.notes || null
        const newNotes = form.notes || null
        if (oldNotes !== newNotes) {
          patchData.notes = newNotes
        }

        // 开始日期变更（仅在实际变更时发送）
        const oldStarted = entry.started || null
        const newStarted = form.started || null
        if (oldStarted !== newStarted) {
          patchData.started = newStarted
        }

        // 完成日期变更（仅在实际变更时发送）
        const oldFinished = entry.finished || null
        const newFinished = form.finished || null
        if (oldFinished !== newFinished) {
          patchData.finished = newFinished
        }

        if (Object.keys(patchData).length > 0) {
          patchResponse = await patchVnListItem(id, patchData, { timeout: 15000 })
        }
      }

      const succeeded = patchResponse?._status === 204 || patchResponse === null
      if (patchResponse?._status === 204) notifyCollection(id, scope)
      if (!owns()) return
      if (succeeded) {
        closeEditModal()
        showToast(t('vn.status.save_success'), 'success')
        await Promise.all([
          loadCollectionStatus(id),
          loadUserLabels()
        ])
        return
      }

      throw new Error(t('vn.status.save_error'))
    } catch (err) {
      if (!owns()) return
      console.error('保存收藏信息失败:', err)
      const isUnauthorized = err?.status === 401 || err?.message?.includes('401')
      const message = isUnauthorized ? t('vn.status.no_permission') : t('vn.status.save_error')
      showToast(message, 'error')
    } finally {
      if (owns()) editSaving.value = false
    }
  }

  function notifyCollection(id, scope) {
    if (scope && !isCurrentAccountScope(scope)) return
    window.dispatchEvent(new CustomEvent('vndb:ulist-changed', { detail: { id, source: 'vn-detail' } }))
  }

  return {
    collectionEntry, collectionLoading, statusLoading, collectionLoaded, userLabels, userLabelsLoading,
    loadUserLabels, editableLabelIds, currentSelectedLabels, currentStatusLabel, showStatusActionSheet,
    statusOptions, loadCollectionStatus, handleMultipleLabelsChange, showEditModal, editSaving,
    editForm, hoverVote, setVote, clearVote, normalizeVoteInput, toggleEditModalLabel, formattedVote,
    openEditModal, closeEditModal, saveEditForm
  }
}
