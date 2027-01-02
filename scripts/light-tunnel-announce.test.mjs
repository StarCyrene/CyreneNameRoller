import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { babelParse, parse } from 'vue/compiler-sfc'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { boundCount } from '../src/utils/classroomRounds.js'

async function createView({ style = 'all' } = {}) {
  const file = new URL('../src/views/LightTunnelView.vue', import.meta.url)
  const source = parse(await readFile(file, 'utf8')).descriptor.scriptSetup.content
  const setup = babelParse(source, { sourceType: 'module' }).program.body
    .filter(node => node.type !== 'ImportDeclaration')
    .map(node => source.slice(node.start, node.end)).join('\n')

  const events = []
  const rounds = reactive({})
  const results = ['甲', '乙', '丙'].map(name => ({ id: `p-${name}`, name }))
  const tunnel = {
    busy: false,
    error: '',
    rounds,
    async draw(listId, count, inSteps) {
      const picked = results.slice(0, count)
      rounds[listId] = {
        results: picked,
        inSteps,
        shown: inSteps ? 1 : picked.length,
        receipt: { operationId: 'op-1', listId, results: picked }
      }
      return true
    },
    reveal(listId, all) {
      const round = rounds[listId]
      if (round) round.shown = all ? round.results.length : Math.min(round.results.length, round.shown + 1)
    }
  }
  const scope = {
    computed, nextTick, reactive, ref, watch,
    onMounted: () => {}, onBeforeUnmount: () => {},
    useClassroomRounds: () => ({ people: results.map(result => ({ id: result.id })) }),
    useLightTunnel: () => tunnel,
    useNamesStore: () => ({ currentList: { id: 'list-1' } }),
    usePluginsStore: () => ({ dispatchEvent: (type, payload) => events.push({ type, ...payload }) }),
    useSettingsStore: () => ({ settings: { language: 'zh', englishMode: false, perfAnimations: true } }),
    boundCount,
    window: { matchMedia: () => ({ matches: false }) },
    document: { hidden: false, addEventListener() {}, removeEventListener() {} }
  }
  const factory = new Function(...Object.keys(scope), `${setup}\nreturn { launch, uncover, setCount, style, flying, round, visible, pending }`)
  const view = factory(...Object.values(scope))
  view.style.value = style
  return { view, events }
}

test('light tunnel waits for the flight to end before announcing the result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { view, events } = await createView({ style: 'all' })
  view.setCount(3)
  await view.launch()
  assert.equal(view.flying.value, true)
  assert.deepEqual(events.map(event => event.type), ['roller:start'])

  t.mock.timers.tick(1600)
  assert.equal(view.flying.value, false)
  assert.deepEqual(view.visible.value.map(result => result.name), ['甲', '乙', '丙'])
  const results = events.filter(event => event.type === 'roller:result')
  assert.deepEqual(results.map(event => event.results.map(result => result.name)), [['甲', '乙', '丙']])
  const items = events.filter(event => event.type === 'roller:item-result')
  assert.deepEqual(items.map(event => [event.index, event.result.name]), [[0, '甲'], [1, '乙'], [2, '丙']])
})

test('stepped tunnel announces each name only after it arrives', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { view, events } = await createView({ style: 'steps' })
  view.setCount(3)
  await view.launch()
  assert.equal(view.flying.value, true)
  assert.equal(events.filter(event => event.type === 'roller:result').length, 0)

  t.mock.timers.tick(1600)
  let results = events.filter(event => event.type === 'roller:result')
  assert.deepEqual(results.map(event => event.results.map(result => result.name)), [['甲']])

  view.uncover(false)
  assert.equal(view.flying.value, true)
  assert.equal(events.filter(event => event.type === 'roller:result').length, 1)
  t.mock.timers.tick(800)
  results = events.filter(event => event.type === 'roller:result')
  assert.deepEqual(results.at(-1).results.map(result => result.name), ['乙'])

  view.uncover(true)
  await nextTick()
  results = events.filter(event => event.type === 'roller:result')
  assert.deepEqual(results.at(-1).results.map(result => result.name), ['丙'])
  assert.equal(results.length, 3)
})
