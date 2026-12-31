<template>
  <SplashScreen v-if="!isFloatingRoute && showSplash" @done="showSplash = false" />
  <router-view v-else-if="isFloatingRoute" />
  <AppLayout v-else />
  <TelemetryNotice v-if="!isFloatingRoute && !showSplash && noticeKind" :kind="noticeKind" @done="noticeKind = null" />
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
