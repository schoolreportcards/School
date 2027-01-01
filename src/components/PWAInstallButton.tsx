import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalShell } from './ModalShell';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-2 text-xs min-h-[38px]' : 'px-3.5 py-2 text-xs min-h-[40px]'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] font-medium transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-2 text-xs min-h-[38px]' : 'px-3.5 py-2 text-xs min-h-[40px]'
          }`}
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
        </button>

        <ModalShell
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install on iPhone or iPad"
          subtitle="Add School Report Card to your home screen for quick full-screen access."
          maxWidthClass="max-w-sm"
          backKey="ios-install"
          footer={
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Done
            </button>
          }
        >
          <ol className="space-y-3 text-sm text-[var(--ink-secondary)] leading-relaxed list-decimal list-inside">
            <li>
              Tap the <strong className="text-[var(--ink)]">Share</strong> button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and select <strong className="text-[var(--ink)]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[var(--ink)]">Add</strong> in the top-right corner.
            </li>
          </ol>
        </ModalShell>
      </>
    );
  }

  return null;
};
