import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  localDateKey,
  redactSensitiveValues,
  resolveBuildTarget,
  resolveSentryDist,
  resolveSentryEnvironment,
  resolveSentryRelease,
  resolveSentryTraceSampleRate,
  sanitizeBreadcrumb,
  sanitizeSentryEvent,
  sanitizeSentrySession,
  sanitizeSentrySpan,
  scrubText,
  scrubUrl,
  shouldRefreshActiveUser
} from '../src/utils/sentryPolicy.mjs'
import { installEarlyErrorBuffer, reportError, resetErrorReporting, setErrorSink, takeEarlyErrors } from '../src/utils/errorReporting.js'
import { getTelemetryNoticeKind, markTelemetryNoticeSeen, TELEMETRY_NOTICE_KEY } from '../src/utils/telemetryNotice.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFile(path.join(root, file), 'utf8')

test('Sentry release, dist and environment derive from build target', () => {
  assert.equal(resolveSentryRelease('26.5.1'), 'cyrene-name-roller@26.5.1')
  assert.deepEqual(resolveBuildTarget({}), { runtime: 'web', platform: 'web' })
  assert.deepEqual(resolveBuildTarget({ TAURI_ENV_PLATFORM: 'windows' }), { runtime: 'tauri', platform: 'windows' })
  assert.deepEqual(resolveBuildTarget({ TAURI_ENV_TARGET_TRIPLE: 'aarch64-linux-android' }), { runtime: 'tauri', platform: 'android' })
  assert.equal(resolveSentryDist({ buildHash: 'abc1234', target: { runtime: 'web', platform: 'web' } }), 'web-web-abc1234')
  assert.equal(resolveSentryDist({ buildHash: 'abc1234', target: { runtime: 'tauri', platform: 'linux' } }), 'tauri-linux-abc1234')
  assert.equal(resolveSentryEnvironment({ runtime: 'web', platform: 'windows', isDev: false }), 'production-web')
  assert.equal(resolveSentryEnvironment({ runtime: 'tauri', platform: 'windows', isDev: false }), 'production-tauri-windows')
  assert.equal(resolveSentryEnvironment({ runtime: 'tauri', platform: 'windows', isDev: true }), 'development')
  assert.equal(resolveSentryTraceSampleRate(false), 0.05)
  assert.equal(resolveSentryTraceSampleRate(true), 1)
})

test('active user heartbeat rolls over on local calendar day', () => {
  const first = new Date(2026, 11, 19, 23, 59)
  const second = new Date(2026, 11, 20, 0, 1)
  assert.equal(localDateKey(first), '2026-12-19')
  assert.equal(localDateKey(second), '2026-12-20')
  assert.equal(shouldRefreshActiveUser(localDateKey(first), first), false)
  assert.equal(shouldRefreshActiveUser(localDateKey(first), second), true)
})

test('Sentry sanitizers strip roster data, props, query strings and requests', () => {
  assert.equal(scrubUrl('https://example.com/list?name=%E5%BC%A0%E4%B8%89#hash'), 'https://example.com/list')
  assert.equal(scrubUrl('/RollerView?name=zhangsan'), '/RollerView')
  assert.equal(scrubText('failed at https://example.com/api?token=secret'), 'failed at https://example.com/api')
  assert.equal(scrubText('/sync?name=zhangsan'), '/sync')

  assert.equal(sanitizeBreadcrumb({ category: 'console', message: '张三' }), null)
  assert.equal(sanitizeBreadcrumb({ category: 'ui.click', message: '张三' }), null)
  assert.equal(sanitizeBreadcrumb({ category: 'fetch', message: 'https://x/a?name=张三' }), null)
  assert.deepEqual(
    sanitizeBreadcrumb({ category: 'history', level: 'info', data: { from: '/a?name=张三', to: '/b?name=李四' } }),
    { category: 'history', level: 'info', data: { from: '/a', to: '/b' } }
  )
})

test('Sentry event sanitizer removes identifiable data while keeping anonymous id', () => {
  const event = {
    request: { url: 'https://example.com/api?name=张三', data: { name: '张三' } },
    extra: { names: ['张三'] },
    user: { id: 'anon-install-1', email: 'student@example.com', ip_address: '192.168.1.9' },
    tags: { runtime: 'web', 'student.name': '张三' },
    contexts: {
      vue: { componentName: 'RollerView', lifecycleHook: 'mounted', propsData: { names: ['张三'] } },
      custom: { names: ['张三'] },
      trace: { trace_id: 'trace-1', data: { 'query.name': '张三' } }
    },
    breadcrumbs: [
      { category: 'console', message: '张三' },
      { category: 'history', data: { from: '/a?name=张三', to: '/b?name=李四' } }
    ],
    exception: {
      values: [{
        type: 'Error',
        value: 'failed https://example.com/api?name=张三',
        stacktrace: { frames: [{ filename: 'app.js', vars: { name: '张三' }, context_line: 'const name = "张三"' }] }
      }]
    },
    transaction: 'RollerView?name=张三',
    spans: [{
      span_id: 'span-1',
      name: 'GET https://example.com/api?name=张三',
      data: { 'query.name': '张三', 'url.full': 'https://example.com/api?name=张三', 'http.method': 'GET', 'student.token': 'secret' }
    }]
  }

  const sanitized = sanitizeSentryEvent(event)
  assert.equal(sanitized.request, undefined)
  assert.equal(sanitized.extra, undefined)
  assert.deepEqual(sanitized.user, { id: 'anon-install-1' })
  assert.deepEqual(sanitized.tags, { runtime: 'web' })
  assert.equal(sanitized.contexts.vue.componentName, 'RollerView')
  assert.equal(sanitized.contexts.vue.propsData, undefined)
  assert.equal(sanitized.contexts.custom, undefined)
  assert.equal(sanitized.contexts.trace.data, undefined)
  assert.equal(sanitized.contexts.trace.trace_id, 'trace-1')
  assert.equal(sanitized.breadcrumbs.length, 1)
  assert.deepEqual(sanitized.breadcrumbs[0].data, { from: '/a', to: '/b' })
  assert.equal(sanitized.exception.values[0].value, 'failed https://example.com/api')
  assert.equal(sanitized.exception.values[0].stacktrace.frames[0].vars, undefined)
  assert.equal(sanitized.exception.values[0].stacktrace.frames[0].context_line, undefined)
  assert.equal(sanitized.transaction, 'RollerView')
  assert.equal(sanitized.spans[0].name, 'GET https://example.com/api')
  assert.equal(sanitized.spans[0].data['query.name'], undefined)
  assert.equal(sanitized.spans[0].data['student.token'], undefined)
  assert.equal(sanitized.spans[0].data['url.full'], 'https://example.com/api')
  assert.equal(sanitized.spans[0].data['http.method'], 'GET')

  const serialized = JSON.stringify(sanitized)
  assert.doesNotMatch(serialized, /张三|李四|student@example\.com|192\.168\.1\.9|secret/)

  const streamedSpan = sanitizeSentrySpan({
    span_id: 'span-2',
    name: 'RollerView?name=张三',
    attributes: {
      'query.name': { type: 'string', value: '张三' },
      'url.full': { type: 'string', value: 'https://example.com/page?name=张三' },
      'http.method': { type: 'string', value: 'GET' }
    }
  })
  assert.equal(streamedSpan.name, 'RollerView')
  assert.equal(streamedSpan.attributes['query.name'], undefined)
  assert.equal(streamedSpan.attributes['url.full'].value, 'https://example.com/page')
  assert.equal(streamedSpan.attributes['http.method'].value, 'GET')

  const session = { ipAddress: '{{auto}}', attrs: { ip_address: '192.168.1.9', release: 'cyrene-name-roller@26.5.1' } }
  sanitizeSentrySession(session)
  assert.equal(session.ipAddress, undefined)
  assert.equal(session.attrs.ip_address, undefined)
  assert.equal(session.attrs.release, 'cyrene-name-roller@26.5.1')
})

test('Sentry redacts current roster names from event text', () => {
  const event = {
    message: 'failed for 张三 and 李四',
    exception: { values: [{ value: '张三 is not in 李四 group' }] },
    tags: { note: 'Alice' },
    extra: { nested: ['张三'] }
  }
  const redacted = redactSensitiveValues(event, ['张三', '李四', 'Alice', 'Li'])
  assert.equal(redacted.message, 'failed for [redacted] and [redacted]')
  assert.equal(redacted.exception.values[0].value, '[redacted] is not in [redacted] group')
  assert.equal(redacted.tags.note, '[redacted]')
  assert.deepEqual(redacted.extra.nested, ['[redacted]'])
  assert.equal(JSON.stringify(redacted).includes('张三'), false)
  const untouched = redactSensitiveValues({ message: 'Li' }, ['Li'])
  assert.equal(untouched.message, 'Li')
})

test('telemetry notice distinguishes first launch, upgrade and already seen', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) }
  assert.equal(getTelemetryNoticeKind({ hasExistingData: false, storage }), 'first-run')
  assert.equal(getTelemetryNoticeKind({ hasExistingData: true, storage }), 'upgrade')
  markTelemetryNoticeSeen(storage)
  assert.equal(values.get(TELEMETRY_NOTICE_KEY), '1')
  assert.equal(getTelemetryNoticeKind({ hasExistingData: true, storage }), null)
  assert.equal(getTelemetryNoticeKind({ storage: { getItem() { throw new Error('blocked') } } }), 'first-run')
})

test('errorReporting forwards errors to the configured sink', () => {
  resetErrorReporting()
  const seen = []
  setErrorSink((error, context) => seen.push({ message: error.message, tags: context.tags }))
  reportError('boom', { tags: { source: 'test' } })
  assert.deepEqual(seen, [{ message: 'boom', tags: { source: 'test' } }])
  resetErrorReporting()
  reportError('dropped')
  assert.equal(seen.length, 1)
})

test('plain rejection objects stay out of startup and runtime diagnostics', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() })
  t.after(() => {
    resetErrorReporting()
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })
  installEarlyErrorBuffer()
  const reason = { roster: ['fixture-only'], toJSON() { throw new Error('must not serialize') } }
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
  const [early] = takeEarlyErrors()
  assert.equal(early.error.message, 'Non-Error rejection')
  const messages = []
  setErrorSink(error => messages.push(error.message))
  reportError({ message: 'fixture-only', settings: {} })
  reportError(new Error('expected error'))
  assert.deepEqual(messages, ['Non-Error rejection', 'expected error'])
})

test('stack frames and exception metadata do not expose query or rejection data', () => {
  const frame = { filename: '/app.js?name=fixture', abs_path: '/app.js#fixture', lineno: 4 }
  const mechanism = { type: 'onunhandledrejection', data: { list: ['fixture'] } }
  const event = sanitizeSentryEvent({ exception: { values: [{ mechanism, stacktrace: { frames: [frame] } }] } })
  const [item] = event.exception.values
  assert.deepEqual(item.mechanism, { type: mechanism.type })
  assert.deepEqual(item.stacktrace.frames[0], { filename: '/app.js', abs_path: '/app.js', lineno: 4 })
  assert.ok(mechanism.data)
})

test('a blocked localStorage getter cannot break the notice or startup', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  assert.equal(getTelemetryNoticeKind(), 'first-run')
  assert.doesNotThrow(() => markTelemetryNoticeSeen())
})

test('Sentry startup, settings, build and workflows are wired together', async () => {
  const [main, app, settingsStore, settingsView, notice, viteConfig, deployWorkflow, releaseWorkflow, sentryModule] = await Promise.all([
    read('src/main.js'),
    read('src/App.vue'),
    read('src/stores/settings.js'),
    read('src/views/SettingsView.vue'),
    read('src/components/TelemetryNotice.vue'),
    read('vite.config.js'),
    read('.github/workflows/deploy-cloudflare.yml'),
    read('.github/workflows/build-release.yml'),
    read('src/utils/sentry.js')
  ])

  assert.ok(main.indexOf('installEarlyErrorBuffer()') > -1)
  assert.ok(main.indexOf('await loadSafeModeStatus') < main.indexOf('createPinia()'))
  assert.ok(main.indexOf('initSentry({ app, router') > main.indexOf('createApp(App)'))
  assert.ok(main.indexOf('initSentry({ app, router') < main.indexOf("app.mount('#app')"))
  assert.match(main, /vite:preloadError[\s\S]*reportError\(preloadError/)

  assert.match(settingsStore, /diagnosticsEnabled: true/)
  assert.match(settingsStore, /settings\.value\.diagnosticsEnabled = settings\.value\.diagnosticsEnabled !== false/)
  assert.match(settingsStore, /isFreshInstall/)
  assert.match(app, /TelemetryNotice/)
  assert.match(app, /getTelemetryNoticeKind/)
  assert.match(notice, /first-run/)
  assert.match(notice, /upgrade/)
  assert.match(notice, /markTelemetryNoticeSeen/)
  assert.match(notice, /setDiagnosticsEnabled\(false\)/)
  assert.match(settingsView, /setDiagnosticsEnabled/)
  assert.match(settingsView, /diagnosticsEnabled !== false/)

  assert.match(viteConfig, /sentryVitePlugin/)
  assert.match(viteConfig, /sourcemap: sentryUpload \? 'hidden' : false/)
  assert.match(viteConfig, /sourcemaps: \{ upload: true, delete: true \}/)
  assert.match(viteConfig, /__SENTRY_RELEASE__/)
  assert.match(viteConfig, /__SENTRY_DIST__/)
  assert.match(deployWorkflow, /actions\/setup-node@v4/)
  assert.match(deployWorkflow, /VITE_SENTRY_DSN/)
  assert.match(deployWorkflow, /SENTRY_AUTH_TOKEN/)
  assert.match(releaseWorkflow, /VITE_SENTRY_DSN/)
  assert.match(releaseWorkflow, /SENTRY_AUTH_TOKEN/)
  assert.match(sentryModule, /attachProps|beforeSend/)
  assert.doesNotMatch(sentryModule, /replayIntegration/)
  assert.match(sentryModule, /dataCollection/)
  assert.match(sentryModule, /stackFrameVariables: false/)
  assert.doesNotMatch(sentryModule, /sendDefaultPii/)
})
