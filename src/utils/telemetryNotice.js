export const TELEMETRY_NOTICE_KEY = 'cyrene-name-roller:telemetry-notice-v1'

export function getTelemetryNoticeKind({ hasExistingData = false, storage = globalThis.localStorage } = {}) {
  try {
    if (storage && storage.getItem(TELEMETRY_NOTICE_KEY)) return null
  } catch {}
  return hasExistingData ? 'upgrade' : 'first-run'
}

export function markTelemetryNoticeSeen(storage = globalThis.localStorage) {
  try {
    storage?.setItem(TELEMETRY_NOTICE_KEY, '1')
  } catch {}
}
