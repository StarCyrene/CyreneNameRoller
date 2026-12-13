<template>
  <div class="points-view">
    <header class="points-header">
      <div class="points-header-title">
        <FluentIcon icon="fluent:history-24-regular" :width="22" />
        <h1 class="page-title">{{ t('pointsHistory', lang) }}</h1>
      </div>
      <div class="header-actions">
        <FluentButton variant="secondary" size="sm" :disabled="!filtered.length" @click="exportCsv">
          <FluentIcon icon="fluent:arrow-download-16-regular" :width="14" /> {{ tr('导出 CSV', 'Export CSV') }}
        </FluentButton>
      </div>
    </header>

    <div class="points-toolbar">
      <div class="filter-field">
        <span class="field-label">{{ t('currentList', lang) }}</span>
        <I18nDataSelect :model-value="namesStore.currentListId" :options="listOptions" @update:model-value="namesStore.switchList" />
      </div>
      <div class="filter-field">
        <span class="field-label">{{ tr('学科', 'Subject') }}</span>
        <I18nDataSelect v-model="subjectFilter" :options="subjectOptions" />
      </div>
      <div class="filter-field">
        <span class="field-label">{{ tr('模式', 'Mode') }}</span>
        <I18nDataSelect v-model="sourceFilter" :options="sourceOptions" />
      </div>
      <FluentInput v-model="search" class="search-input" :placeholder="tr('搜索姓名或小组', 'Search name or team')" />
    </div>

    <FluentCard class="history-card">
      <div v-if="!filtered.length" class="history-empty">
        <FluentIcon icon="fluent:history-24-regular" :width="32" />
        <p>{{ tr('还没有积分变动记录。', 'No point changes yet.') }}</p>
      </div>
      <div v-else class="history-table">
        <div class="history-row history-head" aria-hidden="true">
          <span>{{ tr('时间', 'Time') }}</span>
          <span>{{ tr('谁', 'Who') }}</span>
          <span>{{ tr('模式', 'Mode') }}</span>
          <span>{{ tr('学科', 'Subject') }}</span>
          <span>{{ tr('课程', 'Lesson') }}</span>
          <span class="align-end">{{ tr('分值', 'Points') }}</span>
          <span />
        </div>
        <div v-for="entry in filtered" :key="entry.id" class="history-row" :class="{ reverted: entry.reverted }">
          <span class="cell-time">{{ formatTime(entry.time) }}</span>
          <span class="cell-who" translate="no">{{ whoLabel(entry) }}</span>
          <span class="cell-mode">{{ sourceLabel(entry.source, lang) }}</span>
          <span class="cell-subject">{{ subjectName(entry.subjectId) }}</span>
          <span class="cell-lesson" :translate="entry.lesson?.subject ? 'no' : null">{{ lessonLabel(entry) }}</span>
          <span class="cell-delta align-end" :class="deltaTone(entry.delta)">{{ signedScore(entry.delta) }}</span>
          <span class="cell-action">
            <FluentButton v-if="!entry.reverted" variant="subtle" size="sm" @click="revert(entry)">
              {{ tr('撤销', 'Undo') }}
            </FluentButton>
            <span v-else class="reverted-tag">{{ tr('已撤销', 'Undone') }}</span>
          </span>
        </div>
      </div>
    </FluentCard>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import I18nDataSelect from '../components/I18nDataSelect.vue'
import { useNamesStore } from '../stores/names.js'
import { usePointsStore } from '../stores/points.js'
import { useSettingsStore } from '../stores/settings.js'
import { t } from '../utils/i18n.js'
import { saveTextFile } from '../utils/desktopFiles.js'
import { POINTS_SOURCES, deltaTone, signedScore, sourceLabel } from '../utils/pointsMath.js'

const namesStore = useNamesStore()
const pointsStore = usePointsStore()
const settingsStore = useSettingsStore()
const showBanner = inject('banner')

const lang = computed(() => settingsStore.settings.language)
const tr = (zh, en) => (lang.value === 'en' ? en : zh)

const subjectFilter = ref('')
const sourceFilter = ref('')
const search = ref('')

const listOptions = computed(() => namesStore.allLists.map(list => ({ value: list.id, label: list.name })))
const subjectOptions = computed(() => [
  { value: '', label: tr('全部学科', 'All subjects') },
  ...pointsStore.subjects.map(subject => ({
    value: subject.id,
    label: lang.value === 'en' && subject.enName ? subject.enName : subject.name
  }))
])
const sourceOptions = computed(() => [
  { value: '', label: tr('全部模式', 'All modes') },
  ...POINTS_SOURCES.map(source => ({ value: source, label: sourceLabel(source, lang.value) }))
])

const listId = computed(() => namesStore.currentListId)
const personMap = computed(() => new Map((namesStore.currentList.names || []).map(person => [person.id, person])))
const subjectMap = computed(() => new Map(pointsStore.subjects.map(subject => [subject.id, subject])))
const groupSetMap = computed(() => new Map((namesStore.currentList.groupSets || []).map(set => [set.id, set])))

const filtered = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return pointsStore.historyEntries(listId.value).filter(entry => {
    if (subjectFilter.value && entry.subjectId !== subjectFilter.value) return false
    if (sourceFilter.value && entry.source !== sourceFilter.value) return false
    if (!keyword) return true
    return whoLabel(entry).toLowerCase().includes(keyword)
  })
})

function personName(personId) {
  const person = personMap.value.get(personId)
  return person ? (person.cn || person.en || personId) : personId
}

function groupLabel(entry) {
  const set = groupSetMap.value.get(entry.groupSetId)
  const group = set?.groups?.find(item => item.id === entry.groupId)
  const groupName = group?.name || entry.groupId
  const setName = set?.name || ''
  return setName ? `${groupName}（${setName}）` : groupName
}

function whoLabel(entry) {
  if (entry.personId) {
    const name = personName(entry.personId)
    // 个人分同步进了小组时，补一句说明，避免老师以为漏记了小组。
    return entry.groupId ? `${name} · ${groupLabel(entry)}` : name
  }
  return entry.groupId ? groupLabel(entry) : tr('未知对象', 'Unknown')
}

function subjectName(id) {
  const subject = subjectMap.value.get(id)
  return subject ? (lang.value === 'en' && subject.enName ? subject.enName : subject.name) : (id || tr('全部', 'All'))
}

// 加分时所在的课程；没有课程或正在课间时归到「其他」。
function lessonLabel(entry) {
  const lesson = entry?.lesson
  if (!lesson || !lesson.subject) return tr('其他', 'Other')
  const suffix = lesson.index ? tr(`第${lesson.index}节`, `#${lesson.index}`) : ''
  return suffix ? `${lesson.subject} · ${suffix}` : lesson.subject
}

function formatTime(time) {
  try {
    return new Date(time).toLocaleString(lang.value === 'en' ? 'en-US' : 'zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    })
  } catch {
    return ''
  }
}

function revert(entry) {
  const ok = pointsStore.revert(listId.value, entry.id)
  if (!ok) return
  showBanner({
    message: tr('积分已撤销', 'Points undone'),
    privateDetail: `${whoLabel(entry)} ${signedScore(entry.delta)}`,
    icon: 'arrow-undo-16-regular',
    type: 'success',
    duration: 5000
  })
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function exportCsv() {
  const rows = [[
    tr('时间', 'Time'), tr('谁', 'Who'), tr('模式', 'Mode'), tr('学科', 'Subject'), tr('分值', 'Points'), tr('状态', 'Status')
  ]]
  for (const entry of filtered.value) {
    rows.push([
      new Date(entry.time).toISOString(),
      whoLabel(entry),
      sourceLabel(entry.source, lang.value),
      subjectName(entry.subjectId),
      entry.delta,
      entry.reverted ? tr('已撤销', 'Undone') : tr('有效', 'Active')
    ])
  }
  const content = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`
  const result = await saveTextFile(content, `积分历史-${new Date().toISOString().slice(0, 10)}.csv`, 'csv')
  if (result?.success) {
    showBanner({ message: tr('已导出积分历史', 'Point history exported'), icon: 'checkmark-circle-16-regular', type: 'success', duration: 5000 })
  } else if (!result?.cancelled) {
    showBanner({ message: tr('导出失败', 'Export failed'), privateDetail: result?.error, icon: 'warning-16-regular', type: 'warning', duration: 8000 })
  }
}

watch(() => pointsStore.subjects.length, () => {
  if (subjectFilter.value && !pointsStore.subjects.some(subject => subject.id === subjectFilter.value)) subjectFilter.value = ''
})

onMounted(async () => {
  await Promise.all([namesStore.initialize(), pointsStore.initialize()])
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

.points-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.points-header-title { display: flex; align-items: center; gap: 10px; color: var(--text-primary); }
.page-title { margin: 0; font-family: var(--font-display); font-size: 20px; font-weight: 700; }

.points-toolbar { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
.filter-field { display: flex; min-width: 140px; flex-direction: column; gap: 4px; }
.field-label { color: var(--text-muted); font-size: 12px; }
.search-input { min-width: 180px; max-width: 260px; }

.history-card { display: flex; flex: 1; min-height: 0; flex-direction: column; padding: 4px; overflow: hidden; }
.history-empty {
  display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--text-muted); font-size: 13px;
}

.history-table { display: flex; flex: 1; min-height: 0; flex-direction: column; }
.history-row {
  display: grid;
  grid-template-columns: 104px minmax(0, 1.7fr) 100px 84px 96px 64px 64px;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 13px;
}

.history-row:nth-child(even) { background: color-mix(in srgb, var(--bg-hover) 45%, transparent); }
.history-head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-card-solid);
  color: var(--text-muted);
  font-size: 11px;
}
.history-row.reverted { opacity: .55; }
.history-row.reverted .cell-who { text-decoration: line-through; }
.cell-time { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.cell-who {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  word-break: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.cell-mode, .cell-subject { color: var(--text-secondary); }
.cell-delta { font-weight: 700; font-variant-numeric: tabular-nums; }
.cell-delta.positive { color: #0f7b0f; }
.cell-delta.negative { color: #c42b1c; }
.align-end { text-align: end; }
.cell-action { display: flex; justify-content: flex-end; }
.reverted-tag { color: var(--text-muted); font-size: 11px; }

/* 表格本身可滚动，表头保持可见 */
.history-table { overflow-y: auto; }
.history-row { flex-shrink: 0; }

@media (max-width: 860px) {
  .points-view { padding: 20px 16px; }
  .history-row { grid-template-columns: 88px minmax(0, 1fr) 68px 62px 78px 48px 48px; font-size: 12px; gap: 6px; }
}
</style>
