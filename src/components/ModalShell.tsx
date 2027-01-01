import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useBackButton } from '../hooks/useBackStack';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  printable?: boolean;
  backKey?: string;
}

/**
 * Mobile-safe modal wrapper using `items-start sm:items-center` so tall forms scroll naturally
 * on phones, plus unified LIFO popstate back-button handling.
 */
export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
  footer,
  printable = false,
  backKey = 'modal',
}) => {
  useBackButton(open, onClose, backKey);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-black/50 backdrop-blur-[1px] p-3 sm:p-5 ${
        printable ? 'print-only-sheet' : 'no-print'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full ${maxWidthClass} my-2 sm:my-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] shadow-lg ${
          printable ? 'print-only-sheet' : ''
        }`}
      >
        <div className="no-print flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--ink)] leading-tight truncate">{title}</h2>
            {subtitle ? (
              <p className="mt-1 text-xs text-[var(--ink-muted)] leading-snug">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">{children}</div>

        {footer ? (
          <div className="no-print flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border)] px-5 py-3.5 bg-[var(--surface-muted)]/60 rounded-b-xl">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
};
