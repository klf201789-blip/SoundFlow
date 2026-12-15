import React, { useState } from 'react';
import {
  CheckCircle2,
  Coffee,
  Download,
  FolderOpen,
  Gem,
  Loader2,
  Moon,
  Palette,
  QrCode,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Type,
  X,
  XCircle,
} from 'lucide-react';
import type { AppSettings, ThemeMode, UpdateInfo } from '../types/soundflow';

interface SettingsModalProps {
  settings: AppSettings;
  ffmpegAvailable: boolean;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  onCheckForUpdates: () => Promise<void>;
  onOpenUpdateModal: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onPreviewFontScale: (scale: number) => void;
  onClose: () => void;
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
}

const THEME_CARDS: Array<{
  key: ThemeMode;
  name: string;
  desc: string;
  swatchStyle: React.CSSProperties;
  pillStyle: React.CSSProperties;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'light',
    name: '纯净白',
    desc: '清爽通透工作室',
    swatchStyle: {
      background: 'linear-gradient(135deg, #ffffff 0%, #f1f3f7 100%)',
      border: '1px solid #e2e8f0',
    },
    pillStyle: { background: '#2563eb' },
    Icon: Sun,
  },
  {
    key: 'glass-light',
    name: '凝雾毛玻璃',
    desc: '柔光浅雾磨砂质感',
    swatchStyle: {
      background:
        'radial-gradient(circle at 20% 25%, rgba(226,241,95,0.55), transparent 60%), radial-gradient(circle at 75% 25%, rgba(252,162,112,0.45), transparent 60%), #e7e8e2',
      border: '1px solid rgba(255,255,255,0.9)',
    },
    pillStyle: { background: '#18181b' },
    Icon: Sparkles,
  },
  {
    key: 'glass-dark',
    name: '曜石毛玻璃',
    desc: '暗晶琉璃翡翠折射',
    swatchStyle: {
      background:
        'radial-gradient(circle at 25% 30%, rgba(16,185,129,0.42), transparent 62%), linear-gradient(145deg, #161c21 0%, #07090b 100%)',
      border: '1px solid rgba(52,211,153,0.45)',
    },
    pillStyle: { background: '#10b981' },
    Icon: Gem,
  },
  {
    key: 'dark',
    name: '深邃黑',
    desc: '低眩光夜间剪辑',
    swatchStyle: {
      background: 'linear-gradient(135deg, #1b1e27 0%, #111217 100%)',
      border: '1px solid #2b303d',
    },
    pillStyle: { background: '#3b82f6' },
    Icon: Moon,
  },
];

const FONT_PRESETS: Array<{ label: string; desc: string; value: number }> = [
  { label: '紧凑', desc: '90%', value: 0.9 },
  { label: '标准', desc: '100%', value: 1.0 },
  { label: '舒适', desc: '110%', value: 1.1 },
  { label: '特大', desc: '120%', value: 1.2 },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  ffmpegAvailable,
  appVersion,
  updateInfo,
  checkingUpdate,
  onCheckForUpdates,
  onOpenUpdateModal,
  onChangeTheme,
  onPreviewFontScale,
  onClose,
  onSave,
}) => {
  const [exportDir, setExportDir] = useState(settings.exportDir);
  const [ffmpegPath, setFfmpegPath] = useState(settings.ffmpegPath);
  const [defaultExportFormat, setDefaultExportFormat] = useState<'wav' | 'mp3'>(
    settings.defaultExportFormat
  );
  const [fontScale, setFontScale] = useState<number>(settings.fontScale || 1);
  const [ffmpegOk, setFfmpegOk] = useState(ffmpegAvailable);
  const [saving, setSaving] = useState(false);
  const [wechatQrMissing, setWechatQrMissing] = useState(false);
  const [alipayQrMissing, setAlipayQrMissing] = useState(false);
  const [zoomedQr, setZoomedQr] = useState<'wechat' | 'alipay' | null>(null);

  const handleFontScaleChange = (next: number) => {
    const rounded = Number(next.toFixed(2));
    setFontScale(rounded);
    onPreviewFontScale(rounded);
  };

  const handleCancel = () => {
    // Revert live font scale preview back to saved setting
    onPreviewFontScale(settings.fontScale || 1);
    onClose();
  };

  const handlePickExportDir = async () => {
    const picked = await window.soundflow.pickExportDir();
    if (picked) setExportDir(picked);
  };

  const handleTestFfmpeg = async () => {
    const ok = await window.soundflow.checkFfmpeg(ffmpegPath);
    setFfmpegOk(ok);
  };

  const handleSave = async () => {
    setSaving(true);
    await onSave({ exportDir, ffmpegPath, defaultExportFormat, fontScale });
    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/35 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className="sf-glass-modal w-full max-w-lg bg-white dark:bg-[#181b23] ring-1 ring-black/[0.06] dark:ring-white/[0.08] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#eceef2] dark:border-white/[0.08] flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">偏好设置</h3>
            <p className="text-[11.5px] text-zinc-400 dark:text-zinc-500">
              切换毛玻璃/经典主题、调整字体大小、片段导出目录与音频引擎
            </p>
          </div>
          <button
            onClick={handleCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-[#232733] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-sm max-h-[75vh] overflow-y-auto">
          {/* 4-Theme Visual Switcher Gallery */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
              <Palette className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>界面主题风格（点击即时切换）</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {THEME_CARDS.map(({ key, name, desc, swatchStyle, pillStyle, Icon }) => {
                const active = settings.theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChangeTheme(key)}
                    className={`p-2 rounded-xl border text-left transition-all active:scale-[0.98] ${
                      active
                        ? 'bg-blue-50/80 dark:bg-white/[0.10] border-blue-500 dark:border-emerald-400/70 shadow-2xs'
                        : 'bg-[#f8f9fb] dark:bg-white/[0.04] border-[#e6e8ee] dark:border-white/[0.08] hover:bg-[#f2f4f8] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <div
                      style={swatchStyle}
                      className="h-9 w-full rounded-lg mb-2 p-1.5 flex items-end justify-between relative overflow-hidden"
                    >
                      <span
                        className="h-2 w-7 rounded-full opacity-90"
                        style={pillStyle}
                      />
                      <Icon className="w-3.5 h-3.5 opacity-75 text-zinc-700 dark:text-zinc-200" />
                    </div>
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                      {name}
                    </div>
                    <div className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                      {desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          {/* Font Size Scaling with Real-Time Live Preview */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Type className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>界面字体大小（实时预览）</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-semibold tabular-nums">
                  {Math.round(fontScale * 100)}%
                </span>
                {Math.abs(fontScale - 1) > 0.001 && (
                  <button
                    type="button"
                    onClick={() => handleFontScaleChange(1)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                    title="重置为 100% 默认字号"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>重置</span>
                  </button>
                )}
              </div>
            </div>

            {/* 4 Quick Presets */}
            <div className="grid grid-cols-4 gap-2 mb-3">
              {FONT_PRESETS.map((preset) => {
                const active = Math.abs(fontScale - preset.value) < 0.015;
                return (
                  <button
                    type="button"
                    key={preset.label}
                    onClick={() => handleFontScaleChange(preset.value)}
                    className={`py-2 px-2.5 rounded-xl border text-center transition-colors ${
                      active
                        ? 'bg-blue-50/90 dark:bg-blue-500/20 border-blue-500 text-blue-900 dark:text-blue-200 shadow-2xs'
                        : 'bg-[#f8f9fb] dark:bg-[#1f232e] border-[#e6e8ee] dark:border-[#2a2f3d] text-zinc-600 dark:text-zinc-300 hover:bg-[#f2f4f8] dark:hover:bg-[#262b38]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div className="text-[10.5px] text-zinc-400 tabular-nums">{preset.desc}</div>
                  </button>
                );
              })}
            </div>

            {/* Fine-grained Slider (85% ~ 130%) */}
            <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[#f8f9fb] dark:bg-[#1f232e] border border-[#eceef3] dark:border-[#2a2f3d]">
              <span className="text-[11px] font-medium text-zinc-400">A-</span>
              <input
                type="range"
                min={0.85}
                max={1.3}
                step={0.05}
                value={fontScale}
                onChange={(e) => handleFontScaleChange(Number(e.target.value))}
                className="studio-slider flex-1"
              />
              <span className="text-[14px] font-semibold text-zinc-600 dark:text-zinc-300">A+</span>
            </div>
          </div>

          {/* Export directory */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              截取片段保存目录
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exportDir}
                onChange={(e) => setExportDir(e.target.value)}
                className="flex-1 px-3 py-2 text-xs bg-[#f4f5f8] dark:bg-[#12141b] focus:bg-white dark:focus:bg-[#12141b] border border-transparent dark:border-[#2a2f3d] focus:border-blue-500 rounded-xl text-zinc-800 dark:text-zinc-200 focus:outline-none transition-all"
              />
              <button
                onClick={handlePickExportDir}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#1f232e] hover:bg-[#f4f5f8] dark:hover:bg-[#262b38] ring-1 ring-black/[0.08] dark:ring-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 shadow-2xs transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
                浏览
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
              点击「另存片段」时输出到此文件夹；你原来的本地音效文件不会被移动或修改。
            </p>
          </div>

          {/* Default export format */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              默认片段截取格式
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['wav', 'mp3'] as const).map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => setDefaultExportFormat(fmt)}
                  className={`py-2.5 px-3 rounded-xl border text-left transition-all ${
                    defaultExportFormat === fmt
                      ? 'bg-blue-50/80 dark:bg-blue-500/20 border-blue-500 text-blue-900 dark:text-blue-200 shadow-2xs'
                      : 'bg-[#f8f9fb] dark:bg-[#1f232e] border-[#e6e8ee] dark:border-[#2a2f3d] text-zinc-600 dark:text-zinc-300 hover:bg-[#f2f4f8] dark:hover:bg-[#262b38]'
                  }`}
                >
                  <div className="text-xs font-semibold uppercase">{fmt}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {fmt === 'wav' ? '24-bit 无损 · 剪辑首选' : '320 kbps · 体积小巧'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* FFmpeg path */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              FFmpeg 引擎路径
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={ffmpegPath}
                onChange={(e) => setFfmpegPath(e.target.value)}
                placeholder="ffmpeg"
                className="flex-1 px-3 py-2 text-xs bg-[#f4f5f8] dark:bg-[#12141b] focus:bg-white dark:focus:bg-[#12141b] border border-transparent dark:border-[#2a2f3d] focus:border-blue-500 rounded-xl text-zinc-800 dark:text-zinc-200 focus:outline-none transition-all"
              />
              <button
                onClick={handleTestFfmpeg}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#1f232e] hover:bg-[#f4f5f8] dark:hover:bg-[#262b38] ring-1 ring-black/[0.08] dark:ring-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200 shadow-2xs transition-colors"
              >
                重新检测
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-xs">
              {ffmpegOk ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    FFmpeg 已就绪，支持毫秒级截取与淡入淡出
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    未检测到 FFmpeg，请填写正确的可执行文件路径
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Software Version & In-App Update Check */}
          <div className="pt-3 border-t border-[#eceef2] dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <span>软件版本与更新</span>
                  <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300 font-mono text-[10.5px]">
                    v{appVersion}
                  </span>
                </div>
                <div className="mt-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                  {checkingUpdate ? (
                    <span>正在连接更新服务器检测最新版本...</span>
                  ) : updateInfo?.error ? (
                    <span className="text-rose-500">{updateInfo.error}</span>
                  ) : updateInfo?.hasUpdate ? (
                    <span className="text-blue-600 dark:text-blue-400 font-medium">
                      发现新版本 v{updateInfo.latestVersion}，支持应用内一键加速下载更新
                    </span>
                  ) : updateInfo ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      当前已是最新版本
                    </span>
                  ) : (
                    <span>启动时会自动静默检测新版本，覆盖安装保留全部本地数据</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {updateInfo?.hasUpdate && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUpdateModal();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-2xs active:scale-95 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>立即更新</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCheckForUpdates}
                  disabled={checkingUpdate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1f232e] hover:bg-[#f4f5f8] dark:hover:bg-[#262b38] ring-1 ring-black/[0.08] dark:ring-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200 shadow-2xs active:scale-95 transition-all disabled:opacity-50"
                >
                  {checkingUpdate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>检查更新</span>
                </button>
              </div>
            </div>
          </div>

          {/* Buy the Author a Coffee: WeChat Pay & Alipay QR Codes */}
          <div className="pt-3 border-t border-[#eceef2] dark:border-white/[0.08]">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <Coffee className="w-3.5 h-3.5 text-amber-500" />
                <span>请作者喝杯咖啡</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10.5px] font-medium">
                完全自愿 · 不影响使用
              </span>
            </div>
            <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 leading-relaxed mb-3">
              SoundFlow 所有功能永久免费，赞赏全凭自愿、不影响任何使用。若它为你省下了一点剪辑时间，欢迎随心请喝杯咖啡，感谢每一份支持 ☕
            </p>

            <div className="grid grid-cols-2 gap-3">
              {/* WeChat QR Card */}
              <button
                type="button"
                onClick={() => !wechatQrMissing && setZoomedQr('wechat')}
                title="点击放大微信收款码"
                className="sf-bento-cell group p-3 rounded-2xl bg-[#f8faf9] dark:bg-white/[0.04] border border-emerald-500/20 dark:border-emerald-400/20 hover:border-[#07c160]/50 flex flex-col items-center transition-all active:scale-[0.985]"
              >
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#07c160]/15 text-[#07c160] dark:text-emerald-400 text-[11px] font-semibold mb-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#07c160]" />
                  微信扫一扫
                </span>
                <div className="w-36 h-40 rounded-xl bg-white p-1.5 shadow-2xs ring-1 ring-black/[0.05] flex items-center justify-center overflow-hidden">
                  {!wechatQrMissing ? (
                    <img
                      src="./qr-wechat.png"
                      alt="微信打赏二维码"
                      onError={() => setWechatQrMissing(true)}
                      className="w-full h-full object-contain select-none group-hover:scale-[1.03] transition-transform"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center text-zinc-400 gap-1 px-2">
                      <QrCode className="w-7 h-7 text-[#07c160]/60" />
                      <span className="text-[10.5px] leading-tight">微信收款码</span>
                    </div>
                  )}
                </div>
              </button>

              {/* Alipay QR Card */}
              <button
                type="button"
                onClick={() => !alipayQrMissing && setZoomedQr('alipay')}
                title="点击放大支付宝收款码"
                className="sf-bento-cell group p-3 rounded-2xl bg-[#f8faff] dark:bg-white/[0.04] border border-sky-500/20 dark:border-sky-400/20 hover:border-[#1677ff]/50 flex flex-col items-center transition-all active:scale-[0.985]"
              >
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1677ff]/15 text-[#1677ff] dark:text-sky-400 text-[11px] font-semibold mb-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1677ff]" />
                  支付宝扫一扫
                </span>
                <div className="w-36 h-40 rounded-xl bg-white p-1.5 shadow-2xs ring-1 ring-black/[0.05] flex items-center justify-center overflow-hidden">
                  {!alipayQrMissing ? (
                    <img
                      src="./qr-alipay.png"
                      alt="支付宝打赏二维码"
                      onError={() => setAlipayQrMissing(true)}
                      className="w-full h-full object-contain select-none group-hover:scale-[1.03] transition-transform"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center text-zinc-400 gap-1 px-2">
                      <QrCode className="w-7 h-7 text-[#1677ff]/60" />
                      <span className="text-[10.5px] leading-tight">支付宝收款码</span>
                    </div>
                  )}
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Click-to-Enlarge QR Lightbox Overlay */}
        {zoomedQr && (
          <div
            onClick={() => setZoomedQr(null)}
            className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="sf-popover-in bg-white rounded-3xl p-5 shadow-2xl flex flex-col items-center max-w-xs w-full"
            >
              <div className="w-full flex items-center justify-between mb-3">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                    zoomedQr === 'wechat'
                      ? 'bg-[#07c160]/12 text-[#07c160]'
                      : 'bg-[#1677ff]/12 text-[#1677ff]'
                  }`}
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>{zoomedQr === 'wechat' ? '微信扫码打赏' : '支付宝扫码打赏'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setZoomedQr(null)}
                  className="p-1 rounded-full text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={zoomedQr === 'wechat' ? './qr-wechat.png' : './qr-alipay.png'}
                alt="收款二维码大图"
                className="w-64 h-72 object-contain select-none"
              />
              <span className="text-[11px] text-zinc-400 mt-1.5 text-center">
                感谢每一份支持 · 完全自愿，所有功能永久免费开放 ☕
              </span>
            </div>
          </div>
        )}

        <div className="px-5 py-3.5 bg-[#fafbfc] dark:bg-[#14161d] border-t border-[#eceef2] dark:border-[#242834] flex justify-end gap-2">
          <button
            onClick={handleCancel}
            className="px-4 py-1.5 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-[#eceef2] dark:hover:bg-[#232733] transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm shadow-blue-600/20 disabled:opacity-50 transition-all"
          >
            保存更改
          </button>
        </div>
      </div>
    </div>
  );
};
