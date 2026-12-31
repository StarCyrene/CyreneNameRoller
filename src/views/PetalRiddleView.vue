<template>
  <section class="riddle-view">
    <div class="paper-stack">
      <article class="flower-note" :class="{ opened: phase === 'solved' }">
        <div class="postmark"><span>{{ en ? 'Petal post' : '花信邮局' }}</span><i></i><b>{{ String(noteNumber || 1).padStart(2, '0') }}</b></div>
        <svg class="botanical" viewBox="0 0 120 174" fill="none" aria-hidden="true">
          <g stroke="currentColor" stroke-width="1.15">
            <path d="M12 173 Q59 109 63 40 M38 133 Q30 102 17 95 M46 115 Q75 102 87 77 M59 70 Q42 66 34 56"/>
            <path d="M39 128 Q42 102 18 95 Q19 116 39 128ZM51 104 Q55 80 88 77 Q77 95 51 104Z" fill="currentColor" fill-opacity=".13"/>
            <path d="M59 72 Q39 72 34 55 Q51 55 59 72Z" fill="currentColor" fill-opacity=".17"/>
          </g>
          <g transform="translate(64 37)" class="ink-flower">
            <path v-for="n in 5" :key="n" d="M0 3C-17 -5 -15 -22 -5 -19Q-1 -19 0 -15Q7 -26 13 -16Q17 -5 0 3Z" :transform="'rotate(' + (n - 1) * 72 + ')'" />
            <circle r="4.5"/>
          </g>
        </svg>
        <div class="note-center" ref="noteRoot">
          <div v-if="!puzzle" class="note-state">
            <svg class="sealed-letter" viewBox="0 0 160 108" fill="none" aria-hidden="true">
              <rect x="7" y="20" width="146" height="80" rx="5" />
              <path d="M9 96L58 58M151 96L102 58M9 24L74 65Q80 70 86 65L151 24" />
              <g transform="translate(81 63)" class="ink-flower">
                <ellipse v-for="n in 5" :key="n" cx="0" cy="-6" rx="4.8" ry="8" :transform="'rotate(' + (n - 1) * 72 + ')'" /><circle r="3" />
              </g>
            </svg>
            <strong class="note-title">{{ en ? 'A name, sealed in petals' : '花瓣下，藏着谁？' }}</strong>
          </div>
          <div v-else-if="phase === 'playing'" class="note-state">
            <span class="note-to">{{ en ? 'To the one whose name has…' : '寄给一位，名字里有……' }}</span>
            <div class="letter-tiles" :aria-label="en ? 'Hidden name' : '藏起的名字'">
              <template v-for="(letter, i) in puzzle.letters" :key="i">
                <span v-if="!letter.trim()" class="letter-space"> </span>
                <span v-else-if="hints.includes(i)" class="letter-tile lifted" :data-index="i" translate="no"><span class="result-gradient-text">{{ letter }}</span></span>
                <button v-else type="button" class="letter-tile" :data-index="i" :disabled="nextHint === null"
                  :aria-label="(en ? 'Uncover character ' : '揭开第 ') + (i + 1) + (en ? '' : ' 个字')" @click="lift(i)">
                  <i class="petal" aria-hidden="true"></i>
                </button>
              </template>
            </div>
            <p>{{ en ? puzzle.positions.length + ' characters' : '名字共有 ' + puzzle.positions.length + ' 个字' }}<template v-if="puzzle.initial"> · {{ en ? 'English initial: ' : '英文名首字母：' }}<span translate="no">{{ puzzle.initial }}</span></template></p>
          </div>
          <div v-else class="note-state note-state--solved" :class="{ 'is-revealing': revealing, 'is-bloomed': bloomed }">
            <div class="note-bloom" aria-hidden="true"><i v-for="n in 6" :key="n" :style="{ '--i': n - 1 }" /></div>
            <span class="note-to result-gradient-text">{{ en ? 'Delivered to' : '此笺寄予' }}</span>
            <strong class="note-title recipient result-gradient-text"><VerifiedResult :receipt="receipt" :index="0" :presentation="presentation" /></strong>
            <p v-if="otherName" class="result-gradient-text" translate="no">{{ otherName }}</p>
            <p v-if="puzzle.rosterNumber" class="result-gradient-text">{{ en ? 'No. ' + puzzle.rosterNumber + ' on this list' : '名单中的第 ' + puzzle.rosterNumber + ' 位' }}</p>
          </div>
        </div>
        <Teleport to="body">
          <div v-if="ghosts.length" ref="ghostRoot" class="reveal-ghosts" aria-hidden="true">
            <span v-for="(g, i) in ghosts" :key="i" class="reveal-ghost" :style="g.style"><span class="result-gradient-text">{{ g.letter }}</span></span>
          </div>
        </Teleport>
        <span class="note-foot">{{ en ? 'From' : '来信自' }} · <span translate="no">{{ names.currentList?.name || '—' }}</span></span>
      </article>
    </div>

    <div class="riddle-desk">
      <header><span class="desk-kicker">{{ deskStatus }}</span><h1>{{ en ? 'Petal Riddle' : '花笺藏名' }}</h1>
        <p>{{ en ? 'Draw a note and guess who it is for. Lift a petal for a clue, or reveal the name at any time.' : '抽一封花笺，猜猜写给谁。可以揭一瓣找线索，也可以直接看谜底。' }}</p>
      </header>
      <div class="list-row">
        <span>{{ en ? 'Name list' : '当前名单' }}</span>
        <I18nDataSelect :model-value="names.currentListId" :options="listOptions" :disabled="busy" :aria-label="en ? 'Name list' : '当前名单'" @update:model-value="switchList" />
      </div>
      <template v-if="phase === 'playing'">
        <form class="guess-form" @submit.prevent="submitGuess">
          <label for="petal-guess">{{ en ? 'Who is the note for?' : '你猜这封花笺寄给谁？' }}</label>
          <div class="guess-line">
            <input id="petal-guess" ref="guessInput" v-model="guess" autocomplete="off" :placeholder="en ? 'Name or English name' : '输入姓名或英文名'" />
            <button class="ink-button" :disabled="!guess.trim()">{{ en ? 'Guess' : '猜一猜' }}</button>
          </div>
        </form>
        <div class="hint-actions">
          <button type="button" :disabled="nextHint === null" @click="lift(nextHint)"><FluentIcon icon="leaf-one-20-regular" :width="15" />{{ en ? 'Lift a petal' : '揭一瓣' }}</button>
          <button type="button" @click="finish(false)"><FluentIcon icon="eye-20-regular" :width="16" />{{ en ? 'Reveal name' : '直接揭晓' }}</button>
        </div>
      </template>
      <RouterLink v-if="names.isLoaded && !eligibleCount" to="/lists/manage" class="manage-names">{{ en ? 'Add people to this list' : '前往名单添加人员' }} →</RouterLink>
      <button v-else-if="phase !== 'playing'" type="button" class="ink-button open-note" :disabled="busy || !eligibleCount" @click="start">
        <FluentIcon icon="mail-open-person-20-regular" :width="18" />
        {{ busy ? (en ? 'Opening…' : '正在开笺…') : phase === 'solved' ? (en ? 'Draw another note' : '再抽一封花笺') : (en ? 'Draw a note' : '抽一封花笺') }}
      </button>
      <p class="game-status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
      <p class="record-note">{{ en ? 'Drawing a note records one name immediately. Leaving, guessing and revealing do not change that record.' : '开笺时即记一次点名；猜答、揭晓或离开，都不会改变这条记录。' }}</p>
    </div>
  </section>
</template>

<script setup>
import I18nDataSelect from '../components/I18nDataSelect.vue'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useNamesStore } from '../stores/names.js'
import { useSettingsStore } from '../stores/settings.js'
import { usePluginsStore } from '../plugins/store.js'
import { dataBridge } from '../utils/dataBridge.js'
import { normalizeCyreneBalanceSettings } from '../utils/cyrene-balance.js'
import { createPetalRiddle, matchesPetalGuess, nextPetal } from '../utils/petalRiddle.mjs'
import VerifiedResult from '../components/roller/VerifiedResult.vue'
import { announceDrawResult } from '../plugins/coreDraw.js'

const names = useNamesStore()
const settings = useSettingsStore()
const plugins = usePluginsStore()
const en = computed(() => settings.settings.language === 'en')
const presentation = computed(() => plugins.resultPresentationForTarget('roller.result'))
const listOptions = computed(() => names.allLists.map(list => ({ value: list.id, label: list.name })))
const eligibleCount = computed(() => names.currentNames.filter(p => p.cn && p.cn !== '再来一次').length)
const busy = ref(false)
const phase = ref('idle')
const receipt = shallowRef(null)
const puzzle = shallowRef(null)
const guess = ref('')
const guessInput = ref(null)
const hints = ref([])
const noteNumber = ref(0)
const attempts = ref(0)
const feedback = ref('')
const error = ref('')
const noteRoot = ref(null)
const ghostRoot = ref(null)
const ghosts = ref([])
const revealing = ref(false)
const bloomed = ref(false)
let generation = 0
let revealToken = 0
const nextHint = computed(() => puzzle.value ? nextPetal(puzzle.value, hints.value) : null)
const deskStatus = computed(() => {
  if (phase.value === 'solved') return en.value ? 'Note delivered' : '花笺已送达'
  if (phase.value === 'playing') return en.value ? 'A name to guess' : '等你猜名字'
  return en.value ? 'Ready for a note' : '等一封花笺'
})
const otherName = computed(() => {
  const p = puzzle.value
  return p && p.alias && p.alias !== p.name ? (settings.settings.englishMode ? p.name : p.alias) : ''
})
const status = computed(() => {
  if (error.value) return error.value
  if (feedback.value === 'correct') return en.value ? 'You found the recipient!' : '猜中了，花笺送到啦！'
  if (feedback.value === 'opened') return en.value ? 'The note is open.' : '花笺已展开，谜底就在笺上。'
  if (feedback.value === 'miss') return en.value ? 'Not quite. Try another name. (' + attempts.value + ')' : '还没猜中，可以再试一次。已试 ' + attempts.value + ' 次。'
  if (phase.value === 'playing') return en.value ? hints.value.length + ' petals lifted. Guess when you’re ready.' : '已揭开 ' + hints.value.length + ' 瓣。想好就写下名字吧。'
  if (!names.isLoaded) return en.value ? 'Loading names…' : '正在载入名单…'
  return ''
})

function reset() {
  generation++
  revealToken++
  busy.value = false
  phase.value = 'idle'
  receipt.value = null
  puzzle.value = null
  hints.value = []
  ghosts.value = []
  revealing.value = false
  bloomed.value = false
  guess.value = feedback.value = error.value = ''
  attempts.value = 0
}
watch(() => names.currentListId, () => { reset(); noteNumber.value = 0 }, { flush: 'sync' })
onBeforeUnmount(reset)
function switchList(id) { if (!busy.value) names.switchList(id) }

async function start() {
  if (busy.value || phase.value === 'playing' || !names.isLoaded || !eligibleCount.value) return
  reset()
  const token = generation
  const listId = names.currentListId
  busy.value = true
  try {
    const balance = normalizeCyreneBalanceSettings(await dataBridge.load('balance'))
    if (token !== generation) return
    const operationId = globalThis.crypto?.randomUUID?.() || 'petal-' + Date.now()
    plugins.dispatchEvent('roller:start', { operationId, listId, target: 'people', count: 1 })
    const draw = await plugins.executeRollerDraw({ operationId, listId, target: 'people', count: 1, gender: 'all', allowDuplicates: false, singleDrawPreviousIds: [], countStatistics: settings.settings.recordCounts || balance.enabled, source: 'riddle' })
    if (token !== generation) return
    receipt.value = draw
    puzzle.value = createPetalRiddle(draw.results[0], names.currentNames, settings.settings.englishMode)
    noteNumber.value++
    phase.value = 'playing'
    await nextTick()
    if (token === generation) guessInput.value?.focus({ preventScroll: true })
  } catch (reason) {
    if (token === generation) error.value = reason?.message || (en.value ? 'Could not open this note. Please try again.' : '开笺失败，请再试一次。')
  } finally {
    if (token === generation) busy.value = false
  }
}
function lift(index) {
  if (phase.value !== 'playing' || nextHint.value === null || !puzzle.value.positions.includes(index) || hints.value.includes(index)) return
  const next = [...hints.value, index]
  hints.value = next
  feedback.value = ''
  if (puzzle.value.positions.every(position => next.includes(position))) finish(false)
}
function submitGuess() {
  if (phase.value !== 'playing' || !guess.value.trim()) return
  attempts.value++
  if (matchesPetalGuess(puzzle.value, guess.value)) finish(true)
  else { feedback.value = 'miss'; guessInput.value?.select() }
}
function viewportScale() {
  const host = noteRoot.value?.closest?.('.app-layout')
  const transform = host ? getComputedStyle(host).transform : ''
  if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') return 1
  const scale = new DOMMatrixReadOnly(transform).a
  return scale > 0 ? scale : 1
}

function motionAllowed() {
  if (typeof window === 'undefined' || typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  return !noteRoot.value?.closest?.('.perf-no-anim')
}

function graphemeRects(el) {
  const text = el?.textContent || ''
  const node = [...(el?.childNodes || [])].find(child => child.nodeType === 3 && child.textContent.trim())
  if (!node) return []
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  const parts = segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text)
  const rects = []
  let offset = 0
  const range = document.createRange()
  for (const part of parts) {
    range.setStart(node, offset)
    range.setEnd(node, offset + part.length)
    const rect = range.getBoundingClientRect()
    rects.push(rect.width || rect.height ? rect : null)
    offset += part.length
  }
  return rects
}

// 揭晓时：字块边框先淡掉，剩下的字各自飞向结果名字里自己的位置并放大。
async function playReveal() {
  const token = ++revealToken
  const riddle = puzzle.value
  if (!riddle) return
  try {
    if (!motionAllowed()) return
    revealing.value = true
    await animateReveal(riddle, token)
  } catch {
    // 字块测量或动画失败时，直接显示谜底。
  } finally {
    if (token === revealToken && revealing.value) {
      ghosts.value = []
      revealing.value = false
      bloomed.value = true
    }
  }
}

async function animateReveal(riddle, token) {
  // Vue 更新谜底前先量出旧字块的位置，更新后再量结果文字。
  const fromRects = new Map()
  const tiles = noteRoot.value?.querySelectorAll('.letter-tile') || []
  tiles.forEach(el => {
    const index = Number(el.dataset.index)
    if (Number.isInteger(index)) fromRects.set(index, el.getBoundingClientRect())
  })
  if (!fromRects.size) return
  const scale = viewportScale()
  const rawFont = parseFloat(getComputedStyle(tiles[0]).fontSize) || 0
  const tileFont = rawFont ? (rawFont * scale) + 'px' : ''

  await nextTick()
  if (token !== revealToken || !noteRoot.value) return
  const nameEl = noteRoot.value.querySelector('.recipient .verified-result > span')
  const targets = graphemeRects(nameEl)
  if (targets.length !== riddle.letters.length) return
  const targetSize = parseFloat(getComputedStyle(nameEl).fontSize) || 0
  const baseSize = (parseFloat(tileFont) || 0) / (viewportScale() || 1)
  const ratio = targetSize && baseSize ? targetSize / baseSize : 1
  const items = []
  riddle.positions.forEach(index => {
    const from = fromRects.get(index)
    const to = targets[index]
    if (!from || !to) return
    items.push({
      letter: riddle.letters[index],
      style: { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', fontSize: tileFont },
      dx: (to.left + to.width / 2) - (from.left + from.width / 2),
      dy: (to.top + to.height / 2) - (from.top + from.height / 2),
      ratio
    })
  })
  if (!items.length) return
  ghosts.value = items
  await nextTick()
  if (token !== revealToken || !ghostRoot.value) return
  const els = [...ghostRoot.value.children]
  if (els.length !== items.length) return
  const fades = els.map((el, k) => {
    const cs = getComputedStyle(el)
    return el.animate([
      { backgroundColor: cs.backgroundColor, borderColor: cs.borderTopColor, borderBottomColor: cs.borderBottomColor },
      { backgroundColor: 'transparent', borderColor: 'transparent', borderBottomColor: 'transparent' }
    ], { duration: 220, delay: k * 24, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {})
  })
  await Promise.all(fades)
  if (token !== revealToken) return
  const moves = els.map((el, k) => el.animate([
    { transform: 'translate(0, 0) scale(1)' },
    { transform: `translate(${items[k].dx}px, ${items[k].dy}px) scale(${items[k].ratio})` }
  ], { duration: 520, delay: k * 45, easing: 'cubic-bezier(.22,.9,.24,1)', fill: 'forwards' }).finished.catch(() => {}))
  await Promise.all(moves)
}

function finish(correct) {
  if (phase.value !== 'playing') return
  phase.value = 'solved'
  feedback.value = correct ? 'correct' : 'opened'
  void playReveal()
  const draw = receipt.value
  plugins.dispatchEvent('roller:item-result', { ...draw, index: 0, result: draw.results[0] })
  plugins.dispatchEvent('roller:result', draw)
  // 开笺时已经记过一次点名；CCIC 通知等谜底揭晓再发，免得提前剧透。
  const revealName = draw?.results?.[0]?.name || ''
  if (revealName) void announceDrawResult([revealName])
}
</script>

<style scoped>
.riddle-view, .reveal-ghosts {
  --paper: color-mix(in srgb, var(--bg-card-solid) 91%, #efcda2);
  --rose: color-mix(in srgb, var(--accent-dark) 65%, var(--text-primary));
  --rule: color-mix(in srgb, var(--rose) 24%, transparent);
}
.riddle-view {
  --ink: var(--text-primary);
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(250px, .45fr);
  align-items: stretch; gap: clamp(18px, 3cqi, 52px);
  width: 100%; min-height: 100%; padding: clamp(14px, 3.6cqi, 54px);
}
.paper-stack { position: relative; isolation: isolate; display:grid; min-width: 0; }
.paper-stack::before { content: ''; position: absolute; inset: 4px -2px -5px 2px; z-index: -1; transform: rotate(-2deg); background: var(--paper); border: 1px solid var(--rule); box-shadow: var(--shadow-8); }
.flower-note {
  position: relative; display: flex; flex-direction: column; min-height: clamp(290px, 52cqh, 580px);
  padding: clamp(16px, 2.3cqi, 38px); overflow: hidden; color: var(--ink); background: linear-gradient(145deg, color-mix(in srgb, var(--accent-light) 12%, transparent), transparent 60%), var(--paper);
  border: 1px solid var(--rule); box-shadow: var(--shadow-2);
}
.flower-note::before { content: ''; position: absolute; inset: 7px; pointer-events: none; border: 1px solid var(--rule); }
.postmark { display: flex; align-items: center; gap: 6px; z-index: 1; align-self: flex-end; color: var(--rose); font: 600 11px/1.3 var(--font-ui); letter-spacing: .07em; }
.postmark i { border-block: 1px solid var(--rule); width: 23px; height: 4px; }
.postmark b { padding: 4px 6px; border: 1px dotted var(--rose); border-radius: 50%; font: italic 15px/1.1 var(--font-display); }
.botanical { pointer-events: none; position: absolute; bottom: -6%; left: -3%; width: 38%; max-height: 68%; color: color-mix(in srgb, #66886b 70%, var(--text-secondary)); opacity: .53; }
.ink-flower :is(path, ellipse) { stroke: var(--rose); stroke-width: .8; fill: color-mix(in srgb, var(--accent-light) 50%, var(--paper)); }
.ink-flower circle { fill: var(--rose); }
.note-center { z-index: 1; display: flex; flex: 1; flex-direction: column; justify-content: center; align-items: center; gap: 14px; padding: 28px 9px; text-align: center; overflow-wrap: anywhere; }
.note-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; width: 100%; text-align: center; }
.note-state--solved { position: relative; }
.note-state--solved.is-revealing { opacity: 0; }
.note-state--solved > :not(.note-bloom) { position: relative; z-index: 1; }
.note-bloom { position: absolute; inset: 0; z-index: 0; display: grid; place-items: center; pointer-events: none; }
.note-bloom i { position: absolute; width: 12px; height: 17px; border-radius: 80% 14% 75% 24%; background: linear-gradient(135deg, var(--accent-light), var(--rose)); opacity: 0; }
.reveal-ghosts { position: fixed; inset: 0; z-index: 90; pointer-events: none; }
.reveal-ghost { position: fixed; display: grid; place-items: center; box-sizing: border-box; background: var(--paper); border: 1px solid var(--rule); border-bottom: 2px solid var(--rose); border-radius: 4px; font-family: var(--font-display); font-weight: 600; line-height: 1.2; }
.sealed-letter { width: min(55%, clamp(107px, 17cqi, 265px)); color: var(--rose); transform: rotate(-6deg); }
.sealed-letter > :is(rect, path) { stroke: currentColor; stroke-width: 1.3; }
.sealed-letter rect { fill: var(--paper); }
.note-center p, .note-to { font-size: 13px; color: var(--text-secondary); }
.note-title { font: 600 clamp(20px, 3.1cqi, 42px)/1.35 var(--font-display); }
.recipient { color: transparent; font-size: calc(clamp(34px, 6.4cqi, 92px) * var(--name-font-factor, 1)); max-width: 100%; }
.note-foot { z-index: 1; align-self: flex-end; max-width: 88%; overflow-wrap: anywhere; font-size: 11px; color: var(--text-secondary); }
.letter-tiles { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; width: 100%; }
.letter-tile { display: grid; place-items: center; width: clamp(32px, 4.1cqi, 52px); height: clamp(39px, 4.7cqi, 61px); background: var(--paper); color: var(--ink); border: 1px solid var(--rule); border-bottom: 2px solid var(--rose); border-radius: 4px; font: 600 clamp(20px, 2.35cqi, 29px)/1.2 var(--font-display); }
.letter-space { width: 6px; }
button.letter-tile:not(:disabled) { cursor: pointer; }
.petal { display: block; width: 14px; height: 20px; border-radius: 80% 14% 75% 24%; transform: rotate(18deg); background: linear-gradient(135deg, var(--accent-light), var(--rose)); opacity: .84; }
.riddle-desk { display: grid; align-self: center; min-width: 0; gap: 16px; color: var(--ink); background: var(--bg-card); border: 1px solid var(--rule); border-radius: var(--radius-xl); padding: clamp(16px, 2.2cqi, 30px); }
.desk-kicker { display: inline-block; margin-bottom: 6px; font-size: 12px; font-weight: 650; color: var(--rose); }
.riddle-desk h1 { font: 650 clamp(26px, 3.5vw, 38px)/1.2 var(--font-display); }
.riddle-desk header p { margin-top: 10px; }
.riddle-desk header p, .record-note, .game-status { color: var(--text-secondary); line-height: 1.65; font-size: 14px; }
.list-row, .guess-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; font: 600 13px var(--font-ui); }
.guess-line { display: flex; gap: 6px; min-width: 0; }
.guess-line input { flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid var(--rule); border-radius: var(--radius-md); background: var(--bg-card-solid); color: var(--ink); font: 14px var(--font-ui); }
.ink-button, .hint-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 37px; padding: 6px 13px; border: 1px solid transparent; border-radius: var(--radius-md); cursor: pointer; font: 600 13px var(--font-ui); }
.ink-button { color: var(--paper); background: var(--rose); }
.ink-button:not(:disabled):hover { filter: brightness(1.1); }
.open-note { justify-self: start; min-height: 41px; padding-inline: 17px; }
.hint-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.hint-actions button { border-color: var(--rule); background: var(--bg-card); color: var(--ink); }
.hint-actions button:not(:disabled):hover, button.letter-tile:not(:disabled):hover { background: var(--bg-hover); }
.riddle-desk button:disabled { cursor: default; opacity: .5; }
.riddle-view :is(button, input, a):focus-visible { outline: 2px solid var(--rose); outline-offset: 2px; }
.game-status { color: var(--rose); font-weight: 600; }
.game-status:empty { display: none; }
.record-note { border-top: 1px solid var(--rule); padding-top: 10px; font-size: 12px; }
.manage-names { color: var(--rose); }
@container roller-panel (max-width: 720px) {
  .riddle-view { grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px; padding: 12px 13px 20px; }
  .flower-note { min-height: clamp(174px, 40cqh, 238px); padding: 13px; }
  .note-center { padding: 9px 5px; gap: 7px; }
  .note-state { gap: 7px; }
  .sealed-letter { width: 96px; }
  .riddle-desk { gap: 10px; padding: 14px; }
  .desk-kicker { margin-bottom: 3px; }
  .riddle-desk header p { margin-top: 6px; }
  .riddle-desk header p, .record-note, .game-status { line-height: 1.45; }
}
@media (prefers-reduced-motion: no-preference) {
  .riddle-view:not(:is(.perf-no-anim *)) .lifted { animation: lift-petal .25s ease-out; }
  .riddle-view:not(:is(.perf-no-anim *)) .note-state--solved { transition: opacity .3s ease; }
  .riddle-view:not(:is(.perf-no-anim *)) .note-state--solved.is-bloomed .note-bloom i { animation: bloom-petal .95s ease-out calc(var(--i) * 45ms) both; }
  @keyframes lift-petal { from { opacity: .35; transform: translateY(3px); } }
  @keyframes bloom-petal { 0% { opacity: 0; transform: rotate(calc(var(--i) * 60deg)) translateY(-8px) scale(.35); } 25% { opacity: .9; } 100% { opacity: 0; transform: rotate(calc(var(--i) * 60deg)) translateY(-78px) scale(1); } }
}
</style>
