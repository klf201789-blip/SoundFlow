import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

/**
 * Loooma Lab inspired 3D ToastStack:
 * Stacks notifications cleanly with depth when idle, and fans out vertically when hovered!
 */
export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  const [hovered, setHovered] = useState(false);

  if (toasts.length === 0) return null;

  //Newest toast is last in array -> reverse so index 0 is front-most
  const visible = [...toasts].reverse().slice(0, 3);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed bottom-20 right-6 z-50 w-80 pointer-events-auto"
      style={{ height: hovered ? `${visible.length * 50}px` : '52px' }}
    >
      {visible.map((item, idx) => {
        const translateY = hovered ? -(idx * 50) : -(idx * 8);
        const scale = hovered ? 1 : 1 - idx * 0.045;
        const opacity = hovered ? 1 : 1 - idx * 0.22;

        return (
          <div
            key={item.id}
            style={{
              transform: `translateY(${translateY}px) scale(${scale})`,
              opacity,
              zIndex: 30 - idx,
              transition:
                'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease',
            }}
            className={`sf-popover-in absolute bottom-0 right-0 w-full px-3.5 py-2.5 rounded-2xl shadow-xl ring-1 backdrop-blur-md flex items-center justify-between gap-2.5 text-xs font-medium ${
              item.tone === 'success'
                ? 'bg-emerald-50/95 dark:bg-emerald-950/90 ring-emerald-200 dark:ring-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                : item.tone === 'error'
                ? 'bg-rose-50/95 dark:bg-rose-950/90 ring-rose-200 dark:ring-rose-500/40 text-rose-800 dark:text-rose-200'
                : 'sf-glass-modal bg-white/95 dark:bg-[#1e222d]/95 ring-black/[0.08] dark:ring-white/[0.1] text-zinc-800 dark:text-zinc-100'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : item.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-blue-500 shrink-0" />
              )}
              <span className="truncate">{item.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              className="p-0.5 rounded-md opacity-60 hover:opacity-100 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
