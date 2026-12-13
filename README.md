# Cyreneの随机点名器

[![Release](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/build-release.yml/badge.svg)](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/build-release.yml)[![Deploy to Cloudflare Pages](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/deploy-cloudflare.yml/badge.svg)](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/deploy-cloudflare.yml)[![Publish Plugin SDK Package](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/plugin-sdk-release.yaml/badge.svg)](https://github.com/StarCyrene/CyreneNameRoller/actions/workflows/plugin-sdk-release.yaml)

[![zread](https://img.shields.io/badge/Ask_Zread-_.svg?style=for-the-badge&color=00b0aa&labelColor=000000&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTQuOTYxNTYgMS42MDAxSDIuMjQxNTZDMS44ODgxIDEuNjAwMSAxLjYwMTU2IDEuODg2NjQgMS42MDE1NiAyLjI0MDFWNC45NjAxQzEuNjAxNTYgNS4zMTM1NiAxLjg4ODEgNS42MDAxIDIuMjQxNTYgNS42MDAxSDQuOTYxNTZDNS4zMTUwMiA1LjYwMDEgNS42MDE1NiA1LjMxMzU2IDUuNjAxNTYgNC45NjAxVjIuMjQwMUM1LjYwMTU2IDEuODg2NjQgNS4zMTUwMiAxLjYwMDEgNC45NjE1NiAxLjYwMDFaIiBmaWxsPSIjZmZmIi8%2BCjxwYXRoIGQ9Ik00Ljk2MTU2IDEwLjM5OTlIMi4yNDE1NkMxLjg4ODEgMTAuMzk5OSAxLjYwMTU2IDEwLjY4NjQgMS42MDE1NiAxMS4wMzk5VjEzLjc1OTlDMS42MDE1NiAxNC4xMTM0IDEuODg4MSAxNC4zOTk5IDIuMjQxNTYgMTQuMzk5OUg0Ljk2MTU2QzUuMzE1MDIgMTQuMzk5OSA1LjYwMTU2IDE0LjExMzQgNS42MDE1NiAxMy43NTk5VjExLjAzOTlDNS42MDE1NiAxMC42ODY0IDUuMzE1MDIgMTAuMzk5OSA0Ljk2MTU2IDEwLjM5OTlaIiBmaWxsPSIjZmZmIi8%2BCjxwYXRoIGQ9Ik0xMy43NTg0IDEuNjAwMUgxMS4wMzg0QzEwLjY4NSAxLjYwMDEgMTAuMzk4NCAxLjg4NjY0IDEwLjM5ODQgMi4yNDAxVjQuOTYwMUMxMC4zOTg0IDUuMzEzNTYgMTAuNjg1IDUuNjAwMSAxMS4wMzg0IDUuNjAwMUgxMy43NTg0QzE0LjExMTkgNS42MDAxIDE0LjM5ODQgNS4zMTM1NiAxNC4zOTg0IDQuOTYwMVYyLjI0MDFDMTQuMzk4NCAxLjg4NjY0IDE0LjExMTkgMS42MDAxIDEzLjc1ODQgMS42MDAxWiIgZmlsbD0iI2ZmZiIvPgo8cGF0aCBkPSJNNCAxMkwxMiA0TDQgMTJaIiBmaWxsPSIjZmZmIi8%2BCjxwYXRoIGQ9Ik00IDEyTDEyIDQiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIxLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgo8L3N2Zz4K&logoColor=ffffff)](https://zread.ai/Cyrene2008/CyreneNameRoller) 在Zread查看本项目的详细分析文档
## <p><a href="https://aiwb.smart-teach.cn/project/3efc8fec6410"><img width="32" height="32" alt="image" src="https://github.com/user-attachments/assets/e0faf9bb-55e5-4e27-bea5-a4f5a4061b2e" />Awesome IWB收录项目</a></p>


基于 Vue 3 + Tauri 的随机点名应用，覆盖 Windows / Linux / Android / Web 四端，采用 Windows 11 Fluent Design 设计语言。

下载客户端 → [Releases](https://github.com/StarCyrene/CyreneNameRoller/releases/latest)

> [!CAUTION]
> 自 v26.1 起仅提供 Web 与 Tauri 版本更新及 Tauri Release
> 
> 本项目使用了 [Vue Fluent Widgets](https://fluent.cyrene.hk) 作为Fluent组件库，这是一个MIT协议的组件库，Copyright (C) Cyrene2008


在线使用→ [立即使用](https://xn--web-t33et1i480d.xn--8hvv1o.cn/)

## 开发计划

- [x] 核心功能转移到Vue
- [x] 重构FluentDesignUI
- [x] 抽取记录
- [x] 更新功能
- [x] 公平平衡算法优化
- [x] 小组管理功能
- [x] 桌面端后台常驻
- [x] 抽奖模式
- [x] [插件系统(点击查看插件模板)](https://github.com/Cyrene2008/CyreneNameRoller-Plugin-Template)
- [x] 积分系统（点名后点击加分、光荣榜、积分历史、手动管理、多套分组表）
- [x] 多平台支持
  - [x] Windows10+
  - [x] Web
  - [x] Android 9+（正式支持，仅提供 universal APK）
  - [x] Linux(早期测试阶段，不作稳定性和性能保证，Linux平台仍然建议先使用Web版)
- [x] 悬浮窗启动
- [x] 语音播报（CosyVoice / Qwen / MiMo / OpenAI 兼容 / Edge TTS）
- [x] 指针绘制特效
- [ ] 更多功能正在路上♪

## 插件SDK

安装插件SDK
```
npm i @starcyrene/cyrene-name-roller
```

[点击查看插件模板，从模板开始创建您的插件](https://github.com/Cyrene2008/CyreneNameRoller-Plugin-Template)

## 功能

Dock 中的 **Roller** 是点名入口。在页面底部可切换八个工具，旧版翻牌链接仍然有效。

| 工具 | 适合什么时候用 |
| --- | --- |
| 滚动点名 / 翻牌点名 | 快速叫一人或多人，或请同学亲手翻牌；翻牌托盘按名单保存。 |
| 转盘点名 | 点一下转盘抽一人，指针停在实际抽中的人所在的扇区。 |
| 光轨穿梭 | 自选人数，一次抽齐不重复的姓名，投屏时可一起或逐个揭晓。关闭动效后直接显示。 |
| 座次寻光 | 按名单直接点名，临时缺席的人可以跳过。想按座位投屏时，再从 Excel 粘贴座位表，预览后生效。 |
| 流萤传灯 | 每传一次灯，才抽取并记录一位本轮没接过灯的人；适合轮流发言。 |
| 花笺藏名 | 把抽中的名字藏在字格里，按线索猜、逐字揭开，或直接看答案。每局只点一次名。 |
| 连星成诗 | 临时随机分组，组间人数最多差一人，可以复制结果，不改常设小组、不记点名。 |

**随机点名**
- 单人/多人模式，禁止重复（不放回抽取）
- 平衡算法：被抽中次数越少，下次概率越高
- 彩虹名称动画、English Mode

**翻牌点名**
- 3D 翻转卡牌动画
- 一键多抽（自动洗牌+翻牌）
- 收牌历史持久化、名单实时切换

**数据管理**
- 数据统计：抽取次数、概率、平衡概率
- 抽取记录：姓名、名单、来源、时间
- 名单管理：CRUD、批量删除（10秒撤销）、CSV/JSON 自动识别导入与可选格式导出
- 小组绑定随名单文件完整导入导出，人员 UUID 保持稳定
- SHA-256 密码保护

**二维码同步**
- 在电脑的名单页点击「同步到手机」，可切换发送当前人员名单、当前奖品单或完整备份。默认 10 FPS，可手动调节到 3–30 FPS；漏扫的帧会在循环播放中补齐。
- 在 Android App 或 HTTPS 手机网页打开「扫码接收」并允许相机访问。名单和奖品单会新增并选中；完整备份须验证本机数据操作密码、确认覆盖。两台设备无需连同一网络。
- 手机相机支持连续对焦、点按对焦与最高 1080p 采集；完整备份较大时可以适度提高帧率，进度不稳就调低。

**语音播报**
- 支持百炼 CosyVoice v3.5 / v2、Qwen-Audio / Qwen3-TTS、小米 MiMo、OpenAI 兼容接口与 Edge TTS
- CosyVoice 与 MiMo 支持音色克隆，MiMo 支持声音设计；可试听、调语速/音量，自定义朗读模板
- API Key 保存在本机加密数据中，可随时更改或删除；网页端走 HTTPS 直连，桌面/手机端走原生转发
- 多人抽中时分段组装：前缀只念一次，逐个名字之间留停顿，最后收尾；名单很长也不会被接口字数上限截断
- 合成好的语音在本机缓存，删掉 API Key 或重启后仍能播放已缓存的结果
- 语音播报遵循公平抽取的同一份事务结果，抽到谁读谁，不会重复播报

**指针特效**
- 页面切换与点名揭晓时播放指针绘制动画，速度可调、可静音
- 可隐藏后台光标指针，配合缩放（50%–200%）使用时保持与控件对齐
- 遵循系统“减少动态效果”，无障碍场景自动降级

**个性化**
- UI 缩放（50%-200%）、名字字体大小调整
- 桃粉、Windows Fluent 与智能生成的自定义浅/深主题
- 深色/浅色模式、中/英文切换、自动停止与多种结果强调动画
- 额外语言（Beta）：日本語、한국어、繁體中文、Français、Deutsch、Español、Русский、Português、Italiano、Tiếng Việt
- 额外语言由 Microsoft Edge 翻译界面文字；名单、奖品与记录会跳过翻译，不发送给翻译服务。译文加密缓存在本机，断网时优先使用缓存
- translate.js（MIT）随应用本地打包并通过 SHA-256 校验，不从 CDN 加载

**插件系统**
- 支持在线安装、更新、卸载、启用和禁用 `.cnrp` 插件
- 插件可贡献独立 Dock 大型页面、宿主原生 Fluent 设置页面、动画包与 Canvas/WebGL 视觉层
- Web/Tauri 使用同一套权限化能力桥接，不支持的平台操作会明确降级
- 名单、抽取历史、统计与公平平衡参数以只读快照提供；新玩法只能通过宿主 `draw.execute` 发起抽取
- 抽取结果始终由宿主 CAF/安全随机逻辑决定，统计和历史只能由宿主追加，插件不能指定结果、改写或删除既有数据
- [官方插件模板、Fluent 组件画廊与 API 文档](https://github.com/Cyrene2008/CyreneNameRoller-Plugin-Template)

## 页面展示

示例名单：昔涟 Cyrene · 遐蝶 Castorice · 那刻夏 Anaxa

<p>
  <img src="docs/screenshots/roller.png" alt="滚动点名工作台" width="49%" />
  <img src="docs/screenshots/lottery.png" alt="抽奖模式" width="49%" />
</p>
<p>
  <img src="docs/screenshots/mobile.png" alt="Android 端滚动点名" width="32%" />
  <img src="docs/screenshots/mobile-drawer.png" alt="Android 端导航抽屉" width="32%" />
  <img src="docs/screenshots/voice.png" alt="语音播报设置" width="32%" />
</p>

## 从源码开发

### 环境要求

- Node.js 22
- Bun 1.3.14
- Rust stable
- [Tauri 2 对应平台的系统依赖](https://v2.tauri.app/start/prerequisites/)

```bash
git clone https://github.com/StarCyrene/CyreneNameRoller.git
cd CyreneNameRoller
bun install
bun run dev
```

启动 Tauri 桌面客户端：

```bash
bun run tauri:dev
```

### 构建

构建 Web 版本：

```bash
bun run build
```

构建 Tauri 客户端：

```bash
bun run tauri:build
```

桌面安装包位于 `target/release/bundle/`。

安装 Android SDK / NDK、JDK 与对应 Rust 目标后，可构建 Android 9+ 测试 APK：

```bash
bun run tauri android build --apk --debug
```

APK 位于 `src-tauri/gen/android/app/build/outputs/apk/`。真机测试时使用已更新的 Android System WebView。

## 技术栈

Vue 3 + Vite + Tauri + Pinia + Vue Router + @iconify/vue (Fluent UI Icons)

## 许可证

[GPL-3.0](LICENSE)
