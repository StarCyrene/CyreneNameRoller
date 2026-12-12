// 昔连（CCIC）客户端：连接 ClassIsland 的 CyreneClassIslandConnector 插件。
//
// 通信策略：
//   1. 先按 13093..13103 扫描 WebSocket 端口，握手确认 server === 'ccic'；
//   2. 桌面端在 WebSocket 不可达时，用 creednrr:// 反向不行，改用 classisland:// 心跳试探并拉起 CI；
//   3. PWA 只能用 WebSocket。
//
// 协议细节见 CyreneClassIslandConnector/docs/协议规范.md。

const PROTOCOL = 1
const CLIENT_ID = 'cyrenenr'
const WS_BASE_PORT = 13093
const WS_PORT_RANGE = 10
const HEARTBEAT_INTERVAL = 30000
const LESSON_POLL_INTERVAL = 60000

const HANDSHAKE_TIMEOUT = 1200
const REQUEST_TIMEOUT = 8000
const URI_HEARTBEAT_INTERVAL = 25000

export const CCIC_CLIENT_ID = CLIENT_ID

function wsUrl(port) {
  return `ws://127.0.0.1:${port}/ccic`
}

function isTauriRuntime() {
  return typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__
}

export class CcicClient {
  constructor() {
    this.socket = null
    this.port = 0
    this.connected = false
    this.connecting = false
    this.stopped = true
    this.pending = new Map()
    this.sequence = 0
    this.listeners = new Map()
    this.retryDelay = 1000
    this.retryTimer = null
    this.uriTimer = null
    this.heartbeatTimer = null
    this.lessonTimer = null
    this.missedPings = 0
    this.lastLesson = null
    this.lastError = ''
    this.serverInfo = null
    // 用户在设置里手动指定的端口；0 表示自动探测。
    this.preferredPort = 0
    // 连接方式：'auto' | 'ws' | 'uri'（URI 为单向通道，仅能投递命令与心跳）
    this.transport = 'auto'
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set())
    this.listeners.get(event).add(handler)
    return () => this.listeners.get(event)?.delete(handler)
  }

  emit(event, payload) {
    const handlers = this.listeners.get(event)
    if (!handlers) return
    for (const handler of handlers) {
      try { handler(payload) }
      catch (error) { console.warn('[ccic] 事件处理失败:', error) }
    }
  }

  async start() {
    if (!this.stopped) return this.connected
    this.stopped = false

    if (this.transport === 'uri') {
      // URI 通道没有握手，也没有回执；这里只保证心跳线程在跑。
      this.connected = true
      this.port = 0
      this.lastError = ''
      this.emit('status', this.snapshot())
      this.startUriHeartbeat()
      void this.sendUriHeartbeat()
      return true
    }

    await this.connect()
    this.startUriHeartbeat()
    return this.connected
  }

  stop() {
    this.stopped = true
    this.clearRetry()
    this.clearUriHeartbeat()
    this.stopTimers()
    this.connected = false
    this.connecting = false
    if (this.socket) {
      try { this.socket.close() } catch { /* ignore */ }
      this.socket = null
    }
    for (const [, entry] of this.pending) entry.reject(new Error('昔连连接已关闭'))
    this.pending.clear()
    this.emit('status', this.snapshot())
  }

  snapshot() {
    return {
      connected: this.connected,
      port: this.port,
      lesson: this.lastLesson,
      error: this.lastError,
      server: this.serverInfo
    }
  }

  state() {
    return this.snapshot()
  }

  async connect() {
    if (this.connecting || this.connected || this.stopped) return this.connected
    this.connecting = true
    try {
      const found = await this.probe()
      if (!found) {
        this.lastError = '没有发现昔连（ClassIsland 未运行或插件未启用）'
        this.scheduleRetry()
        return false
      }

      await this.open(found.port)
      return true
    } catch (error) {
      this.lastError = error?.message || String(error)
      this.scheduleRetry()
      return false
    } finally {
      this.connecting = false
      this.emit('status', this.snapshot())
    }
  }

  /** 设置连接方式。 */
  setTransport(mode) {
    const value = String(mode || 'auto')
    this.transport = ['auto', 'ws', 'uri'].includes(value) ? value : 'auto'
  }

  /** 设置首选端口（0 表示自动探测）。 */
  setPreferredPort(port) {
    const value = Number(port) || 0
    this.preferredPort = value >= 1024 && value <= 65535 ? value : 0
  }

  async probe() {
    const preferred = this.preferredPort || this.port
    const ports = preferred
      ? [preferred, ...rangePorts().filter(p => p !== preferred)]
      : rangePorts()

    for (const port of ports) {
      const ok = await probePort(port)
      if (ok) return { port: ok.port, info: ok.info }
    }
    return null
  }

  open(port) {
    return new Promise((resolve, reject) => {
      let settled = false
      let socket
      try {
        socket = new WebSocket(wsUrl(port))
      } catch (error) {
        reject(error)
        return
      }

      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try { socket.close() } catch { /* ignore */ }
        reject(new Error('昔连握手超时'))
      }, HANDSHAKE_TIMEOUT + 800)

      socket.addEventListener('message', event => {
        let message
        try { message = JSON.parse(event.data) }
        catch { return }

        if (!settled) {
          if (message?.type !== 'welcome' || message?.server !== 'ccic') {
            settled = true
            clearTimeout(timer)
            try { socket.close() } catch { /* ignore */ }
            reject(new Error('对方不是昔连服务'))
            return
          }

          settled = true
          clearTimeout(timer)
          this.socket = socket
          this.port = port
          this.connected = true
          this.retryDelay = 1000
          this.serverInfo = message
          this.lastError = ''
          this.sendHello()
          this.emit('status', this.snapshot())
          this.emit('connected', message)
          this.startHeartbeat()
          this.startLessonPolling()
          void this.refreshLesson()
          resolve()
          return
        }

        this.handleMessage(message)
      })

      socket.addEventListener('error', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error('无法连接昔连端口'))
      })

      socket.addEventListener('close', () => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(new Error('昔连连接被关闭'))
          return
        }
        this.handleClose(socket)
      })
    })
  }

  bindSocket(socket) {
    // 握手阶段注册的监听器会在 settled 之后继续接管消息，这里仅保留占位以兼容旧调用。
    void socket
  }

  handleClose(socket) {
    if (socket !== this.socket) return
    this.connected = false
    this.socket = null
    this.lastError = '与昔连的连接已断开'
    for (const [, entry] of this.pending) entry.reject(new Error('昔连连接已断开'))
    this.pending.clear()
    this.emit('status', this.snapshot())
    this.scheduleRetry()
  }

  sendHello() {
    this.post({
      type: 'hello',
      client: CLIENT_ID,
      protocol: PROTOCOL,
      clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
    })
  }

  handleMessage(message) {
    if (!message || typeof message !== 'object') return

    if (message.type === 'response') {
      const entry = this.pending.get(message.id)
      if (!entry) return
      this.pending.delete(message.id)
      clearTimeout(entry.timer)
      if (message.ok) entry.resolve(message.result)
      else entry.reject(Object.assign(new Error(message.error?.message || '昔连请求失败'), { code: message.error?.code }))
      return
    }

    if (message.type === 'event') {
      if (message.event === 'lessonStateChanged') {
        this.applyLesson(message.data?.state)
      }
      this.emit('event', message)
      this.emit(`event:${message.event}`, message.data)
    }
  }

  applyLesson(lesson) {
    if (!lesson) return
    const previous = this.lastLesson
    this.lastLesson = lesson
    this.emit('lesson', lesson)
    if ((previous?.subject || '') !== (lesson.subject || '') || (previous?.state || '') !== (lesson.state || '')) {
      this.emit('lessonChanged', { previous, current: lesson })
    }
  }

  post(payload) {
    if (!this.socket || this.socket.readyState !== 1) return false
    try {
      this.socket.send(JSON.stringify(payload))
      return true
    } catch (error) {
      this.lastError = error?.message || String(error)
      return false
    }
  }

  request(method, params = {}, timeout = REQUEST_TIMEOUT) {
    return new Promise((resolve, reject) => {
      if (!this.connected || !this.socket) {
        reject(Object.assign(new Error('昔连尚未连接'), { code: 'NOT_CONNECTED' }))
        return
      }

      const id = `nr-${++this.sequence}`
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(Object.assign(new Error('昔连请求超时'), { code: 'TIMEOUT' }))
      }, timeout)

      this.pending.set(id, { resolve, reject, timer })
      if (!this.post({ type: 'request', id, method, params })) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(Object.assign(new Error('昔连连接不可写'), { code: 'NOT_CONNECTED' }))
      }
    })
  }

  async refreshLesson() {
    try {
      const lesson = await this.request('getCurrent')
      this.applyLesson(lesson)
      return lesson
    } catch (error) {
      return null
    }
  }

  async getTodayLessons() {
    return this.request('getTodayLessons')
  }

  async getCurrent() {
    return this.request('getCurrent')
  }

  async notify(payload) {
    return this.request('notify', { source: CLIENT_ID, ...payload }, payload?.wait ? 120000 : REQUEST_TIMEOUT)
  }

  async broadcast(signal) {
    return this.request('broadcast', { signal, source: CLIENT_ID })
  }

  /**
   * 通过 URI 单向投递一条通知。
   * 注意：URI 没有回执，无法得知是否播放成功，也无法查询课程。
   */
  async notifyViaUri(payload) {
    if (!isTauriRuntime()) {
      return { accepted: false, reason: 'uri-needs-desktop' }
    }

    const query = new URLSearchParams({
      from: CLIENT_ID,
      title: String(payload?.title ?? ''),
      titleDuration: String(payload?.titleDuration ?? 5),
      content: String(payload?.content ?? ''),
      contentDuration: String(payload?.contentDuration ?? 20),
      speech: payload?.speech ? '1' : '0',
      emphasize: payload?.emphasize ? '1' : '0',
      topmost: payload?.topmost ? '1' : '0'
    })

    try {
      await window.__TAURI_INTERNALS__.invoke('open_external', {
        url: `classisland://plugins/ccic/notify?${query.toString()}`
      })
      return { accepted: true, via: 'uri' }
    } catch (error) {
      return { accepted: false, reason: error?.message || String(error) }
    }
  }

  scheduleRetry() {
    if (this.stopped || this.retryTimer) return
    const delay = this.retryDelay
    this.retryDelay = Math.min(this.retryDelay * 2, 30000)
    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null
      if (this.stopped || this.connected) return
      await this.connect()
    }, delay)
  }

  clearRetry() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer)
      this.retryTimer = null
    }
  }

  // 桌面端专用：WebSocket 不可达时，用 URI 心跳尝试拉起 ClassIsland。
  startUriHeartbeat() {
    if (!isTauriRuntime() || this.uriTimer) return
    this.uriTimer = setInterval(() => {
      if (this.stopped) return
      if (this.transport !== 'uri' && this.connected) return
      void this.sendUriHeartbeat()
    }, URI_HEARTBEAT_INTERVAL)
  }

  clearUriHeartbeat() {
    if (this.uriTimer) {
      clearInterval(this.uriTimer)
      this.uriTimer = null
    }
  }

  /** 心跳：每 30 秒确认一次长连接还活着，连续两次无响应就断开重连。 */
  startHeartbeat() {
    if (this.heartbeatTimer) return
    this.heartbeatTimer = setInterval(async () => {
      if (!this.connected) return
      try {
        await this.request('ping', {}, 8000)
        this.missedPings = 0
      } catch {
        this.missedPings += 1
        if (this.missedPings >= 2) {
          this.missedPings = 0
          try { this.socket?.close() } catch { /* ignore */ }
        }
      }
    }, HEARTBEAT_INTERVAL)
  }

  /** 课程状态：每 60 秒主动问一次，不完全依赖宿主的变更推送。 */
  startLessonPolling() {
    if (this.lessonTimer) return
    this.lessonTimer = setInterval(() => {
      if (!this.connected || this.transport === 'uri') return
      void this.refreshLesson()
    }, LESSON_POLL_INTERVAL)
  }

  stopTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.lessonTimer) {
      clearInterval(this.lessonTimer)
      this.lessonTimer = null
    }
    this.missedPings = 0
  }

  async sendUriHeartbeat() {
    if (!isTauriRuntime()) return false
    const uri = `classisland://plugins/ccic/heartbeat?from=${CLIENT_ID}`
    try {
      const api = window.__TAURI_INTERNALS__
      await api.invoke('open_external', { url: uri })
      return true
    } catch (error) {
      console.warn('[ccic] URI 心跳失败:', error)
      return false
    }
  }
}

function rangePorts() {
  return Array.from({ length: WS_PORT_RANGE + 1 }, (_, index) => WS_BASE_PORT + index)
}

function probePort(port) {
  return new Promise(resolve => {
    let socket
    let done = false
    const finish = value => {
      if (done) return
      done = true
      try { socket?.close() } catch { /* ignore */ }
      resolve(value)
    }

    try {
      socket = new WebSocket(wsUrl(port))
    } catch {
      resolve(null)
      return
    }

    const timer = setTimeout(() => finish(null), HANDSHAKE_TIMEOUT)
    socket.addEventListener('message', event => {
      clearTimeout(timer)
      try {
        const message = JSON.parse(event.data)
        if (message?.type === 'welcome' && message?.server === 'ccic') {
          finish({ port, info: message })
          return
        }
      } catch { /* ignore */ }
      finish(null)
    })
    socket.addEventListener('error', () => { clearTimeout(timer); finish(null) })
    socket.addEventListener('close', () => { clearTimeout(timer); finish(null) })
  })
}

export const ccicClient = new CcicClient()
