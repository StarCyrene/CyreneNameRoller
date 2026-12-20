<template>
  <div ref="layoutRef" class="app-layout" data-plugin-style-surface="main" :class="[themeClass, { dark: settingsStore.darkMode, 'compact-nav': narrowDock, 'drawer-open': narrowDock && drawerOpen, 'perf-no-blur': !settingsStore.settings.perfBlur, 'perf-no-shadow': !settingsStore.settings.perfShadows, 'perf-no-anim': !settingsStore.settings.perfAnimations }]" :style="themeStyle" @contextmenu.prevent>
    <PluginVisualLayers />
    <div ref="globalAnimationSurfaceRef" class="plugin-global-animation-surface" aria-hidden="true" />
    <TitleBar v-if="isDesktopApp" class="app-foreground-layer" :dock-collapsed="dockCollapsed" @toggle-dock="toggleDock" />
    <header v-if="narrowDock" class="mobile-nav app-foreground-layer">
      <button ref="mobileNavTrigger" type="button" @click="toggleDock" :aria-expanded="drawerOpen" aria-controls="main-navigation"
        :aria-label="lang === 'en' ? 'Navigation menu' : '导航菜单'">
        <FluentIcon icon="line-horizontal-3-20-regular" :width="22" />
      </button>
      <img src="/icon.png" class="mobile-nav-logo" alt="" draggable="false" />
      <span class="mobile-nav-title">{{ APP_NAME }}</span>
    </header>
    <div class="app-body app-foreground-layer">
      <Transition name="dock-drawer">
        <NavigationDock id="main-navigation" v-show="!narrowDock || drawerOpen" :dock-collapsed="dockCollapsed" :phone-drawer="narrowDock"
          @toggle-dock="toggleDock" @open-drawer="drawerOpen = true" @close-drawer="closeMobileDrawer" />
      </Transition>
      <Transition name="dock-scrim">
        <button v-if="narrowDock && drawerOpen" class="dock-scrim" type="button"
          :aria-label="lang === 'en' ? 'Close navigation' : '收起导航'" @click="closeMobileDrawer" @keydown.esc="closeMobileDrawer" />
      </Transition>
      <main ref="appContentRef" class="app-content" data-swarm-pageview :inert="narrowDock && drawerOpen">
        <router-view v-slot="{ Component, route }">
          <div ref="routeStageRef" class="route-page-stage" :data-route-path="route.path">
            <component :is="Component" :key="route.matched[0]?.path || route.path" />
          </div>
        </router-view>
      </main>
    </div>
    <FullscreenToggle v-if="!narrowDock" />
    <Teleport :to="rollerVersionHost || 'body'" :disabled="!rollerVersionHost">
      <div
        v-if="versionBadgeOverride.visibility !== 'hidden'"
        class="version-badge"
        data-plugin-component="app.version-badge"
        :class="{ 'plugin-reserved': versionBadgeOverride.layout === 'reserve', 'version-in-footer': !!rollerVersionHost }"
        :style="pluginsStore.componentStyleStyle('app.version-badge')"
      >
        <span class="v-prefix">{{ APP_VERSION_PREFIX }}</span><span class="v-num">{{ APP_VERSION }}</span>
        <span class="v-sep">build:</span><span class="v-num">{{ APP_BUILD }}</span><span class="v-sep">-{{ APP_PLATFORM }}</span>
      </div>
    </Teleport>

    <Transition name="drop-overlay">
      <div v-if="dragActive" class="file-drop-overlay">
        <div class="file-drop-target">
          <FluentIcon icon="arrow-upload-20-regular" :width="28" />
          <strong>{{ lang === 'en' ? 'Drop to import' : '松开以导入文件' }}</strong>
          <span>CSV / XLSX / JSON / CYRENE / CNRP</span>
        </div>
      </div>
    </Transition>

    <!-- Banner Notification System -->
    <TransitionGroup :css="false" tag="div" class="banner-container" @enter="onBannerTransitionEnter" @leave="onBannerTransitionLeave" @enter-cancelled="killBannerTransition" @leave-cancelled="killBannerTransition">
      <div
        v-for="b in banners"
        :key="b.id"
        class="notify-banner"
        :class="{ 'banner-download': b.type === 'download', 'banner-info': b.type === 'info', 'banner-success': b.type === 'success', 'banner-warning': b.type === 'warning' }"
        @mouseenter="onBannerEnter(b)"
        @mouseleave="onBannerLeave(b)"
      >
        <div class="banner-progress-bg" :ref="el => setBannerProgressEl(b, el)" :style="b.duration > 0 ? null : (b.type === 'download' ? { width: b.progress + '%', transition: 'width 0.1s linear' } : { width: '0%' })"></div>
        <div class="banner-scanline"></div>
        <div class="banner-content">
          <span class="banner-icon" v-if="b.icon">
            <FluentIcon :icon="b.icon" :width="16" />
          </span>
          <span class="banner-text" :translate="b.privateMessage ? 'no' : null">{{ b.message }}<span v-if="b.privateDetail" translate="no">: {{ b.privateDetail }}</span></span>
          <span v-if="b.type === 'download'" class="banner-progress-num">{{ b.progress }}%</span>
          <button v-if="b.undoAction" class="banner-undo" @click="b.undoAction(); dismissBanner(b.id)">
            <FluentIcon icon="arrow-undo-16-regular" :width="12" /> {{ lang === 'en' ? 'Undo' : '撤销' }}
          </button>
          <button v-if="b.action" class="banner-undo" @click="runBannerAction(b)">
            <FluentIcon :icon="b.actionIcon || 'shield-keyhole-16-regular'" :width="12" /> {{ b.actionLabel }}
          </button>
          <button
            class="banner-dismiss"
            :aria-label="lang === 'en' ? 'Close notification' : '关闭通知'"
            :title="lang === 'en' ? 'Close notification' : '关闭通知'"
            @click="dismissBanner(b.id)"
          >
            <FluentIcon icon="dismiss-12-regular" :width="12" />
          </button>
        </div>
      </div>
    </TransitionGroup>

    <FluentModal
      v-model="showDropPassword"
      :title="dropPasswordMode === 'set'
        ? (lang === 'en' ? 'Set a protection password' : '设置安全密码')
        : (lang === 'en' ? 'Verify password' : '验证密码')"
      max-width="440px"
      @close="cancelProtectedImport"
    >
      <div class="drop-modal-body">
        <p>{{ dropPasswordMode === 'set'
          ? (lang === 'en' ? 'Set a password before importing data that overwrites this app.' : '覆盖程序数据前需要先设置安全密码。')
          : (lang === 'en' ? 'Enter the protection password to continue.' : '请输入安全密码以继续覆盖程序数据。') }}</p>
        <FluentInput
          ref="dropPasswordInputRef"
          v-model="dropPassword"
          type="password"
          :placeholder="lang === 'en' ? 'Password' : '密码'"
          @enter="confirmDropPassword"
        />
        <span v-if="dropPasswordError" class="drop-modal-error">{{ dropPasswordError }}</span>
      </div>
      <template #footer>
        <FluentButton variant="secondary" size="sm" @click="cancelProtectedImport">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
        <FluentButton variant="primary" size="sm" @click="confirmDropPassword">{{ lang === 'en' ? 'Continue' : '继续' }}</FluentButton>
      </template>
    </FluentModal>

    <FluentModal
      v-model="showDropDataWarning"
      :title="lang === 'en' ? 'Overwrite application data?' : '覆盖程序数据？'"
      max-width="440px"
      @close="cancelProtectedImport"
    >
      <div class="drop-modal-body">
        <p>{{ lang === 'en'
          ? 'All current lists, records and settings will be replaced by the dropped CYRENE file.'
          : '当前名单、记录和设置将被拖入的 CYRENE 文件全部替换。' }}</p>
      </div>
      <template #footer>
        <FluentButton variant="secondary" size="sm" @click="cancelProtectedImport">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
        <FluentButton variant="danger" size="sm" @click="importProtectedData">{{ lang === 'en' ? 'Overwrite' : '确认覆盖' }}</FluentButton>
      </template>
    </FluentModal>

    <FluentToast ref="globalToast" />
  </div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, watch, provide, ref, shallowRef, computed, nextTick, reactive } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { gsap } from 'gsap'
import { animationEnabled } from '../../utils/animation.js'
import TitleBar from './TitleBar.vue'
import '../../assets/mobile-portrait.css'
import { getDesktopPlatform } from '../../utils/desktopRuntime.js'
import NavigationDock from './NavigationDock.vue'
import FullscreenToggle from '../FullscreenToggle.vue'
import PluginVisualLayers from '../plugins/PluginVisualLayers.vue'
import { useSettingsStore } from '../../stores/settings.js'
import { useNamesStore } from '../../stores/names.js'
import { createAutoTranslateRuntime, setActiveAutoTranslateRuntime } from '../../utils/i18nAuto.js'
import { useStatisticsStore } from '../../stores/statistics.js'
import { useRecordsStore } from '../../stores/records.js'
import { usePrizesStore } from '../../stores/prizes.js'
import { useCcicStore } from '../../stores/ccic.js'
import { usePointsStore } from '../../stores/points.js'
import { lessonSubject } from '../../utils/pointsMath.js'
import { usePluginsStore } from '../../plugins/store.js'
import { APP_VERSION, APP_VERSION_PREFIX, APP_BUILD, APP_PLATFORM, APP_NAME } from '../../utils/version.js'
import { updateState, checkForUpdates, downloadUpdate } from '../../utils/updater.js'
import { isTauri, tauriAPI } from '../../utils/tauriAPI.js'
import { dataBridge } from '../../utils/dataBridge.js'
import { createThemeVariables, DEFAULT_ACCENT, normalizeHex } from '../../utils/theme.js'
import { getCoreClient } from '../../core/client.js'
import { pointerEffectsKey, usePointerEffects } from '../../composables/usePointerEffects.js'
import { POINTER_REPLAY_EVENT, takePendingPointerReplay } from '../../utils/pointerReplay.js'

const router = useRouter()
const currentRoute = useRoute()
const settingsStore = useSettingsStore()
const layoutRef = ref(null)
const rollerVersionHost = shallowRef(null)
provide('rollerVersionHost', rollerVersionHost)
const dockViewport = window.matchMedia('(orientation: portrait) and (max-width: 767px), (orientation: landscape) and (max-height: 480px) and (pointer: coarse)')
const narrowDock = ref(dockViewport.matches)
provide('compactNavigation', narrowDock)
const drawerOpen = ref(false)
const mobileNavTrigger = ref(null)
const dockCollapsed = computed(() => narrowDock.value ? !drawerOpen.value : !!settingsStore.settings.dockCollapsed)
function handleDockViewport(event) {
  narrowDock.value = event.matches
  drawerOpen.value = false
}
function toggleDock() {
  if (!narrowDock.value) { settingsStore.update('dockCollapsed', !dockCollapsed.value); return }
  if (drawerOpen.value) { closeMobileDrawer(); return }
  drawerOpen.value = true
  nextTick(() => document.querySelector('#main-navigation .dock-item')?.focus({ preventScroll: true }))
}
function closeMobileDrawer() {
  if (!narrowDock.value || !drawerOpen.value) return
  drawerOpen.value = false
  nextTick(() => mobileNavTrigger.value?.focus({ preventScroll: true }))
}
onMounted(() => dockViewport.addEventListener('change', handleDockViewport))
onBeforeUnmount(() => dockViewport.removeEventListener('change', handleDockViewport))
const namesStore = useNamesStore()
const statisticsStore = useStatisticsStore()
const recordsStore = useRecordsStore()
const ccicStore = useCcicStore()
const prizesStore = usePrizesStore()
const pointsStore = usePointsStore()
const pluginsStore = usePluginsStore()

// 昔连的当前课程与今日课表科目自动并入积分科目表，之后仍可在科目管理里手动编辑。
function syncCcicSubjects() {
  const names = ccicStore.lessonSubjects
  if (!pointsStore.isLoaded || !names.length) return
  const mapped = names.map(name => lessonSubject(pointsStore.subjects, name)).filter(Boolean)
  pointsStore.syncExternalSubjects(mapped)
}
watch(() => ccicStore.lessonSubjects, syncCcicSubjects)
const globalAnimationSurfaceRef = ref(null)

const lang = computed(() => settingsStore.settings.language)
const systemAccent = ref(DEFAULT_ACCENT)
let autoTranslateStarted = false
let autoTranslateErrorShown = false
const autoTranslate = createAutoTranslateRuntime({
  onError: () => {
    if (autoTranslateErrorShown) return
    autoTranslateErrorShown = true
    showBanner({
      message: settingsStore.settings.language === 'en'
        ? 'Additional language could not start. The interface stays in its native language.'
        : '额外语言未能启动，界面将保持原生语言。',
      icon: 'warning-16-regular',
      type: 'warning',
      duration: 9000,
      dismissible: true
    })
  }
})
setActiveAutoTranslateRuntime(autoTranslate)
async function syncExtraLanguage() {
  if (!autoTranslateStarted) return
  await autoTranslate.sync(settingsStore.settings.extraLanguage, settingsStore.settings.language)
}
watch(() => `${settingsStore.settings.extraLanguage}|${settingsStore.settings.language}`, syncExtraLanguage)
const reducedMotionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null
const reducedMotion = ref(!!reducedMotionQuery?.matches)
let removeAccentListener
let removeReducedMotionListener
const selectedAppearance = computed(() => pluginsStore.resolveAppearance(settingsStore.settings.colorTheme, settingsStore.darkMode))
const versionBadgeOverride = computed(() => pluginsStore.componentOverrideState('app.version-badge'))
const themeClass = computed(() => ['peach', 'fluent', 'custom'].includes(settingsStore.settings.colorTheme) ? settingsStore.settings.colorTheme : 'plugin-appearance')
const resolvedThemeTokens = computed(() => {
  const settings = settingsStore.settings
  const appearance = selectedAppearance.value
  if (appearance) {
    const accent = appearance.tokens['--accent'] || appearance.light?.['--accent'] || appearance.dark?.['--accent'] || DEFAULT_ACCENT
    return {
      ...createThemeVariables(accent, settingsStore.darkMode, appearance.base === 'fluent'),
      ...appearance.tokens
    }
  }
  if (settings.colorTheme === 'custom') return createThemeVariables(settings.customThemeColor, settingsStore.darkMode, false)
  if (settings.colorTheme === 'fluent') return createThemeVariables(systemAccent.value, settingsStore.darkMode, true)
  return {}
})
const themeStyle = computed(() => {
  const scale = (settingsStore.settings.uiScale || 100) / 100
  return { '--app-user-scale': scale, fontSize: (14 * scale) + 'px', ...resolvedThemeTokens.value }
})
const pointerEffects = usePointerEffects({
  router,
  settings: computed(() => settingsStore.settings),
  layout: layoutRef,
  theme: resolvedThemeTokens,
  dark: computed(() => settingsStore.darkMode)
})
provide(pointerEffectsKey, pointerEffects)
const isDesktopApp = computed(() => getDesktopPlatform().desktop)

function pluginThemePayload() {
  const theme = settingsStore.settings.colorTheme || 'peach'
  const tokens = Object.fromEntries(Object.entries(resolvedThemeTokens.value).filter(([key]) => key.startsWith('--')))
  const accent = normalizeHex(tokens['--accent'] || (theme === 'custom' ? settingsStore.settings.customThemeColor : theme === 'fluent' ? systemAccent.value : DEFAULT_ACCENT), DEFAULT_ACCENT)
  return {
    theme,
    dark: !!settingsStore.darkMode,
    accent,
    tokens,
    appearance: selectedAppearance.value ? {
      pluginId: selectedAppearance.value.pluginId,
      id: selectedAppearance.value.id,
      title: selectedAppearance.value.title
    } : null,
    perfAnimations: settingsStore.settings.perfAnimations !== false,
    reducedMotion: reducedMotion.value
  }
}

function dispatchPluginTheme() {
  Promise.resolve(pluginsStore.dispatchEvent('app:theme-changed', pluginThemePayload()))
    .catch(error => console.warn('[plugins] theme lifecycle dispatch failed', error))
}

const dragActive = ref(false)
const showDropPassword = ref(false)
const showDropDataWarning = ref(false)
const dropPasswordMode = ref('verify')
const dropPassword = ref('')
const dropPasswordError = ref('')
const dropPasswordInputRef = ref(null)
let pendingDataImport = null
let removeDropListener
let browserDragDepth = 0
const recentDropFingerprints = new Map()

function claimDroppedFile(fingerprint) {
  const now = Date.now()
  for (const [key, timestamp] of recentDropFingerprints) {
    if (now - timestamp > 3000) recentDropFingerprints.delete(key)
  }
  if (recentDropFingerprints.has(fingerprint)) return false
  recentDropFingerprints.set(fingerprint, now)
  return true
}

const globalToast = ref(null)
provide('toast', globalToast)

function onPluginMessage(event) {
  pluginsStore.handlePluginMessage(event)
}

function onBeforeWindowUnload() {
  pluginsStore.markCleanShutdown()
  autoTranslate.flush()
}

// Banner notification system
const banners = ref([])
let bannerIdCounter = 0

function showBanner({ message, privateMessage = false, privateDetail = '', icon = 'info-16-regular', type = 'info', duration = 8000, dismissible = false, progress = 0, undoAction = null, action = null, actionLabel = '', actionIcon = '' }) {
  const existing = banners.value.find(b => b.message === message && b.privateDetail === privateDetail)
  if (existing) return { id: existing.id, update(opts) { Object.assign(existing, opts) }, dismiss() { dismissBanner(existing.id) } }

  const id = ++bannerIdCounter
  const banner = reactive({
    id, message, privateMessage, privateDetail, icon, type, dismissible, progress, undoAction, action, actionLabel, actionIcon,
    hovered: false, duration,
    _timer: null, _remaining: duration, _startTime: Date.now()
  })
  banners.value.push(banner)
  while (banners.value.length > 3) {
    banners.value.shift()
  }
  if (duration > 0) {
    startBannerTimer(banner, id)
  }
  return {
    id,
    update(opts) { Object.assign(banner, opts) },
    dismiss() { dismissBanner(id) }
  }
}

async function runBannerAction(banner) {
  const result = await banner.action?.()
  if (result !== false) dismissBanner(banner.id)
}

function startBannerTimer(banner, id) {
  banner._startTime = Date.now()
  banner._timer = setTimeout(() => dismissBanner(id), banner._remaining)
}

function pauseBannerTimer(banner) {
  if (banner._timer) clearTimeout(banner._timer)
  const elapsed = Date.now() - banner._startTime
  banner._remaining = Math.max(0, banner._remaining - elapsed)
}

function setBannerProgressEl(banner, element) {
  if (banner._progressEl === element) return
  if (banner._tween) { banner._tween.kill(); banner._tween = null }
  banner._progressEl = element
  if (!element || !(banner.duration > 0)) return
  if (!animationEnabled()) {
    try { gsap.set(element, { scaleX: 0 }) } catch {}
    return
  }
  try {
    const tween = gsap.fromTo(element, { scaleX: 1 }, { scaleX: 0, duration: banner._remaining / 1000, ease: 'none' })
    if (banner.hovered) tween.pause()
    banner._tween = tween
  } catch {}
}

function onBannerTransitionEnter(element, done) {
  if (!animationEnabled()) { done(); return }
  try {
    gsap.timeline({ defaults: { ease: 'cnr-deal' }, onComplete: done })
      .set(element, { opacity: 0, yPercent: -100, y: 0, scaleX: 0.8, filter: 'blur(8px) brightness(2)', maxHeight: 0 })
      .to(element, { yPercent: 0, y: 4, scaleX: 1.01, duration: 0.36 }, 0)
      .to(element, { opacity: 0.6, filter: 'blur(3px) brightness(1.5)', maxHeight: 40, duration: 0.18 }, 0)
      .to(element, { opacity: 1, filter: 'blur(0px) brightness(1.1)', duration: 0.18 }, 0.18)
      .to(element, { y: 0, scaleX: 1, filter: 'blur(0px) brightness(1)', duration: 0.24 }, 0.36)
  } catch { done() }
}

function onBannerTransitionLeave(element, done) {
  if (!animationEnabled()) { done(); return }
  try {
    gsap.timeline({ onComplete: done })
      .to(element, { opacity: 0, x: 60, maxHeight: 0, duration: 0.35, ease: 'cnr-out' })
  } catch { done() }
}

function killBannerTransition(element) {
  try { gsap.killTweensOf(element) } catch {}
}

function dismissBanner(id) {
  const idx = banners.value.findIndex(b => b.id === id)
  if (idx !== -1) {
    const b = banners.value[idx]
    if (b._timer) clearTimeout(b._timer)
    if (b._tween) { b._tween.kill(); b._tween = null }
    banners.value.splice(idx, 1)
  }
}

function onBannerEnter(b) {
  b.hovered = true
  if (b.duration > 0) {
    pauseBannerTimer(b)
    b._tween?.pause()
  }
}

function onBannerLeave(b) {
  b.hovered = false
  if (b.duration > 0) {
    startBannerTimer(b, b.id)
    b._tween?.play()
  }
}

provide('banner', showBanner)

async function sha256(value) {
  const bytes = new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function requestProtectedImport(bytes) {
  pendingDataImport = bytes
  const savedPassword = await dataBridge.load('password')
  dropPasswordMode.value = savedPassword?.hash ? 'verify' : 'set'
  dropPassword.value = ''
  dropPasswordError.value = ''
  showDropPassword.value = true
  await nextTick()
  dropPasswordInputRef.value?.focus()
}

function cancelProtectedImport() {
  showDropPassword.value = false
  showDropDataWarning.value = false
  dropPassword.value = ''
  dropPasswordError.value = ''
  pendingDataImport = null
}

async function confirmDropPassword() {
  if (!dropPassword.value) {
    dropPasswordError.value = lang.value === 'en' ? 'Enter a password.' : '请输入密码。'
    return
  }
  const hash = await sha256(dropPassword.value)
  if (dropPasswordMode.value === 'set') {
    await dataBridge.save('password', { hash })
  } else {
    const savedPassword = await dataBridge.load('password')
    if (!savedPassword?.hash || hash !== savedPassword.hash) {
      dropPasswordError.value = lang.value === 'en' ? 'Incorrect password.' : '密码错误。'
      return
    }
  }
  showDropPassword.value = false
  dropPassword.value = ''
  showDropDataWarning.value = true
}

async function importProtectedData() {
  if (!pendingDataImport) return
  const bytes = pendingDataImport
  showDropDataWarning.value = false
  pendingDataImport = null
  const result = await dataBridge.importDataBytes(bytes)
  if (!result?.success) {
    showBanner({
      message: `${lang.value === 'en' ? 'Data import failed' : '程序数据导入失败'}：${result?.error || (lang.value === 'en' ? 'Unknown error' : '未知错误')}`,
      icon: 'warning-16-regular', type: 'warning', duration: 10000, dismissible: true
    })
    return
  }
  showBanner({
    message: lang.value === 'en' ? 'Data imported. Reload to apply it.' : '程序数据已导入，重新加载后生效。',
    icon: 'checkmark-circle-16-regular', type: 'success', duration: 0, dismissible: true,
    action: () => window.location.reload(),
    actionLabel: lang.value === 'en' ? 'Reload' : '重新加载',
    actionIcon: 'arrow-clockwise-16-regular'
  })
}

async function routeSmartImport(fileName, bytes) {
  if (/\.cnrp$/i.test(String(fileName || ''))) {
    const inspected = await pluginsStore.inspectPackage(bytes)
    const permissions = inspected.manifest.permissions?.length ? inspected.manifest.permissions.join('\n• ') : (lang.value === 'en' ? 'None' : '无')
    const dependencies = inspected.manifest.dependencies?.length
      ? inspected.manifest.dependencies.map(item => `${item.id} ${item.range || item.version || '*'}`).join('\n• ')
      : (lang.value === 'en' ? 'None' : '无')
    const confirmed = window.confirm(lang.value === 'en'
      ? `Install ${inspected.manifest.name} v${inspected.manifest.version}?\n\nPermissions:\n• ${permissions}\n\nDependencies:\n• ${dependencies}`
      : `安装「${inspected.manifest.name}」v${inspected.manifest.version}？\n\n所需权限：\n• ${permissions}\n\n依赖插件：\n• ${dependencies}`)
    if (!confirmed) return
    const installed = await pluginsStore.installPackage(bytes, { origin: 'local' })
    await router.push('/plugins')
    showBanner({
      message: `${lang.value === 'en' ? 'Plugin installed' : '插件已安装'}：${installed.manifest.name}`,
      icon: 'plug-connected-16-regular', type: 'success', duration: 6000
    })
    return
  }
  const { parseSmartFile } = await import('../../utils/smartImport')
  const parsed = parseSmartFile(fileName, bytes)
  if (parsed.kind === 'data') {
    await requestProtectedImport(parsed.bytes)
    return
  }
  if (parsed.kind === 'names') {
    const imported = await namesStore.importList(parsed.list)
    if (!imported) throw new Error(lang.value === 'en' ? 'Invalid people list' : '人员名单格式无效')
    await router.push('/lists')
    showBanner({ message: lang.value === 'en' ? 'People list imported' : '人员名单已导入', privateDetail: imported.name, icon: 'checkmark-circle-16-regular', type: 'success', duration: 6000 })
    return
  }
  const result = await prizesStore.importList(parsed.list)
  if (!result?.success) throw new Error(result?.error || (lang.value === 'en' ? 'Invalid prize list' : '奖品单格式无效'))
  await router.push('/lottery/prizes/manage')
  showBanner({ message: lang.value === 'en' ? 'Prize list imported' : '奖品单已导入', privateDetail: result.list.name, icon: 'checkmark-circle-16-regular', type: 'success', duration: 6000 })
}

async function processBrowserFiles(files) {
  for (const file of Array.from(files || [])) {
    const fingerprint = `web:${file.name}:${file.size}:${file.lastModified}`
    if (!claimDroppedFile(fingerprint)) continue
    try {
      await routeSmartImport(file.name, new Uint8Array(await file.arrayBuffer()))
    } catch (error) {
      showBanner({ message: `${file.name}：${error.message || error}`, privateMessage: true, icon: 'warning-16-regular', type: 'warning', duration: 10000, dismissible: true })
    }
  }
}

async function processTauriPaths(paths) {
  for (const path of new Set(paths || [])) {
    const fingerprint = `tauri:${String(path).toLowerCase()}`
    if (!claimDroppedFile(fingerprint)) continue
    try {
      const file = await tauriAPI.readDroppedFile(path)
      if (!file?.base64) throw new Error(lang.value === 'en' ? 'Unable to read file' : '无法读取文件')
      const binary = atob(file.base64)
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
      await routeSmartImport(file.name, bytes)
    } catch (error) {
      const fileName = String(path).split(/[\\/]/).pop() || String(path)
      showBanner({ message: `${fileName}：${error.message || error}`, privateMessage: true, icon: 'warning-16-regular', type: 'warning', duration: 10000, dismissible: true })
    }
  }
}

function onBrowserDragEnter(event) {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return
  event.preventDefault()
  browserDragDepth += 1
  dragActive.value = true
}

function onBrowserDragOver(event) {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onBrowserDragLeave(event) {
  event.preventDefault()
  browserDragDepth = Math.max(0, browserDragDepth - 1)
  if (browserDragDepth === 0) dragActive.value = false
}

function onBrowserDrop(event) {
  event.preventDefault()
  browserDragDepth = 0
  dragActive.value = false
  processBrowserFiles(event.dataTransfer?.files)
}

async function setupFileDrop() {
  if (isTauri() && !isDesktopApp.value) return
  if (isDesktopApp.value) {
    const { getCurrentWebview } = await import('@tauri-apps/api/webview')
    removeDropListener = await getCurrentWebview().onDragDropEvent(event => {
      if (event.payload.type === 'enter' || event.payload.type === 'over') dragActive.value = true
      if (event.payload.type === 'leave') dragActive.value = false
      if (event.payload.type === 'drop') {
        dragActive.value = false
        processTauriPaths(event.payload.paths)
      }
    })
    return
  }
  window.addEventListener('dragenter', onBrowserDragEnter)
  window.addEventListener('dragover', onBrowserDragOver)
  window.addEventListener('dragleave', onBrowserDragLeave)
  window.addEventListener('drop', onBrowserDrop)
  removeDropListener = () => {
    window.removeEventListener('dragenter', onBrowserDragEnter)
    window.removeEventListener('dragover', onBrowserDragOver)
    window.removeEventListener('dragleave', onBrowserDragLeave)
    window.removeEventListener('drop', onBrowserDrop)
  }
}

const appContentRef = ref(null)
const routeStageRef = ref(null)
let navigationCycle = null
let activeEnterRun = null
let activeRouteGhost = null
let navigationSequence = 0
const MAX_PAGE_TRANSITION_MS = 5200

function pageVariant(phase, direction) { return direction + '.' + phase }
function pageAnimationsEnabled() {
  // The application owns this switch. Do not silently override it with the
  // browser/Windows reduced-motion preference; users can disable motion here.
  return settingsStore.settings.perfAnimations !== false
}
function isUsablePageTransitionRun(run) {
  if (!run || typeof run !== 'object') return false
  const duration = Number(run.totalDurationMs)
  if (!Number.isFinite(duration) || duration <= 0 || !run.finished) return false
  return true
}
function pageTransitionDeadline(run, phase) {
  let duration = Number(run?.totalDurationMs || 0)
  if (!Number.isFinite(duration) || duration <= 0) duration = phase === 'leave' ? 360 : 520
  return Math.min(MAX_PAGE_TRANSITION_MS, Math.max(240, Math.ceil(duration) + 300))
}
function runDefaultGsapPageTransition(stage, ghost, direction) {
  let settled = false
  let settleRun
  const finished = new Promise(resolve => { settleRun = resolve })
  const settle = () => {
    if (settled) return
    settled = true
    try { gsap.set(stage, { clearProps: 'transform,clipPath,opacity,filter,boxShadow' }) } catch {}
    try { if (ghost) gsap.set(ghost, { clearProps: 'transform,clipPath,opacity,filter,boxShadow' }) } catch {}
    settleRun()
  }
  const sign = direction === 'back' ? -1 : 1
  const timeline = gsap.timeline({
    defaults: { overwrite: 'auto' },
    onComplete: settle,
    onInterrupt: settle
  })
  // This is the GSAP equivalent of the original legacy Vue
  // transition: leave the old page completely, then bring the new page in.
  // Keeping the phases sequential is what makes the old effect feel calm and
  // readable instead of producing a layered/blurred double exposure.
  const leaveDuration = 0.28
  const enterDuration = 0.4
  gsap.set(stage, {
    x: sign * 40,
    scale: 0.97,
    opacity: 0,
    filter: 'blur(4px)',
    transformOrigin: '50% 50%'
  })
  if (ghost) {
    gsap.set(ghost, {
      x: 0,
      scale: 1,
      opacity: 1,
      filter: 'blur(0px)',
      transformOrigin: '50% 50%'
    })
    timeline.to(ghost, {
      opacity: 0,
      x: -sign * 24,
      scale: 0.98,
      filter: 'blur(2px)',
      duration: leaveDuration,
      ease: 'power4.in'
    }, 0)
    timeline.to(stage, {
      opacity: 1,
      x: 0,
      scale: 1,
      filter: 'blur(0px)',
      duration: enterDuration,
      ease: 'power4.out'
    }, leaveDuration)
  } else {
    timeline.to(stage, {
      opacity: 1,
      x: 0,
      scale: 1,
      filter: 'blur(0px)',
      duration: enterDuration,
      ease: 'power4.out'
    }, 0)
  }
  return {
    animation: timeline,
    totalDurationMs: Math.ceil(timeline.totalDuration() * 1000),
    finished,
    cancel() { try { timeline.kill() } finally { settle() } }
  }
}
function startPageVisual(element, phase, direction) {
  if (!element || !pageAnimationsEnabled()) return null
  const variant = pageVariant(phase, direction)
  try {
    return pluginsStore.startAnimation('page.transition', element, { variant })
  } catch (error) {
    console.warn('[navigation] GSAP page transition failed', error)
    return null
  }
}

function settleVisualRun(run, phase, cleanup) {
  if (!run) {
    cleanup?.()
    return () => {}
  }
  let settled = false
  const complete = () => {
    if (settled) return
    settled = true
    clearTimeout(watchdog)
    cleanup?.()
  }
  const watchdog = setTimeout(() => {
    try { run.cancel?.() } catch {}
    complete()
  }, pageTransitionDeadline(run, phase))
  Promise.resolve(run.finished).catch(() => undefined).then(complete)
  return () => {
    try { run.cancel?.() } catch {}
    complete()
  }
}

function removeRouteGhost() {
  activeRouteGhost?.cancel?.()
  activeRouteGhost?.element?.remove?.()
  activeRouteGhost = null
}

function createRouteGhost(direction) {
  removeRouteGhost()
  const source = routeStageRef.value
  const container = appContentRef.value
  if (!(source instanceof Element) || !(container instanceof Element)) return null

  const ghost = source.cloneNode(true)
  ghost.classList.add('route-page-ghost')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('inert', '')
  ghost.style.background = 'var(--bg-base)'
  for (const node of ghost.querySelectorAll('[id]')) node.removeAttribute('id')
  container.appendChild(ghost)
  const record = { element: ghost, direction, cancel: null }
  record.cancel = () => {
    ghost.remove()
    if (activeRouteGhost === record) activeRouteGhost = null
  }
  activeRouteGhost = record
  return record
}

function startRouteTransition(cycle) {
  activeEnterRun?.cancel?.()
  const element = routeStageRef.value
  if (!(element instanceof Element) || cycle !== navigationCycle) return
  const ghost = cycle.ghost
  if (!pageAnimationsEnabled()) {
    ghost?.cancel?.()
    return
  }

  // When Swarm is inactive for this route, a selected preset owns the entire
  // page transition, without the host tween or a global overlay on top.
  if (pluginsStore.hasAnimation('page.transition')) {
    const enter = startPageVisual(element, 'enter', cycle.direction)
    const leave = ghost ? startPageVisual(ghost.element, 'leave', cycle.direction) : null
    if (isUsablePageTransitionRun(enter) && (!ghost || isUsablePageTransitionRun(leave))) {
      if (ghost) {
        ghost.cancel = settleVisualRun(leave, 'leave', () => {
          ghost.element.remove()
          if (activeRouteGhost === ghost) activeRouteGhost = null
        })
      }
      const record = { run: enter, cancel: null }
      record.cancel = settleVisualRun(enter, 'enter', () => {
        if (activeEnterRun === record) activeEnterRun = null
      })
      activeEnterRun = record
      return
    }
    try { enter?.cancel?.() } catch {}
    try { leave?.cancel?.() } catch {}
  }

  const run = runDefaultGsapPageTransition(element, ghost?.element, cycle.direction)
  if (ghost) {
    ghost.cancel = settleVisualRun(run, 'leave', () => {
      ghost.element.remove()
      if (activeRouteGhost === ghost) activeRouteGhost = null
    })
  }
  const record = { run, cancel: null }
  record.cancel = settleVisualRun(run, 'enter', () => {
    if (activeEnterRun === record) activeEnterRun = null
  })
  activeEnterRun = record
}

// Keep the route hook name stable for diagnostics and existing regression
// checks; page animations still never own Vue's route lifecycle.
function startRouteEnter(cycle) { startRouteTransition(cycle) }

function routeAnimationOrder(route) {
  if (route.name === 'PluginPage') {
    const page = pluginsStore.pageById(route.params.pluginId, route.params.pageId)
    const order = Number(page?.order ?? 500) / 1000
    return page?.location === 'dock' ? 550 + order : 781 + order
  }
  return Number(route.meta.order ?? 0)
}

const removeBeforeRouteGuard = router.beforeEach((to, from) => {
  // Swarm captures the destination, so there must be no departing clone or
  // partially transparent page tween in its snapshot.
  if (pointerEffects.prepareRoute(to, from) || (to.meta.rollerWorkspace && from.meta.rollerWorkspace)) {
    activeEnterRun?.cancel?.()
    removeRouteGhost()
    navigationCycle = null
    return
  }
  const toIdx = routeAnimationOrder(to)
  const fromIdx = routeAnimationOrder(from)
  const direction = toIdx >= fromIdx ? 'forward' : 'back'
  activeEnterRun?.cancel?.()
  const cycle = { id: ++navigationSequence, direction, ghost: null }
  if (from.name) cycle.ghost = createRouteGhost(direction)
  navigationCycle = cycle
})

// Scroll to top on route change.
const removeAfterRouteHook = router.afterEach((to, from, failure) => {
  const cycle = navigationCycle
  if (failure) {
    cycle?.ghost?.cancel?.()
    return
  }
  pluginsStore.dispatchEvent('app:route-changed', {
    from: { path: from.path, name: String(from.name || '') },
    to: { path: to.path, name: String(to.name || '') }
  })
  nextTick(() => {
    // Wait for Vue to commit and paint the new route stage before starting
    // GSAP/WAAPI. Starting in the same microtask can capture a zero-sized
    // stage during async route resolution, which makes the transition appear
    // to be a hard cut.
    if (cycle) requestAnimationFrame(() => requestAnimationFrame(() => startRouteEnter(cycle)))
    if (!to.path.startsWith(from.path + '/')) {
      const content = document.querySelector('.app-content')
      if (content) content.scrollTop = 0
    }
    autoTranslate.refresh(420)
  })
})

document.title = APP_NAME

function handlePointerReplay(event) {
  pointerEffects.replay(event.detail || {})
}

onMounted(() => {
  window.addEventListener(POINTER_REPLAY_EVENT, handlePointerReplay)
  const pending = takePendingPointerReplay()
  if (pending) pointerEffects.replay(pending)
})

onMounted(async () => {
  if (reducedMotionQuery) {
    const onReducedMotionChange = event => { reducedMotion.value = !!event.matches }
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', onReducedMotionChange)
      removeReducedMotionListener = () => reducedMotionQuery.removeEventListener('change', onReducedMotionChange)
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(onReducedMotionChange)
      removeReducedMotionListener = () => reducedMotionQuery.removeListener(onReducedMotionChange)
    }
  }
  await namesStore.initialize()
  await statisticsStore.initialize()
  await recordsStore.initialize()
  await prizesStore.initialize()
  await pointsStore.initialize()
  if (settingsStore.settings.ccicEnabled) void ccicStore.initialize()
  syncCcicSubjects()
  // Web：stores 就绪后预同步 Core Worker，首抽不再付 state.sync 延迟
  void getCoreClient().warmWebState()
  const safeModeStatus = globalThis.__CYRENE_SAFE_MODE__ || { enabled: false, source: 'default', stale: false, errorCode: '', diagnostic: '' }
  pluginsStore.configureSafeMode(safeModeStatus)
  await pluginsStore.initialize()
  pluginsStore.setBannerHandler(showBanner)
  autoTranslateStarted = true
  void syncExtraLanguage()
  if (safeModeStatus.enabled || safeModeStatus.errorCode) {
    showBanner({
      message: safeModeStatus.enabled
        ? `安全模式已启用：${safeModeStatus.path || '请修改 safemode.json 后重启'}`
        : `安全模式配置诊断：${safeModeStatus.diagnostic || safeModeStatus.errorCode}`,
      icon: 'shield-error-24-regular', type: 'warning', duration: 0, dismissible: true
    })
  }
  try {
    await pluginsStore.activateEnabled()
  } catch (error) {
    showBanner({ message: `插件已进入纯净模式：${error.message || error}`, icon: 'shield-error-24-regular', type: 'warning', duration: 10000, dismissible: true })
  }
  pluginsStore.registerAnimationSurface('global.transition', globalAnimationSurfaceRef.value)
  pluginsStore.dispatchEvent('app:ready', { route: currentRoute.path, version: APP_VERSION, platform: APP_PLATFORM })
  window.addEventListener('message', onPluginMessage)
  window.addEventListener('beforeunload', onBeforeWindowUnload)
  window.addEventListener('resize', onPluginResize)
  await setupFileDrop()
  if (isDesktopApp.value) {
    systemAccent.value = normalizeHex(await tauriAPI.systemAccent(), DEFAULT_ACCENT)
  }
  if (isDesktopApp.value) checkForUpdates(true, showBanner)
  if (isDesktopApp.value && settingsStore.settings.floatingWindowEnabled) {
    if (isTauri()) await tauriAPI.invoke('open_floating_window')
  }
})

onBeforeUnmount(() => {
  window.removeEventListener(POINTER_REPLAY_EVENT, handlePointerReplay)
  activeEnterRun?.cancel?.()
  removeRouteGhost()
  removeBeforeRouteGuard()
  removeAfterRouteHook()
  autoTranslate.dispose()
  pluginsStore.markCleanShutdown()
  pluginsStore.unregisterAnimationSurface('global.transition', globalAnimationSurfaceRef.value)
  cancelAnimationFrame(pluginResizeFrame)
  removeAccentListener?.()
  removeReducedMotionListener?.()
  removeDropListener?.()
  window.removeEventListener('message', onPluginMessage)
  window.removeEventListener('beforeunload', onBeforeWindowUnload)
  window.removeEventListener('resize', onPluginResize)
})

let pluginResizeFrame = 0
function onPluginResize() {
  cancelAnimationFrame(pluginResizeFrame)
  pluginResizeFrame = requestAnimationFrame(() => {
    pluginsStore.dispatchEvent('app:resize', { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 })
  })
}

watch(
  () => [
    settingsStore.settings.colorTheme,
    settingsStore.darkMode,
    settingsStore.settings.customThemeColor,
    settingsStore.settings.perfAnimations,
    systemAccent.value,
    reducedMotion.value,
    selectedAppearance.value
  ],
  dispatchPluginTheme,
  { deep: true, immediate: true }
)

watch(
  () => [pluginsStore.initialized, settingsStore.settings.colorTheme, pluginsStore.contributedAppearancePacks.map(pack => pack.value).join('|')],
  ([ready, value]) => {
    if (!ready || !String(value || '').startsWith('plugin-appearance::') || pluginsStore.appearanceByValue(value)) return
    settingsStore.update('colorTheme', 'peach')
    showBanner({
      message: lang.value === 'en' ? 'The selected plugin appearance is unavailable. Peach has been restored.' : '所选插件外观已不可用，已恢复桃粉主题。',
      icon: 'paint-brush-16-regular', type: 'warning', duration: 6000, dismissible: true
    })
  }
)

watch(() => settingsStore.settings.uiScale, (val) => {
  document.documentElement.style.setProperty('--ui-scale', (val || 100) / 100 * 1.25)
}, { immediate: true })

watch(() => settingsStore.settings.nameFontSize, (val) => {
  document.documentElement.style.setProperty('--name-font-factor', val || 1)
}, { immediate: true })

function applyFontFamily(val) {
  const font = val === 'MiSans' ? 'MiSans' : 'HarmonyOS'
  document.documentElement.style.setProperty('--font-ui', `'${font}', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif`)
  document.documentElement.style.setProperty('--font-display', `'${font}', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif`)
  document.documentElement.style.setProperty('--font-num', `'Wengfaluosi', '${font}', system-ui, sans-serif`)
}

watch(() => settingsStore.settings.fontFamily, (val) => {
  applyFontFamily(val)
}, { immediate: true })
</script>

<style scoped>
.app-layout {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-base);
  overflow: hidden;
  position: relative;
  transform: scale(var(--ui-scale, 1));
  transform-origin: top left;
  width: calc(100vw / var(--ui-scale, 1));
  height: calc(100vh / var(--ui-scale, 1));
}
.plugin-global-animation-surface {
  position: absolute;
  inset: var(--titlebar-height, 40px) 0 0 var(--dock-width);
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  overflow: hidden;
  background: transparent;
}
.app-foreground-layer { position: relative; z-index: 1; }
.dock-scrim { position: absolute; inset: 0; z-index: 90; border: 0; background: #18101826; }

/* 手机抽屉：从左侧滑入，遮罩同时淡入；关闭时反向。 */
.dock-drawer-enter-active,
.dock-drawer-leave-active {
  transition: transform 260ms cubic-bezier(0.1, 0.9, 0.2, 1), opacity 200ms ease;
}
.dock-drawer-enter-from,
.dock-drawer-leave-to {
  transform: translateX(-100%);
  opacity: 0.35;
}
.dock-scrim-enter-active,
.dock-scrim-leave-active { transition: opacity 220ms ease; }
.dock-scrim-enter-from,
.dock-scrim-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .dock-drawer-enter-active, .dock-drawer-leave-active,
  .dock-scrim-enter-active, .dock-scrim-leave-active { transition-duration: 0ms; }
}
.perf-no-anim .dock-drawer-enter-active,
.perf-no-anim .dock-drawer-leave-active,
.perf-no-anim .dock-scrim-enter-active,
.perf-no-anim .dock-scrim-leave-active { transition: none !important; }

.app-body {
  flex: 1;
  display: flex;
  overflow: hidden;
  min-height: 0;
}

.app-content {
  flex: 1;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--bg-base);
  position: relative;
}

.route-page-stage {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  min-height: 100%;
  isolation: isolate;
  backface-visibility: hidden;
  transform-style: preserve-3d;
}

.route-page-ghost {
  position: absolute;
  inset: 0 0 auto;
  z-index: 2;
  width: 100%;
  min-height: 100%;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
  contain: paint;
  backface-visibility: hidden;
  transform-style: preserve-3d;
  background: var(--bg-base);
}

.version-badge {
  position: fixed;
  bottom: 0px;
  right: 24px;
  font-size: var(--plugin-component-app-version-badge-font-size, 12px);
  font-weight: var(--plugin-component-app-version-badge-font-weight, inherit);
  font-family: var(--plugin-component-app-version-badge-font-family, var(--font-ui));
  color: var(--plugin-component-app-version-badge-foreground, var(--text-muted));
  background: var(--plugin-component-app-version-badge-background, transparent);
  padding: var(--plugin-component-app-version-badge-padding, 0);
  gap: var(--plugin-component-app-version-badge-gap, 0);
  opacity: 0.5;
  pointer-events: none;
  z-index: 999999;
  display: flex;
  align-items: baseline;
  gap: 3px;
}
.version-badge.plugin-reserved { visibility: hidden; }
/* The toolbar only changes placement; every visual token still comes from the global badge. */
.version-badge.version-in-footer { position: static; max-width: 100%; overflow: hidden; white-space: nowrap; }

.file-drop-overlay {
  position: fixed;
  inset: 40px 0 0 var(--dock-width);
  z-index: 999998;
  display: grid;
  place-items: center;
  pointer-events: none;
  background: color-mix(in srgb, var(--bg-base) 74%, transparent);
  backdrop-filter: blur(10px);
}

.file-drop-target {
  width: min(420px, calc(100vw - var(--dock-width) - 48px));
  min-height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  border: 2px dashed var(--accent);
  border-radius: var(--radius-lg);
  color: var(--text-primary);
  background: var(--bg-card-solid);
  box-shadow: var(--shadow-16);
}

.file-drop-target strong { font-size: 18px; font-weight: 600; }
.file-drop-target span { font-size: 12px; color: var(--text-muted); }
.drop-overlay-enter-active, .drop-overlay-leave-active { transition: opacity var(--duration-fast) ease; }
.drop-overlay-enter-from, .drop-overlay-leave-to { opacity: 0; }

.drop-modal-body { display: grid; gap: 12px; }
.drop-modal-body p { margin: 0; color: var(--text-secondary); line-height: 1.6; }
.drop-modal-error { color: #c42b1c; font-size: 12px; }

.v-prefix { font-family: var(--font-ui); font-size: 12px; }
.v-num { font-family: var(--font-ui); font-size: 13px; font-weight: 500; }
.v-sep { font-family: var(--font-ui); font-size: 12px; }

/* Banner Container */
.banner-container {
  position: fixed;
  top: 0;
  left: var(--dock-width);
  right: 0;
  z-index: 99999;
  display: flex;
  flex-direction: column;
  pointer-events: none;
}

/* Banner Notification */
.notify-banner {
  position: relative;
  height: 40px;
  overflow: hidden;
  pointer-events: all;
  display: flex;
  align-items: center;
  border-bottom: 1px solid rgba(255,255,255,0.1);
}

.notify-banner.banner-info,
.notify-banner.banner-success,
.notify-banner.banner-warning,
.notify-banner.banner-download {
  background: linear-gradient(90deg, #F3AAE1 0%, #99B9F2 100%);
  color: #3a1a2e;
}

.dark .notify-banner.banner-info,
.dark .notify-banner.banner-success,
.dark .notify-banner.banner-warning,
.dark .notify-banner.banner-download {
  background: #4a1a35;
  color: #f0c0dd;
}

/* Progress bar background for countdown/download */
.banner-progress-bg {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  background: rgba(255,255,255,0.1);
  z-index: 0;
  transform-origin: left center;
}

/* Scanline effect */
.banner-scanline {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent,
    transparent 2px,
    rgba(255,255,255,0.06) 2px,
    rgba(255,255,255,0.06) 4px
  );
  z-index: 1;
  pointer-events: none;
  animation: scanline-scroll 8s linear infinite;
}

@keyframes scanline-scroll {
  0% { background-position: 0 0; }
  100% { background-position: 0 100px; }
}

/* Performance: disable scanline */
.perf-no-anim .banner-scanline {
  animation: none !important;
}

.banner-content {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
  height: 100%;
  width: 100%;
  font-size: 13px;
  font-weight: 500;
}

.banner-icon {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.banner-text {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.banner-progress-num {
  font-family: var(--font-num);
  font-variant-numeric: tabular-nums;
  font-size: calc(13px * 1.6);
  font-weight: 700;
  flex-shrink: 0;
  text-shadow: 0 0 8px rgba(255,255,255,0.3);
}

.banner-dismiss {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255,255,255,0.1);
  border: none;
  color: inherit;
  cursor: pointer;
  border-radius: 2px;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.banner-dismiss:hover {
  background: rgba(255,255,255,0.2);
  transform: rotate(90deg);
}

.banner-undo {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  background: rgba(255,255,255,0.15);
  border: 1px solid rgba(255,255,255,0.25);
  border-radius: var(--radius-sm);
  color: inherit;
  cursor: pointer;
  font-size: 12px;
  font-family: var(--font-ui);
  transition: all 0.2s ease;
  flex-shrink: 0;
  margin-left: 4px;
}

.banner-undo:hover {
  background: rgba(255,255,255,0.25);
}

/* Page transitions */

.compact-nav .app-body { flex-direction: column; }
.compact-nav .app-content { height: auto; width: 100%; min-width: 0; font-size: 14px; zoom: var(--app-user-scale, 1); }
.compact-nav .banner-container { top: calc(var(--compact-header-height) + env(safe-area-inset-top, 0px)); left: 0; }
/* 手机抽屉打开时，横幅要退到内容层后面，不能挡住最上面的导航项。 */
.compact-nav.drawer-open .banner-container { z-index: 0; }
/* 手机端版本号移到抽屉底部和关于页，避免悬浮在主操作区。 */
.compact-nav .version-badge { display: none; }
</style>
