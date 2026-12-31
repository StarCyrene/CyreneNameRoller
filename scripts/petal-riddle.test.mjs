import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate as flush } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createPetalRiddle, matchesPetalGuess, nextPetal } from '../src/utils/petalRiddle.mjs'

test('hints lift complete graphemes including the final character', () => {
  const riddle = createPetalRiddle({ name: '星✨', englishName: 'E\u0301va Li' }, [], true)
  assert.equal(riddle.letters[0], 'E\u0301')
  assert.deepEqual(riddle.positions, [0, 1, 2, 4, 5])
  const seen = []
  while (nextPetal(riddle, seen) !== null) seen.push(nextPetal(riddle, seen))
  assert.deepEqual(seen, [0, 1, 2, 4, 5])
  assert.equal(nextPetal(riddle, seen), null)
  assert.equal(matchesPetalGuess(riddle, 'ÉVA   LI'), true)
  assert.equal(matchesPetalGuess(riddle, '星✨'), true)
  assert.equal(matchesPetalGuess(riddle, 'Éva'), false)
})

test('one-character names can be lifted too, and missing aliases stay blank', () => {
  const riddle = createPetalRiddle({ name: '星' }, [], true)
  assert.equal(riddle.display, '星')
  assert.equal(riddle.initial, '')
  assert.equal(nextPetal(riddle, []), 0)
  assert.equal(nextPetal(riddle, [0]), null)
  assert.equal(matchesPetalGuess(riddle, ' '), false)
  assert.equal(createPetalRiddle({ name: '星', englishName: 'A' }).initial, '')
})

test('a shared spelling solves the riddle for the originally drawn person ID', () => {
  const roster = [{ id: 'a', cn: '明' }, { id: 'b', cn: '明' }]
  const riddle = createPetalRiddle({ id: 'b', name: '明', englishName: 'Alex' }, roster)
  assert.equal(riddle.rosterNumber, 2)
  assert.equal(matchesPetalGuess(riddle, '明'), true)
  assert.equal(matchesPetalGuess(riddle, ' ＡＬＥＸ '), true)
})

// Run the component's setup with an in-memory draw and controllable Web Animations.
const source = readFileSync(new URL('../src/views/PetalRiddleView.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const component = compileScript(descriptor, { id: 'riddle', genDefaultAs: 'Riddle' })
const setup = component.content.slice(component.content.indexOf('const Riddle ='))

function createView({ measure, animate } = {}) {
  const rect = { left: 5, top: 10, width: 24, height: 32 }
  const events = []
  const text = { nodeType: 3, textContent: '星' }
  class Tile {
    dataset = { index: '0' }
    getBoundingClientRect() { return measure ? measure() : rect }
    animate(frames) { return { finished: animate?.(frames) ?? Promise.resolve() } }
  }
  const view = runInNewContext(setup + '\nRiddle.setup({}, { expose() {} })', {
    computed, nextTick, ref, shallowRef, watch, onBeforeUnmount() {},
    createPetalRiddle, nextPetal, I18nDataSelect: {}, VerifiedResult: {},
    useSettingsStore: () => ({ settings: {} }),
    useNamesStore: () => ({ isLoaded: true, currentNames: [{ cn: '星' }] }),
    usePluginsStore: () => ({
      dispatchEvent: event => events.push(event),
      executeRollerDraw: async () => ({ results: [{ name: '星' }] })
    }),
    dataBridge: { load: async () => ({}) },
    normalizeCyreneBalanceSettings: value => value,
    announceDrawResult() {},
    window: {}, Element: Tile, getComputedStyle: () => ({ fontSize: '20px' }),
    document: { createRange: () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => rect }) }
  })
  view.noteRoot.value = {
    querySelectorAll: () => [new Tile()],
    querySelector: () => ({ textContent: text.textContent, childNodes: [text] })
  }
  view.ghostRoot.value = { children: [new Tile()] }
  return { view, events }
}

test('lifting the last petal reveals the result even if measurement or animation throws', async () => {
  const fail = () => { throw new Error('unavailable') }
  for (const options of [{ measure: fail }, { animate: fail }]) {
    const { view, events } = createView(options)
    await view.start()
    view.lift(0)
    await flush()
    assert.equal(view.phase.value, 'solved')
    assert.equal(view.revealing.value, false)
    assert.equal(view.ghosts.value.length, 0)
    assert.deepEqual(events, ['roller:start', 'roller:item-result', 'roller:result'])
  }
})

test('finishing an old animation cannot remove the next note’s tiles', async () => {
  const pending = []
  const { view } = createView({ animate: () => new Promise(resolve => pending.push(resolve)) })
  await view.start()
  view.finish(false)
  await flush()
  assert.equal(pending.length, 1)
  await view.start()
  view.finish(false)
  await flush()
  assert.equal(pending.length, 2)

  const [finishOldFade, finishCurrentFade] = pending
  finishOldFade()
  await flush()
  assert.equal(pending.length, 2)
  assert.equal(view.ghosts.value.length, 1)
  assert.equal(view.revealing.value, true)
  assert.equal(view.bloomed.value, false)

  finishCurrentFade()
  await flush()
  assert.equal(pending.length, 3)
  const finishCurrentMove = pending[2]
  finishCurrentMove()
  await flush()
  assert.equal(view.ghosts.value.length, 0)
  assert.equal(view.revealing.value, false)
  assert.equal(view.bloomed.value, true)
})
