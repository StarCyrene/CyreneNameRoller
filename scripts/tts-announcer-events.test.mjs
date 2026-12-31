import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { emitPluginEvent } from '../src/plugins/eventBus.js'

test('tts announces card results as well as roller results', async () => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map()
    globalThis.localStorage = {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
      clear: () => store.clear()
    }
  }
  setActivePinia(createPinia())
  const { useSettingsStore } = await import('../src/stores/settings.js')
  const { ttsService } = await import('../src/utils/tts/service.js')
  const settingsStore = useSettingsStore()
  settingsStore.settings.ttsEnabled = true
  settingsStore.settings.ttsTemplate = '恭喜{names}被抽中啦~'

  const spoken = []
  const originalSpeakSequence = ttsService.speakSequence
  ttsService.speakSequence = (segments, settings) => {
    spoken.push({ segments: segments.map(part => part.text), provider: settings.ttsProvider })
  }
  try {
    const { installTtsAnnouncer } = await import(`../src/utils/tts/announcer.js?test=${Date.now()}`)
    installTtsAnnouncer()
    emitPluginEvent('roller:result', { results: [{ name: '甲' }] })
    emitPluginEvent('card:result', { results: [{ name: '乙' }] })
    assert.deepEqual(spoken.map(item => item.segments.join('|')), [
      '恭喜甲被抽中啦~',
      '恭喜乙被抽中啦~'
    ])
    emitPluginEvent('card:result', { results: [{ name: '丙' }, { name: '丁' }] })
    assert.deepEqual(spoken.at(-1).segments, [
      '恭喜丙',
      '丁',
      '被抽中啦~'
    ])
  } finally {
    ttsService.speakSequence = originalSpeakSequence
  }
})
