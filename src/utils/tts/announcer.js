import { onPluginEvent } from '../../plugins/eventBus.js'
import { useSettingsStore } from '../../stores/settings.js'
import { buildAnnouncementSegments } from './segments.js'
import { ttsService } from './service.js'

let installed = false

/** 把点名结果接到语音播报上。只装一次，重复调用无副作用。 */
export function installTtsAnnouncer() {
  if (installed) return
  installed = true
  const settingsStore = useSettingsStore()

  onPluginEvent('roller:start', () => {
    if (settingsStore.settings.ttsEnabled) ttsService.stop()
  })

  onPluginEvent('roller:result', event => {
    announceResult(event)
  })

  // 翻牌点名用的是 card:result，结果同样在翻牌揭晓时才发出。
  onPluginEvent('card:result', event => {
    announceResult(event)
  })

  function announceResult(event) {
    const settings = settingsStore.settings
    if (!settings.ttsEnabled) return
    const results = event?.payload?.results
    if (!Array.isArray(results) || !results.length) return
    const names = results.map(item => item?.name ?? item?.cn).filter(Boolean)
    if (!names.length) return
    // 多人时拆成「前缀 + 逐个名字 + 后缀」，名字之间留停顿。
    const segments = buildAnnouncementSegments(settings.ttsTemplate, names)
    if (!segments.length) return
    ttsService.speakSequence(segments, settings)
  }
}
