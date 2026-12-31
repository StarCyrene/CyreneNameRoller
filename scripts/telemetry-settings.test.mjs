import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPinia } from 'pinia'
import { useSettingsStore } from '../src/stores/settings.js'
import { dataBridge } from '../src/utils/dataBridge.js'

function stubGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}

function setup(t, { invoke, getItem = () => null, indexedDB } = {}) {
  stubGlobal(t, 'document', { documentElement: { style: { setProperty() {} }, classList: { toggle() {} } } })
  stubGlobal(t, 'window', invoke ? { __TAURI_INTERNALS__: { invoke } } : {})
  stubGlobal(t, 'localStorage', { getItem })
  stubGlobal(t, 'indexedDB', indexedDB)
  t.mock.method(console, 'error', () => {})
  const save = t.mock.method(dataBridge, 'save', async () => true)
  return { store: useSettingsStore(createPinia()), save }
}

test('failed desktop settings read disables diagnostics and blocks writes until a successful read', async t => {
  let unavailable = true
  const { store, save } = setup(t, {
    async invoke(command, { key }) {
      assert.equal(command, 'storage_get')
      assert.equal(key, 'settings')
      if (unavailable) throw new Error('storage unavailable')
      return { diagnosticsEnabled: false, uiScaleVersion: 2 }
    }
  })
  await store.initialize()
  assert.equal(store.isLoaded, true)
  assert.equal(store.settings.diagnosticsEnabled, false)
  await store.update('blur', false)
  assert.equal(save.mock.callCount(), 0)

  unavailable = false
  await store.initialize()
  await store.update('blur', false)
  assert.equal(save.mock.callCount(), 1)
  assert.equal(save.mock.calls[0].arguments[1].diagnosticsEnabled, false)
})

test('missing settings keep diagnostics enabled and allow localStorage-only browsers to save', async t => {
  const { store, save } = setup(t)
  await store.initialize()
  assert.equal(store.settings.diagnosticsEnabled, true)
  await store.update('blur', false)
  assert.equal(save.mock.callCount(), 1)
})

test('a successful retry with no saved settings restores the normal desktop default', async t => {
  let unavailable = true
  const { store } = setup(t, { async invoke() {
    if (unavailable) throw new Error('storage unavailable')
    return null
  } })
  await store.initialize()
  assert.equal(store.settings.diagnosticsEnabled, false)
  unavailable = false
  await store.initialize()
  assert.equal(store.settings.diagnosticsEnabled, true)
})

test('existing browser opt-out survives settings migration', async t => {
  const { store, save } = setup(t, { getItem: () => '{"diagnosticsEnabled":false}' })
  await store.initialize()
  assert.equal(store.settings.diagnosticsEnabled, false)
  assert.equal(save.mock.callCount(), 1)
  assert.equal(save.mock.calls[0].arguments[1].diagnosticsEnabled, false)
})

test('an invalid diagnostics flag is never mirrored over a browser backup', async t => {
  const open = t.mock.fn(() => { throw new Error('unexpected database access') })
  const { store, save } = setup(t, {
    getItem: () => '{"diagnosticsEnabled":"false"}',
    indexedDB: { open }
  })
  await store.initialize()
  assert.equal(store.settings.diagnosticsEnabled, false)
  assert.equal(open.mock.callCount(), 0)
  assert.equal(save.mock.callCount(), 0)
})

for (const [reason, options] of [
  ['blocked localStorage', { getItem() { throw new Error('blocked') } }],
  ['malformed JSON', { getItem: () => '{' }],
  ['invalid settings record', { getItem: () => '[]' }],
  ['failed IndexedDB open', { indexedDB: { open() { throw new Error('unavailable') } } }]
]) {
  test(`${reason} disables diagnostics without overwriting existing settings`, async t => {
    const { store, save } = setup(t, options)
    await store.initialize()
    assert.equal(store.settings.diagnosticsEnabled, false)
    await store.save()
    assert.equal(save.mock.callCount(), 0)
  })
}
