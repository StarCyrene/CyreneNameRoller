import { isTauri, tauriAPI } from './tauriAPI.js'
import { getDesktopPlatform } from './desktopRuntime.js'
import { bytesToBase64 } from './tts/http.js'

export function emitFileNotice(message, path = '') {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('cyrene:data-saved', {
    detail: { message, location: path, path }
  }))
}

function isAndroidApp() {
  const platform = getDesktopPlatform()
  return platform.runtime === 'tauri' && platform.os === 'android'
}

// Android WebView 只有挂在文档里的 <input type=file> 才会弹系统选择器。
export function openAppFilePicker(accept) {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    // 挂到文档里，Android WebView 才会弹出系统选择器；测试桩可能没有 body。
    if (input.style) input.style.display = 'none'
    if (typeof document !== 'undefined' && document.body?.appendChild) document.body.appendChild(input)
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      if (input.isConnected) input.remove()
      resolve(value)
    }
    input.oncancel = () => finish({ success: false, cancelled: true })
    input.onchange = async event => {
      const file = event.target.files?.[0]
      if (!file) return finish({ success: false, cancelled: true })
      finish({ success: true, filePath: file.name || '', file })
    }
    input.click()
  })
}

function browserDownload(content, defaultName, mimeType) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = defaultName
  anchor.click()
  URL.revokeObjectURL(url)
  return { success: true, browser: true, filePath: defaultName }
}

export async function saveTextFile(content, defaultName, extension = 'json') {
  if (isTauri() && !isAndroidApp()) {
    const result = await tauriAPI.saveTextFile(content, defaultName, extension)
    return result || { success: false, error: '保存失败' }
  }
  if (isAndroidApp()) {
    const mimeType = extension === 'json'
      ? 'application/json'
      : (extension === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain')
    const bytes = new TextEncoder().encode(content)
    const result = await tauriAPI.saveExportFile(defaultName, mimeType, bytesToBase64(bytes))
    if (result?.success) emitFileNotice(`已保存到下载目录：${result.filePath}`, result.filePath)
    return result || { success: false, error: '保存失败' }
  }
  const mimeType = extension === 'json'
    ? 'application/json'
    : (extension === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain')
  return browserDownload(content, defaultName, mimeType)
}

export async function openTextFile(extension = 'json') {
  const extensions = (Array.isArray(extension) ? extension : [extension])
    .map(value => String(value).replace(/[^a-z0-9]/gi, '').toLowerCase())
    .filter(Boolean)
  const accepted = extensions.length ? extensions : ['json']
  if (isTauri() && !isAndroidApp()) return tauriAPI.openTextFile(accepted)
  const result = await openAppFilePicker(accepted.map(value => `.${value}`).join(','))
  if (!result.success) return result
  return { success: true, content: await result.file.text(), filePath: result.filePath }
}

export async function revealFile(path) {
  if (isTauri()) return tauriAPI.revealFile(path)
  return false
}
