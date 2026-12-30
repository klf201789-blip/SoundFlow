<div align="center">
  <img src="build/icon.png" width="88" height="88" alt="SoundFlow Logo" />
  <h1>SoundFlow</h1>
  <p><strong>专为视频剪辑师与内容创作者打造的本地音效与配乐素材库</strong></p>
  <p>原地零占用索引 · 60fps 悬停即试听 · 灵动岛波形毫秒级截取 · 一键拖入剪映 / PR / 达芬奇 / FCPX</p>
  <p>
    <img src="https://img.shields.io/badge/version-1.2.6-2563eb?style=flat-square" alt="Version 1.2.6" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-0f172a?style=flat-square" alt="Windows & macOS" />
    <img src="https://img.shields.io/badge/FFmpeg-内置开箱即用-10b981?style=flat-square" alt="Bundled FFmpeg" />
    <img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="MIT License" />
  </p>
</div>

---

[![SoundFlow 宣传片预览，点击下载完整视频](docs/soundflow-v6.webp)](https://github.com/klf201789-blip/SoundFlow/releases/download/v1.2.6/SoundFlow-V6-1080p.mp4)

<p align="center">
  <strong>下载完整宣传片</strong> · <a href="https://github.com/klf201789-blip/SoundFlow/releases/download/v1.2.6/SoundFlow-V6-1080p.mp4">1080p</a> / <a href="https://github.com/klf201789-blip/SoundFlow/releases/download/v1.2.6/SoundFlow-V6-4K.mp4">4K</a> · 1 分 46.5 秒 · 60 帧 · 可选中文字幕
  <br />
  <a href="docs/preview.png">查看纯净白界面大图</a>
</p>

## 核心特性

- **原地索引 · 零额外硬盘占用**  
  直接关联电脑里现有的音效/BGM 文件夹，不复制、不移动、不修改你的任何原始音频文件，万级曲库秒速检索。
- **鼠标悬停即试听 + 60fps 对称波形预览**  
  开启「悬停试听」后，鼠标滑过卡片即可即时试听并推进实时波形进度，虚拟列表架构在数千条素材下依然保持低内存与满帧顺滑。
- **剪辑场景细分分类 + 拼音/备注多维搜索**  
  内置 **6 大剪辑分组、30 个常用细分标签**（转场 Whoosh、重音 Impact、上升 Riser、综艺花字、UI 科技、环境拟音、氛围 BGM 等），支持为每条音效记录「使用场景备注」，顶部搜索框支持**关键词、拼音全拼/首字母、`#标签`、`备注:场景`** 秒搜。
- **灵动岛悬浮试听 & 毫秒级片段截取**  
  点选音频自动从底部灵动岛展开完整波形工作台，支持框选入出点（`I` / `O`）、选区循环试听、`0.1s–1.0s` 淡入淡出，内置静态 FFmpeg 引擎，开箱即用无需配置环境变量。
- **原生拖拽直达剪辑软件时间轴**  
  无论是整条音频还是刚刚框选好的高潮片段，按住即可直接拖入 **剪映专业版、Premiere Pro、DaVinci Resolve（达芬奇）、Final Cut Pro、After Effects** 时间轴，也支持 `Ctrl/Cmd + C` 直接复制文件粘贴。
- **四套高颜值圆角主题 + 字号无级缩放**  
  首次启动默认使用 **「纯净白」**。点击顶栏右上角的主题按钮，可切换为 **凝雾毛玻璃、曜石毛玻璃或深邃黑**。应用会记住你的选择，界面字号可在 `85%–130%` 之间调节。

---

## 下载与安装

选择适合你电脑的安装包，或查看[全部发行版本](https://github.com/klf201789-blip/SoundFlow/releases)。

| 操作系统 | 安装包文件 | 适用芯片 / 版本 |
| :--- | :--- | :--- |
| **Windows** | [SoundFlow-Setup-1.2.6.exe](https://github.com/klf201789-blip/SoundFlow/releases/download/v1.2.6/SoundFlow-Setup-1.2.6.exe) | Windows 10 / 11 (64-bit) |
| **macOS (Apple 芯片)** | [在发行页选择 `arm64.dmg`](https://github.com/klf201789-blip/SoundFlow/releases/latest) | Apple M 系列芯片 |
| **macOS (Intel 芯片)** | [在发行页选择 `x64.dmg`](https://github.com/klf201789-blip/SoundFlow/releases/latest) | Intel 处理器款 Mac |

### 安装小贴士
- **Windows 用户**：个人开源项目未购买付费企业证书，首次运行安装程序若弹出 Windows 蓝色提示框，点击 **「更多信息」→「仍要运行」** 即可正常安装。
- **macOS 用户**：拖入 `Applications（应用程序）` 后首次打开若提示“无法验证开发者”或“已损坏”，可在「系统设置 → 隐私与安全性」中点击**仍要打开**，或在终端执行一次：
  ```bash
  sudo xattr -rd com.apple.quarantine /Applications/SoundFlow.app
  ```

---

## 常用快捷键

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Space`（空格） | 播放 / 暂停当前选中音频（有选区时优先播放选区） |
| `↑` / `↓` | 上下切换音频并立即试听 |
| `I` / `O` | 在当前播放指针处快速打入点（In）/ 出点（Out） |
| `Esc` 或 `X` | 清除当前波形裁剪选区 |
| `F` | 快速收藏 / 取消收藏当前音频 |
| `Ctrl + C` / `Cmd + C` | 复制当前音频实体文件到系统剪贴板（可直接粘贴进剪辑软件） |
| `Ctrl/Cmd + 左键点分类` | 在顶部新建独立浏览页签打开该分类或文件夹 |

---

## 本地开发与构建

环境要求：**Node.js 20+**

```bash
# 1. 安装依赖
npm install

# 2. 启动开发模式（热更新）
npm run dev

# 3. 打包 Windows 安装包 (.exe)
npm run package

# 4. 在 macOS 上打包 Mac 安装包 (.dmg)
npm run package:mac:arm64   # Apple Silicon
npm run package:mac:x64     # Intel Mac
```

---

## 技术栈

- **桌面容器**：Electron 33（无边框圆角浮岛架构 + 自定义 `media://` HTTP 206 流式音频协议 + 原生 OS 拖拽）
- **前端界面**：React 18 + TypeScript + Vite 6 + Tailwind CSS 3 + WaveSurfer.js 7
- **本地存储与引擎**：`sql.js`（自包含 WASM SQLite 本地数据库）+ `music-metadata` + `pinyin-pro` + 内置静态 `FFmpeg`

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
