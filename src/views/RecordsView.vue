<template>
  <div class="records-view">
    <h1 class="page-title">
      <FluentIcon icon="history-24-regular" :width="28" />
      {{ lang === 'en' ? 'Extraction Records' : '抽取记录' }}
    </h1>
    <PluginSlot class="records-plugin-toolbar" slot="slot:records.toolbar" />

    <FluentCard class="records-card">
      <div class="records-header">
        <span class="rh-time">{{ lang === 'en' ? 'Time' : '时间' }}</span>
        <span class="rh-name">{{ lang === 'en' ? 'Name' : '姓名' }}</span>
        <span class="rh-list">{{ lang === 'en' ? 'List' : '名单' }}</span>
        <span class="rh-lesson">{{ lang === 'en' ? 'Lesson' : '课程' }}</span>
        <span class="rh-source">{{ lang === 'en' ? 'Source' : '来源' }}</span>
      </div>
      <div class="records-list" ref="listRef" data-swarm-live-region>
        <div v-for="(rec, i) in records" :key="i" class="record-item">
          <span class="ri-time">{{ formatTime(rec.time) }}</span>
          <span class="ri-name" data-i18n-private-attrs="title" :translate="resolveName(rec) ? 'no' : null" :title="recordIdentity(rec)">{{ resolveName(rec) || (lang === 'en' ? 'Deleted person' : '已删除成员') }}</span>
          <span class="ri-list" :translate="resolveList(rec) ? 'no' : null">{{ resolveList(rec) || (lang === 'en' ? 'Deleted list' : '已删除名单') }}</span>
          <span class="ri-lesson" :translate="lessonLabel(rec) ? 'no' : null">{{ lessonLabel(rec) }}</span>
          <span class="ri-source" :translate="isPrivateSource(rec) ? 'no' : null">{{ sourceLabel(rec) }}</span>
        </div>
        <div v-if="records.length === 0" class="records-empty">
          {{ lang === 'en' ? 'No records yet' : '暂无抽取记录' }}
        </div>
      </div>
    </FluentCard>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useSettingsStore } from '../stores/settings.js'
import { useRecordsStore } from '../stores/records.js'
import { useNamesStore } from '../stores/names.js'
import { isCoreDrawSource, recordSourceLabel } from '../utils/recordSources.mjs'
import PluginSlot from '../components/plugins/PluginSlot.vue'

const settingsStore = useSettingsStore()
const recordsStore = useRecordsStore()
const namesStore = useNamesStore()

const lang = computed(() => settingsStore.settings.language)
const records = computed(() => recordsStore.records)
const listRef = ref(null)
const sourceLabel = record => recordSourceLabel(record.source, lang.value, record.pluginId)
// 抽取时所在的课程（由昔连 CCIC 提供）；旧记录没有这个字段时留空。
const lessonLabel = record => {
  const lesson = record?.lesson
  if (!lesson || !lesson.subject) return ''
  return lesson.index ? `${lesson.subject}（第${lesson.index}节）` : lesson.subject
}
const isPrivateSource = record => !!record.source && record.source !== 'card' && !isCoreDrawSource(record.source)

function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
function resolveList(rec) { return namesStore.allLists.find(list => list.id === rec.listId)?.name || rec.listName }
function resolveName(rec) {
  const list = namesStore.allLists.find(item => item.id === rec.listId)
  const person = list?.names?.find(item => item.id === rec.personId)
  const group = list?.groups?.find(item => item.id === rec.groupId)
  if (group) return group.enName ? `${group.name} (${group.enName})` : group.name
  if (person) return person.en ? `${person.cn} (${person.en})` : person.cn
  return rec.cn
}
function recordIdentity(rec) { return rec.groupId || rec.personId || '' }

onMounted(() => {
  recordsStore.initialize()
})
</script>

<style scoped>
.records-view {
  padding: 32px;
}
.records-plugin-toolbar { margin: 0 0 16px; max-width: 720px; }

.page-title {
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 24px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.records-card {
  --record-columns: min(160px, 26%) minmax(0, 1fr) min(120px, 20%) min(96px, 16%) min(96px, 16%);
  padding: 0;
  overflow: hidden;
}

.records-header,
.record-item {
  display: grid;
  grid-template-columns: var(--record-columns);
  column-gap: min(12px, 2%);
  padding: 10px clamp(8px, 3vw, 20px);
  overflow-wrap: anywhere;
}

.records-header {
  overflow-y: hidden;
  scrollbar-gutter: stable;
  background: var(--bg-hover);
  border-bottom: 1px solid var(--border-default);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.records-list {
  max-height: 60vh;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.record-item {
  border-bottom: 1px solid var(--border-default);
  font-size: 14px;
  transition: background var(--duration-fast) ease;
}

.record-item:hover {
  background: var(--bg-hover);
}

.ri-time {
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.ri-name {
  font-weight: 500;
  color: var(--text-primary);
}

.ri-list {
  color: var(--text-secondary);
}

.ri-source {
  color: var(--accent);
  font-size: 13px;
}

.records-empty {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-muted);
  font-size: 14px;
}
</style>
