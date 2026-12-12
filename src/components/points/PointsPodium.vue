<template>
  <div class="points-podium" :class="{ empty: !hasEntries }">
    <div
      v-for="(slot, index) in columns"
      :key="index"
      class="podium-column"
      :class="[`place-${slot.place}`, { placeholder: !slot.entry }]"
      :style="{ height: `${slot.height}%` }"
    >
      <div v-if="slot.entry" class="podium-body">
        <span class="podium-rank" aria-hidden="true">{{ slot.place }}</span>
        <strong class="podium-name" translate="no">{{ displayName(slot.entry) }}</strong>
        <span class="podium-score">{{ signedScore(slot.entry.score) }}{{ unit }}</span>
      </div>
      <div v-else class="podium-placeholder">
        <span class="podium-rank" aria-hidden="true">{{ slot.place }}</span>
        <span class="podium-empty">{{ lang === 'en' ? 'No one yet' : '虚位以待' }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { podiumHeight, podiumSlots, signedScore } from '../../utils/pointsMath.js'

const props = defineProps({
  ranked: { type: Array, default: () => [] },
  lang: { type: String, default: 'zh' },
  englishMode: { type: Boolean, default: false },
  unit: { type: String, default: ' 分' }
})

const hasEntries = computed(() => props.ranked.length > 0)
const topScore = computed(() => Math.max(0, ...props.ranked.map(entry => Number(entry.score) || 0)))
const columns = computed(() => {
  const [second, first, third] = podiumSlots(props.ranked)
  return [
    { place: 2, entry: second, height: podiumHeight(second?.score, topScore.value) },
    { place: 1, entry: first, height: podiumHeight(first?.score, topScore.value) },
    { place: 3, entry: third, height: podiumHeight(third?.score, topScore.value) }
  ]
})

function displayName(entry) {
  if (!entry) return ''
  return (props.englishMode && entry.enName) || entry.name
}
</script>

<style scoped>
.points-podium {
  display: flex;
  /* 固定基准高度，柱子用百分比高度才不会被 flex 拉伸成无底洞 */
  height: 320px;
  margin: auto 0;
  align-items: flex-end;
  justify-content: center;
  gap: 10px;
  padding: 0 4px 0;
}

.podium-column {
  display: flex;
  flex: 1 1 0;
  max-width: 190px;
  min-width: 0;
  flex-direction: column;
  justify-content: flex-start;
  padding: 10px 8px;
  border: 1px solid var(--border-default);
  border-bottom: none;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  background: var(--bg-card);
  text-align: center;
  transition: height var(--duration-normal) var(--ease-standard);
}

.podium-column.place-1 {
  background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 22%, var(--bg-card)), var(--bg-card));
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-default));
}

.podium-column.place-2 { background: linear-gradient(180deg, color-mix(in srgb, var(--text-secondary) 12%, var(--bg-card)), var(--bg-card)); }

.podium-column.placeholder {
  background: transparent;
  border-style: dashed;
  opacity: .7;
}

.podium-body, .podium-placeholder {
  display: flex;
  min-height: 0;
  height: 100%;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.podium-rank {
  display: grid;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 700;
}

.place-1 .podium-rank { background: var(--accent); color: #fff; }

.podium-name {
  max-width: 100%;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.podium-score { color: var(--text-secondary); font-size: 12px; }
.podium-empty { color: var(--text-muted); font-size: 11px; }

@media (max-height: 720px) {
  .points-podium { height: 240px; }
}

@media (max-width: 520px) {
  .points-podium { height: 220px; gap: 6px; }
  .podium-column { padding: 8px 5px; }
  .podium-name { font-size: 12px; }
}
</style>
