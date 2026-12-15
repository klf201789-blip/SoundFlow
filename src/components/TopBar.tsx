import React, { useEffect, useState } from 'react';
import {
  Copy,
  Ear,
  FolderPlus,
  Gem,
  LayoutGrid,
  List,
  Minus,
  Moon,
  PanelRight,
  Plus,
  Search,
  Settings,
  Sparkles,
  Square,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ThemeMode } from '../types/soundflow';

export type SortKey = 'newest' | 'name' | 'duration' | 'size';
export type ViewMode = 'grid' | 'list';

export interface TopBarTabItem {
  id: string;
  label: string;
}

interface TopBarProps {
  tabs: TopBarTabItem[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string, e: React.MouseEvent) => void;
  resultCount: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  formatFilter: string;
  availableFormats: string[];
  onFormatChange: (fmt: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  itemScale: number;
  onItemScaleChange: (scale: number) => void;
  hoverPreviewEnabled: boolean;
  onToggleHoverPreview: () => void;
  sortBy: SortKey;
  onSortChange: (sort: SortKey) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  showInspector: boolean;
  onToggleInspector: () => void;
  onAddFolder: () => void;
  onOpenSettings: () => void;
  hasUpdate?: boolean;
  latestVersion?: string;
  onOpenUpdate?: () => void;
  isScanning: boolean;
}

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'name', label: '名称' },
  { key: 'newest', label: '最新' },
  { key: 'duration', label: '时长' },
  { key: 'size', label: '大小' },
];

const THEME_OPTIONS: Array<{
  key: ThemeMode;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  { key: 'light', title: '纯净白主题', Icon: Sun, activeClass: 'text-amber-500' },
  {
    key: 'glass-light',
    title: '凝雾毛玻璃主题（浅雾质感）',
    Icon: Sparkles,
    activeClass: 'text-orange-500',
  },
  {
    key: 'glass-dark',
    title: '曜石毛玻璃主题（暗晶翡翠）',
    Icon: Gem,
    activeClass: 'text-emerald-400',
  },
  { key: 'dark', title: '深邃黑主题', Icon: Moon, activeClass: 'text-sky-300' },
];

export const TopBar: React.FC<TopBarProps> = React.memo(
  ({
    tabs,
    activeTabId,
    onSelectTab,
    onAddTab,
    onCloseTab,
    resultCount,
    searchQuery,
    onSearchChange,
    formatFilter,
    availableFormats,
    onFormatChange,
    viewMode,
    onViewModeChange,
    itemScale,
    onItemScaleChange,
    hoverPreviewEnabled,
    onToggleHoverPreview,
    sortBy,
    onSortChange,
    theme,
    onChangeTheme,
    showInspector,
    onToggleInspector,
    onAddFolder,
    onOpenSettings,
    hasUpdate = false,
    latestVersion,
    onOpenUpdate,
    isScanning,
  }) => {
    const activeSortIdx = Math.max(
      0,
      SORT_OPTIONS.findIndex((o) => o.key === sortBy)
    );
    const activeThemeIdx = Math.max(
      0,
      THEME_OPTIONS.findIndex((o) => o.key === theme)
    );
    const [isMaximized, setIsMaximized] = useState(false);

    useEffect(() => {
      return window.soundflow.onWindowMaximizedChanged((max) => {
        setIsMaximized(max);
      });
    }, []);

    return (
      <header className="sf-topbar shrink-0 rounded-[24px] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md border border-zinc-200/80 dark:border-white/[0.07] shadow-2xs z-20 overflow-hidden">
        {/* Row 1: Floating Rounded Titlebar + Pill Tabs + Capsule Search + 4-Theme Switcher + Rounded Window Buttons */}
        <div className="h-11 px-3.5 flex items-center justify-between gap-2.5 app-drag">
          {/* Left: Rounded Capsule Workspace Tabs */}
          <div className="flex items-center gap-1 min-w-0 max-w-[33%] overflow-x-auto app-no-drag py-1">
            {tabs.map((tab) => {
              const active = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`group flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[12.5px] cursor-pointer transition-all active:scale-[0.97] shrink-0 ${
                    active
                      ? 'sf-nav-active bg-[#f1f3f7] dark:bg-[#222734] text-zinc-900 dark:text-zinc-100 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.05] hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  <span className="max-w-[130px] truncate">{tab.label}</span>
                  {active && (
                    <span className="text-[11px] font-normal text-zinc-400 dark:text-zinc-500 tabular-nums">
                      {resultCount}
                    </span>
                  )}
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => onCloseTab(tab.id, e)}
                      className="p-0.5 rounded-full opacity-0 group-hover:opacity-100 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-opacity"
                      title="关闭页签"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={onAddTab}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all shrink-0"
              title="新建浏览页签"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Center: Clean Spotlight Search Capsule */}
          <div className="flex-1 max-w-[380px] relative app-no-drag">
            <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="搜索音效、场景备注、#标签、拼音..."
              className="sf-search-input w-full pl-8 pr-7 py-1.5 text-[12.5px] bg-[#f2f3f7] dark:bg-[#1c1f29] hover:bg-[#eceef3] dark:hover:bg-[#222632] focus:bg-white dark:focus:bg-[#171a22] border border-transparent focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/15 rounded-full text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right: Sheen Primary Button + 4-Theme Spring Glass Switcher + Inspector & Settings */}
          <div className="flex items-center gap-1.5 shrink-0 app-no-drag">
            <button
              onClick={onAddFolder}
              disabled={isScanning}
              className="sf-btn-sheen sf-primary-cta flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-[0.97] text-white text-xs font-medium shadow-sm shadow-blue-600/20 transition-all disabled:opacity-50 mr-0.5"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{isScanning ? '扫描中...' : '添加文件夹'}</span>
            </button>

            {/* 4-Theme One-Click Sliding Capsule: 纯净白 · 凝雾玻璃 · 曜石玻璃 · 深邃黑 */}
            <div
              role="group"
              aria-label="切换界面主题"
              className="relative grid grid-cols-4 p-0.5 w-[116px] h-7 rounded-full bg-black/[0.055] dark:bg-white/[0.07] ring-1 ring-black/[0.05] dark:ring-white/[0.09] backdrop-blur-md"
            >
              <span
                className="pointer-events-none absolute top-0.5 left-0.5 w-7 h-6 rounded-full bg-white dark:bg-[#2f3646] shadow-[0_1px_4px_rgba(0,0,0,0.16)] transition-transform duration-300"
                style={{
                  transitionTimingFunction: 'cubic-bezier(0.32, 0.9, 0.28, 1)',
                  transform: `translateX(${activeThemeIdx * 28}px)`,
                }}
              />
              {THEME_OPTIONS.map(({ key, title, Icon, activeClass }) => {
                const active = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChangeTheme(key)}
                    title={title}
                    className={`relative z-10 flex items-center justify-center rounded-full transition-transform active:scale-90 ${
                      active
                        ? activeClass
                        : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            <button
              onClick={onToggleInspector}
              title={showInspector ? '收起右侧属性栏' : '展开右侧属性栏'}
              className={`w-7 h-7 rounded-full flex items-center justify-center active:scale-95 transition-all ${
                showInspector
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <PanelRight className="w-4 h-4" />
            </button>

            {hasUpdate && onOpenUpdate && (
              <button
                type="button"
                onClick={onOpenUpdate}
                title={`发现新版本 v${latestVersion || ''}，点击查看更新`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/15 hover:bg-blue-500/25 text-blue-600 dark:text-blue-400 text-[11px] font-semibold active:scale-95 transition-all"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                <span>新版本</span>
              </button>
            )}

            <button
              onClick={onOpenSettings}
              title="偏好设置"
              className="relative w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 active:scale-95 transition-all"
            >
              <Settings className="w-4 h-4" />
              {hasUpdate && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#161922]" />
              )}
            </button>

            <div className="h-3.5 w-[1px] bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />

            {/* Custom Rounded Window Control Pills (Replaces opaque Windows titleBarOverlay box!) */}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => window.soundflow.minimizeWindow()}
                title="最小化"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-black/[0.07] dark:hover:bg-white/[0.09] hover:text-zinc-900 dark:hover:text-zinc-100 active:scale-90 transition-all"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  const max = await window.soundflow.toggleMaximizeWindow();
                  setIsMaximized(max);
                }}
                title={isMaximized ? '向下还原' : '最大化'}
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-black/[0.07] dark:hover:bg-white/[0.09] hover:text-zinc-900 dark:hover:text-zinc-100 active:scale-90 transition-all"
              >
                {isMaximized ? (
                  <Copy className="w-3 h-3" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => window.soundflow.closeWindow()}
                title="关闭窗口"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-rose-500 hover:text-white active:scale-90 transition-all"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Sub-Toolbar with Full Rounded Pill Capsules */}
        <div className="h-9 px-3.5 border-t border-black/[0.045] dark:border-white/[0.05] flex items-center justify-between gap-3 overflow-x-auto">
          {/* Format Filter Pills */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => onFormatChange('ALL')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium active:scale-95 transition-all ${
                formatFilter === 'ALL'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              全部格式
            </button>
            {availableFormats.map((fmt) => (
              <button
                key={fmt}
                onClick={() => onFormatChange(fmt)}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium active:scale-95 transition-all ${
                  formatFilter === fmt
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>

          {/* Right Controls: Hover Preview + Sliding Sort Capsule + Sliding View Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onToggleHoverPreview}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium active:scale-95 transition-all ${
                hoverPreviewEnabled
                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'text-zinc-400 dark:text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/[0.05] hover:text-zinc-700 dark:hover:text-zinc-300'
              }`}
              title="鼠标移到音效上自动试听"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full transition-colors ${
                  hoverPreviewEnabled
                    ? 'bg-blue-500 animate-pulse'
                    : 'bg-zinc-300 dark:bg-zinc-600'
                }`}
              />
              <Ear className="w-3 h-3" />
              <span>悬停试听</span>
            </button>

            <div className="h-3.5 w-[1px] bg-zinc-200 dark:bg-white/[0.08]" />

            {/* Sort Capsule with Full Rounded Physical Sliding Pill */}
            <div className="relative grid grid-cols-4 p-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.06] w-[168px]">
              <span
                className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(25%-1px)] rounded-full bg-white dark:bg-[#2c3140] shadow-2xs transition-transform duration-300"
                style={{
                  transitionTimingFunction: 'cubic-bezier(0.32, 0.9, 0.28, 1)',
                  transform: `translateX(${activeSortIdx * 100}%)`,
                }}
              />
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => onSortChange(opt.key)}
                  className={`relative z-10 py-0.5 text-center rounded-full text-[11px] font-medium transition-colors ${
                    sortBy === opt.key
                      ? 'text-zinc-900 dark:text-zinc-100 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Eagle-Style File Display Size Slider */}
            <div
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.06]"
              title="调节音频显示大小（双击或点击百分比重置 100%，也可按住 Ctrl + 滚轮缩放）"
            >
              <button
                type="button"
                onClick={() =>
                  onItemScaleChange(
                    Math.max(0.7, Number((itemScale - 0.1).toFixed(2)))
                  )
                }
                disabled={itemScale <= 0.71}
                className="p-0.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 disabled:opacity-35 active:scale-90 transition-all"
                title="缩小显示 (Ctrl + -)"
              >
                <ZoomOut className="w-3 h-3" />
              </button>

              <input
                type="range"
                min={0.7}
                max={1.6}
                step={0.05}
                value={itemScale}
                onChange={(e) => onItemScaleChange(Number(e.target.value))}
                onDoubleClick={() => onItemScaleChange(1)}
                style={{
                  background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${Math.round(
                    ((itemScale - 0.7) / 0.9) * 100
                  )}%, rgba(148,163,184,0.28) ${Math.round(
                    ((itemScale - 0.7) / 0.9) * 100
                  )}%, rgba(148,163,184,0.28) 100%)`,
                }}
                className="sf-zoom-slider w-[74px]"
                aria-label="调节文件显示大小"
              />

              <button
                type="button"
                onClick={() =>
                  onItemScaleChange(
                    Math.min(1.6, Number((itemScale + 0.1).toFixed(2)))
                  )
                }
                disabled={itemScale >= 1.59}
                className="p-0.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 disabled:opacity-35 active:scale-90 transition-all"
                title="放大显示 (Ctrl + +)"
              >
                <ZoomIn className="w-3 h-3" />
              </button>

              <button
                type="button"
                onClick={() => onItemScaleChange(1)}
                className={`min-w-[34px] text-center text-[10.5px] font-mono tabular-nums rounded-full px-1 transition-colors ${
                  Math.abs(itemScale - 1) > 0.02
                    ? 'text-blue-600 dark:text-blue-400 font-semibold hover:bg-blue-500/10'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                }`}
                title="点击重置为 100% 默认大小"
              >
                {Math.round(itemScale * 100)}%
              </button>
            </div>

            {/* Grid/List View Capsule with Full Rounded Physical Sliding Pill */}
            <div className="relative grid grid-cols-2 p-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.06] w-[60px]">
              <span
                className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-white dark:bg-[#2c3140] shadow-2xs transition-transform duration-300"
                style={{
                  transitionTimingFunction: 'cubic-bezier(0.32, 0.9, 0.28, 1)',
                  transform: viewMode === 'list' ? 'translateX(100%)' : 'translateX(0%)',
                }}
              />
              <button
                onClick={() => onViewModeChange('grid')}
                className={`relative z-10 p-1 flex items-center justify-center rounded-full transition-colors ${
                  viewMode === 'grid'
                    ? 'text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                }`}
                title="卡片网格视图"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onViewModeChange('list')}
                className={`relative z-10 p-1 flex items-center justify-center rounded-full transition-colors ${
                  viewMode === 'list'
                    ? 'text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                }`}
                title="紧凑列表视图"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>
    );
  }
);

TopBar.displayName = 'TopBar';
