import { useNamesStore } from '../stores/names.js'
import { useCcicStore, readLessonSnapshot } from '../stores/ccic.js'

const DRAW_ARGUMENTS = new Set(['listId', 'target', 'count', 'allowDuplicates', 'gender'])

// 花笺与翻牌要等结果真正揭晓时才播报：记录一落盘就发 CCIC 通知，会把答案提前
// 投到教室屏幕上（花笺还会直接剧透谜底）。这两种来源由对应页面在揭晓时调用
// announceDrawResult，其余来源仍在抽取事务成功后自动播报。
const DEFERRED_ANNOUNCE_SOURCES = new Set(['riddle', 'card'])

export function shouldAutoAnnounceDraw(source) {
  return !DEFERRED_ANNOUNCE_SOURCES.has(String(source || ''))
}

export function validateCoreDrawArgs(rawArgs = {}) {
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) throw new Error('draw.execute 参数必须为对象')
  const unsupported = Object.keys(rawArgs).find(key => !DRAW_ARGUMENTS.has(key))
  if (unsupported) throw new Error(`draw.execute 不允许插件指定参数 ${unsupported}`)
  return rawArgs
}

export async function commitCoreStateTransaction({ statisticsStore, recordsStore, prizesStore, nextStatistics, nextRecords, nextPrizes }) {
  // Prize draws modify only inventory and prize history. Those share one
  // storage key; writing unrelated roll-call state here would clobber changes
  // from another page. commitDraw publishes the new state only on success.
  if (nextPrizes) return prizesStore.commitDraw(nextPrizes)
  const statisticsSnapshot = statisticsStore.snapshotState()
  const recordsSnapshot = recordsStore.snapshotState()
  let drawnNames = []
  try {
    await statisticsStore.restoreState(nextStatistics, { persist: false })
    await recordsStore.restoreState(nextRecords, { persist: false })
    drawnNames = stampDrawRecords(recordsStore, recordsSnapshot)
    const persistence = await Promise.allSettled([statisticsStore.save(), recordsStore.save()])
    const failed = persistence.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
  } catch (error) {
    await statisticsStore.restoreState(statisticsSnapshot, { persist: false })
    await recordsStore.restoreState(recordsSnapshot, { persist: false })
    await Promise.allSettled([statisticsStore.save(), recordsStore.save()])
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { code: 'CORE_TRANSACTION_ROLLED_BACK' })
  }

  // 事务成功后再播报，避免抽奖回滚却已经响过通知。
  // 花笺 / 翻牌记录由页面在揭晓时播报，这里跳过。
  const newestSource = recordsStore.records[0]?.source
  if (drawnNames.length && shouldAutoAnnounceDraw(newestSource)) void announceDrawResult(drawnNames)
}

/**
 * 给本次新增的抽取记录补上"哪一节课"，并返回被抽中的人名。
 * 记录顺序约定：新记录在最前面。
 */
export function stampDrawRecords(recordsStore, previousRecords) {
  const previousCount = Array.isArray(previousRecords) ? previousRecords.length : 0
  const delta = Math.max(0, recordsStore.records.length - previousCount)
  if (!delta) return []

  const snapshot = readLessonSnapshot()
  const namesStore = useNamesStore()
  const names = []

  for (let index = 0; index < delta; index++) {
    const record = recordsStore.records[index]
    if (!record) continue
    if (snapshot && !record.lesson) record.lesson = snapshot
    const list = namesStore.allLists.find(item => item.id === record.listId)
    if (!list) continue
    const group = record.groupId ? list.groups?.find(item => item.id === record.groupId) : null
    const person = record.personId ? list.names?.find(item => item.id === record.personId) : null
    const name = group ? group.name : person ? person.cn : ''
    if (name) names.push(name)
  }

  return names
}

export async function announceDrawResult(names) {
  try {
    const ccicStore = useCcicStore()
    await ccicStore.announceDraw(names)
  } catch (error) {
    console.warn('[ccic] 抽取结果播报失败:', error)
  }
}
