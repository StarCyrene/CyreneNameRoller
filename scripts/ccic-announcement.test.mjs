import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { computed, nextTick, ref } from 'vue'
import { babelParse, parse } from 'vue/compiler-sfc'
import { createCoreWorkerHandler } from '../src/core/web/core.worker.js'
import { shouldAutoAnnounceDraw } from '../src/plugins/coreDraw.js'
import { appendCardReceipt, cardSessionKey, withCardSession } from '../src/utils/cardSessions.mjs'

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

async function createCardView(t) {
  // Exercise the view's actual setup functions, with no DOM or desktop bridge.
  const file = new URL('../src/views/CardView.vue', import.meta.url)
  const source = parse(await readFile(file, 'utf8')).descriptor.scriptSetup.content
  const setup = babelParse(source, { sourceType: 'module' }).program.body
    .filter(node => node.type !== 'ImportDeclaration')
    .map(node => source.slice(node.start, node.end)).join('\n')
  const events = []
  const calls = []
  const transitions = []
  const names = Array.from({ length: 8 }, (_, i) => ({ id: `person-${i}` }))
  const plugins = {
    hasAnimation: () => false,
    startAnimation: type => {
      if (type === 'global.transition') transitions.push(type)
      return true
    },
    dispatchEvent: (type, data) => events.push({ type, ...data })
  }
  const scope = {
    computed, nextTick, ref, appendCardReceipt, cardSessionKey, withCardSession,
    onMounted: () => {}, onBeforeUnmount: () => {}, inject: () => () => {},
    useNamesStore: () => ({ currentList: { id: 'list-1' }, currentNames: names }),
    useSettingsStore: () => ({ settings: {} }),
    usePluginsStore: () => plugins,
    getCoreClient: () => ({
      commitCard: async ({ listId, personIds, operationId }) => ({
        listId, operationId, results: personIds.map((id, i) => ({ id, name: 'ABCD'[i] }))
      })
    }),
    dataBridge: { save: async () => {} },
    announceDrawResult: names => calls.push(names)
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const load = new Function(...Object.keys(scope), `${setup}\nreturn { quickDraw, shuffle, flipCard, loadingTray }`)
  const view = load(...Object.values(scope))
  view.loadingTray.value = false
  async function dealFour() {
    await view.quickDraw()
    // Each deal schedules its own automatic flip relative to that deal's time.
    for (const delay of [0, 80, 80, 80]) t.mock.timers.tick(delay)
  }
  return { dealFour, shuffle: view.shuffle, flipCard: view.flipCard, events, calls, transitions }
}

test('quick draw waits for every card even when the last card is clicked first', async t => {
  const { dealFour, flipCard, events, calls, transitions } = await createCardView(t)
  await dealFour()
  await flipCard(3)
  await flipCard(3)
  assert.deepEqual(calls, [])
  assert.deepEqual(events.map(event => event.index), [3])

  t.mock.timers.tick(340) // First and second automatic flips at 300 and 580 ms.
  assert.deepEqual(events.map(event => event.index), [3, 0, 1])
  assert.deepEqual(calls, [])
  t.mock.timers.tick(280)
  assert.deepEqual(calls, [['A', 'B', 'C', 'D']])
  t.mock.timers.tick(280) // The last card's automatic flip must be a no-op.
  assert.deepEqual(events.map(event => event.type), [...Array(4).fill('card:item-result'), 'card:result'])
  assert.deepEqual(events.slice(0, 4).map(event => event.index), [3, 0, 1, 2])
  assert.deepEqual(events[4].results.map(result => result.name), calls[0])
  assert.equal(calls.length, 1)
  assert.equal(transitions.length, 1)
})

test('an interrupted quick draw cannot complete or count toward the next one', async t => {
  const { dealFour, flipCard, events, calls } = await createCardView(t)
  await dealFour()
  await flipCard(1)
  await dealFour()
  t.mock.timers.tick(620)
  assert.deepEqual(calls, [])
  t.mock.timers.tick(280)
  assert.deepEqual(calls, [['A', 'B', 'C', 'D']])
  const results = events.filter(event => event.type === 'card:result')
  assert.equal(results.length, 1)
  assert.notEqual(results[0].operationId, events[0].operationId)
})

test('a manual single flip announces once without waiting for the rest of the deck', async t => {
  const { shuffle, flipCard, events, calls } = await createCardView(t)
  shuffle()
  t.mock.timers.tick(0)
  await flipCard(0)
  await flipCard(0)
  assert.deepEqual(calls, [['A']])
  assert.deepEqual(events.map(event => event.type), ['card:item-result', 'card:result'])
})
