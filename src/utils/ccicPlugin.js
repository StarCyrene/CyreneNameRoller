// 昔连插件的分发信息。走 GitHub Releases 的 latest/download 约定，
// 不需要查 API，asset 文件名固定即可永远拿到最新版。
const PLUGIN_REPO = 'StarCyrene/CyreneClassIslandConnector'
export const PLUGIN_FILE_NAME = 'CyreneClassIslandConnector.cipx'
const MIRROR_PREFIX = 'https://v4.gh-proxy.org/https://github.com'

export const PLUGIN_DOWNLOAD_URL =
  `${MIRROR_PREFIX}/${PLUGIN_REPO}/releases/latest/download/${PLUGIN_FILE_NAME}`

export const PLUGIN_PAGE_URL = `https://github.com/${PLUGIN_REPO}`

/** 下载插件包，返回 Blob。 */
export async function downloadPlugin() {
  const response = await fetch(PLUGIN_DOWNLOAD_URL, { cache: 'no-store', redirect: 'follow' })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  const blob = await response.blob()
  if (!blob.size) {
    throw new Error('空的安装包')
  }
  return blob
}

/**
 * 保存插件包。
 * Chromium 系（含 Tauri 的 WebView2）会弹出「另存为」让用户选位置；
 * 不支持文件选择器的浏览器退化为普通下载。
 */
export async function savePluginFile(blob, fileName = PLUGIN_FILE_NAME) {
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    const handle = await window.showSaveFilePicker({
      suggestedName: fileName,
      types: [{ description: 'ClassIsland 插件包', accept: { 'application/octet-stream': ['.cipx'] } }]
    })
    const writable = await handle.createWritable()
    await writable.write(blob)
    await writable.close()
    return { saved: true, picker: true, name: handle.name || fileName }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return { saved: true, picker: false, name: fileName }
}
