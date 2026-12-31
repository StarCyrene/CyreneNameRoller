export const TELEMETRY_NOTICE_KEY = 'cyrene-name-roller:telemetry-notice-v1'

export function getTelemetryNoticeKind({ hasExistingData = false, storage } = {}) {
  try {
    if ((storage ?? globalThis.localStorage)?.getItem(TELEMETRY_NOTICE_KEY)) return null
  } catch {}
  return hasExistingData ? 'upgrade' : 'first-run'
}

export function markTelemetryNoticeSeen(storage) {
  try {
    const target = storage ?? globalThis.localStorage
    target?.setItem(TELEMETRY_NOTICE_KEY, '1')
  } catch {}
}
