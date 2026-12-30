<template>
  <Teleport to="body">
    <div
      v-if="open"
      :key="popKey"
      ref="panelRef"
      class="points-quick-menu"
      :class="`pqm-from-${placement}`"
      :style="{ left: `${position.left}px`, top: `${position.top}px` }"
      role="dialog"
      :aria-label="headline"
      tabindex="-1"
    >
      <div class="pqm-head">
        <strong class="pqm-name" translate="no">{{ targetName }}</strong>
        <span class="pqm-total" :class="totalTone">{{ signedScore(totalScore) }}</span>
      </div>
      <p v-if="groupName && target?.kind === 'person'" class="pqm-sync">
        {{ tr('同步计入：', 'Also counts for: ') }}<span translate="no">{{ groupName }}</span>
      </p>

      <div class="pqm-subjects" role="group" :aria-label="tr('科目', 'Subject')">
        <FluentButton
          v-for="subject in subjects"
          :key="subject.id"
          size="sm"
          class="pqm-subject"
          :variant="subject.id === subjectId ? 'primary' : 'secondary'"
          :aria-pressed="subject.id === subjectId"
          @click="selectSubject(subject.id)"
        >{{ subjectLabel(subject) }}</FluentButton>
      </div>

      <div class="pqm-delta">
        <FluentButton variant="secondary" size="sm" icon-only class="pqm-step" :disabled="deltaNumber <= POINTS_DELTA_MIN" :aria-label="tr('减少一分', 'One less')" @click="step(-1)">
          <FluentIcon icon="fluent:subtract-16-regular" :width="14" />
        </FluentButton>
        <FluentInput
          ref="deltaRef"
          :model-value="delta"
          class="pqm-value"
          type="number"
          :min="POINTS_DELTA_MIN"
          :max="POINTS_DELTA_MAX"
          step="1"
          :aria-label="tr('加减分数量', 'Points')"
          @update:model-value="onDeltaInput"
          @enter="confirm"
        />
        <FluentButton variant="secondary" size="sm" icon-only class="pqm-step" :disabled="deltaNumber >= POINTS_DELTA_MAX" :aria-label="tr('增加一分', 'One more')" @click="step(1)">
          <FluentIcon icon="fluent:add-16-regular" :width="14" />
        </FluentButton>
      </div>

      <div class="pqm-quick">
        <FluentButton
          v-for="quick in POINTS_QUICK_DELTAS"
          :key="quick"
          size="sm"
          class="pqm-quick-btn"
          :variant="deltaNumber === quick ? 'primary' : 'secondary'"
          @click="delta = quick"
        >+{{ quick }}</FluentButton>
      </div>

      <div class="pqm-lesson">
        <span class="pqm-lesson-label">{{ tr('课程标签', 'Lesson') }}</span>
        <FluentSelect
          class="pqm-lesson-select"
          :model-value="lessonKey"
          :options="lessonSelectOptions"
          width="100%"
          :aria-label="tr('课程标签', 'Lesson tag')"
          @update:model-value="lessonKey = $event"
        />
      </div>

      <FluentButton variant="primary" class="pqm-confirm" :disabled="!deltaNumber" @click="confirm">
        {{ tr('确认', 'Confirm') }}
      </FluentButton>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useNamesStore } from '../../stores/names.js'
import { usePointsStore } from '../../stores/points.js'
import { useSettingsStore } from '../../stores/settings.js'
import {
  POINTS_DELTA_MAX,
  POINTS_DELTA_MIN,
  POINTS_QUICK_DELTAS,
  clampDelta,
  sourceForRouteName,
  signedScore
} from '../../utils/pointsMath.js'
import { closePointsQuickMenu, pointsQuickMenu } from '../../composables/usePointsNameClick.js'
import { readLessonSnapshot, useCcicStore } from '../../stores/ccic.js'

const SUBJECT_STORAGE_KEY = 'points-quick-subject'

const route = useRoute()
const namesStore = useNamesStore()
const pointsStore = usePointsStore()
const settingsStore = useSettingsStore()
const toast = inject('toast', null)
const ccicStore = useCcicStore()

const panelRef = ref(null)
const deltaRef = ref(null)
const delta = ref(1)
const subjectId = ref('')
const lessonKey = ref('__current__')
const todayLessons = ref([])
const position = ref({ left: 0, top: 0 })
const placement = ref('right')
const popKey = ref(0)

const open = computed(() => pointsQuickMenu.open)
const target = computed(() => pointsQuickMenu.target)
const lang = computed(() => (settingsStore.settings.language === 'en' ? 'en' : 'zh'))
const tr = (zh, en) => (lang.value === 'en' ? en : zh)

const subjects = computed(() => pointsStore.subjects)
const listId = computed(() => namesStore.currentListId)
const activeSet = computed(() => namesStore.activeGroupSet(listId.value))
const person = computed(() => {
  if (target.value?.kind !== 'person') return null
  return (namesStore.currentList.names || []).find(item => item.id === target.value.id) || null
})
const targetGroupId = computed(() => (target.value?.kind === 'group' ? target.value.id : person.value?.groupId || ''))
const groupName = computed(() => {
  if (!targetGroupId.value) return ''
  return (namesStore.currentList.groups || []).find(group => group.id === targetGroupId.value)?.name || targetGroupId.value
})
const targetName = computed(() => {
  const value = target.value?.name || ''
  return value.trim() || tr('未命名', 'Unnamed')
})
const totalScore = computed(() => {
  if (!target.value) return 0
  if (target.value.kind === 'group') {
    return pointsStore.groupScore(listId.value, activeSet.value?.id, target.value.id)
  }
  return pointsStore.personScore(listId.value, target.value.id)
})
const totalTone = computed(() => (totalScore.value > 0 ? 'positive' : totalScore.value < 0 ? 'negative' : ''))
const headline = computed(() => tr('加分', 'Add points'))
const currentSnapshot = computed(() => readLessonSnapshot())
const currentLessonLabel = computed(() => {
  const lesson = currentSnapshot.value
  if (!lesson) return tr('其他（当前无课程）', 'Other (no lesson)')
  return lesson.index ? `${lesson.subject} · ${tr(`第${lesson.index}节`, `#${lesson.index}`)}` : lesson.subject
})
// 今日课表去重后作为可选项，方便把课间补录的分数挂回某一节。
const lessonOptions = computed(() => {
  const seen = new Set()
  const options = []
  for (const lesson of todayLessons.value) {
    const subject = String(lesson?.subject || '').trim()
    if (!subject) continue
    const index = Number(lesson?.index) || 0
    const key = `${subject}|${index}`
    if (seen.has(key)) continue
    seen.add(key)
    options.push({ key, label: index ? `${subject} · ${tr(`第${index}节`, `#${index}`)}` : subject })
  }
  return options
})

// 课节下拉：当前课 + 其他 + 今日课表，全部走 FluentSelect 的 options。
const lessonSelectOptions = computed(() => [
  { value: '__current__', label: currentLessonLabel.value },
  { value: '__other__', label: tr('其他', 'Other') },
  ...lessonOptions.value
])

function subjectLabel(subject) {
  return lang.value === 'en' && subject.enName ? subject.enName : subject.name
}

function loadStoredSubject() {
  try {
    return localStorage.getItem(SUBJECT_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function storeSubject(id) {
  try {
    localStorage.setItem(SUBJECT_STORAGE_KEY, id)
  } catch {}
}

function selectSubject(id) {
  subjectId.value = id
  storeSubject(id)
}

const deltaNumber = computed(() => clampDelta(delta.value))

function step(offset) {
  delta.value = clampDelta((Number(delta.value) || 0) + offset)
}

function onDeltaInput(value) {
  delta.value = value
}

async function place() {
  await nextTick()
  const element = panelRef.value
  if (!element) return
  // 用布局尺寸而不是 getBoundingClientRect，弹出动画的缩放/位移不会影响定位。
  const width = element.offsetWidth
  const height = element.offsetHeight
  const margin = 8
  const gap = 12
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const anchor = pointsQuickMenu.anchor || {
    left: pointsQuickMenu.x, right: pointsQuickMenu.x, top: pointsQuickMenu.y, bottom: pointsQuickMenu.y,
    width: 0, height: 0
  }
  const clampLeft = value => Math.min(Math.max(margin, value), Math.max(margin, viewportWidth - width - margin))
  const clampTop = value => Math.min(Math.max(margin, value), Math.max(margin, viewportHeight - height - margin))
  let side = 'right'
  let left = anchor.right + gap
  let top = anchor.top + anchor.height / 2 - height / 2

  // 优先贴着名字的左右两侧放；两侧都放不下时改到名字下方或上方，避免遮住名字。
  if (left + width + margin > viewportWidth) {
    left = anchor.left - gap - width
    side = 'left'
  }
  if (left < margin) {
    left = clampLeft(anchor.left + anchor.width / 2 - width / 2)
    if (anchor.bottom + gap + height + margin <= viewportHeight) {
      top = anchor.bottom + gap
      side = 'below'
    } else {
      top = anchor.top - gap - height
      side = 'above'
    }
  }
  placement.value = side
  position.value = { left: clampLeft(left), top: clampTop(top) }
}

function onPointerDown(event) {
  if (!panelRef.value) return
  if (panelRef.value.contains(event.target)) return
  // 点中另一个名字时交给委托监听重新定位，不在这里关闭。
  if (event.target?.closest?.('[data-points-person], [data-points-group]')) return
  closePointsQuickMenu()
}

function onKeyDown(event) {
  if (event.key === 'Escape') closePointsQuickMenu()
}

function attach() {
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', place)
}

function detach() {
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('resize', place)
}

// 菜单开着时再点另一个名字，也要重新定位并重播弹出动画。
watch(
  () => [pointsQuickMenu.x, pointsQuickMenu.y, pointsQuickMenu.target?.kind, pointsQuickMenu.target?.id, pointsQuickMenu.target?.name],
  () => {
    if (!open.value) return
    popKey.value += 1
    void place()
  }
)

watch(open, async isOpen => {
  if (isOpen) {
    popKey.value += 1
    delta.value = 1
    lessonKey.value = '__current__'
    void ccicStore.fetchTodayLessons().then(list => { todayLessons.value = list })
    const stored = loadStoredSubject()
    const available = subjects.value
    subjectId.value = available.some(subject => subject.id === stored)
      ? stored
      : available[0]?.id || ''
    attach()
    await place()
    panelRef.value?.focus()
    deltaRef.value?.focus?.()
  } else {
    detach()
  }
})

onMounted(() => {
  void pointsStore.initialize()
})

onBeforeUnmount(detach)

async function confirm() {
  if (!target.value) return
  const amount = clampDelta(delta.value)
  if (!amount) return
  await pointsStore.initialize()
  if (!subjectId.value) return
  const groupSetId = activeSet.value?.id || ''
  // __current__ 交给 addEntry 自动取当前课程；__other__ 归属「其他」；其余按选中的那节课。
  let lesson
  if (lessonKey.value === '__other__') {
    lesson = null
  } else if (lessonKey.value !== '__current__') {
    const [subject, index] = lessonKey.value.split('|')
    lesson = { subject, index: Number(index) || 0, at: Date.now(), edited: true }
  }
  const entry = pointsStore.addEntry({
    listId: listId.value,
    personId: target.value.kind === 'person' ? target.value.id : '',
    groupId: targetGroupId.value,
    groupSetId,
    subjectId: subjectId.value,
    delta: amount,
    source: sourceForRouteName(route.name),
    lesson
  })
  if (!entry) return
  const subject = pointsStore.subjects.find(item => item.id === subjectId.value)
  const subjectName = subject ? subjectLabel(subject) : ''
  const syncPart = target.value.kind === 'person' && groupName.value
    ? ` · ${groupName.value} ${tr('同步', 'synced')} ${signedScore(amount)}`
    : ''
  const title = target.value.kind === 'group'
    ? tr(`已为 ${targetName.value} 加 ${Math.abs(amount)} 分`, `${Math.abs(amount)} points for ${targetName.value}`)
    : amount > 0
      ? tr(`已为 ${targetName.value} 加 ${amount} 分`, `+${amount} points for ${targetName.value}`)
      : tr(`已为 ${targetName.value} 扣 ${Math.abs(amount)} 分`, `${amount} points for ${targetName.value}`)
  toast?.value?.add({
    title,
    message: `${subjectName}${syncPart}`,
    duration: 5000,
    action: { label: tr('撤销', 'Undo'), fn: () => pointsStore.revert(listId.value, entry.id) }
  })
  closePointsQuickMenu()
}
</script>

<style scoped>
.points-quick-menu {
  position: fixed;
  z-index: 1200;
  display: flex;
  width: 268px;
  max-width: calc(100vw - 16px);
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--bg-card-solid);
  box-shadow: var(--shadow-8);
  color: var(--text-primary);
  font-family: var(--font-ui);
  outline: none;
  transform-origin: left center;
}

.points-quick-menu.pqm-from-right {
  transform-origin: left center;
  animation: pqm-pop-right .28s cubic-bezier(.34, 1.56, .64, 1) both;
}

.points-quick-menu.pqm-from-left {
  transform-origin: right center;
  animation: pqm-pop-left .28s cubic-bezier(.34, 1.56, .64, 1) both;
}

.points-quick-menu.pqm-from-below {
  transform-origin: center top;
  animation: pqm-pop-below .28s cubic-bezier(.34, 1.56, .64, 1) both;
}

.points-quick-menu.pqm-from-above {
  transform-origin: center bottom;
  animation: pqm-pop-above .28s cubic-bezier(.34, 1.56, .64, 1) both;
}

@keyframes pqm-pop-right {
  from { opacity: 0; transform: translateX(-16px) scale(.82); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}

@keyframes pqm-pop-left {
  from { opacity: 0; transform: translateX(16px) scale(.82); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}

@keyframes pqm-pop-below {
  from { opacity: 0; transform: translateY(-14px) scale(.86); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes pqm-pop-above {
  from { opacity: 0; transform: translateY(14px) scale(.86); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.pqm-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.pqm-name {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 15px;
}

.pqm-total { flex-shrink: 0; font-size: 13px; font-weight: 700; color: var(--text-secondary); }
.pqm-total.positive { color: #0f7b0f; }
.pqm-total.negative { color: #c42b1c; }

.pqm-sync {
  margin: -4px 0 0;
  color: var(--text-muted);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.pqm-subjects {
  display: flex;
  gap: 6px;
  padding-bottom: 2px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.pqm-subject { flex-shrink: 0; }

.pqm-delta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pqm-step { flex: none; }

.pqm-value { flex: 1; min-width: 0; }
.pqm-value :deep(.fluent-input) { text-align: center; font-size: 16px; font-weight: 700; }

.pqm-quick { display: flex; gap: 6px; }
.pqm-lesson { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.pqm-lesson-label { font-size: 12px; color: var(--text-muted); flex: none; }
.pqm-lesson-select { flex: 1; min-width: 0; }

.pqm-quick-btn { flex: 1; min-width: 0; padding-inline: 6px; }

.pqm-confirm { width: 100%; justify-content: center; }

@media (max-width: 420px) {
  .points-quick-menu { width: min(268px, calc(100vw - 16px)); }
}

@media (prefers-reduced-motion: reduce) {
  .points-quick-menu.pqm-from-right,
  .points-quick-menu.pqm-from-left,
  .points-quick-menu.pqm-from-below,
  .points-quick-menu.pqm-from-above { animation: none; }
}

:global(.perf-no-anim) .points-quick-menu.pqm-from-right,
:global(.perf-no-anim) .points-quick-menu.pqm-from-left,
:global(.perf-no-anim) .points-quick-menu.pqm-from-below,
:global(.perf-no-anim) .points-quick-menu.pqm-from-above { animation: none; }
</style>
