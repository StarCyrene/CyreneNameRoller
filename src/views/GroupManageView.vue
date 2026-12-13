<template>
  <div class="group-manage-view">
    <!-- 顶部区域 -->
    <div class="gm-header">
      <div class="gm-header-left">
        <FluentButton variant="subtle" size="sm" icon-only @click="goBack">
          <FluentIcon icon="fluent:arrow-left-24-regular" :width="18" />
        </FluentButton>
        <FluentIcon icon="fluent:group-24-regular" :width="22" />
        <h1 class="page-title">{{ t('groupManage', lang) }}</h1>
      </div>
    </div>

    <!-- 工具条：选择人员名单 + 新建小组 -->
    <FluentCard class="gm-toolbar">
      <div class="field">
        <label class="field-label">{{ t('selectList', lang) }}</label>
        <I18nDataSelect v-model="selectedListId" :options="listOptions" />
      </div>
      <FluentButton variant="primary" size="sm" @click="openCreate">
        <FluentIcon icon="fluent:add-16-regular" :width="14" /> {{ t('createGroup', lang) }}
      </FluentButton>
    </FluentCard>

    <!-- 分组表：同一份名单可以有多套分组，小组积分按表隔离 -->
    <FluentCard class="gm-groupset">
      <div class="gs-row">
        <div class="field gs-field">
          <label class="field-label">{{ tr('分组表', 'Group sheet') }}</label>
          <I18nDataSelect :model-value="activeGroupSetId" :options="groupSetOptions" @update:model-value="switchGroupSet" />
        </div>
        <div class="gs-actions">
          <FluentButton variant="primary" size="sm" @click="regroup">
            <FluentIcon icon="fluent:arrow-shuffle-24-regular" :width="14" /> {{ t('regroup', lang) }}
          </FluentButton>
          <FluentButton variant="secondary" size="sm" @click="createGroupSet">{{ tr('新建分组表', 'New sheet') }}</FluentButton>
          <FluentButton variant="subtle" size="sm" :disabled="!activeGroupSet" @click="renameGroupSet">{{ tr('重命名', 'Rename') }}</FluentButton>
          <FluentButton variant="subtle" size="sm" :disabled="groupSets.length <= 1" @click="removeGroupSet">{{ tr('删除本表', 'Delete sheet') }}</FluentButton>
        </div>
      </div>
      <p class="gs-hint">{{ tr('重新分组 = 新建一张分组表并复制当前组名与成员，新表小组积分从 0 开始；旧表保留可随时切回。个人积分不受分组变化影响。', 'Regrouping creates a new sheet that copies the current teams and starts team points from zero. Old sheets stay available; personal points never change.') }}</p>
    </FluentCard>

    <!-- 小组列表 -->
    <FluentCard class="gm-groups">
      <div v-if="groups.length === 0" key="empty" class="gm-empty">
        <FluentIcon icon="fluent:group-24-regular" :width="36" />
        <p class="gm-empty-title">{{ t('noGroups', lang) }}</p>
        <p class="gm-hint">{{ t('groupListHint', lang) }}</p>
      </div>
      <div v-else key="grid" class="group-grid">
        <div v-for="g in groups" :key="g.id" class="group-card">
          <div class="group-card-main">
            <div class="group-name">{{ g.name }}</div>
            <div v-if="g.enName" class="group-en">{{ g.enName }}</div>
            <div class="group-meta">
              <span class="group-id">ID: {{ g.id }}</span>
              <span class="group-members">{{ t('groupMembers', lang) }}: {{ memberCount(g.id) }}</span>
            </div>
          </div>
          <div class="group-actions">
            <FluentButton variant="subtle" size="sm" icon-only @click="openEdit(g)">
              <FluentIcon icon="fluent:edit-16-regular" :width="14" />
            </FluentButton>
            <FluentButton variant="subtle" size="sm" icon-only @click="removeGroup(g)">
              <FluentIcon icon="fluent:delete-16-regular" :width="14" />
            </FluentButton>
          </div>
        </div>
      </div>
    </FluentCard>

    <!-- 新建 / 编辑小组 -->
    <FluentModal
      v-model="showModal"
      :title="editingGroupId ? t('editGroup', lang) : t('createGroup', lang)"
    >
      <div class="gm-form">
        <div class="field">
          <label class="field-label">{{ t('groupName', lang) }} <span class="req">*</span></label>
          <FluentInput v-model="formName" :placeholder="t('groupName', lang)" />
        </div>
        <div class="field">
          <label class="field-label">{{ t('groupEnName', lang) }}</label>
          <FluentInput v-model="formEnName" :placeholder="t('groupEnName', lang)" />
        </div>
        <div class="field">
          <label class="field-label">{{ t('groupId', lang) }} <span class="req">*</span></label>
          <FluentInput v-model="formId" :placeholder="t('groupId', lang)" />
        </div>
        <div v-if="formError" class="form-error">{{ formError }}</div>
      </div>
      <template #footer>
        <FluentButton variant="subtle" @click="showModal = false">{{ t('cancel', lang) }}</FluentButton>
        <FluentButton variant="primary" @click="saveGroup">{{ t('save', lang) }}</FluentButton>
      </template>
    </FluentModal>
  </div>
</template>

<script setup>
import I18nDataSelect from '../components/I18nDataSelect.vue'
import { ref, computed, inject, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useNamesStore } from '../stores/names.js'
import { usePointsStore } from '../stores/points.js'
import { useSettingsStore } from '../stores/settings.js'
import { t } from '../utils/i18n.js'

const router = useRouter()
const namesStore = useNamesStore()
const pointsStore = usePointsStore()
const settingsStore = useSettingsStore()
const showBanner = inject('banner')
const lang = computed(() => settingsStore.settings.language)
const tr = (zh, en) => (lang.value === 'en' ? en : zh)

const listOptions = computed(() =>
  namesStore.allLists.map(l => ({ value: l.id, label: l.name }))
)
const selectedListId = ref(namesStore.currentListId)
watch(
  () => namesStore.currentListId,
  id => {
    if (id && namesStore.nameLists[id]) selectedListId.value = id
  },
  { immediate: true }
)
onMounted(async () => {
  await namesStore.initialize()
  await pointsStore.initialize()
  if (namesStore.nameLists[namesStore.currentListId]) {
    selectedListId.value = namesStore.currentListId
  }
  syncListState()
})
// 名单是异步加载的：用 watch 把分组数据同步到本地 ref，
// 避免组件在数据到达前渲染一次空列表后就停在旧状态。
const groups = ref([])
const groupSets = ref([])
const activeGroupSet = ref(null)

function syncListState() {
  const listId = selectedListId.value
  const list = namesStore.nameLists[listId] || null
  if (list) namesStore.groupSetsOf(listId)
  groups.value = list?.groups ? [...list.groups] : []
  groupSets.value = list?.groupSets ? [...list.groupSets] : []
  activeGroupSet.value = namesStore.activeGroupSet(listId)
}

watch(
  [selectedListId, () => namesStore.revision, () => namesStore.currentListId],
  syncListState,
  { immediate: true, flush: 'post' }
)

const activeGroupSetId = computed(() => activeGroupSet.value?.id || '')
const groupSetOptions = computed(() => groupSets.value.map(set => ({
  value: set.id,
  label: set.id === activeGroupSetId.value ? `${set.name}${tr('（当前）', ' (current)')}` : set.name
})))

function switchGroupSet(id) {
  namesStore.switchGroupSet(selectedListId.value, id)
  syncListState()
}

function createGroupSet() {
  const set = namesStore.createGroupSet(selectedListId.value, {})
  syncListState()
  if (set) showBanner({ message: tr('已新建分组表', 'Group sheet created'), privateDetail: set.name, icon: 'add-16-regular', type: 'success', duration: 5000 })
}

function regroup() {
  const ok = window.confirm(tr('重新分组会新建一张分组表（复制当前组名与成员），小组积分从 0 开始；个人积分不受影响。继续吗？', 'Regrouping creates a new sheet with the current teams and resets team points to zero. Personal points stay. Continue?'))
  if (!ok) return
  const set = namesStore.createGroupSet(selectedListId.value, {})
  syncListState()
  if (!set) return
  showBanner({
    message: tr('已重新分组', 'Teams regrouped'),
    privateDetail: set.name,
    icon: 'arrow-shuffle-24-regular',
    type: 'success',
    duration: 8000
  })
}

function renameGroupSet() {
  const set = activeGroupSet.value
  if (!set) return
  const name = window.prompt(tr('分组表名称', 'Group sheet name'), set.name)
  if (!name || !name.trim()) return
  namesStore.renameGroupSet(selectedListId.value, set.id, name)
  syncListState()
}

function removeGroupSet() {
  const set = activeGroupSet.value
  if (!set || groupSets.value.length <= 1) return
  const ok = window.confirm(tr(`删除分组表「${set.name}」会同时删除这张表的小组积分（个人积分不动）。确定吗？`, `Deleting "${set.name}" also deletes its team points. Personal points stay. Continue?`))
  if (!ok) return
  pointsStore.dropGroupSet(selectedListId.value, set.id)
  namesStore.deleteGroupSet(selectedListId.value, set.id)
  syncListState()
}

function memberCount(groupId) {
  return namesStore.groupMemberCount(selectedListId.value, groupId)
}

function goBack() {
  router.push('/roller')
}

const showModal = ref(false)
const editingGroupId = ref(null)
const formName = ref('')
const formEnName = ref('')
const formId = ref('')
const formError = ref('')

function openCreate() {
  editingGroupId.value = null
  formName.value = ''
  formEnName.value = ''
  formId.value = ''
  formError.value = ''
  showModal.value = true
}

function openEdit(g) {
  editingGroupId.value = g.id
  formName.value = g.name
  formEnName.value = g.enName || ''
  formId.value = g.id
  formError.value = ''
  showModal.value = true
}

function saveGroup() {
  const name = formName.value.trim()
  const enName = formEnName.value
  const id = formId.value.trim()
  if (!name) { formError.value = t('groupNameRequired', lang.value); return }
  if (!id) { formError.value = t('groupIdRequired', lang.value); return }
  const existing = namesStore.listGroups(selectedListId.value)
  if (existing.some(g => g.id === id && g.id !== editingGroupId.value)) {
    formError.value = t('groupIdDuplicate', lang.value)
    return
  }
  if (editingGroupId.value) {
    namesStore.updateGroup(selectedListId.value, editingGroupId.value, { name, enName, id })
  } else {
    namesStore.addGroup(selectedListId.value, { id, name, enName })
  }
  syncListState()
  showModal.value = false
}

function removeGroup(g) {
  if (window.confirm(t('deleteGroupConfirm', lang.value))) {
    pointsStore.dropGroup(selectedListId.value, activeGroupSetId.value, g.id)
    namesStore.deleteGroup(selectedListId.value, g.id)
    syncListState()
  }
}
</script>

<style scoped>
.group-manage-view {
  padding: 32px;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow: hidden;
}

.gm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.gm-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-primary);
}

.page-title {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
  margin: 0;
}

.gm-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field-label {
  font-size: 12px;
  color: var(--text-muted);
}

.gm-toolbar .field {
  flex: 1;
  max-width: 360px;
}

.gm-groupset {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gs-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.gs-field {
  flex: 1;
  max-width: 360px;
}

.gs-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.gs-hint {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.gm-groups {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.gm-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 20px;
  color: var(--text-muted);
  text-align: center;
}

.gm-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-secondary);
  margin: 0;
}

.gm-hint {
  font-size: 12px;
  margin: 0;
  max-width: 320px;
}

.group-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  padding: 4px;
}

.group-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px;
  background: var(--bg-card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  transition: border-color var(--duration-fast) ease, background var(--duration-fast) ease;
}

.group-card:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.group-card-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.group-name {
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-en {
  font-size: 12px;
  color: var(--text-muted);
}

.group-meta {
  display: flex;
  gap: 10px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-muted);
}

.group-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.gm-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.req {
  color: #c42b1c;
}

.form-error {
  color: #c42b1c;
  font-size: 13px;
}
</style>
