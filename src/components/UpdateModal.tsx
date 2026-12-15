import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Rocket,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { UpdateDownloadProgress, UpdateInfo } from '../types/soundflow';
import { formatFileSize } from '../utils/format';

interface UpdateModalProps {
  updateInfo: UpdateInfo;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ updateInfo, onClose }) => {
  const [downloadState, setDownloadState] = useState<UpdateDownloadProgress | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return window.soundflow.onUpdateDownloadProgress((payload) => {
      setDownloadState(payload);
      if (payload.status === 'downloaded') {
        setDownloading(false);
        setErrorMsg(null);
      } else if (payload.status === 'error') {
        setDownloading(false);
        setErrorMsg(payload.error || '下载失败，请尝试前往 GitHub 页面手动下载');
      }
    });
  }, []);

  const isMac = navigator.platform.toLowerCase().includes('mac');

  const handleStartDownload = async () => {
    if (!updateInfo.downloadUrl || !updateInfo.assetName) {
      await window.soundflow.openExternalUrl(updateInfo.releaseUrl);
      return;
    }
    setErrorMsg(null);
    setDownloading(true);
    setDownloadState({
      status: 'downloading',
      percent: 0,
      transferred: 0,
      total: updateInfo.assetSize || 0,
    });
    const res = await window.soundflow.downloadUpdate(
      updateInfo.downloadUrl,
      updateInfo.assetName
    );
    if (!res.ok) {
      setDownloading(false);
      setErrorMsg(res.error || '下载失败，请稍后重试或前往发布页下载');
    }
  };

  const handleInstallNow = async () => {
    if (!downloadState?.filePath) return;
    setInstalling(true);
    const ok = await window.soundflow.installUpdate(downloadState.filePath);
    if (!ok) {
      setInstalling(false);
      setErrorMsg('无法自动打开安装包，请到系统“下载”文件夹中手动双击安装');
    }
  };

  const publishedDate = updateInfo.publishedAt
    ? new Date(updateInfo.publishedAt).toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-[4px] flex items-center justify-center p-4">
      <div className="sf-glass-modal sf-popover-in w-full max-w-[468px] bg-white dark:bg-[#181b23] ring-1 ring-black/[0.06] dark:ring-white/[0.08] rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#eceef2] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/25">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                发现 SoundFlow 新版本
              </h3>
              <div className="flex items-center gap-1.5 text-[11.5px] text-zinc-500 dark:text-zinc-400 font-mono mt-0.5">
                <span>v{updateInfo.currentVersion}</span>
                <ArrowRight className="w-3 h-3 text-blue-500" />
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  v{updateInfo.latestVersion}
                </span>
                {publishedDate && (
                  <span className="text-zinc-400 dark:text-zinc-500 font-sans ml-1">
                    · {publishedDate}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
            title="稍后提醒"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="rounded-2xl bg-[#f6f8fb] dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.07] p-3.5 max-h-56 overflow-y-auto">
            <div className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider mb-1.5">
              更新内容
            </div>
            <div className="text-[12.5px] text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
              {updateInfo.releaseNotes || '包含体验优化与稳定性提升，建议升级至最新版本。'}
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 text-[11.5px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {updateInfo.incrementalSupported
                ? '本次支持极速轻量更新（仅约 2 MB，免安装向导自动重启生效），完整保留本地分类与备注。'
                : '静默覆盖升级会完整保留你所有的本地目录索引、分类文件夹、收藏与备注。'}
            </span>
          </div>

          {/* Live Download Progress */}
          {downloadState && downloadState.status === 'downloading' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                  <span>
                    {downloadState.isIncremental
                      ? '正在极速下载轻量更新包...'
                      : '正在加速下载更新包...'}
                  </span>
                </span>
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                  {downloadState.total > 0
                    ? `${formatFileSize(downloadState.transferred)} / ${formatFileSize(
                        downloadState.total
                      )} (${downloadState.percent}%)`
                    : formatFileSize(downloadState.transferred)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200/80 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-150"
                  style={{ width: `${Math.max(4, downloadState.percent)}%` }}
                />
              </div>
            </div>
          )}

          {downloadState && downloadState.status === 'downloaded' && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-500/30 text-xs text-blue-700 dark:text-blue-300 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>更新包已下载完成！点击下方按钮即可开始安装。</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#eceef2] dark:border-white/[0.08] bg-[#fafbfc]/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => window.soundflow.openExternalUrl(updateInfo.releaseUrl)}
            className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>GitHub 发布页</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-full text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
            >
              稍后提醒
            </button>

            {downloadState?.status === 'downloaded' ? (
              <button
                type="button"
                onClick={handleInstallNow}
                disabled={installing}
                className="sf-btn-sheen sf-primary-cta inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm shadow-blue-600/20 active:scale-95 transition-all disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Rocket className="w-3.5 h-3.5 shrink-0" />
                <span>{isMac ? '打开 .dmg 安装包' : '立即安装并重启'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartDownload}
                disabled={downloading}
                className="sf-btn-sheen sf-primary-cta inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm shadow-blue-600/20 active:scale-95 transition-all disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {downloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {downloading
                    ? '下载中...'
                    : updateInfo.incrementalSupported && updateInfo.assetSize
                    ? `立即更新 (${formatFileSize(updateInfo.assetSize)})`
                    : updateInfo.assetSize
                    ? `立即下载 (${formatFileSize(updateInfo.assetSize)})`
                    : '立即下载更新'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
