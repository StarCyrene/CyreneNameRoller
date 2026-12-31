import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAnnouncementText, DEFAULT_TTS_TEMPLATE, TTS_PROVIDER_IDS, voiceOptions } from '../src/utils/tts/catalog.js'
import { buildAnnouncementSegments, buildBulkCacheTexts, splitAnnouncementTemplate } from '../src/utils/tts/segments.js'
import { normalizeTtsSettings } from '../src/utils/tts/preferences.js'
import { generateSecMsGec } from '../src/utils/tts/gec.js'

test('builds the announcement text from the template', () => {
  assert.equal(buildAnnouncementText(DEFAULT_TTS_TEMPLATE, ['张三']), '请 张三')
  assert.equal(buildAnnouncementText('有请 {names} 同学', ['张三', '李四']), '有请 张三、李四 同学')
  assert.equal(buildAnnouncementText('{names}', ['王五']), '王五')
  assert.equal(buildAnnouncementText('', ['王五']), '请 王五')
  assert.equal(buildAnnouncementText('请 {names}', []), '')
  assert.equal(buildAnnouncementText('请 {names}', ['', null, '赵六']), '请 赵六')
})

test('falls back to the default template without a placeholder', () => {
  assert.equal(buildAnnouncementText('点名结果', ['钱七']), '点名结果 钱七')
})

test('splits the announcement template around the names placeholder', () => {
  assert.deepEqual(splitAnnouncementTemplate('恭喜{names}被抽中啦~'), {
    prefix: '恭喜',
    suffix: '被抽中啦~',
    hasPlaceholder: true
  })
  assert.deepEqual(splitAnnouncementTemplate('{names}'), { prefix: '', suffix: '', hasPlaceholder: true })
  assert.deepEqual(splitAnnouncementTemplate('点名结果'), {
    prefix: '点名结果',
    suffix: '',
    hasPlaceholder: false
  })
})

test('assembles one segment per name with a pause between them', () => {
  assert.deepEqual(
    buildAnnouncementSegments('恭喜{names}被抽中啦~', ['张三', '李四', '王五'], { pauseMs: 400 }),
    [
      { text: '恭喜张三', pauseAfter: 400 },
      { text: '李四', pauseAfter: 400 },
      { text: '王五', pauseAfter: 400 },
      { text: '被抽中啦~', pauseAfter: 0 }
    ]
  )
  assert.deepEqual(
    buildAnnouncementSegments('恭喜{names}被抽中啦~', ['张三'], { pauseMs: 400 }),
    [{ text: '恭喜张三被抽中啦~', pauseAfter: 0 }]
  )
})

test('keeps names readable when the template has no placeholder', () => {
  assert.deepEqual(
    buildAnnouncementSegments('点名结果', ['甲', '乙'], { pauseMs: 0 }),
    [
      { text: '点名结果甲', pauseAfter: 0 },
      { text: '乙', pauseAfter: 0 }
    ]
  )
  assert.deepEqual(buildAnnouncementSegments('恭喜{names}被抽中啦~', ['', null, '赵六']), [
    { text: '恭喜赵六被抽中啦~', pauseAfter: 0 }
  ])
})

test('adds a space after latin prefixes such as "Congratulations, {names}"', () => {
  assert.deepEqual(
    buildAnnouncementSegments('Congratulations, {names}!', ['Alex', 'Bella'], { pauseMs: 300 }),
    [
      { text: 'Congratulations, Alex', pauseAfter: 300 },
      { text: 'Bella!', pauseAfter: 0 }
    ]
  )
})

test('lists every text needed to bulk cache announcements', () => {
  assert.deepEqual(
    buildBulkCacheTexts('恭喜{names}被抽中啦~', ['张三', '李四']),
    [
      '恭喜张三被抽中啦~',
      '恭喜张三',
      '张三',
      '恭喜李四被抽中啦~',
      '恭喜李四',
      '李四',
      '被抽中啦~'
    ]
  )
})

test('dedupes bulk cache texts and covers punctuation suffixes', () => {
  assert.deepEqual(buildBulkCacheTexts('{names}', ['张三', '李四']), ['张三', '李四'])
  assert.deepEqual(
    buildBulkCacheTexts('Congratulations, {names}!', ['Alex', 'Bella']),
    [
      'Congratulations, Alex!',
      'Congratulations, Alex',
      'Alex',
      'Alex!',
      'Congratulations, Bella!',
      'Congratulations, Bella',
      'Bella',
      'Bella!'
    ]
  )
  assert.deepEqual(buildBulkCacheTexts('点名结果', ['甲']), ['点名结果 甲', '点名结果甲', '甲'])
  assert.deepEqual(buildBulkCacheTexts('恭喜{names}被抽中啦~', ['', null, '赵六']), [
    '恭喜赵六被抽中啦~',
    '恭喜赵六',
    '赵六',
    '被抽中啦~'
  ])
  assert.deepEqual(buildBulkCacheTexts('恭喜{names}被抽中啦~', []), [])
})

test('normalizes tts preferences', () => {
  const normalized = normalizeTtsSettings({
    ttsEnabled: 'yes',
    ttsProvider: 'unknown',
    ttsRate: 999,
    ttsVolume: -20,
    ttsMimoMode: 'clone',
    ttsTemplate: ''
  })
  assert.equal(normalized.ttsEnabled, false)
  assert.equal(normalized.ttsProvider, 'edge')
  assert.equal(normalized.ttsRate, 100)
  assert.equal(normalized.ttsVolume, 0)
  assert.equal(normalized.ttsMimoMode, 'clone')
  assert.equal(normalized.ttsTemplate, DEFAULT_TTS_TEMPLATE)
})

test('exposes curated voice options for every provider', () => {
  for (const provider of TTS_PROVIDER_IDS) {
    const options = voiceOptions(provider)
    assert.ok(options.length > 0, provider)
    assert.ok(options.every(option => option.value && option.label), provider)
  }
})

test('derives the Edge TTS Sec-MS-GEC token', () => {
  assert.equal(
    generateSecMsGec(1700000000),
    '2CD23A2CA0B2595A-F3C846C370E05F9CC83ACC5F995C5F5D87A4D0F14CE8936A0F902E64099E38A2'
  )
  assert.equal(
    generateSecMsGec(1764340000.0),
    'F7F3D7B54201ECE0-CF5B4516AE101451064F7ABC04DC03C0C82FDC923B793EC299688B8C5FF86311'
  )
  assert.match(generateSecMsGec(), /^[0-9A-F]{16}-[0-9A-F]{64}$/)
})

test('upgrades provider media URLs to https for browser playback', async () => {
  const { secureMediaUrl } = await import('../src/utils/tts/http.js')
  assert.equal(
    secureMediaUrl('http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/prod/a.mp3'),
    'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/prod/a.mp3'
  )
  assert.equal(secureMediaUrl('https://example.com/a.mp3'), 'https://example.com/a.mp3')
  assert.equal(secureMediaUrl(''), '')
})
