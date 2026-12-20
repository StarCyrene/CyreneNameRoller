// 轻量的错误上报入口：Sentry 初始化前先把早期错误暂存在内存里，
// 初始化完成后由 Sentry 统一补报；未启用诊断时缓冲会被直接丢弃。
const MAX_EARLY_ERRORS = 20

let buffering = false
let bufferedErrors = []
let sink = null
let listenersInstalled = false
let sensitiveValueProvider = null

function normalizeError(value) {
  if (value instanceof Error) return value
  if (typeof value === 'string') return new Error(value)
  if (value && typeof value === 'object') {
    const message = typeof value.message === 'string' ? value.message : ''
    if (message) return new Error(message)
    try {
      return new Error(JSON.stringify(value))
    } catch {
      return new Error(String(value))
    }
  }
  return new Error(String(value))
}

function handleWindowError(event) {
  if (!buffering) return
  const error = event?.error instanceof Error
    ? event.error
    : new Error(event?.message || 'Script error')
  pushEarlyError(error, { tags: { source: 'window_error' } })
}

function handleUnhandledRejection(event) {
  if (!buffering) return
  pushEarlyError(normalizeError(event?.reason), { tags: { source: 'unhandled_rejection' } })
}

function pushEarlyError(error, context = {}) {
  if (bufferedErrors.length >= MAX_EARLY_ERRORS) return false
  bufferedErrors.push({ error: normalizeError(error), context })
  return true
}

export function installEarlyErrorBuffer() {
  if (typeof window === 'undefined' || listenersInstalled) return
  listenersInstalled = true
  buffering = true
  window.addEventListener('error', handleWindowError)
  window.addEventListener('unhandledrejection', handleUnhandledRejection)
}

function removeEarlyListeners() {
  if (typeof window === 'undefined' || !listenersInstalled) return
  window.removeEventListener('error', handleWindowError)
  window.removeEventListener('unhandledrejection', handleUnhandledRejection)
  listenersInstalled = false
}

export function reportError(error, context = {}) {
  if (sink) {
    try {
      sink(normalizeError(error), context)
    } catch {}
    return
  }
  if (buffering) pushEarlyError(error, context)
}

export function setErrorSink(nextSink) {
  sink = typeof nextSink === 'function' ? nextSink : null
}

// 由名单 Store 注册，用于在错误文本里抹掉当前名单中的姓名。
export function setSensitiveValueProvider(provider) {
  sensitiveValueProvider = typeof provider === 'function' ? provider : null
}

export function getSensitiveValues() {
  try {
    const values = sensitiveValueProvider?.()
    if (!Array.isArray(values)) return []
    return values.filter(value => typeof value === 'string' && value.trim().length > 1)
  } catch {
    return []
  }
}

// 停止缓冲并取出早期错误。调用方负责决定补报还是丢弃。
export function takeEarlyErrors() {
  buffering = false
  removeEarlyListeners()
  const errors = bufferedErrors
  bufferedErrors = []
  return errors
}

export function discardEarlyErrors() {
  takeEarlyErrors()
}

// 仅用于测试：重置模块状态。
export function resetErrorReporting() {
  buffering = false
  removeEarlyListeners()
  bufferedErrors = []
  sink = null
  sensitiveValueProvider = null
}
