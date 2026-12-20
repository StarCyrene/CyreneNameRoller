<template>
  <Teleport to="body">
    <div class="telemetry-notice-mask" role="dialog" aria-modal="true" aria-labelledby="telemetry-notice-title">
      <div class="telemetry-notice-card">
        <span class="telemetry-notice-badge">{{ en ? 'Diagnostics & privacy' : '诊断与隐私' }}</span>
        <h2 id="telemetry-notice-title">{{ title }}</h2>
        <p>{{ body }}</p>
        <p class="telemetry-notice-hint">{{ hint }}</p>
        <div class="telemetry-notice-actions">
          <FluentButton variant="secondary" size="sm" @click="turnOff">{{ en ? 'Turn off diagnostics' : '关闭诊断上报' }}</FluentButton>
          <FluentButton variant="primary" size="sm" @click="keepOn">{{ en ? 'Keep enabled' : '保持开启' }}</FluentButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue'
import { FluentButton } from 'vue-fluent-widgets'
import { useSettingsStore } from '../stores/settings.js'
import { setDiagnosticsEnabled } from '../utils/sentry.js'
import { markTelemetryNoticeSeen } from '../utils/telemetryNotice.js'

const props = defineProps({ kind: { type: String, default: 'first-run' } })
const emit = defineEmits(['done'])
const settingsStore = useSettingsStore()
const en = computed(() => settingsStore.settings.language === 'en')
const title = computed(() => props.kind === 'upgrade'
  ? (en.value ? 'A small note about diagnostics' : '关于诊断信息上报的一点说明')
  : (en.value ? 'Welcome, a quick note first' : '欢迎使用，先和你说一声'))
const body = computed(() => props.kind === 'upgrade'
  ? (en.value
      ? 'This version adds anonymous diagnostics (errors, low-sample performance and active-user stats), enabled by default. Roster names, records and local settings are never included.'
      : '这个版本新增了匿名诊断信息上报（错误、低采样性能与活跃统计），默认开启，不包含名单、点名记录与本地配置。')
  : (en.value
      ? 'To keep improving the app, anonymous diagnostics (errors, low-sample performance and active-user stats) are sent by default. Roster names, records and local settings are never included.'
      : '为了把点名器做得更稳、更顺手，默认会发送匿名的错误、低采样性能与活跃统计信息，不包含名单、点名记录与本地配置。'))
const hint = computed(() => en.value
  ? 'You can change this anytime in Settings → General → Diagnostics and crash reports.'
  : '你可以随时在“设置 → 基本设置 → 诊断信息与错误上报”里更改。')

function finish(disable) {
  if (disable) {
    settingsStore.settings.diagnosticsEnabled = false
    settingsStore.update('diagnosticsEnabled', false)
    setDiagnosticsEnabled(false)
  }
  markTelemetryNoticeSeen()
  emit('done')
}
function keepOn() { finish(false) }
function turnOff() { finish(true) }
</script>

<style scoped>
.telemetry-notice-mask {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(18, 12, 22, 0.42);
  backdrop-filter: blur(8px);
}
.telemetry-notice-card {
  width: min(480px, 100%);
  padding: 24px 26px;
  border: 1px solid var(--border-default, rgba(255, 255, 255, 0.14));
  border-radius: 16px;
  background: var(--surface-1, var(--bg-card, #1f1f23));
  color: var(--text-primary, #fff);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.36);
}
.telemetry-notice-badge {
  display: inline-block;
  margin-bottom: 10px;
  padding: 3px 9px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent, #d04a9d) 16%, transparent);
  color: var(--accent, #d04a9d);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.telemetry-notice-card h2 {
  margin: 0 0 10px;
  font-size: 18px;
  font-weight: 600;
}
.telemetry-notice-card p {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-secondary, rgba(255, 255, 255, 0.78));
}
.telemetry-notice-card .telemetry-notice-hint {
  margin-bottom: 18px;
  font-size: 12px;
  color: var(--text-muted, rgba(255, 255, 255, 0.56));
}
.telemetry-notice-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
