<template>
  <div class="points-view">
    <header class="points-header">
      <div class="points-header-title">
        <FluentIcon icon="fluent:edit-24-regular" :width="22" />
        <h1 class="page-title">{{ t('pointsManage', lang) }}</h1>
      </div>
      <div class="header-list">
        <span class="field-label">{{ t('currentList', lang) }}</span>
        <I18nDataSelect :model-value="namesStore.currentListId" :options="listOptions" @update:model-value="namesStore.switchList" />
      </div>
    </header>

    <div class="manage-grid">
      <FluentCard class="people-card">
        <div class="card-head">
          <h2>{{ tr('人员积分', 'Student points') }}</h2>
          <div class="head-controls">
            <I18nDataSelect v-model="subjectId" :options="subjectOptions" class="subject-select" />
            <FluentButton variant="secondary" size="sm" :disabled="!selected.size" @click="openBatch">
              <FluentIcon icon="fluent:add-16-regular" :width="14" />
              {{ tr('批量加分', 'Batch add') }}<template v-if="selected.size"> · {{ selected.size }}</template>
            </FluentButton>
          </div>
        </div>

        <div v-if="!people.length" class="empty-state">{{ tr('这份名单还没有人。', 'This list has no names yet.') }}</div>
        <div v-else class="people-table">
          <div class="people-row people-head" aria-hidden="true">
            <span class="cell-check"><FluentCheckBox :model-value="allSelected" :indeterminate="someSelected" :aria-label="tr('全选', 'Select all')" @update:model-value="checked => toggleAll(Boolean(checked))" /></span>
            <span>{{ tr('姓名', 'Name') }}</span>
            <span>{{ tr('小组', 'Team') }}</span>
            <span class="align-end">{{ tr('学科分', 'Subject') }}</span>
            <span class="align-end">{{ tr('总分', 'Total') }}</span>
            <span class="align-end">{{ tr('调整', 'Adjust') }}</span>
          </div>
          <div v-for="person in people" :key="person.id" class="people-row">
            <span class="cell-check"><FluentCheckBox :model-value="selected.has(person.id)" :aria-label="person.cn" @update:model-value="checked => toggle(person.id, Boolean(checked))" /></span>
            <span class="cell-name" translate="no">{{ displayName(person) }}</span>
            <span class="cell-team">{{ groupName(person.groupId) }}</span>
            <span class="align-end cell-subject">{{ subjectScore(person.id) }}</span>
            <span class="align-end cell-total">{{ personTotal(person.id) }}</span>
            <span class="cell-adjust">
              <FluentButton variant="subtle" size="sm" icon-only :aria-label="tr('减一分', 'Minus one')" @click="adjust(person, -1)">
                <FluentIcon icon="fluent:subtract-16-regular" :width="14" />
              </FluentButton>
              <FluentInput
                class="score-input"
                :model-value="subjectScore(person.id)"
                type="number"
                step="1"
                :aria-label="tr('设置分数', 'Set score')"
                @change="setScore(person, $event)"
              />
              <FluentButton variant="subtle" size="sm" icon-only :aria-label="tr('加一分', 'Plus one')" @click="adjust(person, 1)">
                <FluentIcon icon="fluent:add-16-regular" :width="14" />
              </FluentButton>
            </span>
          </div>
        </div>
      </FluentCard>

      <div class="side-column">
        <FluentCard class="subjects-card">
          <div class="card-head">
            <h2>{{ tr('科目管理', 'Subjects') }}</h2>
            <FluentButton variant="subtle" size="sm" @click="restoreSubjects">{{ tr('恢复预设', 'Restore presets') }}</FluentButton>
          </div>
          <div class="subject-list">
            <div v-for="(subject, index) in pointsStore.subjects" :key="subject.id" class="subject-row">
              <template v-if="editingSubjectId === subject.id">
                <FluentInput v-model="editingName" class="subject-edit" @enter="saveSubject" />
                <div class="subject-actions">
                  <FluentButton variant="primary" size="sm" icon-only @click="saveSubject"><FluentIcon icon="fluent:checkmark-16-regular" :width="14" /></FluentButton>
                  <FluentButton variant="subtle" size="sm" icon-only @click="editingSubjectId = ''"><FluentIcon icon="fluent:dismiss-16-regular" :width="14" /></FluentButton>
                </div>
              </template>
              <template v-else>
                <span class="subject-name">{{ subjectLabel(subject) }}</span>
                <div class="subject-actions">
                  <FluentButton variant="subtle" size="sm" icon-only :disabled="index === 0" :aria-label="tr('上移', 'Move up')" @click="pointsStore.moveSubject(subject.id, -1)">
                    <FluentIcon icon="fluent:chevron-up-16-regular" :width="14" />
                  </FluentButton>
                  <FluentButton variant="subtle" size="sm" icon-only :disabled="index === pointsStore.subjects.length - 1" :aria-label="tr('下移', 'Move down')" @click="pointsStore.moveSubject(subject.id, 1)">
                    <FluentIcon icon="fluent:chevron-down-16-regular" :width="14" />
                  </FluentButton>
                  <FluentButton variant="subtle" size="sm" icon-only @click="startEditSubject(subject)"><FluentIcon icon="fluent:edit-16-regular" :width="14" /></FluentButton>
                  <FluentButton variant="subtle" size="sm" icon-only :disabled="pointsStore.subjects.length <= 1" @click="removeSubject(subject)"><FluentIcon icon="fluent:delete-16-regular" :width="14" /></FluentButton>
                </div>
              </template>
            </div>
          </div>
          <div class="subject-add">
            <FluentInput v-model="newSubjectName" :placeholder="tr('新科目名称', 'New subject')" @enter="addSubject" />
            <FluentButton variant="primary" size="sm" :disabled="!newSubjectName.trim()" @click="addSubject">
              <FluentIcon icon="fluent:add-16-regular" :width="14" /> {{ tr('添加', 'Add') }}
            </FluentButton>
          </div>
        </FluentCard>

        <FluentCard class="groups-card">
          <div class="card-head">
            <h2>{{ tr('小组积分', 'Team points') }}</h2>
            <span class="card-meta">{{ activeSet?.name || tr('无分组表', 'No sheet') }}</span>
          </div>
          <div v-if="!activeGroups.length" class="empty-state">{{ tr('这张分组表还没有小组。', 'This group sheet has no teams yet.') }}</div>
          <div v-else class="group-rows">
            <label v-for="group in activeGroups" :key="group.id" class="group-row">
              <FluentCheckBox :model-value="groupSelected.has(group.id)" @update:model-value="checked => toggleGroup(group.id, Boolean(checked))" />
              <span class="group-row-name" translate="no">{{ group.name }}</span>
              <span class="group-row-score">{{ pointsStore.groupScore(listId, activeGroupSetId, group.id, subjectId) }}</span>
            </label>
          </div>
          <div class="group-add">
            <FluentInput v-model.number="groupDelta" type="number" :min="POINTS_DELTA_MIN" :max="POINTS_DELTA_MAX" step="1" :aria-label="tr('小组加分数量', 'Team points')" />
            <FluentButton variant="secondary" size="sm" :disabled="!groupSelected.size || !groupDelta" @click="applyGroupDelta">
              {{ tr('批量加分', 'Add points') }}
            </FluentButton>
          </div>
        </FluentCard>

        <FluentCard class="reset-card">
          <div class="card-head"><h2>{{ tr('重置', 'Reset') }}</h2></div>
          <p class="reset-hint">{{ tr('重置后可撤销 10 秒。个人积分与小组积分分开清除。', 'You can undo within 10 seconds. Personal and team points reset separately.') }}</p>
          <div class="reset-actions">
            <FluentButton variant="secondary" size="sm" @click="askReset('list')">{{ tr('重置本名单', 'Reset this list') }}</FluentButton>
            <FluentButton variant="secondary" size="sm" :disabled="!activeSet" @click="askReset('groupSet')">{{ tr('重置本分组表', 'Reset this group sheet') }}</FluentButton>
            <FluentButton variant="danger" size="sm" @click="askReset('all')">{{ tr('重置全部积分', 'Reset everything') }}</FluentButton>
          </div>
          <p v-if="activeSet" class="reset-meta">{{ tr('当前分组表：', 'Active sheet: ') }}<span translate="no">{{ activeSet.name }}</span></p>
        </FluentCard>
      </div>
    </div>

    <FluentModal v-model="batchOpen" :title="tr('批量加分', 'Batch add points')">
      <div class="batch-form">
        <p class="batch-summary">{{ tr('已选 ', 'Selected ') }}{{ selected.size }}{{ tr(' 人', ' people') }}</p>
        <label class="batch-field">
          <span class="field-label">{{ tr('科目', 'Subject') }}</span>
          <I18nDataSelect v-model="batchSubjectId" :options="subjectOptions" />
        </label>
        <label class="batch-field">
          <span class="field-label">{{ tr('加分数量', 'Points') }}</span>
          <FluentInput v-model.number="batchDelta" type="number" :min="POINTS_DELTA_MIN" :max="POINTS_DELTA_MAX" step="1" />
        </label>
      </div>
      <template #footer>
        <FluentButton variant="subtle" @click="batchOpen = false">{{ t('cancel', lang) }}</FluentButton>
        <FluentButton variant="primary" :disabled="!batchDelta" @click="applyBatch">{{ tr('确认', 'Confirm') }}</FluentButton>
      </template>
    </FluentModal>

    <FluentModal v-model="resetOpen" :title="resetTitle">
      <p class="reset-confirm">{{ resetMessage }}</p>
      <template #footer>
        <FluentButton variant="subtle" @click="resetOpen = false">{{ t('cancel', lang) }}</FluentButton>
        <FluentButton variant="danger" @click="confirmReset">{{ tr('确认重置', 'Reset') }}</FluentButton>
      </template>
    </FluentModal>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import I18nDataSelect from '../components/I18nDataSelect.vue'
import { useNamesStore } from '../stores/names.js'
import { usePointsStore } from '../stores/points.js'
import { useSettingsStore } from '../stores/settings.js'
import { t } from '../utils/i18n.js'
import { POINTS_DELTA_MAX, POINTS_DELTA_MIN, clampDelta } from '../utils/pointsMath.js'

const namesStore = useNamesStore()
const pointsStore = usePointsStore()
const settingsStore = useSettingsStore()
const showBanner = inject('banner')

const lang = computed(() => settingsStore.settings.language)
const tr = (zh, en) => (lang.value === 'en' ? en : zh)

const subjectId = ref('')
const selected = ref(new Set())
const batchOpen = ref(false)
const groupSelected = ref(new Set())
const groupDelta = ref(1)
const batchSubjectId = ref('')
const batchDelta = ref(1)
const resetOpen = ref(false)
const resetTarget = ref('list')
const editingSubjectId = ref('')
const editingName = ref('')
const newSubjectName = ref('')

const listOptions = computed(() => namesStore.allLists.map(list => ({ value: list.id, label: list.name })))
const subjectOptions = computed(() => pointsStore.subjects.map(subject => ({
  value: subject.id,
  label: subjectLabel(subject)
})))
const listId = computed(() => namesStore.currentListId)
const people = computed(() => namesStore.currentList.names || [])
const activeGroupSetId = computed(() => namesStore.currentList.activeGroupSetId || '')
const activeSet = computed(() => (namesStore.currentList.groupSets || []).find(set => set.id === activeGroupSetId.value) || null)
const activeGroups = computed(() => namesStore.currentList.groups || [])
const groupMap = computed(() => new Map((namesStore.currentList.groups || []).map(group => [group.id, group])))
const allSelected = computed(() => people.value.length > 0 && people.value.every(person => selected.value.has(person.id)))
const someSelected = computed(() => selected.value.size > 0 && !allSelected.value)

const resetTitle = computed(() => {
  if (resetTarget.value === 'all') return tr('重置全部积分', 'Reset all points')
  if (resetTarget.value === 'groupSet') return tr('重置本分组表', 'Reset this group sheet')
  return tr('重置本名单', 'Reset this list')
})
const resetMessage = computed(() => {
  if (resetTarget.value === 'all') return tr('所有名单的积分与积分历史都会清空，科目设置保留。确定继续吗？', 'Points and history for every list will be cleared. Subjects are kept. Continue?')
  if (resetTarget.value === 'groupSet') return tr('当前分组表的小组积分会清零，个人积分不受影响。确定继续吗？', 'Team points in the active group sheet will be cleared. Personal points stay. Continue?')
  return tr('这份名单的个人与小组积分、积分历史都会清空。确定继续吗？', 'This list\'s personal points, team points and history will be cleared. Continue?')
})

function subjectLabel(subject) {
  return lang.value === 'en' && subject.enName ? subject.enName : subject.name
}

function displayName(person) {
  return (settingsStore.settings.englishMode && person.en) || person.cn
}

function groupName(groupId) {
  return groupMap.value.get(groupId)?.name || ''
}

function subjectScore(personId) {
  return pointsStore.personScore(listId.value, personId, subjectId.value)
}

function personTotal(personId) {
  return pointsStore.personScore(listId.value, personId)
}

function syncTarget(person) {
  return {
    listId: listId.value,
    personId: person.id,
    groupId: person.groupId || '',
    groupSetId: person.groupId ? activeSet.value?.id || '' : ''
  }
}

function adjust(person, delta) {
  pointsStore.addEntry({
    ...syncTarget(person),
    subjectId: subjectId.value,
    delta,
    source: 'manual'
  })
}

function setScore(person, event) {
  const value = Math.round(Number(event.target.value))
  if (!Number.isFinite(value)) {
    event.target.value = subjectScore(person.id)
    return
  }
  const entry = pointsStore.setPersonScore({
    ...syncTarget(person),
    subjectId: subjectId.value,
    value,
    source: 'manual'
  })
  if (!entry) event.target.value = subjectScore(person.id)
}

function toggle(personId, checked) {
  const next = new Set(selected.value)
  if (checked) next.add(personId)
  else next.delete(personId)
  selected.value = next
}

function toggleAll(checked) {
  selected.value = checked ? new Set(people.value.map(person => person.id)) : new Set()
}

function openBatch() {
  batchSubjectId.value = subjectId.value || pointsStore.subjects[0]?.id || ''
  batchDelta.value = 1
  batchOpen.value = true
}

function applyBatch() {
  const amount = clampDelta(batchDelta.value)
  if (!amount) return
  let count = 0
  for (const person of people.value) {
    if (!selected.value.has(person.id)) continue
    pointsStore.addEntry({
      ...syncTarget(person),
      subjectId: batchSubjectId.value,
      delta: amount,
      source: 'manual'
    })
    count += 1
  }
  batchOpen.value = false
  if (count) {
    showBanner({
      message: tr(`已为 ${count} 人加分`, `${count} students updated`),
      privateDetail: `${subjectLabel(pointsStore.subjects.find(item => item.id === batchSubjectId.value) || { name: batchSubjectId.value })} ${amount > 0 ? '+' : ''}${amount}`,
      icon: 'checkmark-circle-16-regular',
      type: 'success',
      duration: 5000
    })
  }
}

function toggleGroup(groupId, checked) {
  const next = new Set(groupSelected.value)
  if (checked) next.add(groupId)
  else next.delete(groupId)
  groupSelected.value = next
}

function applyGroupDelta() {
  const amount = clampDelta(groupDelta.value)
  const set = activeSet.value
  if (!amount || !set || !groupSelected.value.size) return
  let count = 0
  for (const group of activeGroups.value) {
    if (!groupSelected.value.has(group.id)) continue
    pointsStore.addEntry({
      listId: listId.value,
      groupId: group.id,
      groupSetId: set.id,
      subjectId: subjectId.value,
      delta: amount,
      source: 'manual'
    })
    count += 1
  }
  groupSelected.value = new Set()
  if (count) {
    showBanner({
      message: tr(`已为 ${count} 个小组加分`, `${count} teams updated`),
      privateDetail: `${amount > 0 ? '+' : ''}${amount}`,
      icon: 'checkmark-circle-16-regular',
      type: 'success',
      duration: 5000
    })
  }
}

function startEditSubject(subject) {
  editingSubjectId.value = subject.id
  editingName.value = subject.name
}

function saveSubject() {
  if (!editingSubjectId.value) return
  pointsStore.updateSubject(editingSubjectId.value, { name: editingName.value })
  editingSubjectId.value = ''
}

function addSubject() {
  const name = newSubjectName.value.trim()
  if (!name) return
  pointsStore.addSubject({ name })
  newSubjectName.value = ''
}

function removeSubject(subject) {
  if (pointsStore.subjects.length <= 1) return
  const ok = window.confirm(tr(`删除科目「${subject.name}」会同时删除该科目的所有分数，确定吗？`, `Deleting "${subject.name}" also removes every score recorded for it. Continue?`))
  if (!ok) return
  pointsStore.removeSubject(subject.id)
  if (subjectId.value === subject.id) subjectId.value = pointsStore.subjects[0]?.id || ''
}

function restoreSubjects() {
  pointsStore.resetSubjects()
}

function askReset(target) {
  resetTarget.value = target
  resetOpen.value = true
}

function confirmReset() {
  const snapshot = pointsStore.snapshot()
  const target = resetTarget.value
  if (target === 'all') pointsStore.resetAll()
  else if (target === 'groupSet') pointsStore.resetGroupSet(listId.value, activeSet.value?.id)
  else pointsStore.resetList(listId.value)
  resetOpen.value = false
  selected.value = new Set()
  showBanner({
    message: resetTitle.value,
    icon: 'delete-16-regular',
    type: 'warning',
    duration: 10000,
    undoAction: () => pointsStore.restore(snapshot)
  })
}

watch(() => pointsStore.subjects.length, () => {
  if (!pointsStore.subjects.some(subject => subject.id === subjectId.value)) {
    subjectId.value = pointsStore.subjects[0]?.id || ''
  }
})
watch(() => namesStore.currentListId, () => { selected.value = new Set() })

onMounted(async () => {
  await Promise.all([namesStore.initialize(), pointsStore.initialize()])
  subjectId.value = pointsStore.subjects[0]?.id || ''
})
</script>

<style scoped>
.points-view {
  display: flex;
  height: 100%;
  flex-direction: column;
  gap: 14px;
  padding: 28px 32px;
  overflow: hidden;
}

.points-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.points-header-title { display: flex; align-items: center; gap: 10px; color: var(--text-primary); }
.page-title { margin: 0; font-family: var(--font-display); font-size: 20px; font-weight: 700; }
.header-list { display: flex; align-items: center; gap: 8px; }
.field-label { color: var(--text-muted); font-size: 12px; }

.manage-grid {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: minmax(0, 1.55fr) minmax(280px, .85fr);
  gap: 16px;
}

.people-card { display: flex; min-height: 0; flex-direction: column; gap: 10px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.card-head h2 { margin: 0; color: var(--text-primary); font-size: 15px; }
.head-controls { display: flex; align-items: center; gap: 8px; }
.subject-select { min-width: 130px; }

.people-table { display: flex; flex: 1; min-height: 0; flex-direction: column; overflow-y: auto; }
.people-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1.15fr) minmax(0, .95fr) 56px 56px 124px;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  font-size: 13px;
}
.people-row:nth-child(even) { background: color-mix(in srgb, var(--bg-hover) 45%, transparent); }
.people-head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-card-solid);
  color: var(--text-muted);
  font-size: 11px;
}
.cell-check { display: flex; justify-content: center; }
.cell-name { min-width: 0; overflow: hidden; color: var(--text-primary); text-overflow: ellipsis; white-space: nowrap; }
.cell-team { min-width: 0; overflow: hidden; color: var(--text-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.cell-subject { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.cell-total { color: var(--text-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
.cell-adjust { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.score-input { width: 56px; }
.align-end { text-align: end; }
.empty-state { padding: 28px 8px; color: var(--text-muted); font-size: 13px; text-align: center; }

.side-column { display: flex; min-height: 0; flex-direction: column; gap: 16px; overflow-y: auto; }
.subjects-card { display: flex; flex-direction: column; gap: 10px; }
.subject-list { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow-y: auto; }
.subject-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 6px; border-radius: var(--radius-sm); }
.subject-row:nth-child(odd) { background: color-mix(in srgb, var(--bg-hover) 45%, transparent); }
.subject-name { min-width: 0; overflow: hidden; color: var(--text-primary); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.subject-edit { min-width: 0; flex: 1; }
.subject-actions { display: flex; flex-shrink: 0; gap: 2px; }
.subject-add { display: flex; gap: 8px; }
.subject-add :deep(.fluent-input), .subject-add > :first-child { flex: 1; min-width: 0; }

.groups-card { display: flex; flex-direction: column; gap: 10px; }
.group-rows { display: flex; flex-direction: column; gap: 2px; max-height: 180px; overflow-y: auto; }
.group-row { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: var(--radius-sm); font-size: 13px; }
.group-row:nth-child(odd) { background: color-mix(in srgb, var(--bg-hover) 45%, transparent); }
.group-row-name { flex: 1; min-width: 0; overflow: hidden; color: var(--text-primary); text-overflow: ellipsis; white-space: nowrap; }
.group-row-score { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.group-add { display: flex; gap: 8px; }
.group-add > :first-child { flex: 1; min-width: 0; }

.reset-card { display: flex; flex-direction: column; gap: 10px; }
.reset-hint, .reset-meta { margin: 0; color: var(--text-muted); font-size: 12px; }
.reset-actions { display: flex; flex-wrap: wrap; gap: 8px; }

.batch-form { display: flex; flex-direction: column; gap: 12px; }
.batch-summary { margin: 0; color: var(--text-primary); font-size: 14px; }
.batch-field { display: flex; flex-direction: column; gap: 4px; }
.reset-confirm { margin: 0; color: var(--text-secondary); font-size: 13px; line-height: 1.6; }

@media (max-width: 980px) {
  .points-view { padding: 20px 16px; overflow: auto; }
  .manage-grid { grid-template-columns: minmax(0, 1fr); }
  .people-card { min-height: 420px; }
  .side-column { overflow: visible; }
}

@media (max-width: 620px) {
  .people-row { grid-template-columns: 26px minmax(0, 1fr) 52px 52px 116px; }
  .people-row .cell-team { display: none; }
}
</style>
