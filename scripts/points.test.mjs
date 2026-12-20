import assert from 'node:assert/strict'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { useNamesStore } from '../src/stores/names.js'
import { usePointsStore } from '../src/stores/points.js'
import {
  POINTS_HISTORY_LIMIT,
  PRESET_SUBJECTS,
  buildGroupRanking,
  buildPersonRanking,
  clampDelta,
  importedSubject,
  lessonSubject,
  mergeSubjects,
  podiumHeight,
  podiumSlots,
  rankEntries,
  signedScore,
  sourceForRouteName,
  sourceLabel,
  subjectTotal,
  subjectValue,
  truncateHistory,
  withDelta,
  withoutSubject
} from '../src/utils/pointsMath.js'
import { parseListFile, serializeListFile } from '../src/utils/listFile.js'

function installStorage() {
  const map = new Map()
  globalThis.localStorage = {
    get length() { return map.size },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    clear: () => map.clear()
  }
  return map
}

async function withStores(run) {
  const originalStorage = globalThis.localStorage
  installStorage()
  try {
    setActivePinia(createPinia())
    await run()
    // store 的 save() 是排队异步写入，等队列清空再撤掉伪造的 localStorage。
    await new Promise(resolve => setTimeout(resolve, 25))
  } finally {
    globalThis.localStorage = originalStorage
  }
}

test('pure helpers clamp deltas, sum subjects and keep score maps immutable', () => {
  assert.equal(clampDelta(3), 3)
  assert.equal(clampDelta('4'), 4)
  assert.equal(clampDelta(99), 10)
  assert.equal(clampDelta(-99), -10)
  assert.equal(clampDelta('abc'), 0)
  assert.equal(clampDelta(2.6), 3)

  assert.equal(subjectTotal({ math: 3, art: -1 }), 2)
  assert.equal(subjectTotal(null), 0)
  assert.equal(subjectValue({ math: 3, art: -1 }, 'math'), 3)
  assert.equal(subjectValue({ math: 3, art: -1 }), 2)

  const original = { math: 2 }
  const next = withDelta(original, 'math', 3)
  assert.deepEqual(original, { math: 2 })
  assert.deepEqual(next, { math: 5 })
  assert.deepEqual(withDelta(next, 'math', -5), {})
  assert.deepEqual(withoutSubject(next, 'math'), {})

  assert.equal(signedScore(3), '+3')
  assert.equal(signedScore(-2), '-2')
  assert.equal(signedScore(0), '0')
  assert.equal(importedSubject().name, '导入积分')

  // 课程标签合并后：优先匹配已有科目，其次预设，最后按同名新建。
  const subjects = [
    { id: 'chinese', name: '语文', enName: 'Chinese' },
    { id: 'custom-math', name: '数学', enName: 'Math' }
  ]
  assert.deepEqual(lessonSubject(subjects, '语文'), { id: 'chinese', name: '语文', enName: 'Chinese', existing: true })
  assert.deepEqual(lessonSubject(subjects, 'math'), { id: 'custom-math', name: '数学', enName: 'Math', existing: true })
  assert.deepEqual(lessonSubject(subjects, 'English'), { id: 'english', name: '英语', enName: 'English', existing: false })
  assert.deepEqual(lessonSubject(subjects, '班会'), { id: 'lesson-班会', name: '班会', enName: '', existing: false })
  assert.equal(lessonSubject(subjects, '  '), null)
})

test('ranking shares ranks on ties and keeps the podium order second-first-third', () => {
  const ranked = rankEntries([
    { id: 'a', name: '甲', score: 5 },
    { id: 'b', name: '乙', score: 9 },
    { id: 'c', name: '丙', score: 5 },
    { id: 'd', name: '丁', score: 0 }
  ])
  assert.deepEqual(Object.fromEntries(ranked.map(entry => [entry.id, entry.rank])), { b: 1, a: 2, c: 2, d: 4 })
  assert.deepEqual(ranked.map(entry => entry.id).slice(0, 3).sort(), ['a', 'b', 'c'])
  const slots = podiumSlots(ranked)
  assert.equal(slots[1].id, 'b')
  assert.equal(slots[0].rank, 2)
  assert.equal(slots[2], null)
  assert.equal(podiumHeight(10, 10), 100)
  assert.equal(podiumHeight(0, 10), 28)
  assert.equal(podiumHeight(5, 0), 28)

  const people = [
    { id: 'p1', cn: '张', en: 'Zhang', groupId: 'g1' },
    { id: 'p2', cn: '李', en: 'Li', groupId: '' }
  ]
  const personRanking = buildPersonRanking(people, { p1: { math: 4 }, p2: { math: 1 } }, 'math')
  assert.deepEqual(personRanking.map(entry => [entry.id, entry.score]), [['p1', 4], ['p2', 1]])
  assert.equal(buildPersonRanking(people, { p1: { math: 4 }, p2: { art: 1 } })[0].score, 4)

  const groups = [{ id: 'g1', name: '第一组' }, { id: 'g2', name: '第二组' }]
  const groupRanking = buildGroupRanking(groups, { g2: { math: 7 } }, 'math')
  assert.deepEqual(groupRanking.map(entry => [entry.id, entry.score]), [['g2', 7], ['g1', 0]])
})

test('source labels cover every tool and fall back to the route mapping', () => {
  assert.equal(sourceForRouteName('Roller'), 'roller')
  assert.equal(sourceForRouteName('RollerRiddle'), 'petal')
  assert.equal(sourceForRouteName('RollerTeams'), 'teams')
  assert.equal(sourceForRouteName('Unknown'), 'roller')
  assert.equal(sourceLabel('petal', 'zh'), '花笺藏名')
  assert.equal(sourceLabel('teams', 'en'), 'Constellations')
  assert.equal(sourceLabel('manual', 'zh'), '手动管理')
  assert.equal(sourceLabel('riddle', 'zh'), '花笺藏名')
})

test('history truncation drops the oldest entries', () => {
  const history = Array.from({ length: POINTS_HISTORY_LIMIT + 5 }, (_, index) => ({ id: String(index) }))
  const trimmed = truncateHistory(history)
  assert.equal(trimmed.length, POINTS_HISTORY_LIMIT)
  assert.equal(trimmed[0].id, '5')
  assert.equal(truncateHistory([]).length, 0)
  assert.equal(mergeSubjects(PRESET_SUBJECTS, [{ id: 'math', name: '重复' }, { id: 'extra', name: '额外' }]).length, PRESET_SUBJECTS.length + 1)
})

test('group sheets migrate one default sheet and stay materialised in the live fields', async () => {
  await withStores(async () => {
    const names = useNamesStore()
    await names.initialize()
    const listId = names.createList('班级')
    names.addPerson('张三')
    names.addPerson('李四')
    names.addGroup(listId, { id: 'g1', name: '第一组' })
    names.batchAssignGroup(listId, [0], 'g1')

    const first = names.activeGroupSet(listId)
    assert.ok(first, 'migration should create a default sheet')
    assert.equal(first.groups.length, 1)
    assert.equal(first.assignments[names.currentList.names[0].id], 'g1')

    const second = names.createGroupSet(listId, {})
    assert.notEqual(second.id, first.id)
    assert.equal(second.groups.length, 1, 'new sheet copies group names')
    assert.equal(Object.keys(second.assignments).length, 1, 'new sheet copies members')
    assert.equal(names.currentList.activeGroupSetId, second.id)

    // 在第二张表里删掉小组并清空成员，切回第一张表应完全恢复。
    names.deleteGroup(listId, 'g1')
    assert.equal(names.currentList.names[0].groupId, '')
    names.switchGroupSet(listId, first.id)
    assert.equal(names.currentList.groups.length, 1)
    assert.equal(names.currentList.names[0].groupId, 'g1')

    names.assignGroup(listId, 1, 'g1')
    assert.equal(names.groupSetById(listId, first.id).assignments[names.currentList.names[1].id], 'g1')

    // 删除人员要把所有表的 assignments 一起清掉。
    const removedId = names.currentList.names[1].id
    names.deletePerson(1)
    assert.equal(names.groupSetById(listId, first.id).assignments[removedId], undefined)

    names.switchGroupSet(listId, second.id)
    assert.equal(names.deleteGroupSet(listId, second.id), true)
    assert.notEqual(names.currentList.activeGroupSetId, second.id)
    assert.equal(names.deleteGroupSet(listId, names.currentList.activeGroupSetId), false)
  })
})

test('points land on the person and the active group sheet, and revert both', async () => {
  await withStores(async () => {
    const names = useNamesStore()
    const points = usePointsStore()
    await names.initialize()
    await points.initialize()

    const listId = names.createList('班级')
    const zhang = names.addPerson('张三')
    names.addGroup(listId, { id: 'g1', name: '第一组' })
    names.batchAssignGroup(listId, [0], 'g1')
    const set = names.activeGroupSet(listId)

    const entry = points.addEntry({ listId, personId: zhang.id, groupId: 'g1', groupSetId: set.id, subjectId: 'math', delta: 3, source: 'roller' })
    assert.equal(points.personScore(listId, zhang.id, 'math'), 3)
    assert.equal(points.personScore(listId, zhang.id), 3)
    assert.equal(points.groupScore(listId, set.id, 'g1', 'math'), 3)
    assert.equal(points.historyEntries(listId).length, 1)

    points.addEntry({ listId, personId: zhang.id, groupId: 'g1', groupSetId: set.id, subjectId: 'math', delta: 4 })
    assert.equal(points.personScore(listId, zhang.id), 7)
    assert.equal(points.groupScore(listId, set.id, 'g1'), 7)

    assert.equal(points.revert(listId, entry.id), true)
    assert.equal(points.revert(listId, entry.id), false)
    assert.equal(points.personScore(listId, zhang.id), 4)
    assert.equal(points.groupScore(listId, set.id, 'g1'), 4)
    assert.equal(points.historyEntries(listId).find(item => item.id === entry.id).reverted, true)

    // 抽中小组时只加小组分。
    points.addEntry({ listId, groupId: 'g1', groupSetId: set.id, subjectId: 'art', delta: 2, source: 'roller' })
    assert.equal(points.personScore(listId, zhang.id, 'art'), 0)
    assert.equal(points.groupScore(listId, set.id, 'g1', 'art'), 2)

    // 重新分组后新表从 0 开始，旧表切回仍在。
    const regrouped = names.createGroupSet(listId, {})
    assert.equal(points.groupScore(listId, regrouped.id, 'g1'), 0)
    assert.equal(points.groupScore(listId, set.id, 'g1'), 6)

    // 重置分组表只清小组分。
    assert.equal(points.resetGroupSet(listId, set.id), true)
    assert.equal(points.groupScore(listId, set.id, 'g1'), 0)
    assert.equal(points.personScore(listId, zhang.id), 4)

    // 删除名单连带清空该名单的积分桶。
    assert.equal(points.resetList(listId), true)
    assert.equal(points.personScore(listId, zhang.id), 0)
  })
})

test('subject management renames score keys and removes their data', async () => {
  await withStores(async () => {
    const names = useNamesStore()
    const points = usePointsStore()
    await names.initialize()
    await points.initialize()

    const listId = names.createList('班级')
    const person = names.addPerson('王五')
    points.addEntry({ listId, personId: person.id, subjectId: 'math', delta: 5 })
    assert.equal(points.personScore(listId, person.id, 'math'), 5)

    assert.equal(points.updateSubject('math', { id: 'math2', name: '数学2' }), true)
    assert.equal(points.personScore(listId, person.id, 'math2'), 5)
    assert.equal(points.personScore(listId, person.id, 'math'), 0)
    assert.equal(points.historyEntries(listId)[0].subjectId, 'math2')

    const added = points.addSubject({ name: '班会' })
    assert.ok(added?.id)
    assert.equal(points.removeSubject(added.id), true)
    assert.equal(points.subjects.some(subject => subject.id === added.id), false)

    points.addEntry({ listId, personId: person.id, subjectId: 'math2', delta: 2 })
    points.removeSubject('math2')
    assert.equal(points.personScore(listId, person.id), 0)

    points.resetSubjects()
    assert.deepEqual(points.subjects.map(subject => subject.id), PRESET_SUBJECTS.map(subject => subject.id))
  })
})

test('manual fixed values become deltas, imports replace totals and providers merge once', async () => {
  await withStores(async () => {
    const names = useNamesStore()
    const points = usePointsStore()
    await names.initialize()
    await points.initialize()

    const listId = names.createList('班级')
    const person = names.addPerson('赵六')
    points.setPersonScore({ listId, personId: person.id, subjectId: 'math', value: 6 })
    assert.equal(points.personScore(listId, person.id, 'math'), 6)
    assert.equal(points.setPersonScore({ listId, personId: person.id, subjectId: 'math', value: 6 }), null)

    points.importListTotals(listId, { [person.id]: 8 })
    assert.equal(points.personScore(listId, person.id), 8)
    // 重复导入同一份总分不再累加。
    points.importListTotals(listId, { [person.id]: 8 })
    assert.equal(points.personScore(listId, person.id), 8)
    assert.equal(points.personScore(listId, person.id, 'imported'), 8)

    // 昔连同步的科目并入积分科目表，手动删除后不会被再次补回。
    assert.equal(points.syncExternalSubjects([{ id: 'lesson-班会', name: '班会' }]), 1)
    assert.equal(points.syncExternalSubjects([{ id: 'lesson-班会', name: '班会' }]), 0)
    assert.equal(points.subjects.some(subject => subject.id === 'lesson-班会'), true)
    assert.equal(points.removeSubject('lesson-班会'), true)
    assert.equal(points.syncExternalSubjects([{ id: 'lesson-班会', name: '班会' }]), 0)
    assert.equal(points.subjects.some(subject => subject.id === 'lesson-班会'), false)

    const unregister = points.registerSubjectProvider(() => [{ id: 'club', name: '社团' }, { id: 'club', name: '重复' }])
    assert.equal(points.subjects.filter(subject => subject.id === 'club').length, 1)
    unregister()
    assert.equal(points.subjects.some(subject => subject.id === 'club'), false)

    // 数据写进存储后，新会话重新读出来仍在。
    await points.save()
    await names.save()
    const saved = JSON.parse(globalThis.localStorage.getItem('points'))
    assert.equal(saved.lists[listId].persons[person.id].imported, 8)

    setActivePinia(createPinia())
    const fresh = usePointsStore()
    await fresh.initialize()
    assert.equal(fresh.personScore(listId, person.id, 'imported'), 8)
  })
})

test('list files carry points in JSON and a total column in CSV', async () => {
  const list = {
    id: 'class',
    name: '班级',
    groups: [{ id: 'g1', name: '第一组', enName: '' }],
    names: [
      { id: 'p1', cn: '张三', en: 'Zhang', gender: 'male', groupId: 'g1', isWhiteList: false },
      { id: 'p2', cn: '李四', en: 'Li', gender: 'male', groupId: '', isWhiteList: false }
    ]
  }
  const points = { persons: { p1: { math: 5, art: 1 } }, groups: { gs1: { g1: { math: 5 } } } }

  const json = parseListFile(serializeListFile(list, 'json', { points }))
  assert.equal(json.format, 'json')
  assert.deepEqual(json.points.persons.p1, { math: 5, art: 1 })
  assert.equal(json.list.points, undefined)

  const csv = serializeListFile(list, 'csv', { points })
  assert.match(csv.split('\r\n')[0], /积分/)
  const parsed = parseListFile(csv)
  assert.equal(parsed.format, 'csv')
  assert.equal(parsed.points.byId.p1, 6)
  assert.equal(parsed.points.byCn['李四'], undefined)
  assert.equal(parsed.list.names[0].score, undefined, 'score must not leak into the stored person')
})
