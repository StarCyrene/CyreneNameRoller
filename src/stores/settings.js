import { defineStore } from 'pinia'
import { ref } from 'vue'
import { dataBridge } from '../utils/dataBridge.js'
import { normalizeFloatingWindowOpacity, normalizeFloatingWindowStyle } from '../utils/floatingWindowStyle.js'
import { normalizeFloatingWindowSize, normalizeFloatingWindowTextSize } from '../utils/floatingWindowSize.js'
import {
  DEFAULT_FLOATING_WINDOW_BACKGROUND_COLOR,
  DEFAULT_FLOATING_WINDOW_TEXT,
  DEFAULT_FLOATING_WINDOW_TEXT_COLOR,
  normalizeFloatingWindowBackgroundColor,
  normalizeFloatingWindowText,
  normalizeFloatingWindowTextColor
} from '../utils/floatingWindowText.js'
import { normalizeAutoStopDuration } from '../utils/autoStop.mjs'
import { normalizePointerDrawingSpeed } from '../utils/pointerDrawingPreferences.mjs'
import { normalizeSettingsLocale, selectInterfaceLanguage } from '../utils/settingsLocale.mjs'
import { normalizeTtsSettings } from '../utils/tts/preferences.js'
import { reportError } from '../utils/errorReporting.js'

const DEFAULT_SETTINGS = {
  recordCounts: true,
  rainbowNames: true,
  englishMode: false,
  language: 'zh',
  extraLanguage: '',
  groupMode: false,
  multiMode: false,
  peopleCount: 2,
  allowDuplicates: false,
  forbidDuplicates: false,
  multiStepStop: true,
  autoStop: false,
  autoStopDuration: 3,
  finishAnimation: 'spotlight',
  decelerateFinish: false,
  stepStopInterval: 0.15,
  theme: 'default',
  colorTheme: 'peach',
  customThemeColor: '#0078d4',
  downloadSource: 'ghproxy',
  particles: true,
  blur: true,
  animSpeed: 1,
  uiScale: 100,
  uiScaleVersion: 2,
  nameFontSize: 1.0,
  fontFamily: 'MiSans',
  darkMode: false,
  nameColorMode: 'gradient',
  customNameColorLight: '#d04a9d',
  customNameColorDark: '#f09bd7',
  perfBlur: true,
  perfShadows: true,
  perfAnimations: true,
  pointerEffects: false,
  pointerDrawingSound: false,
  pointerDrawingSpeed: 1,
  pointerHideWorkerPointers: false,
  dockCollapsed: false,
  disableSplash: false,
  diagnosticsEnabled: true,
  floatingWindowEnabled: false,
  floatingWindowStyle: 'text',
  floatingWindowOpacity: 100,
  floatingWindowCustomImage: '',
  floatingWindowText: DEFAULT_FLOATING_WINDOW_TEXT,
  floatingWindowBackgroundColor: DEFAULT_FLOATING_WINDOW_BACKGROUND_COLOR,
  floatingWindowTextColor: DEFAULT_FLOATING_WINDOW_TEXT_COLOR,
  floatingWindowTextSize: null,
  floatingWindowRadius: null,
  floatingWindowSize: 64,
  floatingCompassHintDismissed: false,
  autoStart: false,
  autoStartMode: 'registry',
  autoStartToTray: false,
  uriSchemeEnabled: false,
  ccicEnabled: true,
  ccicPort: 0,
  ccicTransport: 'ws',
  ccicNotifyOnDraw: true,
  ccicNotifyTemplate: '恭喜 {name} 被抽中啦♪',
  ccicNotifyDuration: 10,
  ccicNotifyDuration: 10,
  ccicNotifySpeech: false,
  ccicForeignModeEnabled: true,
  ccicForeignSubjectName: '英语',
  ccicPointSource: '',
  newMemberCountMode: 'midpoint',
  ttsEnabled: false,
  ttsProvider: 'edge',
  ttsTemplate: '恭喜{names}被抽中啦~',
  ttsRate: 0,
  ttsVolume: 100,
  ttsEdgeVoice: 'zh-CN-XiaoxiaoNeural',
  ttsQwenApiKey: '',
  ttsQwenModel: 'qwen3-tts-flash',
  ttsQwenVoice: 'Cherry',
  ttsQwenCustomVoice: '',
  ttsCosyApiKey: '',
  ttsCosyModel: 'cosyvoice-v2',
  ttsCosyVoice: 'longxiaochun_v2',
  ttsCosyCustomVoice: '',
  ttsCosyBaseUrl: 'https://dashscope.aliyuncs.com',
  ttsMimoApiKey: '',
  ttsMimoMode: 'preset',
  ttsMimoVoice: 'mimo_default',
  ttsMimoStyle: '',
  ttsOpenaiBaseUrl: 'https://api.openai.com/v1',
  ttsOpenaiApiKey: '',
  ttsOpenaiModel: 'gpt-4o-mini-tts',
  ttsOpenaiVoice: 'alloy',
  ttsOpenaiInstructions: ''
}

function validateSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ('diagnosticsEnabled' in value && typeof value.diagnosticsEnabled !== 'boolean')) {
    throw new Error('Invalid settings record')
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref({ ...DEFAULT_SETTINGS })
  const isLoaded = ref(false)
  const darkMode = ref(false)
  const isFreshInstall = ref(true)
  let loadFailed = false

  async function initialize() {
    try {
      const saved = await dataBridge.load('settings', { strict: true, validate: validateSettings })
      if (loadFailed && saved == null) settings.value = { ...DEFAULT_SETTINGS }
      loadFailed = false
      let hasExistingData = Boolean(saved && typeof saved === 'object')
      if (!hasExistingData && typeof localStorage !== 'undefined') {
        try {
          hasExistingData = ['settings', 'lists', 'records', 'statistics', 'points', 'prizes', 'pluginState'].some(key => Boolean(localStorage.getItem(key)))
        } catch {}
      }
      isFreshInstall.value = !hasExistingData
      if (saved && typeof saved === 'object') {
        settings.value = { ...DEFAULT_SETTINGS, ...saved, ...normalizeSettingsLocale(saved) }
        settings.value.diagnosticsEnabled = settings.value.diagnosticsEnabled !== false
        settings.value.newMemberCountMode = settings.value.newMemberCountMode === 'zero' ? 'zero' : 'midpoint'
        settings.value.floatingWindowStyle = normalizeFloatingWindowStyle(settings.value.floatingWindowStyle)
        settings.value.floatingWindowOpacity = normalizeFloatingWindowOpacity(settings.value.floatingWindowOpacity)
        settings.value.floatingWindowSize = normalizeFloatingWindowSize(settings.value.floatingWindowSize)
        settings.value.floatingWindowText = normalizeFloatingWindowText(settings.value.floatingWindowText)
        settings.value.floatingWindowBackgroundColor = normalizeFloatingWindowBackgroundColor(settings.value.floatingWindowBackgroundColor)
        settings.value.floatingWindowTextColor = normalizeFloatingWindowTextColor(settings.value.floatingWindowTextColor)
        settings.value.floatingWindowTextSize = normalizeFloatingWindowTextSize(settings.value.floatingWindowTextSize)
        settings.value.autoStopDuration = normalizeAutoStopDuration(settings.value.autoStopDuration)
        settings.value.pointerDrawingSpeed = normalizePointerDrawingSpeed(settings.value.pointerDrawingSpeed)
        settings.value.pointerHideWorkerPointers = settings.value.pointerHideWorkerPointers === true
        // 旧版本可能存过已移除的 URI 连接方式，统一回落到 WebSocket。
        if (!['auto', 'ws', 'grpc'].includes(settings.value.ccicTransport)) {
          settings.value.ccicTransport = 'ws'
        }
        Object.assign(settings.value, normalizeTtsSettings(settings.value))
        darkMode.value = !!saved.darkMode

        if (!saved.uiScaleVersion || saved.uiScaleVersion < 2) {
          settings.value.uiScale = Math.round((saved.uiScale || 100) * 0.8)
          save()
          settings.value.uiScaleVersion = 2
        }
      }
    } catch (e) {
      loadFailed = true
      settings.value.diagnosticsEnabled = false
      console.error('[settings] initialize failed:', e)
      reportError(e, { tags: { source: 'store_init', store: 'settings' } })
    }
    isLoaded.value = true
    applyUIScale()
    applyNameFontSize()
    applyDarkMode()
  }

  async function save() {
    // 读取失败时先保留原记录，避免后续自动保存用默认设置覆盖它。
    if (loadFailed) return
    settings.value.darkMode = darkMode.value
    await dataBridge.save('settings', settings.value)
  }

  function update(key, value) {
    settings.value[key] = value
    const saving = save()
    if (key === 'uiScale') applyUIScale()
    if (key === 'nameFontSize') applyNameFontSize()
    return saving
  }

  function setInterfaceLanguage(value) {
    const locale = selectInterfaceLanguage(settings.value, value)
    if (!locale) return
    Object.assign(settings.value, locale)
    return save()
  }

  function toggleDarkMode() {
    darkMode.value = !darkMode.value
    settings.value.darkMode = darkMode.value
    save()
    applyDarkMode()
  }

  function applyDarkMode() {
    const root = typeof document !== 'undefined' ? document.documentElement : null
    if (!root) return
    root.classList.toggle('light', !darkMode.value)
    root.classList.toggle('dark', darkMode.value)
  }

  function applyUIScale() {
    const scale = (settings.value.uiScale || 100) / 100 * 1.25
    document.documentElement.style.setProperty('--ui-scale', scale)
  }

  function applyNameFontSize() {
    const factor = settings.value.nameFontSize || 1.0
    document.documentElement.style.setProperty('--name-font-factor', factor)
  }

  return {
    settings,
    isLoaded,
    isFreshInstall,
    darkMode,
    initialize,
    save,
    update,
    setInterfaceLanguage,
    toggleDarkMode
  }
})
