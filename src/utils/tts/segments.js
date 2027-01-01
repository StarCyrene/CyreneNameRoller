import { DEFAULT_TTS_TEMPLATE, buildAnnouncementText } from './catalog.js'

/**
 * 把「模板 + 多个名字」拆成可分段合成、分段播放的语音片段。
 *
 * 多人时不再把整句一次性丢给语音服务，而是「前缀和第一个名字」一段、
 * 后面的名字各一段、结尾一段，段与段之间留出停顿。这样既能让每名字
 * 听得清楚，也不会因为某家服务有 600 字的输入上限把名单截断。
 */

// 每段音频本身尾音就带一点自然停顿，这里只补一个很短的换气间隙，
// 否则多人连续播报听起来会一卡一卡的。
export const DEFAULT_NAME_PAUSE_MS = 120
const PLACEHOLDER = '{names}'

export function splitAnnouncementTemplate(template) {
  const pattern = typeof template === 'string' && template.trim() ? template : DEFAULT_TTS_TEMPLATE
  const index = pattern.indexOf(PLACEHOLDER)
  if (index < 0) return { prefix: pattern.trim(), suffix: '', hasPlaceholder: false }
  return {
    prefix: pattern.slice(0, index).trim(),
    suffix: pattern.slice(index + PLACEHOLDER.length).trim(),
    hasPlaceholder: true
  }
}

function joinPrefix(prefix, name) {
  if (!prefix) return name
  // 英文模板常常写成 "Congratulations, {names}"，补一个空格免得粘在一起。
  return /[A-Za-z]/.test(prefix) ? `${prefix} ${name}` : `${prefix}${name}`
}

function hasSpeech(text) {
  return /[\p{L}\p{N}]/u.test(text)
}

export function buildAnnouncementSegments(template, names, { pauseMs = DEFAULT_NAME_PAUSE_MS } = {}) {
  const list = (Array.isArray(names) ? names : [names])
    .filter(name => typeof name === 'string' && name.trim())
    .map(name => name.trim())
  if (!list.length) return []
  if (list.length === 1) return [{ text: buildAnnouncementText(template, list), pauseAfter: 0 }]

  const { prefix, suffix, hasPlaceholder } = splitAnnouncementTemplate(template)
  const gap = Math.max(0, Number(pauseMs) || 0)
  const parts = [{ text: joinPrefix(prefix, list[0]), pauseAfter: 0 }]
  for (let index = 1; index < list.length; index++) parts.push({ text: list[index], pauseAfter: 0 })
  if (hasPlaceholder && suffix) {
    // "!" 这类纯标点拼在最后一个名字后面，单独合成往往念不出声。
    if (hasSpeech(suffix)) parts.push({ text: suffix, pauseAfter: 0 })
    else parts[parts.length - 1].text += suffix
  }

  for (let index = 0; index < parts.length - 1; index++) parts[index].pauseAfter = gap
  return parts
}

/**
 * 列出一键缓存需要合成的全部文本：单人的整句播报、多人分段的「前缀+名字」、
 * 单独的名字，以及可能被拼到名字上的后缀。去重后按稳定顺序返回。
 */
export function buildBulkCacheTexts(template, names) {
  const list = (Array.isArray(names) ? names : [names])
    .filter(name => typeof name === 'string' && name.trim())
    .map(name => name.trim())
  if (!list.length) return []

  const { prefix, suffix, hasPlaceholder } = splitAnnouncementTemplate(template)
  const spokenSuffix = hasPlaceholder && suffix && hasSpeech(suffix) ? suffix : ''
  const punctuationSuffix = hasPlaceholder && suffix && !hasSpeech(suffix) ? suffix : ''
  const texts = []
  const seen = new Set()
  const push = text => {
    const value = String(text || '').trim()
    if (!value || seen.has(value)) return
    seen.add(value)
    texts.push(value)
  }

  for (const name of list) {
    push(buildAnnouncementText(template, [name]))
    push(joinPrefix(prefix, name))
    push(name)
    if (punctuationSuffix) push(`${name}${punctuationSuffix}`)
  }
  if (spokenSuffix) push(spokenSuffix)
  return texts
}
