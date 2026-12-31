import { reactive } from 'vue'
import { synthesizeSpeech } from './providers.js'
import { dataBridge } from '../dataBridge.js'
import { getCachedAudio, putCachedAudio } from './audioCache.js'

const CACHE_LIMIT = 120
const SYNTH_CONCURRENCY = 3
export const VOICE_SAMPLE_KEY = 'tts-voice-sample'

const KEY_LABELS = { qwen: 'Qwen TTS', cosyvoice: 'CosyVoice', mimo: 'MiMo TTS', openai: 'OpenAI TTS' }
const KEY_FIELDS = {
  qwen: 'ttsQwenApiKey',
  cosyvoice: 'ttsCosyApiKey',
  mimo: 'ttsMimoApiKey',
  openai: 'ttsOpenaiApiKey'
}

function clampVolume(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 1
  return Math.min(1, Math.max(0, number / 100))
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * 语音播报的播放中枢：合成、缓存、打断、状态回报都在这里。
 * 连续点名时以最新一条为准（interrupt 模式），避免播报排队拖到下课。
 * 多人结果由 segments.js 拆成多段，这里负责并发合成、按顺序播放并留出停顿。
 */
class TtsService {
  constructor() {
    this.state = reactive({ status: 'idle', error: '', provider: '' })
    this.audio = null
    this.playFinish = null
    this.cache = new Map()
    this.token = 0
    this.sample = null
    this.sampleLoaded = false
    this.prefetchToken = 0
  }

  cacheKey(settings, text) {
    return [
      settings.ttsProvider,
      settings.ttsEdgeVoice,
      settings.ttsRate,
      settings.ttsQwenModel,
      settings.ttsQwenVoice,
      settings.ttsQwenCustomVoice,
      settings.ttsCosyModel,
      settings.ttsCosyVoice,
      settings.ttsCosyCustomVoice,
      settings.ttsCosyBaseUrl,
      settings.ttsMimoMode,
      settings.ttsMimoVoice,
      settings.ttsMimoStyle,
      settings.ttsOpenaiBaseUrl,
      settings.ttsOpenaiModel,
      settings.ttsOpenaiVoice,
      settings.ttsOpenaiInstructions,
      text
    ].join('|')
  }

  remember(key, url) {
    if (this.cache.has(key)) this.cache.delete(key)
    if (this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value
      const stale = this.cache.get(oldest)
      this.cache.delete(oldest)
      if (stale) URL.revokeObjectURL(stale)
    }
    this.cache.set(key, url)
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
    const finish = this.playFinish
    this.playFinish = null
    if (finish) finish('stopped')
    if (this.state.status !== 'error') this.state.status = 'idle'
  }

  /** 没有 Key 时，把底层错误翻译成用户能理解的话。 */
  withKeyHint(error, settings) {
    const provider = settings.ttsProvider || 'edge'
    const label = KEY_LABELS[provider]
    const field = KEY_FIELDS[provider]
    if (!label || !field || String(settings[field] || '').trim()) return error
    return Object.assign(
      new Error(`${label} 的 API Key 已删除，这条语音还没有缓存过`),
      { cause: error }
    )
  }

  /** 先查内存和持久缓存，都没有才真的去合成。 */
  async resolveUrl(text, settings) {
    const key = this.cacheKey(settings, text)
    const memory = this.cache.get(key)
    if (memory) return memory

    const saved = await getCachedAudio(key)
    if (saved?.blob) {
      const url = URL.createObjectURL(saved.blob)
      this.remember(key, url)
      return url
    }

    const payload = await this.withVoiceSample(settings)
    let blob
    try {
      blob = await synthesizeSpeech(payload, text)
    } catch (error) {
      throw this.withKeyHint(error, settings)
    }
    const url = URL.createObjectURL(blob)
    this.remember(key, url)
    // 落盘失败不影响这次播放，下次最多再合成一遍。
    try {
      await putCachedAudio(key, blob)
    } catch {}
    return url
  }

  playUrl(url, volume) {
    return new Promise((resolve, reject) => {
      const audio = new Audio(url)
      audio.volume = clampVolume(volume)
      this.audio = audio
      let settled = false
      const finish = outcome => {
        if (settled) return
        settled = true
        audio.onended = null
        audio.onerror = null
        if (this.audio === audio) this.audio = null
        if (this.playFinish === finish) this.playFinish = null
        resolve(outcome)
      }
      this.playFinish = finish
      audio.onended = () => finish('ended')
      audio.onerror = () => finish('error')
      audio.play().catch(error => {
        finish('error')
        reject(error)
      })
    })
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  /**
   * 分段播放。每段先并发合成（缓存优先），全部就绪后再按顺序播，
   * 避免念到一半才发现下一段合成失败。
   */
  async speakSequence(segments, settings, { preview = false } = {}) {
    const parts = (Array.isArray(segments) ? segments : [])
      .map(part => ({
        text: String(part?.text ?? '').trim(),
        pauseAfter: Math.max(0, Number(part?.pauseAfter) || 0)
      }))
      .filter(part => part.text)
    if (!parts.length) return

    this.stop()
    const token = this.token
    this.state.provider = settings.ttsProvider || 'edge'
    this.state.error = ''
    try {
      this.state.status = 'synthesizing'
      const urls = await mapLimit(parts, SYNTH_CONCURRENCY, part => {
        if (token !== this.token) return null
        return this.resolveUrl(part.text, settings)
      })
      if (token !== this.token) return
      if (urls.some(url => !url)) return

      this.state.status = 'playing'
      for (let index = 0; index < urls.length; index++) {
        if (token !== this.token) return
        const outcome = await this.playUrl(urls[index], settings.ttsVolume)
        if (token !== this.token) return
        if (outcome !== 'ended') throw new Error('音频播放失败')
        if (index < urls.length - 1 && parts[index].pauseAfter > 0) await this.sleep(parts[index].pauseAfter)
      }
      if (token === this.token) this.state.status = 'idle'
    } catch (error) {
      if (token !== this.token) return
      this.audio = null
      this.state.status = 'error'
      this.state.error = error?.message || String(error)
      console.warn('[tts] speak failed:', error)
      if (preview) throw error
    }
  }

  async speak(text, settings, { preview = false } = {}) {
    const content = String(text || '').trim()
    if (!content) return
    await this.speakSequence([{ text: content, pauseAfter: 0 }], settings, { preview })
  }

  async preview(text, settings) {
    await this.speak(text, settings, { preview: true })
  }

  stopPrefetch() {
    this.prefetchToken += 1
  }

  /** 缓存里已经有这段文本就返回 false；否则合成并写入持久缓存，返回 true。 */
  async ensureCached(text, settings) {
    const content = String(text || '').trim()
    if (!content) return false
    const key = this.cacheKey(settings, content)
    if (this.cache.has(key)) return false
    try {
      if (await getCachedAudio(key)) return false
    } catch {}

    const payload = await this.withVoiceSample(settings)
    let blob
    try {
      blob = await synthesizeSpeech(payload, content)
    } catch (error) {
      throw this.withKeyHint(error, settings)
    }
    try {
      await putCachedAudio(key, blob)
    } catch (error) {
      console.warn('[tts] local cache write failed:', error)
    }
    return true
  }

  /**
   * 一键缓存全部：把一批文本合成好写进本地缓存。
   * 并发 3 条，命中缓存的不重复请求，可随时 stopPrefetch() 取消。
   */
  async prefetch(texts, settings, { onProgress } = {}) {
    const queue = [...new Set((Array.isArray(texts) ? texts : [texts])
      .map(item => String(item || '').trim())
      .filter(Boolean))]
    const total = queue.length
    const result = { total, cached: 0, generated: 0, failed: 0, error: '', cancelled: false }
    if (!total) return result
    this.prefetchToken += 1
    const token = this.prefetchToken
    let cursor = 0
    const report = () => onProgress?.({ ...result, done: result.cached + result.generated + result.failed })

    const worker = async () => {
      while (cursor < queue.length && token === this.prefetchToken) {
        const content = queue[cursor++]
        try {
          const generated = await this.ensureCached(content, settings)
          if (generated) result.generated += 1
          else result.cached += 1
        } catch (error) {
          result.failed += 1
          if (!result.error) result.error = error?.message || String(error)
        }
        report()
      }
    }
    const workers = Array.from({ length: Math.min(SYNTH_CONCURRENCY, queue.length) }, () => worker())
    await Promise.all(workers)
    result.cancelled = token !== this.prefetchToken
    report()
    return result
  }

  clearCache() {
    for (const url of this.cache.values()) URL.revokeObjectURL(url)
    this.cache.clear()
  }
}

export const ttsService = new TtsService()
