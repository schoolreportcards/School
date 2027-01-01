import React, { useEffect, useState } from 'react';
import { Trash2, Loader2 } from 'lucide-react';

interface ConfirmButtonProps {
  label: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  iconOnly?: boolean;
}

/**
 * Two-tap destructive confirmation control (e.g., Delete -> Confirm / Cancel).
 * Avoids native window.confirm popups inside iframes and mobile PWAs.
 */
export const ConfirmButton: React.FC<ConfirmButtonProps> = ({
  label,
  confirmLabel = 'Confirm',
  onConfirm,
  disabled = false,
  compact = false,
  className = '',
  iconOnly = false,
}) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 6000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  if (armed) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy || disabled}
          className={`inline-flex items-center justify-center gap-1 rounded-md bg-[var(--danger)] text-white font-medium hover:bg-[var(--danger-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-3 py-2 text-xs min-h-[38px]'
          }`}
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          disabled={busy}
          className={`inline-flex items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] font-medium hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-3 py-2 text-xs min-h-[38px]'
          }`}
        >
          Cancel
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setArmed(true)}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger-border)] disabled:opacity-50 font-medium transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-3 py-2 text-xs min-h-[38px]'
      } ${className}`}
    >
      <Trash2 className="w-3.5 h-3.5 shrink-0" />
      {iconOnly ? null : <span>{label}</span>}
    </button>
  );
};
