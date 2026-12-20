import { defineStore } from 'pinia'
import { ref } from 'vue'
import { dataBridge } from '../utils/dataBridge.js'
import { reportError } from '../utils/errorReporting.js'
import { useNamesStore } from './names.js'

export const useRecordsStore = defineStore('records', () => {
  const records = ref([])
  const isLoaded = ref(false)
  const revision = ref(0)

  async function initialize() {
    if (isLoaded.value) return
    try {
      const saved = await dataBridge.load('records')
      if (saved && Array.isArray(saved)) {
        const namesStore = useNamesStore()
        let migrated = false
        records.value = saved.map(record => {
          if (record.personId !== undefined && record.listId) {
            return {
              personId: record.personId || null,
              listId: record.listId,
              groupId: record.groupId || null,
              source: record.source || 'roller',
              operationId: record.operationId || '',
              pluginId: record.pluginId || '',
              time: record.time || Date.now(),
              // 抽取时所在的课程（由昔连 CCIC 提供），旧记录没有这个字段。
              ...(record.lesson && record.lesson.subject ? { lesson: record.lesson } : {})
            }
          }
          migrated = true
          const list = namesStore.allLists.find(item => item.id === record.listId || item.name === record.listName)
          const person = list?.names?.find(item => item.cn === record.cn && (!record.en || item.en === record.en))
          return {
            personId: person?.id || null,
            listId: list?.id || record.listId || null,
            groupId: record.groupId || null,
            source: record.source || 'roller',
            operationId: record.operationId || '',
            pluginId: record.pluginId || '',
            time: record.time || Date.now()
          }
        })
        if (migrated) await save()
      }
    } catch (e) {
      console.error('[records] initialize failed:', e)
      reportError(e, { tags: { source: 'store_init', store: 'records' } })
    }
    isLoaded.value = true
  }

  async function save() {
    await dataBridge.save('records', records.value)
  }

  function snapshotState() {
    return records.value.map(record => ({ ...record }))
  }

  function restoreState(snapshot, { persist = true } = {}) {
    records.value = Array.isArray(snapshot) ? snapshot.map(record => ({ ...record })) : []
    revision.value += 1
    return persist ? save() : Promise.resolve()
  }

  return {
    records,
    isLoaded,
    revision,
    initialize,
    save,
    snapshotState,
    restoreState
  }
})
