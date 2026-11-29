import { reactive } from 'vue'
import { synthesizeSpeech } from './providers.js'
import { audioCache } from './audioCache.js'
import { dataBridge } from '../dataBridge.js'

const MEMORY_LIMIT = 32
const PREFETCH_CONCURRENCY = 3
export const VOICE_SAMPLE_KEY = 'tts-voice-sample'

function clampVolume(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 1
  return Math.min(1, Math.max(0, number / 100))
}

/**
 * 语音播报的播放中枢：合成、缓存、打断、状态回报都在这里。
 * 连续点名时以最新一条为准（interrupt 模式），避免播报排队拖到下课。
 */
class TtsService {
  constructor() {
    this.state = reactive({ status: 'idle', error: '', provider: '' })
    this.audio = null
    this.cache = new Map()
    this.token = 0
    this.sample = null
    this.sampleLoaded = false
    this.cancelPrefetch()
  }

  /** 只按「当前服务实际用到的参数」生成签名，换别家的音色不会误伤已有缓存。 */
  signature(settings) {
    const provider = settings.ttsProvider || 'edge'
    if (provider === 'qwen') {
      const voice = (settings.ttsQwenCustomVoice || settings.ttsQwenVoice || '').trim()
      return `qwen|${settings.ttsQwenModel || ''}|${voice}`
    }
    if (provider === 'cosyvoice') {
      const voice = (settings.ttsCosyCustomVoice || settings.ttsCosyVoice || '').trim()
      return `cosyvoice|${settings.ttsCosyModel || ''}|${voice}|${settings.ttsCosyBaseUrl || ''}`
    }
    if (provider === 'mimo') {
      const sample = settings.ttsMimoCloneSample || this.sample
      const sampleTag = settings.ttsMimoMode === 'clone'
        ? `${sample?.name || ''}:${sample?.base64?.length || 0}`
        : ''
      return `mimo|${settings.ttsMimoMode || 'preset'}|${settings.ttsMimoVoice || ''}|${settings.ttsMimoStyle || ''}|${sampleTag}`
    }
    return `edge|${settings.ttsEdgeVoice || ''}|${Number(settings.ttsRate) || 0}`
  }

  cacheKey(settings, text) {
    return `${this.signature(settings)}|${text}`
  }

  remember(key, blob) {
    if (this.cache.size >= MEMORY_LIMIT) {
      const oldest = this.cache.keys().next().value
      this.cache.delete(oldest)
    }
    this.cache.set(key, blob)
  }

  async loadSample() {
    if (this.sampleLoaded) return this.sample
    this.sampleLoaded = true
    try {
      const saved = await dataBridge.load(VOICE_SAMPLE_KEY)
      if (saved?.base64) this.sample = saved
    } catch {
      this.sample = null
    }
    return this.sample
  }

  async saveSample(sample) {
    this.sample = sample || null
    this.sampleLoaded = true
    if (sample) await dataBridge.save(VOICE_SAMPLE_KEY, sample)
    else await dataBridge.remove(VOICE_SAMPLE_KEY)
    return this.sample
  }

  async withVoiceSample(settings) {
    if (settings.ttsProvider !== 'mimo' || settings.ttsMimoMode !== 'clone') return settings
    const sample = settings.ttsMimoCloneSample || await this.loadSample()
    return { ...settings, ttsMimoCloneSample: sample }
  }

  stop() {
    this.token += 1
    if (this.audio) {
      try {
        this.audio.pause()
        this.audio.currentTime = 0
      } catch {}
      this.audio = null
    }
    if (this.state.status !== 'error') this.state.status = 'idle'
  }

  /**
   * 取一段音频：内存 → 本地缓存 → 现场合成。
   * 返回值里的 fromCache 用于区分「直接命中」和「刚生成」。
   */
  async resolveAudio(settings, content, { store = true } = {}) {
    const payload = await this.withVoiceSample(settings)
    const key = this.cacheKey(payload, content)
    const memory = this.cache.get(key)
    if (memory) return { blob: memory, key, fromCache: true }

    if (settings.ttsCacheEnabled !== false) {
      try {
        const cached = await audioCache.get(key)
        if (cached) {
          this.remember(key, cached)
          return { blob: cached, key, fromCache: true }
        }
      } catch (error) {
        console.warn('[tts] local cache read failed:', error)
      }
    }

    const blob = await synthesizeSpeech(payload, content)
    this.remember(key, blob)
    if (store && settings.ttsCacheEnabled !== false) {
      audioCache.put({ key, blob, text: content, provider: settings.ttsProvider }).catch(error => {
        console.warn('[tts] local cache write failed:', error)
      })
    }
    return { blob, key, fromCache: false }
  }

  playBlob(blob, volume) {
    const url = URL.createObjectURL(blob)
    return new Promise(resolve => {
      const audio = new Audio(url)
      audio.volume = volume
      this.audio = audio
      const done = () => {
        if (this.audio === audio) this.audio = null
        URL.revokeObjectURL(url)
        resolve()
      }
      audio.onended = done
      audio.onerror = done
      audio.play().catch(done)
    })
  }

  async speak(text, settings, { preview = false } = {}) {
    return this.speakTexts([text], settings, { preview })
  }

  /** 依次播放多段文本。多人点名时可以逐条拼接，也能整句合成。 */
  async speakTexts(texts, settings, { preview = false } = {}) {
    const list = (Array.isArray(texts) ? texts : [texts]).map(item => String(item || '').trim()).filter(Boolean)
    if (!list.length) return
    this.stop()
    const token = this.token
    this.state.provider = settings.ttsProvider || 'edge'
    this.state.error = ''
    const volume = clampVolume(settings.ttsVolume)
    try {
      for (const content of list) {
        this.state.status = 'synthesizing'
        const { blob } = await this.resolveAudio(settings, content, { store: !preview })
        if (token !== this.token) return
        this.state.status = 'playing'
        await this.playBlob(blob, volume)
        if (token !== this.token) return
      }
      this.state.status = 'idle'
    } catch (error) {
      if (token !== this.token) return
      this.audio = null
      this.state.status = 'error'
      this.state.error = error?.message || String(error)
      console.warn('[tts] speak failed:', error)
      if (preview) throw error
    }
  }

  async preview(text, settings) {
    await this.speak(text, settings, { preview: true })
  }

  /** 这些文本是否都已缓存，用于决定多人点名能否直接播放本地音频。 */
  async hasAll(texts, settings) {
    if (settings.ttsCacheEnabled === false) return false
    const list = (Array.isArray(texts) ? texts : [texts]).map(item => String(item || '').trim()).filter(Boolean)
    if (!list.length) return false
    const payload = await this.withVoiceSample(settings)
    for (const content of list) {
      const key = this.cacheKey(payload, content)
      if (this.cache.has(key)) continue
      try {
        if (!(await audioCache.get(key))) return false
      } catch {
        return false
      }
    }
    return true
  }

  cancelPrefetch() {
    this.prefetchCancelled = false
  }

  stopPrefetch() {
    this.prefetchCancelled = true
  }

  /**
   * 批量预生成：把一批文本合成好写进本地缓存。
   * 并发 3 条，命中缓存的不重复请求。
   */
  async prefetch(texts, settings, { onProgress } = {}) {
    const queue = [...new Set((Array.isArray(texts) ? texts : [texts]).map(item => String(item || '').trim()).filter(Boolean))]
    const total = queue.length
    const result = { total, cached: 0, generated: 0, failed: 0, error: '', cancelled: false }
    if (!total) return result
    this.cancelPrefetch()
    let cursor = 0

    const worker = async () => {
      while (cursor < queue.length && !this.prefetchCancelled) {
        const content = queue[cursor++]
        try {
          const { fromCache } = await this.resolveAudio(settings, content)
          if (fromCache) result.cached += 1
          else result.generated += 1
        } catch (error) {
          result.failed += 1
          if (!result.error) result.error = error?.message || String(error)
        }
        onProgress?.({ ...result, done: result.cached + result.generated + result.failed })
      }
    }

    const workers = Array.from({ length: Math.min(PREFETCH_CONCURRENCY, queue.length) }, () => worker())
    await Promise.all(workers)
    result.cancelled = this.prefetchCancelled
    onProgress?.({ ...result, done: result.cached + result.generated + result.failed })
    return result
  }

  async cacheStats() {
    try {
      return await audioCache.stats()
    } catch {
      return { count: 0, bytes: 0 }
    }
  }

  async clearAudioCache() {
    this.cache.clear()
    await audioCache.clear()
  }

  clearCache() {
    this.cache.clear()
  }
}

export const ttsService = new TtsService()
