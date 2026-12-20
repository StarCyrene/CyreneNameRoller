import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ccicClient } from '../services/ccic.js'
import { useSettingsStore } from './settings.js'

const DEFAULT_TEMPLATE = '恭喜 {name} 被抽中啦♪'

export const useCcicStore = defineStore('ccic', () => {
  const connected = ref(false)
  const port = ref(0)
  const lesson = ref(null)
  const todayLessons = ref([])
  const error = ref('')
  const starting = ref(false)

  let userEnglishMode = null
  let offStatus = null
  let offLesson = null

  const state = computed(() => lesson.value?.state || 'none')
  const currentSubject = computed(() => (lesson.value?.state === 'class' ? lesson.value.subject || '' : ''))
  const isInClass = computed(() => state.value === 'class')
  // 从当前课程与今日课表提取去重后的科目名，供积分科目表同步。
  const lessonSubjects = computed(() => {
    const names = []
    const seen = new Set()
    const push = value => {
      const name = String(value || '').trim()
      const key = name.toLowerCase()
      if (!name || seen.has(key)) return
      seen.add(key)
      names.push(name)
    }
    if (state.value === 'class') push(lesson.value?.subject)
    for (const item of todayLessons.value) push(item?.subject)
    return names
  })

  async function initialize() {
    if (starting.value) return
    starting.value = true
    try {
      offStatus = ccicClient.on('status', snapshot => {
        const reconnected = snapshot.connected && !connected.value
        connected.value = snapshot.connected
        port.value = snapshot.port
        error.value = snapshot.error || ''
        if (snapshot.lesson) lesson.value = snapshot.lesson
        if (reconnected) void fetchTodayLessons()
      })
      offLesson = ccicClient.on('lesson', value => {
        lesson.value = value
        syncForeignMode(value)
      })
      const settings = useSettingsStore().settings
      ccicClient.setPreferredPort(settings.ccicPort)
      ccicClient.setTransport(settings.ccicTransport)
      await ccicClient.start()
      connected.value = ccicClient.connected
      port.value = ccicClient.port
      lesson.value = ccicClient.lastLesson
      if (connected.value) void fetchTodayLessons()
    } finally {
      starting.value = false
    }
  }

  function dispose() {
    offStatus?.()
    offLesson?.()
    offStatus = null
    offLesson = null
    ccicClient.stop()
    connected.value = false
  }

  /** 切换连接方式后立即重连。 */
  function setTransport(mode) {
    ccicClient.setTransport(mode)
    ccicClient.stop()
    connected.value = false
    void ccicClient.start()
  }

  /** 指定端口后立即重连（0 表示自动探测）。 */
  function setPort(port) {
    ccicClient.setPreferredPort(port)
    if (!ccicClient.connected) return
    ccicClient.stop()
    connected.value = false
    void ccicClient.start()
    void ccicClient.refreshLesson()
  }

  /** 拉一次今天的课表，供积分菜单选择课程标签。 */
  async function fetchTodayLessons() {
    if (!ccicClient.connected || ccicClient.transport === 'uri') return []
    try {
      const data = await ccicClient.request('getTodayLessons')
      const list = Array.isArray(data?.lessons) ? data.lessons : []
      todayLessons.value = list
      return list
    } catch {
      return []
    }
  }

  async function refreshLesson() {
    const value = await ccicClient.refreshLesson()
    if (value) {
      lesson.value = value
      syncForeignMode(value)
    }
    return value
  }

  /**
   * 外语课自动切换外语模式。
   * 进入外语课启用 englishMode，离开时恢复用户原本的选择。
   */
  function syncForeignMode(value) {
    const settingsStore = useSettingsStore()
    const settings = settingsStore.settings
    if (!settings.ccicForeignModeEnabled) {
      if (userEnglishMode !== null) {
        if (settings.englishMode !== userEnglishMode) settingsStore.update('englishMode', userEnglishMode)
        userEnglishMode = null
      }
      return
    }

    const subject = value?.state === 'class' ? String(value.subject || '').trim() : ''
    const foreignName = String(settings.ccicForeignSubjectName || '英语').trim()
    const isForeign = !!subject && !!foreignName && subject === foreignName

    if (isForeign) {
      if (userEnglishMode === null) userEnglishMode = !!settings.englishMode
      if (!settings.englishMode) settingsStore.update('englishMode', true)
      return
    }

    if (userEnglishMode !== null) {
      if (settings.englishMode !== userEnglishMode) settingsStore.update('englishMode', userEnglishMode)
      userEnglishMode = null
    }
  }

  /**
   * 抽取结束后，请求昔连在 ClassIsland 上播放结果提醒。
   * 标题、时长、强调与置顶按约定固定，只有正文文本可由用户自定义。
   *
   * 注：广播信号（cyrene.nameroller.drawn）属于预留能力，由 ccicClient.broadcast 提供，
   * 暂不在抽取流程里自动触发，等后续需要联动 ClassIsland 自动化时再接。
   */
  async function announceDraw(names) {
    const settingsStore = useSettingsStore()
    const settings = settingsStore.settings
    const list = (Array.isArray(names) ? names : [names]).map(name => String(name || '').trim()).filter(Boolean)
    if (!list.length) return { sent: false, reason: 'empty' }
    if (!settings.ccicNotifyOnDraw) return { sent: false, reason: 'disabled' }
    // 注意：这里只做状态判断，不要顺手重连——重连会留下重试定时器，
    // 在没有 UI 的测试环境里会让进程迟迟退不出去。
    if (!ccicClient.connected) {
      return { sent: false, reason: ccicClient.lastError || 'offline' }
    }

    const template = String(settings.ccicNotifyTemplate || '').includes('{name}')
      ? String(settings.ccicNotifyTemplate)
      : DEFAULT_TEMPLATE
    const content = template.replaceAll('{name}', list.join(', '))

    // 正文时长可在设置里调（5~30 秒，默认 10）；标题固定 2 秒。
    const duration = Math.min(30, Math.max(5, Number(settings.ccicNotifyDuration) || 10))
    const payload = {
      title: '抽取结果',
      titleDuration: 2,
      content,
      contentDuration: duration,
      speech: settings.ccicNotifySpeech === true,
      emphasize: true,
      topmost: true
    }

    try {
      // URI 是单向通道：只能把请求递过去，拿不到播放回执。
      if (ccicClient.transport === 'uri') {
        const result = await ccicClient.notifyViaUri(payload)
        return { sent: result.accepted, content, result, via: 'uri' }
      }

      const result = await ccicClient.notify(payload)
      return { sent: true, content, result }
    } catch (error) {
      console.warn('[ccic] 抽取结果播报失败:', error)
      return { sent: false, reason: error?.message || String(error) }
    }
  }

  /**
   * 预留接口：积分系统需要的"当前课程"建议值。
   * 未手动指定加分来源时，默认取当前上课科目；不在上课时返回空串。
   */
  function getSuggestedPointSource() {
    const settingsStore = useSettingsStore()
    const override = String(settingsStore.settings.ccicPointSource || '').trim()
    if (override) return override
    return currentSubject.value
  }

  /**
   * 预留接口：记录一条积分变动时应附带的课程快照。
   * 后续积分模块（另一位伙伴在做的部分）直接调用，即可让积分记录也带上课程。
   */
  function getLessonSnapshot() {
    const value = lesson.value
    if (!value || value.state !== 'class' || !value.subject) return null
    return {
      subject: value.subject,
      teacher: value.teacher || '',
      index: value.lessonIndex || 0,
      startAt: value.startAt || '',
      endAt: value.endAt || '',
      at: Date.now()
    }
  }

  return {
    connected,
    port,
    lesson,
    todayLessons,
    error,
    starting,
    state,
    currentSubject,
    isInClass,
    lessonSubjects,
    initialize,
    dispose,
    setTransport,
    setPort,
    fetchTodayLessons,
    refreshLesson,
    announceDraw,
    getSuggestedPointSource,
    getLessonSnapshot
  }
})

/**
 * 非组件环境下的课程快照读取（供 core 提交事务使用）。
 */
export function readLessonSnapshot() {
  try {
    const snapshot = ccicClient.lastLesson
    if (!snapshot || snapshot.state !== 'class' || !snapshot.subject) return null
    return {
      subject: snapshot.subject,
      teacher: snapshot.teacher || '',
      index: snapshot.lessonIndex || 0,
      startAt: snapshot.startAt || '',
      endAt: snapshot.endAt || '',
      at: Date.now()
    }
  } catch {
    return null
  }
}
