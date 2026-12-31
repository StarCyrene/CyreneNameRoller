// Sentry 的发布标识、采样与隐私脱敏规则。
// 这里只放纯函数，方便在 Node 测试里直接验证。

export const SENTRY_RELEASE_PREFIX = 'cyrene-name-roller'
export const SENTRY_TRACES_SAMPLE_RATE_PRODUCTION = 0.05
export const SENTRY_TRACES_SAMPLE_RATE_DEVELOPMENT = 1

const MAX_TEXT_LENGTH = 1000
const MAX_DATA_DEPTH = 2
const ALLOWED_BREADCRUMB_CATEGORIES = new Set(['navigation', 'history'])
const SENSITIVE_TAG_KEY = /(?:^|[._-])(name|names|email|phone|mobile|token|secret|password|passwd|cookie|authorization|auth|student|students|roster|records?|list|lists|data|state|props|propsdata|playlist|user|username|ip|ip_address)(?:$|[._-])/i
const SENSITIVE_SPAN_KEY = /^(?:query\.|url\.path\.parameter\.|http\.query|url\.query|http\.request\.|request\.)/i
const SENSITIVE_SPAN_TOKEN = /(?:email|phone|mobile|token|secret|password|passwd|cookie|authorization|student|roster|propsdata|playlist|username|ssn|id_card)/i

const CONTEXT_FIELDS = {
  vue: ['componentName', 'lifecycleHook', 'trace'],
  browser: ['name', 'version', 'engine'],
  os: ['name', 'version', 'build'],
  runtime: ['name', 'version'],
  device: ['family', 'model', 'arch', 'brand'],
  trace: ['trace_id', 'span_id', 'parent_span_id', 'op', 'status', 'origin', 'description'],
  worker: ['filename', 'lineno'],
  culture: ['locale', 'timezone']
}

function normalizeTargetPlatform(value) {
  const raw = String(value || '').toLowerCase()
  if (!raw) return 'unknown'
  if (raw.includes('android')) return 'android'
  if (raw.includes('iphone') || raw.includes('ipad') || raw.includes('ipod') || raw.includes('ios')) return 'ios'
  if (raw.includes('windows') || raw.includes('win32') || raw.includes('win64') || raw === 'win') return 'windows'
  if (raw.includes('darwin') || raw.includes('macos') || raw.includes('apple')) return 'macos'
  if (raw.includes('linux')) return 'linux'
  return 'unknown'
}

export function resolveBuildTarget(env = {}) {
  const tauriMarker = env.TAURI_ENV_PLATFORM || env.TAURI_ENV_TARGET_TRIPLE || ''
  if (!tauriMarker) return Object.freeze({ runtime: 'web', platform: 'web' })
  return Object.freeze({ runtime: 'tauri', platform: normalizeTargetPlatform(tauriMarker) })
}

export function resolveSentryRelease(version) {
  return `${SENTRY_RELEASE_PREFIX}@${version || '0.0.0'}`
}

export function resolveSentryDist({ buildHash, target }) {
  const runtime = target?.runtime === 'tauri' ? 'tauri' : 'web'
  const platform = runtime === 'web' ? 'web' : normalizeTargetPlatform(target?.platform)
  return `${runtime}-${platform}-${buildHash || 'unknown'}`
}

export function resolveSentryEnvironment({ runtime, platform, isDev }) {
  if (isDev) return 'development'
  if (runtime !== 'tauri') return 'production-web'
  return `production-tauri-${normalizeTargetPlatform(platform)}`
}

export function resolveSentryTraceSampleRate(isDev) {
  return isDev ? SENTRY_TRACES_SAMPLE_RATE_DEVELOPMENT : SENTRY_TRACES_SAMPLE_RATE_PRODUCTION
}

export function localDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function shouldRefreshActiveUser(lastDateKey, date = new Date()) {
  return localDateKey(date) !== lastDateKey
}

export function scrubUrl(input) {
  if (typeof input !== 'string' || !input) return input
  const trimmed = input.trim()
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed.split(/[?#]/)[0]
  try {
    const url = new URL(trimmed)
    return `${url.protocol}//${url.host}${url.pathname}`
  } catch {
    return trimmed.split(/[?#]/)[0]
  }
}

export function scrubText(value) {
  if (typeof value !== 'string') return value
  let text = value.replace(/\b(?:https?|tauri):\/\/[^\s"'<>)\]}]+/gi, match => scrubUrl(match))
  text = text.replace(/(^|[\s('"])(\/[^\s"'<>)\]}?#]*)\?[^\s"'<>)\]}]*/g, '$1$2')
  if (text.length > MAX_TEXT_LENGTH) text = `${text.slice(0, MAX_TEXT_LENGTH)}…`
  return text
}

function sanitizeLabel(value) {
  if (typeof value !== 'string') return value
  return scrubUrl(scrubText(value))
}

function sanitizePrimitive(value, urlLike = false) {
  if (typeof value === 'string') return urlLike ? scrubUrl(value) : scrubText(value)
  return value
}

function sanitizeDataValue(value, depth = 0) {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return scrubText(value)
  if (depth >= MAX_DATA_DEPTH) return undefined
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(item => sanitizeDataValue(item, depth + 1)).filter(item => item !== undefined)
  }
  if (typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value).slice(0, 20)) {
      if (SENSITIVE_TAG_KEY.test(key)) continue
      const sanitized = sanitizeDataValue(item, depth + 1)
      if (sanitized !== undefined) out[key] = sanitized
    }
    return out
  }
  return undefined
}

export function sanitizeBreadcrumb(breadcrumb) {
  if (!breadcrumb || typeof breadcrumb !== 'object') return null
  const category = typeof breadcrumb.category === 'string' ? breadcrumb.category : ''
  if (!ALLOWED_BREADCRUMB_CATEGORIES.has(category) && !category.startsWith('app.')) return null
  const next = { category }
  if (typeof breadcrumb.level === 'string') next.level = breadcrumb.level
  if (typeof breadcrumb.timestamp === 'number') next.timestamp = breadcrumb.timestamp
  if (typeof breadcrumb.message === 'string') next.message = scrubText(breadcrumb.message)
  if (breadcrumb.data && typeof breadcrumb.data === 'object' && !Array.isArray(breadcrumb.data)) {
    const data = {}
    for (const [key, value] of Object.entries(breadcrumb.data).slice(0, 20)) {
      if (SENSITIVE_TAG_KEY.test(key) && !/^(from|to|route|path)$/i.test(key)) continue
      if (typeof value === 'string') {
        data[key] = /^(from|to)$|url|href|path|route/i.test(key) ? scrubUrl(value) : scrubText(value)
      } else if (typeof value === 'number' || typeof value === 'boolean' || value == null) {
        data[key] = value
      }
    }
    next.data = data
  }
  return next
}

function sanitizeTags(tags) {
  if (!tags || typeof tags !== 'object' || Array.isArray(tags)) return null
  const out = {}
  for (const [key, value] of Object.entries(tags).slice(0, 40)) {
    if (SENSITIVE_TAG_KEY.test(key)) continue
    if (typeof value === 'string') out[key] = scrubText(value)
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = value
  }
  return Object.keys(out).length ? out : null
}

function sanitizeUser(user) {
  if (!user || typeof user !== 'object') return null
  const id = user.id
  if (typeof id !== 'string' && typeof id !== 'number') return null
  const value = scrubText(String(id))
  return value ? { id: value } : null
}

function sanitizeContexts(contexts) {
  if (!contexts || typeof contexts !== 'object' || Array.isArray(contexts)) return null
  const out = {}
  for (const [name, context] of Object.entries(contexts)) {
    const allowedFields = CONTEXT_FIELDS[name]
    if (!allowedFields || !context || typeof context !== 'object') continue
    const next = {}
    for (const field of allowedFields) {
      const value = context[field]
      if (typeof value === 'string') {
        const sanitized = scrubText(value)
        if (sanitized) next[field] = sanitized
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        next[field] = value
      }
    }
    if (Object.keys(next).length) out[name] = next
  }
  return Object.keys(out).length ? out : null
}

function sanitizeFrames(stacktrace) {
  if (!stacktrace || typeof stacktrace !== 'object' || !Array.isArray(stacktrace.frames)) return stacktrace
  return {
    ...stacktrace,
    frames: stacktrace.frames.map(frame => {
      if (!frame || typeof frame !== 'object') return frame
      const next = { ...frame }
      if (typeof next.filename === 'string') next.filename = scrubUrl(next.filename)
      if (typeof next.abs_path === 'string') next.abs_path = scrubUrl(next.abs_path)
      delete next.vars
      delete next.context_line
      delete next.pre_context
      delete next.post_context
      return next
    })
  }
}

function sanitizeException(exception) {
  if (!exception || typeof exception !== 'object' || !Array.isArray(exception.values)) return exception
  return {
    ...exception,
    values: exception.values.map(value => {
      if (!value || typeof value !== 'object') return value
      const next = { ...value }
      delete next.raw_value
      if (next.mechanism?.data) {
        next.mechanism = { ...next.mechanism }
        delete next.mechanism.data
      }
      if (typeof next.value === 'string') next.value = scrubText(next.value)
      if (next.stacktrace) next.stacktrace = sanitizeFrames(next.stacktrace)
      return next
    })
  }
}

function sanitizeLogentry(logentry) {
  if (!logentry || typeof logentry !== 'object') return logentry
  const next = {}
  if (typeof logentry.message === 'string') next.message = scrubText(logentry.message)
  if (typeof logentry.formatted === 'string') next.formatted = scrubText(logentry.formatted)
  return next
}

function isSensitiveSpanKey(key) {
  return SENSITIVE_SPAN_KEY.test(key) || SENSITIVE_SPAN_TOKEN.test(key)
}

function sanitizeAttributePrimitive(key, value) {
  if (typeof value !== 'string') return value
  if (/url|href|referrer/i.test(key)) return scrubUrl(value)
  return scrubText(value)
}

function sanitizeAttributeValue(key, value) {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return sanitizeAttributePrimitive(key, value)
  if (Array.isArray(value)) return value.map(item => sanitizeAttributeValue(key, item))
  if (typeof value === 'object') {
    if ('value' in value) {
      const next = { ...value, value: sanitizeAttributeValue(key, value.value) }
      return next
    }
    return sanitizeAttributeMap(value)
  }
  return undefined
}

function sanitizeAttributeMap(attributes) {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return attributes
  const out = {}
  for (const [key, value] of Object.entries(attributes)) {
    if (isSensitiveSpanKey(key)) continue
    const sanitized = sanitizeAttributeValue(key, value)
    if (sanitized !== undefined) out[key] = sanitized
  }
  return out
}

export function sanitizeSentrySpan(span) {
  if (!span || typeof span !== 'object') return span
  const next = { ...span }
  if (typeof next.name === 'string') next.name = sanitizeLabel(next.name)
  if (typeof next.description === 'string') next.description = sanitizeLabel(next.description)
  if (next.attributes) next.attributes = sanitizeAttributeMap(next.attributes)
  if (next.data) next.data = sanitizeAttributeMap(next.data)
  if (next.tags) {
    const tags = sanitizeTags(next.tags)
    if (tags) next.tags = tags
    else delete next.tags
  }
  if (Array.isArray(next.links)) {
    next.links = next.links.map(link => {
      if (!link || typeof link !== 'object') return link
      return link.attributes ? { ...link, attributes: sanitizeAttributeMap(link.attributes) } : link
    })
  }
  return next
}

export function sanitizeSentrySession(session) {
  if (!session || typeof session !== 'object') return session
  if (session.attrs && typeof session.attrs === 'object') delete session.attrs.ip_address
  if ('ip_address' in session) delete session.ip_address
  if ('ipAddress' in session) session.ipAddress = undefined
  return session
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 抹掉错误消息、面包屑与标签里出现的当前名单姓名。
export function redactSensitiveValues(value, sensitiveValues) {
  if (!value || typeof value !== 'object' || !Array.isArray(sensitiveValues)) return value
  const uniqueValues = [...new Set(
    sensitiveValues
      .map(item => String(item ?? '').trim())
      .filter(item => item.length >= 2 && (item.length >= 3 || /[^\x00-\x7F]/.test(item)))
  )].sort((a, b) => b.length - a.length)
  if (!uniqueValues.length) return value
  const pattern = new RegExp(uniqueValues.map(escapeRegExp).join('|'), 'g')
  const walk = item => {
    if (typeof item === 'string') return item.replace(pattern, '[redacted]')
    if (Array.isArray(item)) return item.map(walk)
    if (item && typeof item === 'object') {
      const out = {}
      for (const [key, entry] of Object.entries(item)) out[key] = walk(entry)
      return out
    }
    return item
  }
  return walk(value)
}

export function sanitizeSentryEvent(event) {
  if (!event || typeof event !== 'object') return null
  const next = { ...event }
  delete next.request
  delete next.extra
  delete next.server_name

  if (next.user) {
    const user = sanitizeUser(next.user)
    if (user) next.user = user
    else delete next.user
  }
  if (next.tags) {
    const tags = sanitizeTags(next.tags)
    if (tags) next.tags = tags
    else delete next.tags
  }
  if (next.contexts) {
    const contexts = sanitizeContexts(next.contexts)
    if (contexts) next.contexts = contexts
    else delete next.contexts
  }
  if (Array.isArray(next.breadcrumbs)) {
    next.breadcrumbs = next.breadcrumbs.map(sanitizeBreadcrumb).filter(Boolean)
  }
  if (next.exception) next.exception = sanitizeException(next.exception)
  if (next.logentry) next.logentry = sanitizeLogentry(next.logentry)
  if (typeof next.message === 'string') next.message = scrubText(next.message)
  if (typeof next.transaction === 'string') next.transaction = sanitizeLabel(next.transaction)
  if (Array.isArray(next.spans)) next.spans = next.spans.map(sanitizeSentrySpan)
  return next
}
