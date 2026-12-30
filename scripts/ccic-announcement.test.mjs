import assert from 'node:assert/strict'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { createCoreWorkerHandler } from '../src/core/web/core.worker.js'
import { shouldAutoAnnounceDraw } from '../src/plugins/coreDraw.js'

class MemoryStorage {
  constructor(values) {
    this.values = new Map(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
  }

  get length() { return this.values.size }
  key(index) { return [...this.values.keys()][index] ?? null }
  getItem(key) { return this.values.get(key) ?? null }
  removeItem(key) { this.values.delete(key) }
  clear() { this.values.clear() }
  setItem(key, value) { this.values.set(key, String(value)) }
  json(key) { return JSON.parse(this.getItem(key)) }
}

class CoreWorkerHarness {
  constructor() {
    this.onmessage = null
    this.onerror = null
    this.handler = createCoreWorkerHandler(message => {
      queueMicrotask(() => this.onmessage?.({ data: structuredClone(message) }))
    })
  }

  postMessage(message) {
    queueMicrotask(() => {
      Promise.resolve(this.handler({ data: structuredClone(message) })).catch(error => {
        this.onerror?.({ message: error?.message || String(error) })
      })
    })
  }

  terminate() {}
}

function seedStorage() {
  return new MemoryStorage({
    lists: {
      'list-1': {
        id: 'list-1',
        name: 'Test',
        groups: [],
        names: [{ id: 'person-1', cn: 'A', en: 'A', gender: 'male', groupId: '', isWhiteList: false }]
      }
    },
    currentListId: 'list-1',
    balance: { enabled: true },
    statistics: { counts: {}, totalCount: 0 },
    records: []
  })
}

async function withCoreClient(run) {
  const originalStorage = globalThis.localStorage
  const originalWorker = globalThis.Worker
  const storage = seedStorage()
  globalThis.localStorage = storage
  globalThis.Worker = CoreWorkerHarness
  setActivePinia(createPinia())
  try {
    const { getCoreClient } = await import(`../src/core/client.js?ccic-announce=${Date.now()}-${Math.random()}`)
    const client = getCoreClient()
    const { useCcicStore } = await import('../src/stores/ccic.js')
    const ccic = useCcicStore()
    const calls = []
    ccic.announceDraw = async names => {
      calls.push(names)
      return { sent: true, content: names.join(', ') }
    }
    await run({ client, calls, storage })
  } finally {
    globalThis.localStorage = originalStorage
    globalThis.Worker = originalWorker
  }
}

test('only riddle and card draws defer their CCIC announcement to reveal time', () => {
  assert.equal(shouldAutoAnnounceDraw('riddle'), false)
  assert.equal(shouldAutoAnnounceDraw('card'), false)
  assert.equal(shouldAutoAnnounceDraw('roller'), true)
  assert.equal(shouldAutoAnnounceDraw('wheel'), true)
  assert.equal(shouldAutoAnnounceDraw(''), true)
  assert.equal(shouldAutoAnnounceDraw(undefined), true)
})

test('a riddle draw commits the record without announcing the name right away', async () => {
  await withCoreClient(async ({ client, calls, storage }) => {
    const input = { listId: 'list-1', target: 'people', count: 1, allowDuplicates: false, gender: 'all' }
    const caller = { kind: 'core-ui', pluginId: 'core', operationId: 'riddle-1', countStatistics: true }
    const receipt = await client.executeDraw({ caller, input, singleDrawPreviousIds: [], source: 'riddle' })
    assert.equal(receipt.results[0].name, 'A')
    assert.equal(storage.json('records').length, 1)
    assert.equal(storage.json('records')[0].source, 'riddle')
    assert.deepEqual(calls, [], '开笺时不应触发 CCIC 通知；揭晓时由花笺页面调用 announceDrawResult')
  })
})

test('a normal roller draw still announces right after the transaction succeeds', async () => {
  await withCoreClient(async ({ client, calls }) => {
    const input = { listId: 'list-1', target: 'people', count: 1, allowDuplicates: false, gender: 'all' }
    const caller = { kind: 'core-ui', pluginId: 'core', operationId: 'roller-1', countStatistics: true }
    await client.executeDraw({ caller, input })
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.deepEqual(calls, [['A']])
  })
})

test('a card commit no longer announces before the card is flipped', async () => {
  await withCoreClient(async ({ client, calls, storage }) => {
    await client.commitCard({ listId: 'list-1', personIds: ['person-1'], operationId: 'card-1' })
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(storage.json('records')[0].source, 'card')
    assert.deepEqual(calls, [], '翻牌要等卡片翻开时再由页面播报')
  })
})
