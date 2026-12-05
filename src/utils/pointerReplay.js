export const POINTER_REPLAY_EVENT = 'cyrene:pointer-replay'

let pendingReplay = null

export function requestPointerReplay(options = {}) {
  pendingReplay = options
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POINTER_REPLAY_EVENT, { detail: options }))
  }
}

export function takePendingPointerReplay() {
  const value = pendingReplay
  pendingReplay = null
  return value
}
