<template>
  <SplashScreen v-if="!isFloatingRoute && showSplash" @done="showSplash = false" />
  <router-view v-else-if="isFloatingRoute" />
  <AppLayout v-else />
  <TelemetryNotice v-if="!isFloatingRoute && !showSplash && noticeKind" :kind="noticeKind" @done="noticeKind = null" />
  <div v-if="legacyImportState.prompt" class="legacy-import-mask" role="dialog" aria-modal="true" aria-labelledby="legacy-import-title">
    <div class="legacy-import-card">
      <h2 id="legacy-import-title">{{ settingsStore.settings.language === 'en' ? 'Import data from the old site?' : '要导入旧站点的数据吗？' }}</h2>
      <p>{{ settingsStore.settings.language === 'en' ? 'You opened the roller at its new address for the first time. If you had lists and records on the old site (web点名器.昔涟.cn), you can import them now.' : '检测到你第一次在新地址打开点名器。如果之前在旧站点（web点名器.昔涟.cn）存有名单和记录，可以现在导入过来。' }}</p>
      <div class="legacy-import-actions">
        <FluentButton variant="primary" @click="acceptLegacyImport">{{ settingsStore.settings.language === 'en' ? 'Import old data' : '导入旧站数据' }}</FluentButton>
        <FluentButton variant="secondary" @click="declineLegacyImport">{{ settingsStore.settings.language === 'en' ? 'Not now' : '暂不导入' }}</FluentButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from './components/layout/AppLayout.vue'
import SplashScreen from './components/SplashScreen.vue'
import TelemetryNotice from './components/TelemetryNotice.vue'
import { useSettingsStore } from './stores/settings.js'
import { getTelemetryNoticeKind } from './utils/telemetryNotice.js'
import { tauriAPI } from './utils/tauriAPI.js'
import { getDesktopPlatform } from './utils/desktopRuntime.js'
import { dispatchUriNavigation, parseCyreneUri, parseWebHash } from './utils/uriNavigation.js'
import { requestPointerReplay } from './utils/pointerReplay.js'
import { usePluginsStore } from './plugins/store.js'
import { installTtsAnnouncer } from './utils/tts/announcer.js'
import { legacyImportState, acceptLegacyImport, declineLegacyImport } from './utils/legacyImport.js'

const settingsStore = useSettingsStore()
const pluginsStore = usePluginsStore()
const route = useRoute()
const router = useRouter()
const isFloatingRoute = computed(() => route.path === '/floating')
const initialSplash = !isFloatingRoute.value && settingsStore.settings.disableSplash !== true
const showSplash = ref(initialSplash)
const splashPlayed = ref(initialSplash)
const noticeKind = ref(settingsStore.settings.diagnosticsEnabled
  ? getTelemetryNoticeKind({ hasExistingData: !settingsStore.isFreshInstall })
  : null)
let unlistenMainShown
let unlistenUriOpen

function playSplashOnce() {
  if (splashPlayed.value || settingsStore.settings.disableSplash === true) return false
  splashPlayed.value = true
  showSplash.value = true
  return true
}

function waitForPaint() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}

async function prepareTauriMainWindowShow() {
  playSplashOnce()
  await nextTick()
  await waitForPaint()
  await tauriAPI.showMainWindow()
}

async function ensureFullscreenWindow() {
  if (!getDesktopPlatform().desktop) {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => {})
    return
  }
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const win = getCurrentWindow()
    // 已经在全屏就什么都不做；重复 setFullscreen 会让 Windows 重排窗口。
    if (await win.isFullscreen().catch(() => false)) return
    await win.setFullscreen(true).catch(() => {})
  } catch {}
}

async function applyNavigation(navigation) {
  if (!navigation) return false
  if (navigation.fullscreen) await ensureFullscreenWindow()
  if (navigation.route && router.currentRoute.value.path !== navigation.route) {
    await router.push(navigation.route)
  }
  dispatchUriNavigation(navigation)
  if (navigation.replay) {
    // 等路由/场景稳定一帧再重绘，避免和自动路由动画抢同一帧。
    setTimeout(() => requestPointerReplay(navigation.replay), 60)
  }
  return true
}

async function handleDesktopUri(uri) {
  const navigation = parseCyreneUri(uri)
  if (!navigation) {
    await prepareTauriMainWindowShow()
    return
  }
  await applyNavigation(navigation)
  await prepareTauriMainWindowShow()
}

async function listenForMainWindowShow() {
  if (getDesktopPlatform().desktop) {
    const { listen } = await import('@tauri-apps/api/event')
    unlistenMainShown = await listen('main-window-show-requested', prepareTauriMainWindowShow)
    unlistenUriOpen = await listen('uri-open-requested', event => handleDesktopUri(event.payload))
    return !!(await tauriAPI.mainWindowReady())
  }
  return false
}

onMounted(async () => {
  if (typeof window !== 'undefined' && window.__CYRENE_SAFE_MODE__) pluginsStore.configureSafeMode(window.__CYRENE_SAFE_MODE__)
  await nextTick()
  if (isFloatingRoute.value) return
  installTtsAnnouncer()
  if (getDesktopPlatform().desktop) {
    const initialUriPending = await listenForMainWindowShow()
    if (initialUriPending) return
    const autoStart = await tauriAPI.isAutoStartLaunch()
    if (autoStart && settingsStore.settings.autoStartToTray) {
      return
    }
    await prepareTauriMainWindowShow()
  } else {
    await router.isReady()
    await applyNavigation(parseWebHash())
    playSplashOnce()
  }
})
onBeforeUnmount(() => { unlistenMainShown?.(); unlistenUriOpen?.() })
</script>


<style scoped>
.legacy-import-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(40, 24, 32, 0.36);
  backdrop-filter: blur(6px);
}
.legacy-import-card {
  width: min(440px, 100%);
  padding: 24px;
  border-radius: 16px;
  background: var(--bg-card, #fff8fb);
  color: var(--text-primary, #3c2c34);
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.2);
}
.legacy-import-card h2 {
  margin: 0 0 10px;
  font-size: 18px;
}
.legacy-import-card p {
  margin: 0 0 18px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-secondary, #6a5760);
}
.legacy-import-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
