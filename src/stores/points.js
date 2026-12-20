import { defineStore } from 'pinia'
import { readLessonSnapshot } from './ccic.js'
import { computed, ref } from 'vue'
import { dataBridge } from '../utils/dataBridge.js'
import { reportError } from '../utils/errorReporting.js'
import {
  POINTS_VERSION,
  PRESET_SUBJECTS,
  clampDelta,
  importedSubject,
  mergeSubjects,
  normalizeSubjects,
  subjectValue,
  truncateHistory,
  withDelta,
  withoutSubject
} from '../utils/pointsMath.js'

function generateId() {
  return globalThis.crypto?.randomUUID?.() || `points-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

function emptyBucket() {
  return { persons: {}, groups: {}, history: [] }
}

function sanitizeScores(scores) {
  const next = {}
  if (!scores || typeof scores !== 'object') return next
  for (const [subjectId, value] of Object.entries(scores)) {
    const number = Number(value)
    if (!subjectId || !Number.isFinite(number) || number === 0) continue
    next[subjectId] = number
  }
  return next
}

function sanitizePersons(persons) {
  const next = {}
  if (!persons || typeof persons !== 'object') return next
  for (const [personId, scores] of Object.entries(persons)) {
    if (!personId) continue
    const clean = sanitizeScores(scores)
    if (Object.keys(clean).length) next[personId] = clean
  }
  return next
}

function sanitizeGroups(groups) {
  const next = {}
  if (!groups || typeof groups !== 'object') return next
  for (const [groupSetId, setScores] of Object.entries(groups)) {
    if (!groupSetId || !setScores || typeof setScores !== 'object') continue
    const cleanSet = sanitizePersons(setScores)
    if (Object.keys(cleanSet).length) next[groupSetId] = cleanSet
  }
  return next
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return []
  return history
    .filter(entry => entry && typeof entry === 'object' && entry.id && Number.isFinite(Number(entry.delta)))
    .map(entry => ({
      id: String(entry.id),
      time: Number(entry.time) || Date.now(),
      subjectId: String(entry.subjectId ?? ''),
      delta: Number(entry.delta),
      source: String(entry.source || 'manual'),
      ...(entry.personId ? { personId: String(entry.personId) } : {}),
      ...(entry.groupId ? { groupId: String(entry.groupId), groupSetId: String(entry.groupSetId || '') } : {}),
      ...(entry.lesson && entry.lesson.subject
        ? {
            lesson: {
              subject: String(entry.lesson.subject),
              index: Number(entry.lesson.index) || 0,
              at: Number(entry.lesson.at) || Number(entry.time) || 0,
              ...(entry.lesson.edited ? { edited: true } : {})
            }
          }
        : {}),
      ...(entry.reverted ? { reverted: true, revertedAt: Number(entry.revertedAt) || 0 } : {})
    }))
}

function normalizeDismissed(input) {
  if (!Array.isArray(input)) return []
  return [...new Set(input.map(id => String(id || '').trim()).filter(Boolean))]
}

function normalizeData(raw) {
  const next = { version: POINTS_VERSION, subjects: [], dismissedSubjects: [], lists: {} }
  const subjects = normalizeSubjects(raw?.subjects)
  next.subjects = subjects.length ? subjects : PRESET_SUBJECTS.map(subject => ({ ...subject }))
  next.dismissedSubjects = normalizeDismissed(raw?.dismissedSubjects)
  const lists = raw?.lists && typeof raw.lists === 'object' ? raw.lists : {}
  for (const [listId, bucket] of Object.entries(lists)) {
    if (!listId || !bucket || typeof bucket !== 'object') continue
    next.lists[listId] = {
      persons: sanitizePersons(bucket.persons),
      groups: sanitizeGroups(bucket.groups),
      history: truncateHistory(sanitizeHistory(bucket.history))
    }
  }
  return next
}

function defaultData() {
  return { version: POINTS_VERSION, subjects: PRESET_SUBJECTS.map(subject => ({ ...subject })), dismissedSubjects: [], lists: {} }
}

export const usePointsStore = defineStore('points', () => {
  const data = ref(defaultData())
  const isLoaded = ref(false)
  const revision = ref(0)
  const providedSubjects = ref([])
  const providers = []
  let saveQueue = Promise.resolve()
  let initializing

  const subjects = computed(() => mergeSubjects(data.value.subjects, providedSubjects.value))
  const subjectById = computed(() => new Map(subjects.value.map(subject => [subject.id, subject])))

  async function initialize() {
    if (isLoaded.value) return
    if (!initializing) initializing = loadPoints().finally(() => { initializing = null })
    return initializing
  }

  async function loadPoints() {
    let saved = null
    try {
      saved = await dataBridge.load('points')
    } catch (error) {
      console.error('[points] load failed:', error)
      reportError(error, { tags: { source: 'store_init', store: 'points' } })
    }
    data.value = normalizeData(saved)
    isLoaded.value = true
    // 首次启动、或旧数据缺字段时补一次写入，保证后续读取拿到完整结构。
    if (!saved || JSON.stringify(saved) !== JSON.stringify(data.value)) {
      try { await save() } catch (error) {
        console.error('[points] initial save failed:', error)
        reportError(error, { tags: { source: 'store_init_save', store: 'points' } })
      }
    }
  }

  function save() {
    revision.value += 1
    const snapshot = JSON.parse(JSON.stringify(data.value))
    const task = saveQueue.catch(() => {}).then(() => dataBridge.save('points', snapshot))
    saveQueue = task
    return task
  }

  function bucketOf(listId) {
    return data.value.lists[String(listId || '')] || null
  }

  function ensureBucket(listId) {
    const id = String(listId || '')
    if (!id) return null
    if (!data.value.lists[id]) data.value.lists[id] = emptyBucket()
    const bucket = data.value.lists[id]
    if (!bucket.persons) bucket.persons = {}
    if (!bucket.groups) bucket.groups = {}
    if (!Array.isArray(bucket.history)) bucket.history = []
    return bucket
  }

  function personScores(listId, personId) {
    return bucketOf(listId)?.persons?.[String(personId || '')] || {}
  }

  function personScore(listId, personId, subjectId = '') {
    return subjectValue(personScores(listId, personId), subjectId)
  }

  function groupScores(listId, groupSetId, groupId) {
    return bucketOf(listId)?.groups?.[String(groupSetId || '')]?.[String(groupId || '')] || {}
  }

  function groupScore(listId, groupSetId, groupId, subjectId = '') {
    return subjectValue(groupScores(listId, groupSetId, groupId), subjectId)
  }

  function groupSetScores(listId, groupSetId) {
    return bucketOf(listId)?.groups?.[String(groupSetId || '')] || {}
  }

  function historyEntries(listId) {
    return [...(bucketOf(listId)?.history || [])].sort((left, right) => right.time - left.time)
  }

  // 一次加分可能同时落个人与小组：只写一条历史，撤销时一起回退。
  // lesson 传 null 表示明确归到「其他」，不传则自动取当前课程。
  function addEntry({ listId, personId = '', groupId = '', groupSetId = '', subjectId = '', delta, source = 'manual', time = Date.now(), lesson }) {
    const amount = clampDelta(delta)
    if (!amount) return null
    const bucket = ensureBucket(listId)
    if (!bucket) return null
    const key = String(subjectId ?? '')
    const entry = { id: generateId(), time, subjectId: key, delta: amount, source }
    if (personId) {
      entry.personId = String(personId)
      bucket.persons[personId] = withDelta(bucket.persons[personId], key, amount)
    }
    if (groupId) {
      entry.groupId = String(groupId)
      entry.groupSetId = String(groupSetId || '')
      const setScores = bucket.groups[entry.groupSetId] || (bucket.groups[entry.groupSetId] = {})
      setScores[groupId] = withDelta(setScores[groupId], key, amount)
    }
    const label = lesson === null ? null : (lesson ?? readLessonSnapshot())
    if (label && label.subject) {
      entry.lesson = {
        subject: String(label.subject),
        index: Number(label.index) || 0,
        at: Number(label.at) || time,
        ...(label.edited ? { edited: true } : {})
      }
    }
    bucket.history.push(entry)
    bucket.history = truncateHistory(bucket.history)
    save()
    return entry
  }

  // 手动管理里直接填一个固定分值：换算成差值后走同一条加分链路。
  function setPersonScore({ listId, personId, subjectId = '', value, source = 'manual', groupId = '', groupSetId = '' }) {
    const target = Math.round(Number(value))
    if (!Number.isFinite(target)) return null
    const delta = target - personScore(listId, personId, subjectId)
    if (!delta) return null
    return addEntry({ listId, personId, subjectId, delta, source, groupId, groupSetId })
  }

  // 加分之后补正课程归属（抽人记录不提供这个入口）。
  function updateEntryLesson(listId, entryId, lesson) {
    const bucket = bucketOf(listId)
    if (!bucket) return false
    const entry = bucket.history.find(item => item.id === entryId)
    if (!entry) return false
    if (lesson && lesson.subject) {
      entry.lesson = {
        subject: String(lesson.subject),
        index: Number(lesson.index) || 0,
        at: Date.now(),
        edited: true
      }
    } else {
      delete entry.lesson
    }
    save()
    return true
  }

  function revert(listId, entryId) {
    const bucket = bucketOf(listId)
    if (!bucket) return false
    const entry = bucket.history.find(item => item.id === entryId)
    if (!entry || entry.reverted) return false
    const key = String(entry.subjectId ?? '')
    if (entry.personId && bucket.persons[entry.personId]) {
      bucket.persons[entry.personId] = withDelta(bucket.persons[entry.personId], key, -entry.delta)
    }
    const setScores = entry.groupSetId ? bucket.groups[entry.groupSetId] : null
    if (entry.groupId && setScores?.[entry.groupId]) {
      setScores[entry.groupId] = withDelta(setScores[entry.groupId], key, -entry.delta)
    }
    entry.reverted = true
    entry.revertedAt = Date.now()
    save()
    return true
  }

  function resetList(listId) {
    const id = String(listId || '')
    if (!data.value.lists[id]) return false
    delete data.value.lists[id]
    save()
    return true
  }

  function resetGroupSet(listId, groupSetId) {
    const bucket = bucketOf(listId)
    const id = String(groupSetId || '')
    if (!bucket || !id) return false
    delete bucket.groups[id]
    // 只剩个人分的同步记录仍然有意义，保留它们；纯小组记录随表一起消失。
    bucket.history = bucket.history.filter(entry => entry.groupSetId !== id || entry.personId)
    save()
    return true
  }

  function resetAll() {
    data.value = {
      version: POINTS_VERSION,
      subjects: data.value.subjects.map(subject => ({ ...subject })),
      dismissedSubjects: [...(data.value.dismissedSubjects || [])],
      lists: {}
    }
    save()
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(data.value))
  }

  async function restore(snapshotData) {
    data.value = normalizeData(snapshotData)
    await save()
  }

  function dropGroupSet(listId, groupSetId) {
    resetGroupSet(listId, groupSetId)
  }

  function dropGroup(listId, groupSetId, groupId) {
    const bucket = bucketOf(listId)
    if (!bucket) return false
    const setScores = bucket.groups[String(groupSetId || '')]
    if (!setScores || !setScores[groupId]) return false
    delete setScores[groupId]
    save()
    return true
  }

  function addSubject({ id, name, enName }) {
    const subjectName = String(name || '').trim()
    if (!subjectName) return null
    const normalized = { id: String(id || '').trim() || `subject-${generateId()}`, name: subjectName, enName: String(enName || '').trim() }
    if (data.value.subjects.some(subject => subject.id === normalized.id)) return null
    data.value.dismissedSubjects = (data.value.dismissedSubjects || []).filter(item => item !== normalized.id)
    data.value.subjects.push(normalized)
    save()
    return normalized
  }

  // 从昔连 / ClassIsland 同步科目：只补新科目，用户手动删掉的科目不会再加回来。
  function syncExternalSubjects(input) {
    const normalized = normalizeSubjects(input)
    if (!normalized.length) return 0
    const dismissed = new Set(data.value.dismissedSubjects || [])
    const existing = new Set(data.value.subjects.map(subject => subject.id))
    let added = 0
    for (const subject of normalized) {
      if (dismissed.has(subject.id) || existing.has(subject.id)) continue
      data.value.subjects.push({ ...subject })
      existing.add(subject.id)
      added += 1
    }
    if (added) save()
    return added
  }

  function updateSubject(id, patch) {
    const subject = data.value.subjects.find(item => item.id === id)
    if (!subject) return false
    if (patch.name !== undefined && String(patch.name).trim()) subject.name = String(patch.name).trim()
    if (patch.enName !== undefined) subject.enName = String(patch.enName).trim()
    if (patch.id !== undefined && String(patch.id).trim() && subject.id !== String(patch.id).trim()) {
      const nextId = String(patch.id).trim()
      if (data.value.subjects.some(item => item.id === nextId)) return false
      // 科目 id 是分值的键，改名时要连同所有名单里的分数一起搬过去。
      renameSubjectKey(subject.id, nextId)
      subject.id = nextId
      data.value.dismissedSubjects = (data.value.dismissedSubjects || []).filter(item => item !== nextId)
    }
    save()
    return true
  }

  function renameSubjectKey(fromId, toId) {
    for (const bucket of Object.values(data.value.lists)) {
      for (const [personId, scores] of Object.entries(bucket.persons)) {
        if (!(fromId in scores)) continue
        const next = { ...scores }
        next[toId] = (Number(next[toId]) || 0) + (Number(next[fromId]) || 0)
        delete next[fromId]
        bucket.persons[personId] = next
      }
      for (const setScores of Object.values(bucket.groups)) {
        for (const [groupId, scores] of Object.entries(setScores)) {
          if (!(fromId in scores)) continue
          const next = { ...scores }
          next[toId] = (Number(next[toId]) || 0) + (Number(next[fromId]) || 0)
          delete next[fromId]
          setScores[groupId] = next
        }
      }
      for (const entry of bucket.history) {
        if (entry.subjectId === fromId) entry.subjectId = toId
      }
    }
  }

  function removeSubject(id) {
    const index = data.value.subjects.findIndex(subject => subject.id === id)
    if (index === -1) return false
    data.value.subjects.splice(index, 1)
    // 记下来源科目已被手动删除，昔连下次同步时不再自动补回。
    const dismissed = new Set(data.value.dismissedSubjects || [])
    dismissed.add(String(id))
    data.value.dismissedSubjects = [...dismissed]
    for (const bucket of Object.values(data.value.lists)) {
      for (const [personId, scores] of Object.entries(bucket.persons)) {
        bucket.persons[personId] = withoutSubject(scores, id)
      }
      for (const setScores of Object.values(bucket.groups)) {
        for (const [groupId, scores] of Object.entries(setScores)) {
          setScores[groupId] = withoutSubject(scores, id)
        }
      }
    }
    save()
    return true
  }

  function moveSubject(id, offset) {
    const index = data.value.subjects.findIndex(subject => subject.id === id)
    if (index === -1) return false
    const target = index + offset
    if (target < 0 || target >= data.value.subjects.length) return false
    const [subject] = data.value.subjects.splice(index, 1)
    data.value.subjects.splice(target, 0, subject)
    save()
    return true
  }

  function resetSubjects() {
    data.value.subjects = PRESET_SUBJECTS.map(subject => ({ ...subject }))
    data.value.dismissedSubjects = []
    save()
  }

  function ensureSubject(subject) {
    const normalized = normalizeSubjects([subject])[0]
    if (!normalized) return
    if (data.value.subjects.some(item => item.id === normalized.id)) return
    data.value.dismissedSubjects = (data.value.dismissedSubjects || []).filter(item => item !== normalized.id)
    data.value.subjects.push(normalized)
    save()
  }

  // 第三方科目源：返回 [{ id, name, enName }]。宿主只做合并去重，不写回 stored 科目。
  function registerSubjectProvider(provider) {
    if (typeof provider !== 'function') return () => {}
    providers.push(provider)
    refreshProvidedSubjects()
    return () => {
      const index = providers.indexOf(provider)
      if (index !== -1) providers.splice(index, 1)
      refreshProvidedSubjects()
    }
  }

  function refreshProvidedSubjects() {
    const collected = []
    for (const provider of providers) {
      try {
        collected.push(...normalizeSubjects(provider() || []))
      } catch (error) {
        console.warn('[points] subject provider failed:', error)
      }
    }
    providedSubjects.value = collected
  }

  function exportListPoints(listId) {
    const bucket = bucketOf(listId)
    if (!bucket) return null
    return JSON.parse(JSON.stringify({ persons: bucket.persons, groups: bucket.groups }))
  }

  // 名单 JSON 导入：按 personId / groupId 对齐，同 id 的分数替换而不是累加。
  function importListPoints(listId, payload) {
    const bucket = ensureBucket(listId)
    if (!bucket || !payload || typeof payload !== 'object') return false
    const persons = sanitizePersons(payload.persons)
    for (const [personId, scores] of Object.entries(persons)) bucket.persons[personId] = scores
    const groups = sanitizeGroups(payload.groups)
    for (const [groupSetId, setScores] of Object.entries(groups)) {
      const target = bucket.groups[groupSetId] || (bucket.groups[groupSetId] = {})
      for (const [groupId, scores] of Object.entries(setScores)) target[groupId] = scores
    }
    save()
    return true
  }

  // 名单 CSV 只有总分数列：整份替换该名单的个人总分，避免重复导入累加。
  function importListTotals(listId, totals) {
    if (!totals || typeof totals !== 'object') return false
    const bucket = ensureBucket(listId)
    if (!bucket) return false
    const next = {}
    for (const [personId, value] of Object.entries(totals)) {
      const number = Number(value)
      if (!personId || !Number.isFinite(number) || number === 0) continue
      next[personId] = { [importedSubject().id]: number }
    }
    bucket.persons = next
    save()
    return true
  }

  return {
    data,
    isLoaded,
    revision,
    subjects,
    subjectById,
    initialize,
    save,
    bucketOf,
    personScores,
    personScore,
    groupScores,
    groupScore,
    groupSetScores,
    historyEntries,
    addEntry,
    setPersonScore,
    revert,
    updateEntryLesson,
    resetList,
    resetGroupSet,
    resetAll,
    snapshot,
    restore,
    dropGroupSet,
    dropGroup,
    addSubject,
    updateSubject,
    removeSubject,
    moveSubject,
    resetSubjects,
    ensureSubject,
    syncExternalSubjects,
    registerSubjectProvider,
    exportListPoints,
    importListPoints,
    importListTotals
  }
})
