import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { dataBridge } from '../utils/dataBridge.js'
import { reportError, setSensitiveValueProvider } from '../utils/errorReporting.js'

const DEFAULT_LIST_ID = 'default'

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

function generatePersonId() {
  return globalThis.crypto?.randomUUID?.() || `person-${generateId()}`
}

function generateGroupSetId() {
  return `gs-${generateId()}`
}

function cloneGroups(groups) {
  return JSON.parse(JSON.stringify(Array.isArray(groups) ? groups : []))
}

// assignments 是「人员 id → 小组 id」的快照，和活跃的 person.groupId 一一对应。
function assignmentsOf(list) {
  const assignments = {}
  for (const person of list.names || []) {
    if (person?.id && person.groupId) assignments[person.id] = person.groupId
  }
  return assignments
}

export const useNamesStore = defineStore('names', () => {
  const nameLists = ref({})
  const currentListId = ref(DEFAULT_LIST_ID)
  const defaultNamesData = ref({ names: [] })
  const isLoaded = ref(false)
  const revision = ref(0)
  let saveQueue = Promise.resolve()
  let initializing

  setSensitiveValueProvider(() => {
    const values = new Set()
    for (const list of Object.values(nameLists.value || {})) {
      for (const person of list?.names || []) {
        if (person?.cn) values.add(person.cn)
        if (person?.en) values.add(person.en)
      }
    }
    return [...values]
  })

  const currentList = computed(() => {
    return nameLists.value[currentListId.value] || nameLists.value[DEFAULT_LIST_ID] || getDefaultList()
  })

  const currentNames = computed(() => currentList.value.names || [])
  const currentWhiteList = computed(() => currentNames.value.filter(n => n.isWhiteList))
  const allLists = computed(() => Object.values(nameLists.value))

  function getDefaultList() {
    return {
      id: DEFAULT_LIST_ID,
      name: '默认名单',
      groups: [],
      groupSets: [],
      activeGroupSetId: '',
      names: []
    }
  }

  // 分组表只保存快照，点名/记录/统计读的仍然是 list.groups + person.groupId。
  function ensureGroupSets(list) {
    if (!Array.isArray(list.groupSets)) list.groupSets = []
    list.groupSets = list.groupSets.filter(set => set && typeof set === 'object' && set.id)
    if (!list.groupSets.length) {
      const id = generateGroupSetId()
      list.groupSets.push({
        id,
        name: '默认分组',
        createdAt: Date.now(),
        groups: cloneGroups(list.groups),
        assignments: assignmentsOf(list)
      })
      list.activeGroupSetId = id
      return true
    }
    for (const set of list.groupSets) {
      if (!Array.isArray(set.groups)) set.groups = []
      if (!set.assignments || typeof set.assignments !== 'object') set.assignments = {}
      if (!set.name) set.name = '分组表'
      if (!set.createdAt) set.createdAt = Date.now()
    }
    if (!list.groupSets.some(set => set.id === list.activeGroupSetId)) list.activeGroupSetId = list.groupSets[0].id
    return false
  }

  function activeGroupSetOf(list) {
    if (!list) return null
    ensureGroupSets(list)
    return list.groupSets.find(set => set.id === list.activeGroupSetId) || list.groupSets[0] || null
  }

  // 写活字段后立即回写当前表，避免切表时丢掉刚做的分组调整。
  function syncActiveGroupSet(list) {
    const set = activeGroupSetOf(list)
    if (!set) return
    set.groups = cloneGroups(list.groups)
    set.assignments = assignmentsOf(list)
  }

  function migrateList(list) {
    if (!list) return
    if (!Array.isArray(list.groups)) list.groups = []
    if (!Array.isArray(list.names)) list.names = []
    if (Array.isArray(list.whiteList)) {
      list.whiteList.forEach(w => {
        const p = list.names.find(x => x.cn === (w.cn || w))
        if (p) p.isWhiteList = true
      })
      delete list.whiteList
    }
    list.names.forEach(p => {
      if (!p.id) p.id = generatePersonId()
      if (p.groupId === undefined) p.groupId = ''
      if (p.isWhiteList === undefined) p.isWhiteList = false
      p.gender = p.gender === 'female' || p.gender === '女' ? 'female' : 'male'
    })
    ensureGroupSets(list)
  }

  async function initialize() {
    if (isLoaded.value) return
    if (!initializing) initializing = loadLists().finally(() => { initializing = null })
    return initializing
  }

  async function loadLists() {
    try {
      const savedLists = await dataBridge.load('lists')
      const savedCurrentId = await dataBridge.load('currentListId')
      const namesJson = await dataBridge.loadNames()

      defaultNamesData.value = namesJson || { names: [] }

      if (savedLists && typeof savedLists === 'object' && Object.keys(savedLists).length > 0) {
        nameLists.value = savedLists
      } else {
        nameLists.value = {
          [DEFAULT_LIST_ID]: {
            id: DEFAULT_LIST_ID,
            name: '默认名单',
            groups: [],
            names: defaultNamesData.value.names || []
          }
        }
      }

      if (savedCurrentId && nameLists.value[savedCurrentId]) {
        currentListId.value = savedCurrentId
      }
      Object.values(nameLists.value).forEach(migrateList)
      await save()
    } catch (e) {
      console.error('[names] initialize failed:', e)
      reportError(e, { tags: { source: 'store_init', store: 'names' } })
      nameLists.value = {
        [DEFAULT_LIST_ID]: {
          id: DEFAULT_LIST_ID,
          name: '默认名单',
          groups: [],
          names: []
        }
      }
    }
    isLoaded.value = true
  }

  function save() {
    revision.value += 1
    const listsSnapshot = JSON.parse(JSON.stringify(nameLists.value))
    const currentIdSnapshot = currentListId.value
    const task = saveQueue.catch(() => {}).then(async () => {
      await dataBridge.save('lists', listsSnapshot)
      await dataBridge.save('currentListId', currentIdSnapshot)
    })
    saveQueue = task
    return task
  }

  function switchList(id) {
    if (nameLists.value[id]) {
      currentListId.value = id
      save()
    }
  }

  function addPerson(cn, en, gender = 'male') {
    if (!cn || !cn.trim()) return null
    const person = { id: generatePersonId(), cn: cn.trim(), en: (en || '').trim(), gender: gender === 'female' ? 'female' : 'male', groupId: '', isWhiteList: false }
    currentList.value.names.push(person)
    save()
    return person
  }

  function deletePerson(index) {
    if (index >= 0 && index < currentList.value.names.length) {
      const [removed] = currentList.value.names.splice(index, 1)
      if (removed?.id) {
        const list = currentList.value
        ensureGroupSets(list)
        for (const set of list.groupSets) delete set.assignments[removed.id]
      }
      save()
    }
  }

  function editPerson(index, newCn, newEn, gender) {
    if (index >= 0 && index < currentList.value.names.length) {
      const old = currentList.value.names[index]
      currentList.value.names[index] = {
        cn: newCn.trim(),
        en: (newEn || '').trim(),
        id: old?.id || generatePersonId(),
        count: old?.count || 0,
        gender: gender === 'female' || (gender === undefined && old?.gender === 'female') ? 'female' : 'male',
        groupId: old?.groupId || '',
        isWhiteList: old?.isWhiteList || false
      }
      save()
    }
  }

  function createList(name) {
    if (!name || !name.trim()) return null
    const id = generateId()
    nameLists.value[id] = {
      id,
      name: name.trim(),
      groups: [],
      groupSets: [],
      activeGroupSetId: '',
      names: []
    }
    ensureGroupSets(nameLists.value[id])
    currentListId.value = id
    save()
    return id
  }

  function deleteList(id) {
    if (Object.keys(nameLists.value).length <= 1) return false
    delete nameLists.value[id]
    currentListId.value = Object.keys(nameLists.value)[0]
    save()
    return true
  }

  function restoreList(listData) {
    if (!listData || !listData.id) return
    migrateList(listData)
    nameLists.value[listData.id] = listData
    save()
  }

  async function importList(listData) {
    if (!listData || !listData.name || !Array.isArray(listData.names)) return null
    await initialize()
    const imported = JSON.parse(JSON.stringify(listData))
    imported.id = !imported.id || nameLists.value[imported.id] ? generateId() : imported.id
    migrateList(imported)
    nameLists.value[imported.id] = imported
    const previousId = currentListId.value
    currentListId.value = imported.id
    try {
      await save()
    } catch (error) {
      delete nameLists.value[imported.id]
      if (currentListId.value === imported.id) {
        currentListId.value = nameLists.value[previousId] ? previousId : Object.keys(nameLists.value)[0] || DEFAULT_LIST_ID
      }
      // The list write may have succeeded before the selection write failed.
      // Put both keys back without dropping unrelated lists changed meanwhile.
      await save()
      throw error
    }
    return imported
  }

  function resetCurrentList() {
    currentList.value.names = (defaultNamesData.value.names || []).map(p => ({
      ...p,
      id: p.id || generatePersonId(),
      isWhiteList: !!p.isWhiteList
    }))
    syncActiveGroupSet(currentList.value)
    save()
  }

  function listGroups(listId) {
    const l = nameLists.value[listId]
    if (!l) return []
    if (!Array.isArray(l.groups)) l.groups = []
    return l.groups
  }

  function groupMemberCount(listId, groupId) {
    const l = nameLists.value[listId]
    if (!l || !l.names) return 0
    return l.names.filter(p => p.groupId === groupId).length
  }

  function addGroup(listId, { id, name, enName }) {
    const l = nameLists.value[listId]
    if (!l) return { ok: false, error: 'invalidList' }
    if (!Array.isArray(l.groups)) l.groups = []
    if (!name || !name.trim()) return { ok: false, error: 'nameRequired' }
    if (!id || !id.trim()) return { ok: false, error: 'idRequired' }
    const gid = id.trim()
    if (l.groups.some(g => g.id === gid)) return { ok: false, error: 'idDuplicate' }
    l.groups.push({ id: gid, name: name.trim(), enName: (enName || '').trim() })
    syncActiveGroupSet(l)
    save()
    return { ok: true }
  }

  function updateGroup(listId, groupId, patch) {
    const l = nameLists.value[listId]
    if (!l || !l.groups) return false
    const g = l.groups.find(g => g.id === groupId)
    if (!g) return false
    if (patch.name !== undefined) g.name = patch.name.trim()
    if (patch.enName !== undefined) g.enName = (patch.enName || '').trim()
    if (patch.id !== undefined && patch.id.trim() && patch.id.trim() !== groupId) {
      const newId = patch.id.trim()
      if (l.groups.some(x => x.id === newId && x.id !== groupId)) return false
      if (l.names) l.names.forEach(p => { if (p.groupId === groupId) p.groupId = newId })
      g.id = newId
    }
    syncActiveGroupSet(l)
    save()
    return true
  }

  function deleteGroup(listId, groupId) {
    const l = nameLists.value[listId]
    if (!l || !l.groups) return false
    const idx = l.groups.findIndex(g => g.id === groupId)
    if (idx === -1) return false
    l.groups.splice(idx, 1)
    if (l.names) l.names.forEach(p => { if (p.groupId === groupId) p.groupId = '' })
    syncActiveGroupSet(l)
    save()
    return true
  }

  function assignGroup(listId, personIndex, groupId) {
    const l = nameLists.value[listId]
    if (!l || !l.names || !l.names[personIndex]) return false
    l.names[personIndex].groupId = groupId || ''
    syncActiveGroupSet(l)
    save()
    return true
  }

  function batchAssignGroup(listId, indices, groupId) {
    const l = nameLists.value[listId]
    if (!l || !l.names) return false
    indices.forEach(i => { if (l.names[i]) l.names[i].groupId = groupId || '' })
    syncActiveGroupSet(l)
    save()
    return true
  }

  function setGender(listId, personIndex, gender) {
    const list = nameLists.value[listId]
    if (!list?.names?.[personIndex]) return false
    list.names[personIndex].gender = gender === 'female' ? 'female' : 'male'
    save()
    return true
  }

  function batchSetGender(listId, indices, gender) {
    const list = nameLists.value[listId]
    if (!list?.names) return false
    const normalized = gender === 'female' ? 'female' : 'male'
    indices.forEach(index => { if (list.names[index]) list.names[index].gender = normalized })
    save()
    return true
  }

  function clearCurrentList() {
    currentList.value.names = []
    syncActiveGroupSet(currentList.value)
    save()
  }

  function isWhiteList(cn) {
    return currentNames.value.some(p => p.cn === cn && p.isWhiteList)
  }

  // ---- 分组表（同一份名单可以有多套分组，历史表随时切回） ----

  function groupSetsOf(listId) {
    const l = nameLists.value[listId]
    if (!l) return []
    ensureGroupSets(l)
    return l.groupSets
  }

  function activeGroupSet(listId) {
    return activeGroupSetOf(nameLists.value[listId])
  }

  function groupSetById(listId, groupSetId) {
    return groupSetsOf(listId).find(set => set.id === groupSetId) || null
  }

  function activateGroupSet(list, set) {
    list.activeGroupSetId = set.id
    list.groups = cloneGroups(set.groups)
    const assignments = set.assignments || {}
    for (const person of list.names || []) person.groupId = assignments[person.id] || ''
  }

  // 新建（含「重新分组」）：复制当前表的组名与成员，积分从 0 开始累积。
  function createGroupSet(listId, { name, copyCurrent = true } = {}) {
    const l = nameLists.value[listId]
    if (!l) return null
    ensureGroupSets(l)
    syncActiveGroupSet(l)
    const source = activeGroupSetOf(l)
    const set = {
      id: generateGroupSetId(),
      name: (name || '').trim() || `分组表 ${l.groupSets.length + 1}`,
      createdAt: Date.now(),
      groups: copyCurrent && source ? cloneGroups(source.groups) : [],
      assignments: copyCurrent && source ? { ...source.assignments } : {}
    }
    l.groupSets.push(set)
    activateGroupSet(l, set)
    save()
    return set
  }

  function switchGroupSet(listId, groupSetId) {
    const l = nameLists.value[listId]
    if (!l) return false
    ensureGroupSets(l)
    if (l.activeGroupSetId === groupSetId) return true
    const target = l.groupSets.find(set => set.id === groupSetId)
    if (!target) return false
    syncActiveGroupSet(l)
    activateGroupSet(l, target)
    save()
    return true
  }

  function renameGroupSet(listId, groupSetId, name) {
    const set = groupSetById(listId, groupSetId)
    if (!set || !String(name || '').trim()) return false
    set.name = String(name).trim()
    save()
    return true
  }

  function deleteGroupSet(listId, groupSetId) {
    const l = nameLists.value[listId]
    if (!l) return false
    ensureGroupSets(l)
    if (l.groupSets.length <= 1) return false
    const index = l.groupSets.findIndex(set => set.id === groupSetId)
    if (index === -1) return false
    const wasActive = l.activeGroupSetId === groupSetId
    if (!wasActive) syncActiveGroupSet(l)
    l.groupSets.splice(index, 1)
    if (wasActive) activateGroupSet(l, l.groupSets[0])
    save()
    return true
  }

  return {
    nameLists,
    currentListId,
    currentList,
    currentNames,
    currentWhiteList,
    allLists,
    isLoaded,
    revision,
    initialize,
    save,
    switchList,
    addPerson,
    deletePerson,
    editPerson,
    createList,
    deleteList,
    restoreList,
    importList,
    resetCurrentList,
    clearCurrentList,
    isWhiteList,
    listGroups,
    groupMemberCount,
    addGroup,
    updateGroup,
    deleteGroup,
    assignGroup,
    batchAssignGroup,
    setGender,
    batchSetGender,
    groupSetsOf,
    activeGroupSet,
    groupSetById,
    createGroupSet,
    switchGroupSet,
    renameGroupSet,
    deleteGroupSet
  }
})
