<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, useId } from 'vue'
import { Icon } from '@iconify/vue'
import LanguageFlag from '@/components/LanguageFlag.vue'

const props = defineProps({
  caption: String,
  modelValue: {
    type: [String, Number],
    required: true
  },
  options: {
    type: Array,
    required: true
  },
  // 允许外部传入翻译函数或自定义标签处理
  labelRenderer: {
    type: Function,
    default: (label) => label
  },
  // 语言筛选类下拉：在选项与当前值前显示国旗（opt.value 即 VNDB 语言代码，'all' 不显示）
  showLangFlag: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:modelValue'])

const isOpen = ref(false)
const containerRef = ref(null)
const menuRef = ref(null)
const triggerRef = ref(null)
const menuId = useId()
const menuStyle = ref({})
const menuDirection = ref('down')
const scrollThreshold = 24
let openTriggerRect = null
let scrollTargets = []

const currentOption = computed(() => {
  return props.options.find(opt => opt.value === props.modelValue)
})

const currentLabel = computed(() => {
  return currentOption.value ? props.labelRenderer(currentOption.value.label) : ''
})

// 国旗只在语言筛选里出现；'all'（全部）没有对应国家
function flagOf(option) {
  if (!props.showLangFlag || !option) return ''
  const value = String(option.value)
  return value === 'all' ? '' : value
}

function closeMenu(restoreFocus = false) {
  isOpen.value = false
  detachScrollListener()
  if (restoreFocus === true) triggerRef.value?.focus({ preventScroll: true })
}

async function openMenu() {
  menuStyle.value = {}
  isOpen.value = true
  await nextTick()
  if (!isOpen.value || !menuRef.value || !containerRef.value) return
  calculatePosition()
  await nextTick()
  if (!isOpen.value || !menuRef.value) return
  const menu = menuRef.value
  const selected = menu.querySelector('[aria-selected=true]')
  if (selected) menu.scrollTop = selected.offsetTop - (menu.clientHeight - selected.offsetHeight) / 2
  attachScrollListener()
}

async function toggleMenu() {
  if (isOpen.value) {
    closeMenu()
    return
  }

  await openMenu()
}

function calculatePosition() {
  // Use the trigger and the unscaled menu, independent of the previous opening.
  const anchor = containerRef.value.getBoundingClientRect()
  const menu = menuRef.value
  const margin = 10
  const gap = 4
  const bounds = containerRef.value.closest('ion-content, .ui-sheet-scroll')?.getBoundingClientRect()
  const viewport = window.visualViewport
  const top = viewport?.offsetTop || 0
  const bottom = top + (viewport?.height || window.innerHeight)
  const tabs = document.querySelector('.app-tab-bar')?.getBoundingClientRect()
  const footer = tabs?.width > window.innerWidth / 2 ? tabs.top : bottom
  const above = anchor.top - Math.max(top, bounds?.top ?? 0) - margin - gap
  const below = Math.min(bottom, footer, bounds?.bottom ?? bottom) - anchor.bottom - margin - gap
  const up = menu.offsetHeight > below && above > below
  const rightLimit = (bounds?.right ?? window.innerWidth) - margin - menu.offsetWidth
  const left = Math.max((bounds?.left ?? 0) + margin, Math.min(anchor.left, rightLimit))
  menuDirection.value = up ? 'up' : 'down'
  menuStyle.value = {
    left: (left - anchor.left) + 'px',
    [up ? 'bottom' : 'top']: 'calc(100% + ' + gap + 'px)',
    maxHeight: 'min(40vh, ' + Math.max(0, up ? above : below) + 'px)'
  }
}

function handleSelect(value) {
  emit('update:modelValue', value)
  closeMenu(true)
}

async function openKeyboard() {
  await openMenu()
  const options = menuRef.value?.querySelectorAll('[role=option]')
  const index = Math.max(0, props.options.findIndex(option => option.value === props.modelValue))
  options?.[index]?.focus()
}
function handleKey(event) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); return }
  if (event.key === 'Tab') { closeMenu(); return }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const items = [...(menuRef.value?.querySelectorAll('[role=option]') || [])]
  const current = items.indexOf(document.activeElement)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[index]?.focus()
}

function getScrollTargets() {
  const targets = [window]
  const pageEl = containerRef.value?.closest('.ion-page')
  const ionContent = pageEl?.querySelector('ion-content')
  const innerScroll = ionContent?.shadowRoot?.querySelector('.inner-scroll')

  if (innerScroll) {
    targets.push(innerScroll)
  }

  return targets
}

function getTriggerRect() {
  const trigger = containerRef.value
  if (!trigger) return null

  const { top, left, width, height } = trigger.getBoundingClientRect()
  return { top, left, width, height }
}

function handleScrollClose() {
  if (!isOpen.value || !openTriggerRect) return

  const currentRect = getTriggerRect()
  if (!currentRect) return

  const movedY = Math.abs(currentRect.top - openTriggerRect.top)
  const movedX = Math.abs(currentRect.left - openTriggerRect.left)
  const resized = Math.abs(currentRect.width - openTriggerRect.width) > 1 || Math.abs(currentRect.height - openTriggerRect.height) > 1

  if (movedY >= scrollThreshold || movedX >= scrollThreshold || resized) {
    closeMenu()
  }
}

function attachScrollListener() {
  detachScrollListener()
  openTriggerRect = getTriggerRect()
  scrollTargets = getScrollTargets()

  scrollTargets.forEach((target) => {
    if (target === window) {
      target.addEventListener('scroll', handleScrollClose, { passive: true, capture: true })
      return
    }

    target.addEventListener('scroll', handleScrollClose, { passive: true })
  })

  window.addEventListener('resize', closeMenu)
}

function detachScrollListener() {
  scrollTargets.forEach((target) => {
    if (target === window) {
      target.removeEventListener('scroll', handleScrollClose, true)
      return
    }

    target.removeEventListener('scroll', handleScrollClose)
  })

  window.removeEventListener('resize', closeMenu)
  scrollTargets = []
  openTriggerRect = null
}

function handleClickOutside(event) {
  if (containerRef.value && !containerRef.value.contains(event.target)) {
    closeMenu()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleClickOutside)
  detachScrollListener()
})
</script>

<template>
  <div class="relative block w-full" ref="containerRef">
    <button
      ref="triggerRef"
      type="button"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      :aria-controls="isOpen ? menuId : undefined"
      :aria-label="caption ? caption + ' · ' + currentLabel : currentLabel"
      @keydown.down.prevent="openKeyboard"
      @keydown.up.prevent="openKeyboard"
      @keydown.esc.stop="closeMenu(true)"
      :class="{ choice: caption, chosen: caption && modelValue !== 'all' }"
      @click="toggleMenu"
      class="flex w-full items-center justify-between gap-1.5 px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 cursor-pointer"
    >
      <span v-if="caption" class="caption">{{ caption }}</span>
      <slot name="prefix"></slot>
      <LanguageFlag v-if="flagOf(currentOption)" :lang="flagOf(currentOption)" class="h-3 w-3" />
      <span class="min-w-0 truncate text-left" :class="{ 'flex-1': caption }">{{ currentLabel }}</span>
      <Icon
        icon="lucide:chevron-down"
        class="h-3 w-3 text-neutral-400 dark:text-neutral-500 transition-transform duration-200"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>

    <Transition name="select-menu">
      <div
        v-if="isOpen"
        ref="menuRef"
        :id="menuId"
        role="listbox"
        :aria-label="caption || currentLabel"
        @keydown="handleKey"
        class="absolute min-w-[140px] w-max max-w-[220px] z-50 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white/95 dark:bg-neutral-800/95 backdrop-blur-sm p-1 shadow-lg ring-1 ring-black/5 dark:ring-white/5 max-h-[40vh] overflow-y-auto"
        :style="menuStyle"
        :class="menuDirection === 'up' ? 'origin-bottom' : 'origin-top'"
      >
        <button
          v-for="opt in options"
          :key="opt.value"
          type="button"
          role="option"
          :aria-selected="modelValue === opt.value"
          @click="handleSelect(opt.value)"
          class="option flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs font-medium rounded-md transition cursor-pointer"
          :class="modelValue === opt.value ? 'bg-neutral-100 dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100' : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-neutral-100'"
        >
          <span class="flex items-center gap-1.5 min-w-0">
            <LanguageFlag v-if="flagOf(opt)" :lang="flagOf(opt)" class="h-3 w-3" />
            <span class="option-label">{{ labelRenderer(opt.label) }}</span>
          </span>
          <Icon v-if="modelValue === opt.value" icon="lucide:check" class="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
button[aria-haspopup] { min-height: var(--control); border-radius: .8rem; }
[role=listbox] { overscroll-behavior: contain; border-radius: .9rem; background: var(--surface); }
button.choice {
  flex-wrap: wrap;
  padding: .5rem .65rem;
  gap: .15rem .35rem;
  font-size: .85rem;
  border-radius: .8rem;
  border-color: var(--line);
  color: var(--ink);
  background: var(--surface);
}
.caption { width: 100%; text-align: left; color: var(--muted); font-size: .75rem; overflow-wrap: anywhere; }
button.choice:is(.chosen, [aria-expanded=true]) { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
.choice ~ div .option { min-height: 2.75rem; font-size: .825rem; }
.option { gap: .65rem; min-height: 2.75rem; padding-block: .65rem; }
.option[aria-selected=true] { color: var(--accent-ink); background: var(--accent-soft); }
.option[aria-selected=true] :deep(svg) { color: var(--accent-ink); }
.option:focus-visible { outline-offset: -2px; background: var(--accent-soft); }
.option-label { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; }
.select-menu-enter-active,
.select-menu-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.select-menu-enter-from,
.select-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}

.origin-bottom.select-menu-enter-from,
.origin-bottom.select-menu-leave-to {
  transform: translateY(4px) scale(0.98);
}

.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
</style>
