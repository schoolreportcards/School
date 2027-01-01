import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import type { ToastItem } from '../lib/types';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-4 right-4 z-[80] flex flex-col gap-2 max-w-[calc(100vw-2rem)] sm:max-w-sm pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.tone === 'error'
            ? 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
            : toast.tone === 'success'
              ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]';

        const Icon =
          toast.tone === 'error' ? AlertCircle : toast.tone === 'success' ? CheckCircle2 : Info;

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm shadow-sm ${toneClasses}`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                toast.tone === 'success' ? 'text-[var(--accent)]' : toast.tone === 'error' ? 'text-[var(--danger)]' : 'text-[var(--ink-muted)]'
              }`}
            />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
