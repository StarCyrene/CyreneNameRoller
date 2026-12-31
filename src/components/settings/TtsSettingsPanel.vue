<template>
  <FluentCard class="settings-section">
    <h3 class="section-title">
      <FluentIcon icon="megaphone-24-regular" :width="20" />
      {{ lang === 'en' ? 'Voice announcement' : '语音播报' }}
    </h3>

    <div class="setting-row">
      <div class="setting-label-group">
        <span class="setting-label">{{ lang === 'en' ? 'Read the result aloud' : '点名结果语音播报' }}</span>
        <span class="setting-desc">
          {{ lang === 'en'
            ? 'After each draw, synthesize the picked names with the selected voice.'
            : '每次点名结束后，用选定的语音服务把抽中的名字读出来。' }}
        </span>
      </div>
      <FluentToggle
        :model-value="settings.ttsEnabled"
        :aria-label="lang === 'en' ? 'Voice announcement' : '语音播报'"
        @update:model-value="update('ttsEnabled', $event)"
      />
    </div>

    <Transition name="toggle-expand">
      <div v-if="settings.ttsEnabled" class="sub-setting tts-body">
        <div class="setting-row">
          <span class="setting-label">{{ lang === 'en' ? 'Provider' : '语音服务' }}</span>
          <FluentSelect
            :model-value="settings.ttsProvider"
            :options="providerOptions"
            width="240px"
            @update:model-value="onProviderChange"
          />
        </div>

        <div class="provider-note">
          <div class="provider-note-text">
            <strong>{{ currentProvider.name }}</strong>
            <span>{{ currentProvider.description[lang === 'en' ? 'en' : 'zh'] }}</span>
          </div>
          <FluentButton variant="subtle" size="sm" @click="openExternal(currentProvider.doc)">
            {{ lang === 'en' ? 'Docs' : '接口文档' }}
          </FluentButton>
        </div>

        <!-- Edge TTS -->
        <template v-if="settings.ttsProvider === 'edge'">
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice' : '音色' }}</span>
            <FluentSelect
              :model-value="settings.ttsEdgeVoice"
              :options="EDGE_VOICES"
              width="260px"
              @update:model-value="update('ttsEdgeVoice', $event)"
            />
          </div>
          <p class="tts-hint">{{ lang === 'en' ? 'Free, no key needed. If nothing plays, the network may be blocking the Edge speech endpoint.' : '免费且无需密钥。若完全没有声音，可能是网络无法连接到 Edge 语音服务。' }}</p>
        </template>

        <!-- Qwen TTS -->
        <template v-else-if="settings.ttsProvider === 'qwen'">
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">DashScope API Key</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Kept in local settings only, never uploaded.' : '只保存在本机设置里，不会上传。' }}</span>
            </div>
            <div v-if="settings.ttsQwenApiKey && editingKey !== 'qwen'" class="ttsKeyStatus">
              <span class="ttsKeyFilled">{{ lang === 'en' ? 'Key saved' : '已填写密钥' }}</span>
              <FluentButton variant="subtle" size="sm" @click="startKeyEdit('qwen')">{{ lang === 'en' ? 'Change' : '更改' }}</FluentButton>
              <FluentButton variant="subtle" size="sm" @click="removeKey('qwen')">{{ lang === 'en' ? 'Delete' : '删除' }}</FluentButton>
            </div>
            <div v-else class="ttsKeyEdit">
              <FluentInput
                :model-value="drafts.qwenKey"
                class="tts-secret-input"
                placeholder="sk-..."
                @update:model-value="drafts.qwenKey = $event"
                @enter="commitKey('qwen')"
              />
              <FluentButton variant="primary" size="sm" @click="commitKey('qwen')">{{ lang === 'en' ? 'Save' : '保存' }}</FluentButton>
              <FluentButton v-if="editingKey === 'qwen'" variant="subtle" size="sm" @click="cancelKeyEdit('qwen')">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Model' : '模型' }}</span>
            <FluentSelect :model-value="settings.ttsQwenModel" :options="QWEN_MODELS" width="220px" @update:model-value="update('ttsQwenModel', $event)" />
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice' : '音色' }}</span>
            <FluentSelect :model-value="settings.ttsQwenVoice" :options="QWEN_VOICES" width="260px" @update:model-value="update('ttsQwenVoice', $event)" />
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ lang === 'en' ? 'Cloned / custom voice' : '克隆音色 / 自定义音色' }}</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Qwen3-TTS and Qwen-Audio 3.1 support cloning; paste the cloned voice id here to override.' : 'Qwen3-TTS 与 Qwen-Audio 3.1 支持声音复刻，把克隆得到的 voice id 填在这里即可优先使用。' }}</span>
            </div>
            <FluentInput
              :model-value="drafts.qwenVoice"
              class="tts-text-input"
              :placeholder="lang === 'en' ? 'e.g. Cherry' : '例如 Cherry'"
              @update:model-value="drafts.qwenVoice = $event"
              @enter="commitKey('qwenVoice')"
              @blur="commitKey('qwenVoice')"
            />
          </div>
        </template>

        <!-- CosyVoice -->
        <template v-else-if="settings.ttsProvider === 'cosyvoice'">
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">DashScope API Key</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Kept in local settings only, never uploaded.' : '只保存在本机设置里，不会上传。' }}</span>
            </div>
            <div v-if="settings.ttsCosyApiKey && editingKey !== 'cosy'" class="ttsKeyStatus">
              <span class="ttsKeyFilled">{{ lang === 'en' ? 'Key saved' : '已填写密钥' }}</span>
              <FluentButton variant="subtle" size="sm" @click="startKeyEdit('cosy')">{{ lang === 'en' ? 'Change' : '更改' }}</FluentButton>
              <FluentButton variant="subtle" size="sm" @click="removeKey('cosy')">{{ lang === 'en' ? 'Delete' : '删除' }}</FluentButton>
            </div>
            <div v-else class="ttsKeyEdit">
              <FluentInput
                :model-value="drafts.cosyKey"
                class="tts-secret-input"
                placeholder="sk-..."
                @update:model-value="drafts.cosyKey = $event"
                @enter="commitKey('cosy')"
              />
              <FluentButton variant="primary" size="sm" @click="commitKey('cosy')">{{ lang === 'en' ? 'Save' : '保存' }}</FluentButton>
              <FluentButton v-if="editingKey === 'cosy'" variant="subtle" size="sm" @click="cancelKeyEdit('cosy')">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Model' : '模型' }}</span>
            <FluentSelect :model-value="settings.ttsCosyModel" :options="COSY_MODELS" width="220px" @update:model-value="update('ttsCosyModel', $event)" />
          </div>
          <p v-if="cosyNeedsCustomVoice" class="tts-hint">{{ lang === 'en' ? 'cosyvoice-v3.5 has no preset voices. Create a cloned or designed voice first, then paste its voice id below.' : 'cosyvoice-v3.5 不支持系统音色，请先做声音复刻或音色设计，再把得到的 voice id 填到下方「克隆音色编号」。' }}</p>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice' : '音色' }}</span>
            <FluentSelect :model-value="settings.ttsCosyVoice" :options="COSY_VOICES" width="280px" @update:model-value="update('ttsCosyVoice', $event)" />
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ lang === 'en' ? 'Cloned voice id' : '克隆音色编号' }}</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Use the voice id generated by CosyVoice cloning.' : '填入 CosyVoice 声音复刻后得到的声音编号，填写后优先。' }}</span>
            </div>
            <FluentInput
              :model-value="drafts.cosyVoice"
              class="tts-text-input"
              placeholder="cosyvoice-clone-..."
              @update:model-value="drafts.cosyVoice = $event"
              @enter="commitKey('cosyVoice')"
              @blur="commitKey('cosyVoice')"
            />
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ lang === 'en' ? 'Endpoint base' : '接口地址' }}</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Use your workspace host for cosyvoice-v3.' : '使用 cosyvoice-v3 时填业务空间专属域名。' }}</span>
            </div>
            <FluentInput
              :model-value="drafts.cosyBase"
              class="tts-text-input"
              placeholder="https://dashscope.aliyuncs.com"
              @update:model-value="drafts.cosyBase = $event"
              @enter="commitKey('cosyBase')"
              @blur="commitKey('cosyBase')"
            />
          </div>
        </template>

        <!-- MiMo -->
        <template v-else-if="settings.ttsProvider === 'mimo'">
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">MiMo API Key</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Kept in local settings only, never uploaded.' : '只保存在本机设置里，不会上传。' }}</span>
            </div>
            <div v-if="settings.ttsMimoApiKey && editingKey !== 'mimo'" class="ttsKeyStatus">
              <span class="ttsKeyFilled">{{ lang === 'en' ? 'Key saved' : '已填写密钥' }}</span>
              <FluentButton variant="subtle" size="sm" @click="startKeyEdit('mimo')">{{ lang === 'en' ? 'Change' : '更改' }}</FluentButton>
              <FluentButton variant="subtle" size="sm" @click="removeKey('mimo')">{{ lang === 'en' ? 'Delete' : '删除' }}</FluentButton>
            </div>
            <div v-else class="ttsKeyEdit">
              <FluentInput
                :model-value="drafts.mimoKey"
                class="tts-secret-input"
                placeholder="sk-..."
                @update:model-value="drafts.mimoKey = $event"
                @enter="commitKey('mimo')"
              />
              <FluentButton variant="primary" size="sm" @click="commitKey('mimo')">{{ lang === 'en' ? 'Save' : '保存' }}</FluentButton>
              <FluentButton v-if="editingKey === 'mimo'" variant="subtle" size="sm" @click="cancelKeyEdit('mimo')">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice mode' : '音色模式' }}</span>
            <FluentSelect :model-value="settings.ttsMimoMode" :options="mimoModeOptions" width="220px" @update:model-value="update('ttsMimoMode', $event)" />
          </div>
          <div v-if="settings.ttsMimoMode === 'preset'" class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice' : '预置音色' }}</span>
            <FluentSelect :model-value="settings.ttsMimoVoice" :options="MIMO_VOICES" width="240px" @update:model-value="update('ttsMimoVoice', $event)" />
          </div>
          <div v-else-if="settings.ttsMimoMode === 'clone'" class="clone-block">
            <div class="setting-row">
              <div class="setting-label-group">
                <span class="setting-label">{{ lang === 'en' ? 'Clone sample' : '克隆样本' }}</span>
                <span class="setting-desc">{{ sampleName || (lang === 'en' ? 'mp3 or wav, 10–30 seconds works best' : '支持 mp3 / wav，10–30 秒清晰人声效果最好') }}</span>
              </div>
              <div class="clone-actions">
                <FluentButton variant="secondary" size="sm" @click="pickSample">{{ lang === 'en' ? 'Choose audio' : '选择音频' }}</FluentButton>
                <FluentButton v-if="sampleName" variant="subtle" size="sm" @click="clearSample">{{ lang === 'en' ? 'Remove' : '移除' }}</FluentButton>
              </div>
            </div>
            <input ref="fileInput" class="hidden-file" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" @change="onFilePicked" />
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ settings.ttsMimoMode === 'design' ? (lang === 'en' ? 'Voice description (required)' : '声音描述（必填）') : (lang === 'en' ? 'Style prompt' : '风格指令') }}</span>
              <span class="setting-desc">{{ settings.ttsMimoMode === 'design'
                ? (lang === 'en' ? 'Describe the voice you want, e.g. a warm young teacher, slightly fast.' : '描述想要的声音，例如「温柔年轻的女老师，语速稍快」。')
                : (lang === 'en' ? 'Optional, e.g. warm and slow, like telling a story.' : '可选，例如「温和、稍慢，像在讲故事」。') }}</span>
            </div>
            <FluentInput
              :model-value="drafts.mimoStyle"
              class="tts-text-input"
              @update:model-value="drafts.mimoStyle = $event"
              @enter="commitKey('mimoStyle')"
              @blur="commitKey('mimoStyle')"
            />
          </div>
        </template>

        <!-- OpenAI compatible -->
        <template v-else-if="settings.ttsProvider === 'openai'">
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">API Key</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Kept in local settings only, never uploaded.' : '只保存在本机设置里，不会上传。' }}</span>
            </div>
            <div v-if="settings.ttsOpenaiApiKey && editingKey !== 'openai'" class="ttsKeyStatus">
              <span class="ttsKeyFilled">{{ lang === 'en' ? 'Key saved' : '已填写密钥' }}</span>
              <FluentButton variant="subtle" size="sm" @click="startKeyEdit('openai')">{{ lang === 'en' ? 'Change' : '更改' }}</FluentButton>
              <FluentButton variant="subtle" size="sm" @click="removeKey('openai')">{{ lang === 'en' ? 'Delete' : '删除' }}</FluentButton>
            </div>
            <div v-else class="ttsKeyEdit">
              <FluentInput
                :model-value="drafts.openaiKey"
                class="tts-secret-input"
                placeholder="sk-..."
                @update:model-value="drafts.openaiKey = $event"
                @enter="commitKey('openai')"
              />
              <FluentButton variant="primary" size="sm" @click="commitKey('openai')">{{ lang === 'en' ? 'Save' : '保存' }}</FluentButton>
              <FluentButton v-if="editingKey === 'openai'" variant="subtle" size="sm" @click="cancelKeyEdit('openai')">{{ lang === 'en' ? 'Cancel' : '取消' }}</FluentButton>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ lang === 'en' ? 'Base URL' : '接口地址' }}</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Any service implementing /audio/speech.' : '任何实现了 /audio/speech 的兼容服务都可以填这里。' }}</span>
            </div>
            <FluentInput
              :model-value="drafts.openaiBase"
              class="tts-text-input"
              placeholder="https://api.openai.com/v1"
              @update:model-value="drafts.openaiBase = $event"
              @enter="commitKey('openaiBase')"
              @blur="commitKey('openaiBase')"
            />
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Model' : '模型' }}</span>
            <FluentSelect :model-value="settings.ttsOpenaiModel" :options="OPENAI_MODELS" width="220px" @update:model-value="update('ttsOpenaiModel', $event)" />
          </div>
          <div class="setting-row">
            <span class="setting-label">{{ lang === 'en' ? 'Voice' : '音色' }}</span>
            <FluentSelect :model-value="settings.ttsOpenaiVoice" :options="OPENAI_VOICES" width="220px" @update:model-value="update('ttsOpenaiVoice', $event)" />
          </div>
          <div class="setting-row">
            <div class="setting-label-group">
              <span class="setting-label">{{ lang === 'en' ? 'Style instructions' : '风格指令' }}</span>
              <span class="setting-desc">{{ lang === 'en' ? 'Optional; gpt-4o-mini-tts understands natural-language style hints.' : '可选；gpt-4o-mini-tts 支持自然语言风格提示。' }}</span>
            </div>
            <FluentInput
              :model-value="drafts.openaiInstructions"
              class="tts-text-input"
              :placeholder="lang === 'en' ? 'e.g. warm, clear, slight smile' : '例如「温柔、清晰、带一点笑意」'"
              @update:model-value="drafts.openaiInstructions = $event"
              @enter="commitKey('openaiInstructions')"
              @blur="commitKey('openaiInstructions')"
            />
          </div>
        </template>

        <div class="setting-row">
          <div class="setting-label-group">
            <span class="setting-label">{{ lang === 'en' ? 'Speed' : '语速' }}</span>
            <span class="setting-desc">{{ lang === 'en' ? 'Only Edge TTS applies it; others follow the voice itself.' : '目前仅 Edge TTS 生效，其他服务以音色自带的节奏为准。' }}</span>
          </div>
          <div class="slider-row">
            <FluentSlider
              :model-value="settings.ttsRate"
              :min="-50"
              :max="100"
              :step="5"
              class="tts-slider"
              :show-value="false"
              :aria-label="lang === 'en' ? 'Speech speed' : '语速'"
              @update:model-value="update('ttsRate', $event)"
            />
            <span class="slider-value">{{ settings.ttsRate > 0 ? '+' : '' }}{{ settings.ttsRate }}%</span>
          </div>
        </div>

        <div class="setting-row">
          <span class="setting-label">{{ lang === 'en' ? 'Volume' : '音量' }}</span>
          <div class="slider-row">
            <FluentSlider
              :model-value="settings.ttsVolume"
              :min="0"
              :max="100"
              :step="5"
              class="tts-slider"
              :show-value="false"
              :aria-label="lang === 'en' ? 'Volume' : '音量'"
              @update:model-value="update('ttsVolume', $event)"
            />
            <span class="slider-value">{{ settings.ttsVolume }}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-label-group">
            <span class="setting-label">{{ lang === 'en' ? 'Announcement template' : '播报模板' }}</span>
            <span class="setting-desc">{{ lang === 'en' ? '{names} is replaced by the picked names. With several names, each one is spoken separately with a short pause.' : '{names} 会被替换成抽中的姓名。多人时分段合成，每个名字之间留一小段停顿。' }}</span>
          </div>
          <FluentInput
            :model-value="drafts.template"
            class="tts-text-input"
            :maxlength="60"
            @update:model-value="drafts.template = $event"
            @enter="commitKey('template')"
            @blur="commitKey('template')"
          />
        </div>

        <div class="cache-block">
          <div class="cache-head">
            <div class="cache-info">
              <span class="cache-stat">{{ cacheText }}</span>
              <span class="cache-sub">{{ cacheTargetText }}</span>
            </div>
            <div class="cache-actions">
              <FluentButton v-if="!cacheState.running" variant="secondary" size="sm" :disabled="!cacheTargets.length" @click="cacheAll">
                <FluentIcon icon="arrow-download-16-regular" :width="14" />
                {{ lang === 'en' ? 'Cache all' : '一键缓存全部' }}
              </FluentButton>
              <FluentButton v-else variant="subtle" size="sm" @click="cancelCache">
                {{ lang === 'en' ? 'Cancel' : '取消' }}
              </FluentButton>
              <FluentButton v-if="!cacheState.running && cacheInfo.count" variant="subtle" size="sm" @click="clearCache">
                {{ lang === 'en' ? 'Clear' : '清空' }}
              </FluentButton>
            </div>
          </div>
          <div v-if="cacheState.running" class="cache-progress">
            <div class="cache-bar"><span :style="{ width: `${progressPercent}%` }"></span></div>
            <span class="cache-progress-text">{{ cacheState.done }} / {{ cacheState.total }}</span>
          </div>
          <p v-if="cacheState.message" :class="['cache-message', { error: cacheState.error }]">{{ cacheState.message }}</p>
        </div>

        <div class="preview-row">
          <div class="preview-info">
            <span class="preview-text">{{ previewText }}</span>
            <span v-if="statusText" :class="['preview-status', { error: ttsService.state.status === 'error' }]">{{ statusText }}</span>
          </div>
          <div class="preview-actions">
            <FluentButton variant="secondary" size="sm" :disabled="ttsService.state.status === 'synthesizing'" @click="preview">
              <FluentIcon icon="play-16-regular" :width="14" />
              {{ lang === 'en' ? 'Preview' : '试听' }}
            </FluentButton>
            <FluentButton v-if="ttsService.state.status !== 'idle'" variant="subtle" size="sm" @click="ttsService.stop()">
              {{ lang === 'en' ? 'Stop' : '停止' }}
            </FluentButton>
          </div>
        </div>
      </div>
    </Transition>
  </FluentCard>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useSettingsStore } from '../../stores/settings.js'
import { useNamesStore } from '../../stores/names.js'
import { isTauri, tauriAPI } from '../../utils/tauriAPI.js'
import { openExternal } from '../../utils/openExternal.js'
import { ttsService } from '../../utils/tts/service.js'
import { audioCacheStats, clearAudioCache } from '../../utils/tts/audioCache.js'
import { buildBulkCacheTexts } from '../../utils/tts/segments.js'
import {
  COSY_MODELS,
  COSY_VOICES,
  EDGE_VOICES,
  MIMO_VOICES,
  OPENAI_MODELS,
  OPENAI_VOICES,
  QWEN_MODELS,
  QWEN_VOICES,
  TTS_PROVIDERS,
  buildAnnouncementText,
  providerMeta
} from '../../utils/tts/catalog.js'

const settingsStore = useSettingsStore()
const namesStore = useNamesStore()
const settings = computed(() => settingsStore.settings)
const lang = computed(() => settingsStore.settings.language)

const update = (key, value) => settingsStore.update(key, value)

const providerOptions = TTS_PROVIDERS.map(provider => ({ value: provider.id, label: provider.name }))
const currentProvider = computed(() => providerMeta(settings.value.ttsProvider))
const mimoModeOptions = computed(() => [
  { value: 'preset', label: lang.value === 'en' ? 'Preset voices' : '预置音色' },
  { value: 'clone', label: lang.value === 'en' ? 'Voice cloning' : '音色克隆' },
  { value: 'design', label: lang.value === 'en' ? 'Voice design' : '音色设计' }
])
const cosyNeedsCustomVoice = computed(() => String(settings.value.ttsCosyModel || '').startsWith('cosyvoice-v3.5'))

const drafts = reactive({
  // 密钥草稿始终从空开始：更改密钥时不回填原值，避免把已保存的密钥暴露在输入框里。
  qwenKey: '',
  qwenVoice: settings.value.ttsQwenCustomVoice || '',
  cosyKey: '',
  cosyVoice: settings.value.ttsCosyCustomVoice || '',
  cosyBase: settings.value.ttsCosyBaseUrl || '',
  mimoKey: '',
  mimoStyle: settings.value.ttsMimoStyle || '',
  openaiKey: '',
  openaiBase: settings.value.ttsOpenaiBaseUrl || '',
  openaiInstructions: settings.value.ttsOpenaiInstructions || '',
  template: settings.value.ttsTemplate || ''
})
const editingKey = ref('')
const keyDrafts = { qwen: 'qwenKey', cosy: 'cosyKey', mimo: 'mimoKey', openai: 'openaiKey' }
const keySettings = {
  qwen: 'ttsQwenApiKey',
  cosy: 'ttsCosyApiKey',
  mimo: 'ttsMimoApiKey',
  openai: 'ttsOpenaiApiKey'
}

function startKeyEdit(name) {
  if (!keyDrafts[name]) return
  editingKey.value = name
  drafts[keyDrafts[name]] = ''
}

function removeKey(name) {
  if (!keySettings[name]) return
  settingsStore.update(keySettings[name], '')
  drafts[keyDrafts[name]] = ''
  editingKey.value = ''
  // 只停掉正在播的这条；已经合成过的语音留在缓存里，删 Key 后照样能播。
  ttsService.stop()
}

function cancelKeyEdit(name) {
  if (!keyDrafts[name]) return
  drafts[keyDrafts[name]] = ''
  editingKey.value = ''
}
const sampleName = ref('')
watch(() => settings.value.ttsProvider, () => { ttsService.stop() })

const draftMap = {
  qwen: ['qwenKey', 'ttsQwenApiKey'],
  qwenVoice: ['qwenVoice', 'ttsQwenCustomVoice'],
  cosy: ['cosyKey', 'ttsCosyApiKey'],
  cosyVoice: ['cosyVoice', 'ttsCosyCustomVoice'],
  cosyBase: ['cosyBase', 'ttsCosyBaseUrl'],
  mimo: ['mimoKey', 'ttsMimoApiKey'],
  mimoStyle: ['mimoStyle', 'ttsMimoStyle'],
  openai: ['openaiKey', 'ttsOpenaiApiKey'],
  openaiBase: ['openaiBase', 'ttsOpenaiBaseUrl'],
  openaiInstructions: ['openaiInstructions', 'ttsOpenaiInstructions'],
  template: ['template', 'ttsTemplate']
}

function commitKey(name) {
  const entry = draftMap[name]
  if (!entry) return
  const [draftKey, settingKey] = entry
  const value = String(drafts[draftKey] ?? '').trim()
  const isKey = Object.prototype.hasOwnProperty.call(keyDrafts, name)
  if (isKey && !value) {
    // 更改密钥时留空 = 取消，绝不能把已保存的密钥清掉。
    drafts[draftKey] = ''
    if (editingKey.value === name) editingKey.value = ''
    return
  }
  drafts[draftKey] = value
  if (settings.value[settingKey] !== value) settingsStore.update(settingKey, value)
  if (isKey) editingKey.value = ''
}

function onProviderChange(value) {
  ttsService.stop()
  update('ttsProvider', value)
}

const cacheInfo = reactive({ count: 0, bytes: 0 })
const cacheText = computed(() => {
  if (!cacheInfo.count) return lang.value === 'en' ? 'No cached audio yet' : '还没有缓存的语音'
  const mb = cacheInfo.bytes / (1024 * 1024)
  const size = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(cacheInfo.bytes / 1024))} KB`
  return lang.value === 'en'
    ? `${cacheInfo.count} clips · ${size}, still playable without an API key`
    : `${cacheInfo.count} 条 · ${size}，删除 API Key 后仍可播放`
})

async function refreshCacheInfo() {
  try {
    Object.assign(cacheInfo, await audioCacheStats())
  } catch {}
}

async function clearCache() {
  await clearAudioCache()
  ttsService.clearCache()
  await refreshCacheInfo()
}

const cacheState = reactive({ running: false, done: 0, total: 0, failed: 0, message: '', error: false })
const progressPercent = computed(() => cacheState.total ? Math.round(cacheState.done / cacheState.total * 100) : 0)

// 名单里所有可能被念到的名字：学生姓名 + 小组名称。
const cacheNames = computed(() => {
  const names = []
  for (const person of namesStore.currentNames || []) {
    const name = String(person?.cn || '').trim()
    if (name) names.push(name)
  }
  for (const group of namesStore.currentList?.groups || []) {
    const name = String(group?.name || '').trim()
    if (name) names.push(name)
  }
  return [...new Set(names)]
})

// 单人的整句、多人分段的「前缀 + 名字」与单独名字都会在点名时用到，一并预热。
const cacheTargets = computed(() => buildBulkCacheTexts(settings.value.ttsTemplate, cacheNames.value))

const cacheTargetText = computed(() => {
  const people = (namesStore.currentNames || []).filter(person => String(person?.cn || '').trim()).length
  const groups = (namesStore.currentList?.groups || []).filter(group => String(group?.name || '').trim()).length
  if (!people && !groups) return lang.value === 'en' ? 'This list has no names yet' : '当前名单里还没有名字'
  const source = lang.value === 'en'
    ? `${people} people${groups ? ` + ${groups} groups` : ''} in this list`
    : `当前名单 ${people} 人${groups ? ` + ${groups} 个小组` : ''}`
  return lang.value === 'en'
    ? `${source} · ${cacheTargets.value.length} clips to warm`
    : `${source} · 共 ${cacheTargets.value.length} 条语音`
})

function commitTtsDrafts() {
  for (const name of Object.keys(draftMap)) commitKey(name)
}

async function cacheAll() {
  commitTtsDrafts()
  const texts = cacheTargets.value
  if (!texts.length) {
    cacheState.error = true
    cacheState.message = lang.value === 'en' ? 'Nothing to cache in this list.' : '当前名单里没有可缓存的名字。'
    return
  }
  cacheState.running = true
  cacheState.done = 0
  cacheState.total = texts.length
  cacheState.failed = 0
  cacheState.message = ''
  cacheState.error = false
  try {
    const result = await ttsService.prefetch(texts, settings.value, {
      onProgress: progress => {
        cacheState.done = progress.done
        cacheState.total = progress.total
        cacheState.failed = progress.failed
      }
    })
    if (result.cancelled) {
      cacheState.message = lang.value === 'en'
        ? `Cancelled at ${cacheState.done}/${result.total}`
        : `已取消，完成 ${cacheState.done}/${result.total} 条`
      cacheState.error = false
    } else if (result.failed) {
      cacheState.error = true
      cacheState.message = lang.value === 'en'
        ? `${result.failed} of ${result.total} failed: ${result.error}`
        : `${result.total} 条里有 ${result.failed} 条失败：${result.error}`
    } else {
      cacheState.message = lang.value === 'en'
        ? `Ready: ${result.total} clips (${result.generated} new, ${result.cached} already cached)`
        : `已就绪：共 ${result.total} 条（新生成 ${result.generated}，命中 ${result.cached}）`
    }
  } finally {
    cacheState.running = false
    await refreshCacheInfo()
  }
}

function cancelCache() {
  ttsService.stopPrefetch()
}

refreshCacheInfo()
watch(() => ttsService.state.status, status => {
  if (status === 'idle') refreshCacheInfo()
})

const previewText = computed(() => {
  const picks = (namesStore.currentNames || []).slice(0, 2).map(person => person.cn).filter(Boolean)
  const names = picks.length ? picks : [lang.value === 'en' ? 'Alex' : '张三']
  return buildAnnouncementText(settings.value.ttsTemplate, names)
})

const statusText = computed(() => {
  const status = ttsService.state.status
  if (status === 'synthesizing') return lang.value === 'en' ? 'Synthesizing…' : '正在合成…'
  if (status === 'playing') return lang.value === 'en' ? 'Playing…' : '正在播放…'
  if (status === 'error') return ttsService.state.error
  return ''
})

async function preview() {
  commitTtsDrafts()
  await ttsService.preview(previewText.value, settings.value).catch(() => {})
}

const fileInput = ref(null)

async function loadSampleMeta() {
  const sample = await ttsService.loadSample()
  sampleName.value = sample?.name || ''
}

loadSampleMeta()

async function pickSample() {
  // Android WebView 自带文件选择器；原生 plugin_select_file 目前只适用于桌面，
  // 手机上直接走 <input type="file">，音色克隆样本也能选。
  if (!isTauri() || /Android/i.test(navigator.userAgent)) {
    fileInput.value?.click()
    return
  }
  try {
    const picked = await tauriAPI.pluginSelectFile(['mp3', 'wav'])
    if (!picked?.success || picked.cancelled) return
    await applySample(picked)
  } catch (error) {
    ttsService.state.status = 'error'
    ttsService.state.error = error?.message || String(error)
  }
}

async function onFilePicked(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (file.size > 8 * 1024 * 1024) {
    ttsService.state.status = 'error'
    ttsService.state.error = lang.value === 'en' ? 'Sample must be under 8 MB' : '样本文件不能超过 8 MB'
    return
  }
  const buffer = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let index = 0; index < buffer.length; index += 0x8000) {
    binary += String.fromCharCode(...buffer.subarray(index, index + 0x8000))
  }
  await applySample({ name: file.name, base64: btoa(binary) })
}

async function applySample(picked) {
  const name = picked.name || 'sample.mp3'
  if (picked.size && picked.size > 8 * 1024 * 1024) {
    ttsService.state.status = 'error'
    ttsService.state.error = lang.value === 'en' ? 'Sample must be under 8 MB' : '样本文件不能超过 8 MB'
    return
  }
  if (!picked.base64) return
  const mime = /\.wav$/i.test(name) ? 'audio/wav' : 'audio/mpeg'
  await ttsService.saveSample({ name, mime, base64: picked.base64 })
  sampleName.value = name
  // 克隆样本换了，旧的合成结果就不能再复用。
  await clearAudioCache()
  ttsService.clearCache()
  await refreshCacheInfo()
}

async function clearSample() {
  await ttsService.saveSample(null)
  sampleName.value = ''
  await clearAudioCache()
  ttsService.clearCache()
  await refreshCacheInfo()
}
</script>

<style scoped>
.settings-section { margin-bottom: 16px; }
.section-title { font-size: 16px; font-weight: 600; color: var(--text-primary); margin-bottom: 16px; display: flex; align-items: center; gap: 8px; }
.setting-row { display: flex; align-items: center; justify-content: space-between; padding: 8px 0; gap: 16px; }
.setting-label { font-size: 14px; color: var(--text-secondary); }
.setting-label-group { display: flex; flex-direction: column; gap: 2px; }
.setting-desc { font-size: 12px; color: var(--text-muted); }
.sub-setting { padding-left: 16px; border-left: 2px solid var(--accent-200); margin-left: 0; }
.tts-body { display: flex; flex-direction: column; }
.provider-note {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin: 4px 0 8px; padding: 10px 12px; border-radius: var(--radius-sm);
  background: var(--bg-subtle); border: 1px solid var(--border-subtle);
}
.provider-note-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.provider-note-text strong { font-size: 13px; color: var(--text-primary); }
.provider-note-text span { font-size: 12px; color: var(--text-muted); line-height: 1.5; }
.tts-hint { margin: 2px 0 6px; font-size: 12px; color: var(--text-muted); line-height: 1.55; }
.tts-secret-input { width: 260px; }
.ttsKeyEdit { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; }
.ttsKeyStatus { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px; }
.ttsKeyFilled { font-size: 13px; color: var(--text-secondary); }
.tts-text-input { width: 260px; }
.slider-row { display: flex; align-items: center; gap: 10px; width: 260px; }
.tts-slider { flex: 1; min-width: 0; }
.slider-value { font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; min-width: 44px; text-align: right; }
.clone-block { padding: 4px 0; }
.clone-actions { display: flex; align-items: center; gap: 8px; }
.hidden-file { display: none; }
.cache-block {
  margin: 6px 0 2px; padding: 10px 12px;
  border: 1px solid var(--border-subtle); border-radius: var(--radius-sm);
  background: var(--bg-subtle);
}
.cache-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cache-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cache-stat { font-size: 13px; color: var(--text-primary); }
.cache-sub { font-size: 12px; color: var(--text-muted); }
.cache-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.cache-progress { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.cache-bar { flex: 1; height: 6px; border-radius: 999px; background: var(--border-default); overflow: hidden; }
.cache-bar span { display: block; height: 100%; background: var(--accent); transition: width 0.2s ease; }
.cache-progress-text { font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.cache-message { margin: 8px 0 0; font-size: 12px; line-height: 1.5; color: var(--text-muted); }
.cache-message.error { color: var(--danger, #c42b1c); }
.preview-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border-default);
}
.preview-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.preview-text { font-size: 13px; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.preview-status { font-size: 12px; color: var(--text-muted); }
.preview-status.error { color: var(--danger, #c42b1c); }
.preview-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }

.toggle-expand-enter-active { animation: tts-toggle-in 0.25s cubic-bezier(0.1, 0.9, 0.2, 1); }
.toggle-expand-leave-active { animation: tts-toggle-in 0.15s ease-in reverse; }
@keyframes tts-toggle-in {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 760px) {
  .setting-row { align-items: stretch; flex-direction: column; gap: 8px; }
  .setting-row:has(> .fluent-toggle) { align-items: center; flex-direction: row; }
  .tts-secret-input, .tts-text-input, .slider-row { width: 100%; }
  .cache-head { flex-wrap: wrap; }
}
</style>
