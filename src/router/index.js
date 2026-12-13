import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { rollerRoutes } from './rollerTools.js'
import { parseWebHash } from '../utils/uriNavigation.js'

const isTauriRuntime = typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__)

// 旧网页链接是 #/roller 形式；在网页端启动时换成标准路径，保留查询与内层片段。
function migrateLegacyHashLocation() {
  if (isTauriRuntime || typeof window === 'undefined') return
  const hash = window.location.hash
  if (!hash.startsWith('#/')) return
  const raw = hash.slice(1)
  const [pathAndQuery, ...fragments] = raw.split('#')
  const [rawPath, query = ''] = pathAndQuery.split('?')
  let path = rawPath || '/roller'
  try {
    const parsed = parseWebHash(hash)
    if (parsed?.route) path = parsed.route
  } catch {}
  const target = path + (query ? '?' + query : '') + (fragments.length ? '#' + fragments.join('#') : '')
  window.history.replaceState(null, '', target)
}

migrateLegacyHashLocation()

const routes = [
  { path: '/', redirect: '/roller', meta: { order: 0 } },
  ...rollerRoutes,
  { path: '/lottery', redirect: '/lottery/draw', meta: { order: 300 } },
  { path: '/lottery/draw', name: 'LotteryDraw', component: () => import('../views/LotteryView.vue'), props: { section: 'draw' }, meta: { order: 300 } },
  { path: '/lottery/assign', name: 'LotteryAssign', component: () => import('../views/LotteryView.vue'), props: { section: 'assign' }, meta: { order: 310 } },
  { path: '/lottery/records', name: 'LotteryRecords', component: () => import('../views/LotteryRecordsView.vue'), meta: { order: 510 } },
  { path: '/lottery/prizes', name: 'LotteryPrizes', component: () => import('../views/LotteryView.vue'), props: { section: 'prizes' }, meta: { order: 620 } },
  { path: '/lottery/prizes/manage', name: 'PrizeListManage', component: () => import('../views/PrizeListManageView.vue'), meta: { order: 621 } },
  { path: '/statistics', name: 'Statistics', component: () => import('../views/StatisticsView.vue'), meta: { order: 400 } },
  { path: '/points', redirect: '/points/leaderboard', meta: { order: 450 } },
  { path: '/points/leaderboard', name: 'PointsLeaderboard', component: () => import('../views/PointsLeaderboardView.vue'), meta: { order: 450 } },
  { path: '/points/history', name: 'PointsHistory', component: () => import('../views/PointsHistoryView.vue'), meta: { order: 460 } },
  { path: '/points/manage', name: 'PointsManage', component: () => import('../views/PointsManageView.vue'), meta: { order: 470 } },
  { path: '/records', name: 'Records', component: () => import('../views/RecordsView.vue'), meta: { order: 500 } },
  { path: '/lists', name: 'Lists', component: () => import('../views/ListsView.vue'), meta: { order: 600 } },
  { path: '/lists/manage', name: 'ListManage', component: () => import('../views/ListManageView.vue'), meta: { order: 601 } },
  { path: '/sync/send', name: 'QRSend', component: () => import('../views/QRSyncView.vue'), props: { mode: 'send' }, meta: { order: 603 } },
  { path: '/sync/receive', name: 'QRReceive', component: () => import('../views/QRSyncView.vue'), props: { mode: 'receive' }, meta: { order: 604 } },
  { path: '/group-manage', name: 'GroupManage', component: () => import('../views/GroupManageView.vue'), meta: { order: 610 } },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('../views/SettingsLayoutView.vue'),
    meta: { order: 800 },
    children: [
      { path: '', redirect: '/settings/general' },
      { path: 'general', name: 'SettingsGeneral', component: () => import('../views/SettingsView.vue'), props: { section: 'general' }, meta: { order: 800 } },
      { path: 'appearance', name: 'SettingsAppearance', component: () => import('../views/SettingsView.vue'), props: { section: 'appearance' }, meta: { order: 801 } },
      { path: 'features', name: 'SettingsFeatures', component: () => import('../views/SettingsView.vue'), props: { section: 'features' }, meta: { order: 802 } },
      { path: 'tts', name: 'SettingsTts', component: () => import('../views/SettingsView.vue'), props: { section: 'tts' }, meta: { order: 803 } },
      { path: 'integration', name: 'SettingsIntegration', component: () => import('../views/SettingsView.vue'), props: { section: 'integration' }, meta: { order: 804 } },
      { path: 'data', name: 'SettingsData', component: () => import('../views/SettingsView.vue'), props: { section: 'data' }, meta: { order: 805 } },
      { path: 'performance', redirect: '/settings/appearance' },
      { path: 'draw', redirect: '/settings/features' },
      { path: 'balance', redirect: '/settings/features' },
      { path: 'management', redirect: '/settings/data' },
      { path: 'changelog', redirect: '/settings/data' },
      { path: 'plugin/:pluginId/settings', name: 'SettingsPluginSettings', component: () => import('../views/PluginPageView.vue'), props: true, meta: { order: 780 } },
      { path: 'plugin/:pluginId/:pageId', name: 'SettingsPluginPage', component: () => import('../views/PluginPageView.vue'), props: true, meta: { order: 781 } }
    ]
  },
  { path: '/settings/balance-curve', redirect: '/settings/features', meta: { order: 802 } },
  { path: '/about', name: 'About', component: () => import('../views/AboutView.vue'), meta: { order: 900 } },
  { path: '/about/contributors', name: 'Contributors', component: () => import('../views/ContributorsView.vue'), meta: { order: 901 } },
  { path: '/download', name: 'Download', component: () => import('../views/DownloadView.vue'), meta: { order: 710 } },
  { path: '/announcement', name: 'Announcement', component: () => import('../views/AnnouncementView.vue'), meta: { order: 700 } },
  { path: '/floating', name: 'Floating', component: () => import('../views/FloatingLauncherView.vue'), meta: { order: 50, swarmCursors: false } },
  { path: '/plugins', name: 'Plugins', component: () => import('../views/PluginManagerView.vue'), meta: { order: 780 } },
  { path: '/plugin/:pluginId/settings', name: 'PluginSettings', component: () => import('../views/PluginPageView.vue'), props: true, meta: { order: 780 } },
  { path: '/plugin/:pluginId/:pageId', name: 'PluginPage', component: () => import('../views/PluginPageView.vue'), props: true, meta: { order: 781 } }
]

const router = createRouter({
  // 桌面端保持 hash，避免 tauri:// 自定义协议下的深路径刷新问题；
  // 网页端使用标准 History 路由，由 Cloudflare Pages 的 _redirects 提供 SPA 回退。
  history: isTauriRuntime ? createWebHashHistory() : createWebHistory(import.meta.env.BASE_URL),
  routes
})

export default router
