import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 left-4 z-[70] flex items-center gap-2 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3.5 py-2 text-xs font-medium text-[var(--warning)] shadow-sm max-w-[calc(100vw-2rem)]"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline — Showing cached records. Changes need an internet connection.</span>
    </div>
  );
};
