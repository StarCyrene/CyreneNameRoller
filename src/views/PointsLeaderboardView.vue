<template>
  <div class="points-view">
    <header class="points-header">
      <div class="points-header-title">
        <FluentIcon icon="fluent:trophy-24-regular" :width="22" />
        <h1 class="page-title">{{ t('pointsLeaderboard', lang) }}</h1>
      </div>
      <div class="header-list">
        <span class="field-label">{{ t('currentList', lang) }}</span>
        <I18nDataSelect :model-value="namesStore.currentListId" :options="listOptions" @update:model-value="namesStore.switchList" />
      </div>
    </header>

    <div class="points-toolbar">
      <FluentTabs v-model="scope" :options="scopeOptions" />
      <FluentTabs v-model="subjectMode" :options="subjectModeOptions" />
      <I18nDataSelect v-if="subjectMode === 'subject'" v-model="subjectId" :options="subjectOptions" class="toolbar-select" />
      <template v-if="scope === 'groups'">
        <I18nDataSelect v-model="viewGroupSetId" :options="groupSetOptions" class="toolbar-select" />
        <FluentButton variant="primary" size="sm" @click="regroup">
          <FluentIcon icon="fluent:people-team-24-regular" :width="14" /> {{ t('regroup', lang) }}
        </FluentButton>
      </template>
    </div>

    <p v-if="scope === 'groups' && viewingHistory" class="readonly-hint">
      {{ tr('正在查看历史分组表，排名只读；切回「当前」分组表才能继续加分。', 'Viewing a past group sheet — read only. Switch back to the active sheet to add points.') }}
    </p>

    <div class="points-body">
      <FluentCard class="podium-card">
        <div class="card-head">
          <h2>{{ tr('领奖台', 'Podium') }}</h2>
          <span class="card-meta">{{ subjectLabel }}</span>
        </div>
        <PointsPodium :ranked="ranked" :lang="lang" :english-mode="englishMode" :unit="unit" />
      </FluentCard>

      <FluentCard class="rank-card">
        <div class="card-head">
          <h2>{{ tr('排行榜', 'Ranking') }}</h2>
          <span class="card-meta">{{ ranked.length }} {{ scope === 'groups' ? tr('组', 'teams') : tr('人', 'people') }}</span>
        </div>
        <ol v-if="ranked.length" class="rank-list">
          <li v-for="entry in ranked" :key="entry.id" class="rank-row" :class="{ top: entry.rank <= 3 }">
            <span class="rank-index" :class="`rank-${entry.rank}`">{{ entry.rank }}</span>
            <span class="rank-name" translate="no">{{ displayName(entry) }}</span>
            <span class="rank-score">{{ signedScore(entry.score) }}{{ unit }}</span>
          </li>
        </ol>
        <p v-else class="rank-empty">{{ emptyHint }}</p>
      </FluentCard>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import I18nDataSelect from '../components/I18nDataSelect.vue'
import PointsPodium from '../components/points/PointsPodium.vue'
import { useNamesStore } from '../stores/names.js'
import { usePointsStore } from '../stores/points.js'
import { useSettingsStore } from '../stores/settings.js'
import { t } from '../utils/i18n.js'
import { buildGroupRanking, buildPersonRanking, signedScore } from '../utils/pointsMath.js'

const router = useRouter()
const namesStore = useNamesStore()
const pointsStore = usePointsStore()
const settingsStore = useSettingsStore()

const lang = computed(() => settingsStore.settings.language)
const englishMode = computed(() => settingsStore.settings.englishMode)
const tr = (zh, en) => (lang.value === 'en' ? en : zh)
const unit = computed(() => tr(' 分', ' pts'))

const scope = ref('people')
const subjectMode = ref('all')
const subjectId = ref('')
const viewGroupSetId = ref('')

const listOptions = computed(() => namesStore.allLists.map(list => ({ value: list.id, label: list.name })))
const scopeOptions = computed(() => [
  { value: 'people', label: t('pointsPeople', lang.value), icon: 'person-16-regular' },
  { value: 'groups', label: t('pointsGroups', lang.value), icon: 'people-team-16-regular' }
])
const subjectModeOptions = computed(() => [
  { value: 'all', label: tr('全部', 'All') },
  { value: 'subject', label: tr('按学科', 'By subject') }
])
const subjectOptions = computed(() => pointsStore.subjects.map(subject => ({
  value: subject.id,
  label: lang.value === 'en' && subject.enName ? subject.enName : subject.name
})))
const groupSets = computed(() => namesStore.currentList.groupSets || [])
const activeSetId = computed(() => namesStore.currentList.activeGroupSetId || '')
const groupSetOptions = computed(() => groupSets.value.map(set => ({
  value: set.id,
  label: set.id === activeSetId.value ? `${set.name}${tr('（当前）', ' (current)')}` : set.name
})))
const viewingHistory = computed(() => Boolean(viewGroupSetId.value) && viewGroupSetId.value !== activeSetId.value)

const subjectFilter = computed(() => (subjectMode.value === 'subject' ? subjectId.value : ''))
const subjectLabel = computed(() => {
  if (!subjectFilter.value) return tr('全部科目', 'All subjects')
  const subject = pointsStore.subjects.find(item => item.id === subjectFilter.value)
  if (!subject) return tr('全部科目', 'All subjects')
  return lang.value === 'en' && subject.enName ? subject.enName : subject.name
})

const ranked = computed(() => {
  if (scope.value === 'groups') {
    const set = groupSets.value.find(item => item.id === viewGroupSetId.value) || groupSets.value.find(item => item.id === activeSetId.value)
    const scores = pointsStore.groupSetScores(namesStore.currentListId, set?.id)
    return buildGroupRanking(set?.groups || [], scores, subjectFilter.value)
  }
  const bucket = pointsStore.bucketOf(namesStore.currentListId)
  return buildPersonRanking(namesStore.currentList.names || [], bucket?.persons || {}, subjectFilter.value)
})

const emptyHint = computed(() => {
  if (scope.value === 'groups') {
    return groupSets.value.length && !ranked.value.length
      ? tr('这张分组表还没有小组。', 'This group sheet has no teams yet.')
      : tr('先去小组管理里建一张分组表吧。', 'Create a group sheet in group management first.')
  }
  return tr('这份名单还没有人。', 'This list has no names yet.')
})

function displayName(entry) {
  return (englishMode.value && entry.enName) || entry.name
}

function regroup() {
  router.push('/group-manage')
}

function syncViewSet() {
  if (!viewGroupSetId.value || !groupSets.value.some(set => set.id === viewGroupSetId.value)) {
    viewGroupSetId.value = activeSetId.value
  }
}

watch([() => namesStore.currentListId, () => activeSetId.value], syncViewSet)
watch(() => pointsStore.subjects.length, () => {
  if (!pointsStore.subjects.some(subject => subject.id === subjectId.value)) {
    subjectId.value = pointsStore.subjects[0]?.id || ''
  }
})

onMounted(async () => {
  await Promise.all([namesStore.initialize(), pointsStore.initialize()])
  namesStore.groupSetsOf(namesStore.currentListId)
  syncViewSet()
  if (!subjectId.value) subjectId.value = pointsStore.subjects[0]?.id || ''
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

.points-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.points-header-title { display: flex; align-items: center; gap: 10px; color: var(--text-primary); }
.page-title { margin: 0; font-family: var(--font-display); font-size: 20px; font-weight: 700; }
.header-list { display: flex; align-items: center; gap: 8px; }
.field-label { color: var(--text-muted); font-size: 12px; }

.points-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.toolbar-select { min-width: 150px; }
.points-toolbar :deep(.fluent-tabs) { flex-shrink: 0; }
.points-toolbar :deep(.fluent-tab) { white-space: nowrap; }

.readonly-hint {
  margin: -4px 0 0;
  padding: 7px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-hover);
  color: var(--text-secondary);
  font-size: 12px;
}

.points-body {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
}

.podium-card, .rank-card {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  container-type: size;
}

.card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.card-head h2 { margin: 0; color: var(--text-primary); font-size: 15px; }
.card-meta { color: var(--text-muted); font-size: 12px; }

.rank-card { padding-bottom: 6px; }
.rank-list {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0 4px 0 0;
  overflow-y: auto;
  list-style: none;
}

.rank-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: var(--radius-md);
}

.rank-row:nth-child(odd) { background: color-mix(in srgb, var(--bg-hover) 55%, transparent); }
.rank-row.top { background: var(--bg-hover); }

.rank-index {
  display: grid;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 700;
}

.rank-1 { background: var(--accent); color: #fff; }
.rank-2 { background: color-mix(in srgb, var(--text-secondary) 30%, var(--bg-card)); }
.rank-3 { background: color-mix(in srgb, #b87333 45%, var(--bg-card)); color: #fff; }

.rank-name { flex: 1; min-width: 0; overflow: hidden; color: var(--text-primary); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
.rank-score { flex-shrink: 0; color: var(--text-secondary); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.rank-empty { margin: 0; padding: 24px 8px; color: var(--text-muted); font-size: 13px; text-align: center; }

@media (max-width: 900px) {
  .points-view { padding: 20px 16px; overflow: auto; }
  .points-body { grid-template-columns: minmax(0, 1fr); }
  .podium-card { min-height: 260px; }
  .rank-card { min-height: 320px; }
}
</style>
