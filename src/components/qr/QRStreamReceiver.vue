<template>
  <section class="qr-receiver">
    <div class="camera-frame">
      <video ref="video" autoplay muted playsinline :aria-label="en ? 'Camera preview' : '摄像头预览'" @pointerdown.prevent="focusAt" />
      <span v-if="focusPoint" class="camera-focus-ring" :style="{ left: focusPoint.x * 100 + '%', top: focusPoint.y * 100 + '%' }" aria-hidden="true"></span>
      <span v-if="state === 'scanning'" class="camera-guide" aria-hidden="true"></span>
      <span v-else class="camera-caption">{{ status }}</span>
    </div>
    <p>{{ en ? 'Center the QR code and its white border. If it looks blurry, back up slightly and hold steady.' : '将另一块屏幕上的二维码和白边完整对准取景框。如果画面模糊，稍微拉远并保持平稳。' }}</p>
    <div class="receive-meter">
      <label for="qr-receive-progress">
        {{ en ? 'Received' : '已接收' }}
        <span translate="no">{{ received }} / {{ total || '—' }}</span>
        {{ en ? 'source frames' : '个源帧' }}
      </label>
      <progress id="qr-receive-progress" :value="received" :max="total || 1"></progress>
    </div>
    <p v-if="error" class="qr-error" role="alert">{{ error }}</p>
    <div class="camera-controls">
      <FluentButton v-if="state === 'scanning' || state === 'starting'" variant="secondary" @click="pauseByUser">
        {{ en ? 'Pause camera' : '暂停摄像头' }}
      </FluentButton>
      <FluentButton v-else-if="state !== 'complete'" variant="primary" @click="start">
        {{ en ? 'Start camera' : '开启摄像头' }}
      </FluentButton>
      <FluentButton v-if="state === 'scanning' && canRefocus" variant="secondary" @click="refocus">
        {{ en ? 'Refocus' : '重新对焦' }}
      </FluentButton>
      <FluentButton v-if="received && state !== 'complete'" variant="secondary" @click="restart">
        {{ en ? 'Scan another list' : '重新扫码' }}
      </FluentButton>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import ReceiverWorker from '../../workers/qrReceiver.worker.ts?worker'
import { useSettingsStore } from '../../stores/settings.js'
import { getDesktopPlatform } from '../../utils/desktopRuntime.js'
import { tauriAPI } from '../../utils/tauriAPI.js'

const props = defineProps({ english: { type: Boolean, default: undefined } })
const emit = defineEmits(['success'])
const settings = useSettingsStore()
const en = computed(() => props.english ?? (settings.settings.language === 'en'))
const video = ref(null)
const state = ref('paused')
const error = ref('')
const received = ref(0)
const total = ref(0)
const canRefocus = ref(false)
const focusPoint = ref(null)
const isNativeAndroid = getDesktopPlatform().runtime === 'tauri' && getDesktopPlatform().os === 'android'
const status = computed(() => {
  if (state.value === 'starting') return en.value ? 'Opening camera…' : '正在开启摄像头…'
  if (state.value === 'complete') return en.value ? 'Roster received' : '名单已接收'
  return en.value ? 'Camera is off' : '摄像头已关闭'
})
let worker, stream, canvas, context, raf, webWake
let generation = 0, busy = false, disposed = false, resumeWhenVisible = false, lastTime = -1, scanPass = 0
let focusModes = []
let focusTimer

async function applyFocus(track, mode, point) {
  try {
    // Preserve the resolution/frame-rate options; unsupported controls should
    // never prevent this device from scanning.
    const settings = track.getConstraints?.() || {}
    const advanced = (settings.advanced || []).filter(choice => !('focusMode' in choice) && !('pointsOfInterest' in choice))
    const focus = { focusMode: mode }
    if (point) focus.pointsOfInterest = [{ x: point.x, y: point.y }]
    await track.applyConstraints({ ...settings, advanced: [...advanced, focus] })
  } catch { /* Some WebViews expose capabilities but decline focus changes. */ }
}

function setupFocus(track) {
  try { focusModes = track?.getCapabilities?.()?.focusMode || [] } catch { focusModes = [] }
  // Android WebView often reports an empty focusMode list even though Camera2
  // honors the constraint. Keep the manual button available there regardless.
  canRefocus.value = isNativeAndroid || focusModes.includes('single-shot')
  const mode = isNativeAndroid || focusModes.includes('continuous') ? 'continuous' : (focusModes.includes('single-shot') ? 'single-shot' : '')
  const advanced = []
  if (mode) advanced.push({ focusMode: mode })
  // Some phones start at a digital zoom above 1x; reset it in the same
  // applyConstraints call, otherwise a later zoom-only call would drop focus.
  try {
    const zoom = track?.getCapabilities?.()?.zoom
    if (zoom && zoom.min <= 1 && zoom.max >= 1) advanced.push({ zoom: 1 })
  } catch { /* Zoom is optional. */ }
  if (advanced.length) track.applyConstraints({ advanced }).catch(() => {})
}

async function refocus() {
  const [track] = stream?.getVideoTracks() || []
  if (!track) return
  const id = generation
  await applyFocus(track, 'single-shot', focusPoint.value || { x: 0.5, y: 0.5 })
  setTimeout(() => {
    if (id === generation && state.value === 'scanning') void applyFocus(track, 'continuous')
  }, 900)
}

async function focusAt(event) {
  if (state.value !== 'scanning') return
  const el = event.currentTarget
  const rect = el.getBoundingClientRect()
  // 预览用 object-fit: cover，16:9 的画面在 4:3 取景框里会裁掉两侧，
  // 对焦点要换算回摄像头传感器的归一化坐标。
  const videoAspect = (el.videoWidth || 16) / (el.videoHeight || 9)
  const frameAspect = rect.width / rect.height
  let visibleW = rect.width
  let visibleH = rect.height
  let offsetX = 0
  let offsetY = 0
  if (videoAspect > frameAspect) {
    visibleW = rect.height * videoAspect
    offsetX = (rect.width - visibleW) / 2
  } else {
    visibleH = rect.width / videoAspect
    offsetY = (rect.height - visibleH) / 2
  }
  const point = {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left - offsetX) / visibleW)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top - offsetY) / visibleH))
  }
  focusPoint.value = point
  clearTimeout(focusTimer)
  focusTimer = setTimeout(() => { focusPoint.value = null }, 900)
  const [track] = stream?.getVideoTracks() || []
  if (!track) return
  await applyFocus(track, 'single-shot', point)
  setTimeout(() => applyFocus(track, 'continuous'), 700)
}

async function keepAwake(id) {
  try {
    if (isNativeAndroid) await tauriAPI.invokeStrict('set_scan_awake', { enabled: true })
    else if (navigator.wakeLock) {
      const lock = await navigator.wakeLock.request('screen')
      if (id !== generation) await lock.release()
      else webWake = lock
    }
  } catch { /* Camera remains usable if the device disallows a screen lock. */ }
}

function stopCamera() {
  ++generation
  cancelAnimationFrame(raf)
  for (const track of stream?.getTracks() || []) { track.onended = null; track.stop() }
  stream = undefined
  canRefocus.value = false
  focusModes = []
  if (video.value) video.value.srcObject = null
  if (webWake) { webWake.release().catch(() => {}); webWake = undefined }
  if (isNativeAndroid) tauriAPI.invokeStrict('set_scan_awake', { enabled: false }).catch(() => {})
}

function resetWorker() {
  worker?.terminate()
  worker = undefined
  busy = false
}

function fail(message, discardDecoder = false) {
  resumeWhenVisible = false
  stopCamera()
  state.value = 'error'
  error.value = message
  if (discardDecoder) { resetWorker(); received.value = 0; total.value = 0 }
}

function ensureWorker() {
  if (worker) return
  const instance = new ReceiverWorker({ name: 'roster-qr-decoder' })
  worker = instance
  instance.onmessage = ({ data }) => {
    if (worker !== instance || disposed) return
    busy = false
    if (data.type === 'idle') return
    if (data.type === 'error') {
      fail(en.value ? 'This stream could not be decoded. Restart the sender and scan again.' : '这段二维码流无法还原，请重新开始发送并扫码。', true)
      return
    }
    received.value = data.received
    total.value = data.total
    if (data.type === 'complete') {
      resumeWhenVisible = false
      stopCamera()
      resetWorker()
      state.value = 'complete'
      emit('success', data.payload)
    }
  }
  instance.onerror = () => {
    if (worker === instance) fail(en.value ? 'The decoder could not start. Retry or import the roster from a file.' : '解码器启动失败，请重试或通过文件导入名单。', true)
  }
  instance.onmessageerror = instance.onerror
}

function capture(id) {
  if (id !== generation) return
  const el = video.value
  if (!busy && el?.readyState >= 2 && el.videoWidth && el.videoHeight && el.currentTime !== lastTime) {
    try {
      lastTime = el.currentTime
      // Use the sensor's native center pixels for detail inside the guide,
      // with periodic wide frames in case the QR code is off center.
      const wide = scanPass++ % 4 === 0
      const side = Math.min(el.videoWidth, el.videoHeight)
      const sourceWidth = wide ? el.videoWidth : side
      const sourceHeight = wide ? el.videoHeight : side
      const scale = Math.min(1, 720 / Math.max(sourceWidth, sourceHeight))
      const width = Math.max(1, Math.round(sourceWidth * scale))
      const height = Math.max(1, Math.round(sourceHeight * scale))
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
      context.drawImage(el, (el.videoWidth - sourceWidth) / 2, (el.videoHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height)
      busy = true
      worker.postMessage({ pixels }, [pixels.data.buffer])
    } catch {
      fail(en.value ? 'The camera frame could not be read. Please try again.' : '无法读取摄像头画面，请重新开启摄像头。', true)
      return
    }
  }
  raf = requestAnimationFrame(() => capture(id))
}

function cameraMessage(err) {
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return en.value
    ? 'Camera permission was denied. Allow camera access for this app or site in settings, then tap Start camera. You can also import a roster file.'
    : '摄像头权限未开启。请到系统或浏览器设置中允许本应用使用摄像头，再点“开启摄像头”；也可以通过文件导入名单。'
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') return en.value ? 'No available camera was found. Connect a camera or import a roster file.' : '没有找到可用的摄像头，请检查设备或通过文件导入名单。'
  return en.value ? 'Could not start the camera. Close other camera apps and try again.' : '摄像头无法启动，请关闭其他占用摄像头的应用后重试。'
}

async function start() {
  if (disposed || state.value === 'starting' || state.value === 'scanning' || state.value === 'complete') return
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
    fail(en.value ? 'Camera access requires the Android app or an HTTPS (or localhost) browser page. You can also import a roster file.' : '请使用安卓客户端，或通过 HTTPS（或 localhost）打开扫码页；也可以通过文件导入名单。')
    return
  }
  const id = ++generation
  state.value = 'starting'
  error.value = ''
  try {
    ensureWorker()
    canvas ??= document.createElement('canvas')
    context ??= canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Camera preview unavailable')
    // Ask for a real 720p+ stream and forbid crop-and-scale downsampling.
    // Android WebView otherwise tends to settle on 640×480, which looks soft
    // even when the lens is focused. Fall back to ideal-only on strict devices.
    const preferredVideo = {
      facingMode: { ideal: 'environment' },
      width: { min: 1280, ideal: 1920 },
      height: { min: 720, ideal: 1080 },
      frameRate: { ideal: 15, max: 24 },
      resizeMode: { ideal: 'none' },
      advanced: [{ focusMode: 'continuous' }]
    }
    const fallbackVideo = {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 15, max: 24 },
      resizeMode: { ideal: 'none' },
      advanced: [{ focusMode: 'continuous' }]
    }
    let media
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: false, video: preferredVideo })
    } catch (error) {
      if (error?.name !== 'OverconstrainedError' && error?.name !== 'TypeError') throw error
      media = await navigator.mediaDevices.getUserMedia({ audio: false, video: fallbackVideo })
    }
    if (id !== generation) { media.getTracks().forEach(track => track.stop()); return }
    stream = media
    for (const track of media.getVideoTracks()) track.onended = () => {
      if (id === generation) fail(en.value ? 'The camera was interrupted. Tap Start camera to continue.' : '摄像头已中断，点“开启摄像头”即可继续。')
    }
    const videoTrack = media.getVideoTracks()[0]
    setupFocus(videoTrack)
    // If the WebView silently picked a smaller mode, try once more now that
    // the track is live. Failures are harmless and keep the current stream.
    try {
      const actual = videoTrack.getSettings?.() || {}
      if ((actual.width || 0) < 1280) {
        await videoTrack.applyConstraints({
          width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15 }
        })
      }
    } catch { /* Keep the negotiated stream. */ }
    video.value.srcObject = media
    await video.value.play()
    if (id !== generation) return
    lastTime = -1
    scanPass = 0
    state.value = 'scanning'
    if (document.hidden) { onVisibility(); return }
    keepAwake(id)
    capture(id)
  } catch (err) {
    if (id === generation) fail(cameraMessage(err))
  }
}

function pauseByUser() {
  resumeWhenVisible = false
  stopCamera()
  state.value = 'paused'
}
function restart() {
  pauseByUser()
  resetWorker()
  received.value = 0
  total.value = 0
  start()
}
function onVisibility() {
  if (document.hidden && state.value === 'scanning') {
    pauseByUser()
    resumeWhenVisible = true
  } else if (!document.hidden && resumeWhenVisible) {
    resumeWhenVisible = false
    start()
  }
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  if (document.hidden) resumeWhenVisible = true
  else start()
})
onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', onVisibility)
  stopCamera()
  resetWorker()
})
</script>

<style scoped>
.qr-receiver { display: grid; gap: .85rem; }
.camera-frame { position: relative; width: 100%; max-width: 36rem; margin-inline: auto; aspect-ratio: 4 / 3; overflow: hidden; background: #171923; color: #fff; border-radius: var(--radius-lg); }
.camera-frame video { display: block; width: 100%; height: 100%; object-fit: cover; }
.camera-focus-ring { position: absolute; width: 56px; height: 56px; border: 2px solid #fff; border-radius: 50%; transform: translate(-50%, -50%); box-shadow: 0 0 0 1px #0006, 0 0 16px #fff4; pointer-events: none; animation: qr-focus-pop .18s ease-out; }
@keyframes qr-focus-pop { from { transform: translate(-50%, -50%) scale(1.25); opacity: 0; } to { transform: translate(-50%, -50%) scale(1); opacity: 1; } }
.camera-guide { position: absolute; left: 50%; top: 50%; width: min(63%, 42vh); aspect-ratio: 1; border: 2px dashed #fff9; border-radius: 8px; transform: translate(-50%, -50%); pointer-events: none; }
.camera-caption { position: absolute; inset: 0; display: grid; place-items: center; }
.receive-meter { display: grid; gap: .3rem; }
.receive-meter span { font-variant-numeric: tabular-nums; }
.receive-meter progress { width: 100%; height: .7rem; accent-color: var(--accent); }
.camera-controls { display: flex; flex-wrap: wrap; gap: .6rem; }
.qr-error { color: var(--danger, #ad243e); }
</style>
