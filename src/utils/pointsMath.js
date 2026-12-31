// 学生积分的纯函数层：不依赖 Pinia、DOM 或存储，node:test 可以直接覆盖。
// 数据结构见 src/stores/points.js；这里只做求和、过滤、排序、名次与文案映射。

export const POINTS_VERSION = 1
export const POINTS_HISTORY_LIMIT = 2000
export const POINTS_DELTA_MIN = -10
export const POINTS_DELTA_MAX = 10
export const POINTS_DEFAULT_DELTA = 1
export const POINTS_QUICK_DELTAS = Object.freeze([1, 2, 3, 5])

// 名单文件（CSV）只带一个总分列，导入时落在这一门「导入积分」科目里，
// 这样既不会篡改用户自己的科目明细，重复导入同一份文件也不会累加。
export const IMPORTED_SUBJECT_ID = 'imported'

export const PRESET_SUBJECTS = Object.freeze([
  { id: 'chinese', name: '语文', enName: 'Chinese' },
  { id: 'math', name: '数学', enName: 'Math' },
  { id: 'english', name: '英语', enName: 'English' },
  { id: 'physics', name: '物理', enName: 'Physics' },
  { id: 'chemistry', name: '化学', enName: 'Chemistry' },
  { id: 'biology', name: '生物', enName: 'Biology' },
  { id: 'politics', name: '政治', enName: 'Politics' },
  { id: 'history', name: '历史', enName: 'History' },
  { id: 'geography', name: '地理', enName: 'Geography' },
  { id: 'sport', name: '体育', enName: 'PE' },
  { id: 'music', name: '音乐', enName: 'Music' },
  { id: 'art', name: '美术', enName: 'Art' },
  { id: 'it', name: '信息技术', enName: 'IT' }
].map(subject => Object.freeze(subject)))

const IMPORTED_SUBJECT = Object.freeze({ id: IMPORTED_SUBJECT_ID, name: '导入积分', enName: 'Imported' })

const SOURCE_LABELS = Object.freeze({
  roller: { zh: '滚动点名', en: 'Roller' },
  card: { zh: '翻牌点名', en: 'Cards' },
  wheel: { zh: '转盘点名', en: 'Wheel' },
  tunnel: { zh: '光轨穿梭', en: 'Light Tunnel' },
  seats: { zh: '座次寻光', en: 'Seat Spotlight' },
  relay: { zh: '流萤传灯', en: 'Firefly Relay' },
  petal: { zh: '花笺藏名', en: 'Petal Riddle' },
  // 抽取记录用 riddle 作为花笺藏名的 source，积分历史也认这个旧标识。
  riddle: { zh: '花笺藏名', en: 'Petal Riddle' },
  teams: { zh: '连星成诗', en: 'Constellations' },
  manual: { zh: '手动管理', en: 'Manual' }
})

export const POINTS_SOURCES = Object.freeze(Object.keys(SOURCE_LABELS))

// 点名工具路由名 → 积分来源标识。连星成诗与手动管理不在 Core 抽取来源里，
// 积分只在自己的历史里记录，所以这里单独映射一次。
const ROUTE_SOURCES = Object.freeze({
  Roller: 'roller',
  Card: 'card',
  RollerWheel: 'wheel',
  RollerTunnel: 'tunnel',
  RollerSeats: 'seats',
  RollerRelay: 'relay',
  RollerRiddle: 'petal',
  RollerTeams: 'teams'
})

export function sourceForRouteName(routeName) {
  return ROUTE_SOURCES[routeName] || 'roller'
}

export function sourceLabel(source, lang = 'zh') {
  const label = SOURCE_LABELS[String(source || 'roller')]
  if (!label) return String(source || '')
  return lang === 'en' ? label.en : label.zh
}

export function clampDelta(value) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return 0
  return Math.min(POINTS_DELTA_MAX, Math.max(POINTS_DELTA_MIN, number))
}

export function normalizeSubjects(input) {
  if (!Array.isArray(input)) return []
  const seen = new Set()
  const subjects = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const id = String(raw.id ?? '').trim()
    const name = String(raw.name ?? '').trim()
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    subjects.push({ id, name, enName: String(raw.enName ?? '').trim() })
  }
  return subjects
}

// 内置科目与第三方科目源合并：同 id 保留先出现的那一份，避免重复出现在胶囊列表里。
export function mergeSubjects(...lists) {
  const merged = []
  const seen = new Set()
  for (const list of lists) {
    for (const subject of normalizeSubjects(list)) {
      if (seen.has(subject.id)) continue
      seen.add(subject.id)
      merged.push(subject)
    }
  }
  return merged
}

// 课程标签与积分科目合并后，从课节科目名推导积分科目。
// 先匹配已有科目（id / 中文名 / 英文名），再回退到预设科目，最后按同名新建。
export function lessonSubject(subjects, subjectName) {
  const name = String(subjectName || '').trim()
  if (!name) return null
  const folded = name.toLowerCase()
  const list = normalizeSubjects(subjects)
  const matched = list.find(subject =>
    subject.id.toLowerCase() === folded ||
    subject.name.toLowerCase() === folded ||
    subject.enName.toLowerCase() === folded
  )
  if (matched) return { ...matched, existing: true }
  const preset = PRESET_SUBJECTS.find(subject =>
    subject.name.toLowerCase() === folded || subject.enName.toLowerCase() === folded
  )
  if (preset) return { ...preset, existing: false }
  return { id: `lesson-${name}`, name, enName: '', existing: false }
}

export function importedSubject() {
  return { ...IMPORTED_SUBJECT }
}

export function subjectValue(scores, subjectId) {
  if (!scores || typeof scores !== 'object') return 0
  if (!subjectId) return subjectTotal(scores)
  const value = Number(scores[subjectId])
  return Number.isFinite(value) ? value : 0
}

export function subjectTotal(scores) {
  if (!scores || typeof scores !== 'object') return 0
  let total = 0
  for (const value of Object.values(scores)) {
    const number = Number(value)
    if (Number.isFinite(number)) total += number
  }
  return total
}

// 返回新对象，调用方可以安全地把它塞回响应式数据里。
export function withDelta(scores, subjectId, delta) {
  const next = { ...(scores && typeof scores === 'object' ? scores : {}) }
  const key = String(subjectId ?? '')
  next[key] = (Number(next[key]) || 0) + delta
  if (!next[key]) delete next[key]
  return next
}

export function withoutSubject(scores, subjectId) {
  const next = { ...(scores && typeof scores === 'object' ? scores : {}) }
  delete next[String(subjectId ?? '')]
  return next
}

export function signedScore(value) {
  const number = Number(value) || 0
  if (number > 0) return `+${number}`
  return String(number)
}

// 竞技名次：并列同名次，其后跳号（1、1、3）。同分时按姓名稳定排序。
export function rankEntries(entries) {
  const sorted = (Array.isArray(entries) ? entries : [])
    .map(entry => ({ ...entry, score: Number(entry.score) || 0 }))
    .sort((left, right) => right.score - left.score || String(left.name || '').localeCompare(String(right.name || ''), 'zh-Hans-CN'))
  let previousScore = null
  let previousRank = 0
  return sorted.map((entry, index) => {
    const rank = entry.score === previousScore ? previousRank : index + 1
    previousScore = entry.score
    previousRank = rank
    return { ...entry, rank }
  })
}

// 领奖台固定三列：第 2 名在左、第 1 名居中、第 3 名在右；不足三人留空位。
export function podiumSlots(ranked) {
  const list = Array.isArray(ranked) ? ranked : []
  const first = list.find(entry => entry.rank === 1) || null
  const second = list.find(entry => entry.rank === 2) || null
  const third = list.find(entry => entry.rank === 3) || null
  return [second, first, third]
}

// 柱高按分值占最高分的比例，最低保底 28%，保证 0 分也看得见名字。
export function podiumHeight(score, topScore) {
  const top = Number(topScore)
  const value = Number(score)
  if (!Number.isFinite(top) || top <= 0) return 28
  if (!Number.isFinite(value) || value <= 0) return 28
  return Math.round(28 + 72 * Math.min(1, value / top))
}

export function buildPersonRanking(persons, personScores, subjectId = '') {
  return rankEntries((Array.isArray(persons) ? persons : []).map(person => ({
    id: person.id,
    name: person.cn || person.en || '',
    enName: person.en || '',
    groupId: person.groupId || '',
    isWhiteList: Boolean(person.isWhiteList),
    score: subjectValue(personScores?.[person.id], subjectId)
  })))
}

export function buildGroupRanking(groups, groupScores, subjectId = '') {
  return rankEntries((Array.isArray(groups) ? groups : []).map(group => ({
    id: group.id,
    name: group.name || group.id,
    enName: group.enName || '',
    score: subjectValue(groupScores?.[group.id], subjectId)
  })))
}

export function truncateHistory(history, limit = POINTS_HISTORY_LIMIT) {
  const list = Array.isArray(history) ? history : []
  return list.length <= limit ? list : list.slice(list.length - limit)
}

export function deltaTone(delta) {
  const number = Number(delta) || 0
  if (number > 0) return 'positive'
  if (number < 0) return 'negative'
  return 'zero'
}
