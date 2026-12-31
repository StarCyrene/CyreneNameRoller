import * as Sentry from '@sentry/vue'
import {
  discardEarlyErrors,
  getSensitiveValues,
  reportError,
  setErrorSink,
  takeEarlyErrors
} from './errorReporting.js'
import {
  localDateKey,
  redactSensitiveValues,
  resolveSentryDist,
  resolveSentryEnvironment,
  resolveSentryRelease,
  resolveSentryTraceSampleRate,
  sanitizeBreadcrumb,
  sanitizeSentryEvent,
  sanitizeSentrySession,
  sanitizeSentrySpan,
  shouldRefreshActiveUser
} from './sentryPolicy.mjs'
import { getDesktopPlatform } from './desktopRuntime.js'
import { APP_BUILD, APP_VERSION } from './version.js'

const INSTALL_ID_KEY = 'cyrene:diagnostics-install-id'
const ACTIVE_DATE_KEY = 'cyrene:diagnostics-active-date'
const HEARTBEAT_INTERVAL_MS = 60 * 1000
const DENIED_ERROR_URLS = [
  /^chrome-extension:\/\//i,
  /^moz-extension:\/\//i,
  /^safari-web-extension:\/\//i,
  /^safari-extension:\/\//i
]
const IGNORED_ERROR_PATTERNS = [
  /ResizeObserver loop/i,
  /Importing a module script failed/i,
  /Failed to fetch dynamically imported module/i,
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk [\w-]+ failed/i
]
const FILTERED_DEFAULT_INTEGRATIONS = new Set(['Vue', 'Console', 'Breadcrumbs', 'HttpContext'])
const TRACING_INTEGRATION_OPTIONS = {
  traceFetch: false,
  traceXHR: false,
  enableLongTask: false,
  enableLongAnimationFrame: false,
  ignoreResourceSpans: ['resource.script', 'resource.css', 'resource.img', 'resource.other']
}

let sdkInitialized = false
let diagnosticsEnabled = false
let configuredDsn = ''
let routerRef = null
let heartbeatTimer = null
let heartbeatTarget = null
let heartbeatFocusHandler = null
let heartbeatVisibilityHandler = null
let installIdCache = ''
let activeDateCache = ''
const errorHandlerApps = new WeakSet()

function readStorage(key) {
  try {
    if (typeof localStorage === 'undefined') return ''
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {}
}

function createRandomId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {}
  return `install-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

function getOrCreateInstallId() {
  if (installIdCache) return installIdCache
  const stored = readStorage(INSTALL_ID_KEY)
  if (stored) {
    installIdCache = stored
    return stored
  }
  installIdCache = createRandomId()
  writeStorage(INSTALL_ID_KEY, installIdCache)
  return installIdCache
}

function installVueErrorHandler(app) {
  if (!app || typeof app !== 'object' || !app.config || errorHandlerApps.has(app)) return
  errorHandlerApps.add(app)
  const previous = app.config.errorHandler
  app.config.errorHandler = (error, instance, info) => {
    const options = instance?.$options || {}
    const componentName = options.name || options.__name || instance?.type?.name || instance?.type?.__name || ''
    reportError(error, {
      tags: { source: 'vue' },
      contexts: {
        vue: {
          componentName: typeof componentName === 'string' ? componentName : '',
          lifecycleHook: typeof info === 'string' ? info : ''
        }
      }
    })
    if (typeof previous === 'function') previous(error, instance, info)
    else if (typeof console !== 'undefined' && typeof console.error === 'function') console.error(error)
  }
}

function sanitizeEventForTransport(event) {
  if (!diagnosticsEnabled) return null
  const sanitized = sanitizeSentryEvent(event)
  return redactSensitiveValues(sanitized, getSensitiveValues())
}

function createTransport(options) {
  const inner = Sentry.makeFetchTransport(options)
  return {
    ...inner,
    send(envelope) {
      if (!diagnosticsEnabled) return Promise.resolve({})
      return inner.send(envelope)
    }
  }
}

function buildSentryOptions() {
  const env = import.meta.env || {}
  const platform = getDesktopPlatform()
  const isDev = Boolean(env.DEV)
  const target = { runtime: platform.runtime, platform: platform.os }
  const release = typeof __SENTRY_RELEASE__ !== 'undefined'
    ? __SENTRY_RELEASE__
    : resolveSentryRelease(APP_VERSION)
  const dist = typeof __SENTRY_DIST__ !== 'undefined'
    ? __SENTRY_DIST__
    : resolveSentryDist({ buildHash: APP_BUILD, target })
  const environment = resolveSentryEnvironment({ ...target, isDev })

  return {
    dsn: configuredDsn,
    release,
    dist,
    environment,
    isDev,
    platform,
    options: {
      dsn: configuredDsn,
      ...(platform.runtime === 'web' ? { tunnel: '/sentry-tunnel' } : {}),
      release,
      dist,
      environment,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: { request: false, response: false },
        httpBodies: [],
        urlQueryParams: false,
        graphQL: { document: false, variables: false },
        genAI: { inputs: false, outputs: false },
        mcp: { inputs: false, outputs: false },
        databaseQueryData: false,
        queues: false,
        stackFrameVariables: false,
        frameContextLines: 0
      },
      tracesSampleRate: resolveSentryTraceSampleRate(isDev),
      traceLifecycle: 'static',
      tracePropagationTargets: [],
      maxBreadcrumbs: 20,
      ignoreErrors: IGNORED_ERROR_PATTERNS,
      denyUrls: DENIED_ERROR_URLS,
      transport: createTransport,
      initialScope: {
        user: { id: getOrCreateInstallId() },
        tags: {
          runtime: platform.runtime,
          platform: platform.os,
          build: APP_BUILD,
          app_version: APP_VERSION
        }
      },
      beforeBreadcrumb: breadcrumb => sanitizeBreadcrumb(breadcrumb),
      beforeSend: event => sanitizeEventForTransport(event),
      beforeSendTransaction: event => sanitizeEventForTransport(event),
      beforeSendSpan: Sentry.withStaticSpan(span => redactSensitiveValues(sanitizeSentrySpan(span), getSensitiveValues())),
      integrations: defaults => {
        const integrations = defaults.filter(integration => !FILTERED_DEFAULT_INTEGRATIONS.has(integration.name))
        integrations.push(
          Sentry.breadcrumbsIntegration({ dom: false, fetch: false, xhr: false, history: true, sentry: false }),
          routerRef
            ? Sentry.browserTracingIntegration({ ...TRACING_INTEGRATION_OPTIONS, router: routerRef })
            : Sentry.browserTracingIntegration(TRACING_INTEGRATION_OPTIONS)
        )
        return integrations
      }
    }
  }
}

function initializeSentry() {
  if (sdkInitialized || !configuredDsn) return false
  const client = Sentry.init(buildSentryOptions().options)
  client?.on?.('beforeSendSession', session => sanitizeSentrySession(session))
  sdkInitialized = true
  setErrorSink((error, context = {}) => {
    if (!diagnosticsEnabled) return
    Sentry.captureException(error, {
      ...(context.tags ? { tags: context.tags } : {}),
      ...(context.contexts ? { contexts: context.contexts } : {})
    })
  })
  return true
}

function reportBufferedError(item) {
  const context = item.context || {}
  reportError(item.error, {
    ...context,
    tags: { ...(context.tags || {}), buffered: 'startup' }
  })
}

function checkActiveUserHeartbeat() {
  if (!sdkInitialized || !diagnosticsEnabled) return false
  const now = new Date()
  if (!shouldRefreshActiveUser(activeDateCache, now)) return false
  activeDateCache = localDateKey(now)
  writeStorage(ACTIVE_DATE_KEY, activeDateCache)
  try {
    Sentry.startSession({ ignoreDuration: true })
    Sentry.captureSession()
  } catch {}
  return true
}

function startHeartbeat() {
  if (!sdkInitialized || !diagnosticsEnabled || heartbeatTimer) return
  const today = localDateKey(new Date())
  activeDateCache = today
  writeStorage(ACTIVE_DATE_KEY, activeDateCache)
  heartbeatTimer = setInterval(checkActiveUserHeartbeat, HEARTBEAT_INTERVAL_MS)
  if (typeof window !== 'undefined') {
    heartbeatTarget = window
    heartbeatFocusHandler = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') checkActiveUserHeartbeat()
    }
    heartbeatTarget.addEventListener('focus', heartbeatFocusHandler)
    if (typeof document !== 'undefined') {
      heartbeatVisibilityHandler = () => {
        if (document.visibilityState === 'visible') checkActiveUserHeartbeat()
      }
      document.addEventListener('visibilitychange', heartbeatVisibilityHandler)
    }
  }
}

function stopHeartbeat({ endSession = false } = {}) {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
  if (heartbeatTarget && heartbeatFocusHandler) heartbeatTarget.removeEventListener('focus', heartbeatFocusHandler)
  if (typeof document !== 'undefined' && heartbeatVisibilityHandler) {
    document.removeEventListener('visibilitychange', heartbeatVisibilityHandler)
  }
  heartbeatTarget = null
  heartbeatFocusHandler = null
  heartbeatVisibilityHandler = null
  if (endSession && sdkInitialized) {
    try {
      Sentry.captureSession(true)
    } catch {}
  }
}

export function initSentry({ app, router, enabled = true } = {}) {
  routerRef = router || routerRef
  if (app) installVueErrorHandler(app)

  const env = import.meta.env || {}
  configuredDsn = String(env.VITE_SENTRY_DSN || '').trim()
  diagnosticsEnabled = enabled !== false

  const earlyErrors = takeEarlyErrors()
  if (!diagnosticsEnabled || !configuredDsn) {
    discardEarlyErrors()
    return false
  }
  if (!initializeSentry()) return false
  for (const item of earlyErrors) reportBufferedError(item)
  startHeartbeat()
  return true
}

export function setDiagnosticsEnabled(enabled) {
  const next = enabled !== false
  if (next === diagnosticsEnabled) {
    if (next && sdkInitialized) startHeartbeat()
    return
  }
  diagnosticsEnabled = next
  if (!next) {
    stopHeartbeat({ endSession: true })
    return
  }
  if (!configuredDsn) return
  if (!sdkInitialized) {
    if (initializeSentry()) startHeartbeat()
    return
  }
  startHeartbeat()
  try {
    Sentry.startSession({ ignoreDuration: true })
    Sentry.captureSession()
  } catch {}
}
