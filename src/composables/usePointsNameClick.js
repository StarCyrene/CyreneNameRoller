import { onBeforeUnmount, onMounted, reactive } from 'vue'

// 悬浮菜单状态放在模块级单例里：委托监听在共享布局，菜单组件负责渲染，
// 两者通过同一份 reactive 通信，不需要层层透传 props。
export const pointsQuickMenu = reactive({
  open: false,
  x: 0,
  y: 0,
  anchor: null,
  target: null
})

export function closePointsQuickMenu() {
  pointsQuickMenu.open = false
  pointsQuickMenu.target = null
  pointsQuickMenu.anchor = null
}

export function openPointsQuickMenu({ target, x, y, anchor = null }) {
  pointsQuickMenu.target = target
  pointsQuickMenu.x = x
  pointsQuickMenu.y = y
  pointsQuickMenu.anchor = anchor
  pointsQuickMenu.open = true
}

// 只认已揭晓节点上的数据属性，滚动中的名字没有这些属性，自然不会弹菜单。
export function usePointsNameClick() {
  function onDocumentClick(event) {
    if (event.defaultPrevented) return
    if (typeof event.button === 'number' && event.button !== 0) return
    const node = event.target?.closest?.('[data-points-person], [data-points-group]')
    if (!node) return
    const personId = node.getAttribute('data-points-person')
    const groupId = personId ? '' : node.getAttribute('data-points-group')
    const id = personId || groupId
    if (!id) return
    const name = node.getAttribute('data-points-name') || node.textContent?.trim() || ''
    const rect = node.getBoundingClientRect()
    // 键盘触发（detail = 0）没有鼠标坐标，退回到元素中心定位。
    const keyboard = event.detail === 0
    const x = keyboard ? rect.left + rect.width / 2 : event.clientX
    const y = keyboard ? rect.bottom : event.clientY
    openPointsQuickMenu({
      target: { kind: personId ? 'person' : 'group', id, name },
      x,
      y,
      // 菜单按名字的外框避让，不能只按点击坐标贴边。
      anchor: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
    })
  }

  onMounted(() => document.addEventListener('click', onDocumentClick))
  onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick)
    closePointsQuickMenu()
  })
}
