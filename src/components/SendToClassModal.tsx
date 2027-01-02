import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Mail,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  buildEmailSubject,
  buildMailtoUrl,
  buildResultSummaryText,
  buildSmsUrl,
  buildWhatsAppUrl,
  getSmsSegmentInfo,
  normalizeWhatsAppPhone,
  SMS_SINGLE_LIMIT,
} from '../lib/shareUtils';
import type { Learner, RankedLearner, School } from '../lib/types';
import type { ShareChannel } from './ConfirmSendModal';
import { ModalShell } from './ModalShell';

interface SendToClassModalProps {
  open: boolean;
  school: School;
  entries: RankedLearner[];
  allLearners: Learner[];
  termLabel: string;
  gradeFilter: string;
  subjectFilter: string;
  titleFilter: string;
  rankedCount: number;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CHANNELS: Array<{ id: ShareChannel; label: string; action: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'whatsapp', label: 'WhatsApp', action: 'Open WhatsApp & Next', icon: MessageCircle },
  { id: 'email', label: 'Email', action: 'Open Email & Next', icon: Mail },
  { id: 'sms', label: 'SMS', action: 'Open SMS & Next', icon: MessageSquare },
];

function readSentMap(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeSentMap(storageKey: string, ids: string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function hasContactForChannel(learner: Learner, channel: ShareChannel): boolean {
  if (channel === 'email') return Boolean(learner.contactEmail?.trim());
  return Boolean(learner.contactPhone?.trim());
}

export const SendToClassModal: React.FC<SendToClassModalProps> = ({
  open,
  school,
  entries,
  allLearners,
  termLabel,
  gradeFilter,
  subjectFilter,
  titleFilter,
  rankedCount,
  onClose,
  onNotify,
}) => {
  const [channel, setChannel] = useState<ShareChannel>('whatsapp');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const storageKey = useMemo(
    () =>
      `src:send-queue:${school.id}:${channel}:${termLabel}:${gradeFilter}:${subjectFilter}:${titleFilter}`,
    [school.id, channel, termLabel, gradeFilter, subjectFilter, titleFilter],
  );

  // Hydrate sent progress and jump to the first unsent learner whenever modal opens or channel/scope changes
  useEffect(() => {
    if (!open) return;
    const saved = readSentMap(storageKey);
    const savedSet = new Set(saved);
    setSentIds(saved);
    const firstUnsentWithContact = entries.findIndex(
      (e) => !savedSet.has(e.learner.id) && hasContactForChannel(e.learner, channel),
    );
    const firstUnsent = entries.findIndex((e) => !savedSet.has(e.learner.id));
    setCurrentIndex(
      firstUnsentWithContact >= 0 ? firstUnsentWithContact : firstUnsent >= 0 ? firstUnsent : 0,
    );
    setConfirmed(false);
  }, [open, storageKey, entries, channel]);

  // Reset verification checkbox whenever the active learner changes
  useEffect(() => {
    setConfirmed(false);
  }, [currentIndex, channel]);

  const sentSet = useMemo(() => new Set(sentIds), [sentIds]);
  const sentCountInScope = useMemo(
    () => entries.filter((e) => sentSet.has(e.learner.id)).length,
    [entries, sentSet],
  );
  const allDone = entries.length > 0 && sentCountInScope === entries.length;
  const activeEntry = entries[currentIndex] ?? null;

  const sharedWithNames = useMemo(() => {
    if (!activeEntry) return [];
    const current = activeEntry.learner;
    const normPhone = normalizeWhatsAppPhone(current.contactPhone ?? '');
    const normEmail = (current.contactEmail ?? '').trim().toLowerCase();

    const matches: string[] = [];
    for (const other of allLearners) {
      if (other.id === current.id) continue;
      if (channel === 'email') {
        if (normEmail && (other.contactEmail ?? '').trim().toLowerCase() === normEmail) {
          matches.push(`${other.name} (${other.grade})`);
        }
      } else if (normPhone && normalizeWhatsAppPhone(other.contactPhone ?? '') === normPhone) {
        matches.push(`${other.name} (${other.grade})`);
      }
    }
    return matches;
  }, [activeEntry, allLearners, channel]);

  const channelMeta = CHANNELS.find((c) => c.id === channel) ?? CHANNELS[0];
  const ChannelIcon = channelMeta.icon;

  const markSentAndAdvance = (learnerId: string) => {
    const nextSent = sentSet.has(learnerId) ? sentIds : [...sentIds, learnerId];
    setSentIds(nextSent);
    writeSentMap(storageKey, nextSent);
    setConfirmed(false);

    const nextSet = new Set(nextSent);
    // Prefer next unsent learner after currentIndex, otherwise wrap around
    let nextIdx = entries.findIndex(
      (e, idx) => idx > currentIndex && !nextSet.has(e.learner.id),
    );
    if (nextIdx < 0) {
      nextIdx = entries.findIndex((e) => !nextSet.has(e.learner.id));
    }
    if (nextIdx >= 0) {
      setCurrentIndex(nextIdx);
    }
  };

  const toggleSentManual = (learnerId: string) => {
    const nextSent = sentSet.has(learnerId)
      ? sentIds.filter((id) => id !== learnerId)
      : [...sentIds, learnerId];
    setSentIds(nextSent);
    writeSentMap(storageKey, nextSent);
  };

  const handleReset = () => {
    setSentIds([]);
    writeSentMap(storageKey, []);
    setCurrentIndex(0);
    setConfirmed(false);
    onNotify('Cleared sent checkmarks for this class list.', 'info');
  };

  const summaryText = activeEntry
    ? buildResultSummaryText(school, activeEntry, termLabel, rankedCount)
    : '';
  const previewText = activeEntry
    ? channel === 'sms'
      ? buildResultSummaryText(school, activeEntry, termLabel, rankedCount, { compact: true })
      : summaryText.replace(/^\*(.+)\*$/gm, '$1')
    : '';

  const href = activeEntry
    ? channel === 'whatsapp'
      ? buildWhatsAppUrl(activeEntry.learner.contactPhone, summaryText)
      : channel === 'sms'
        ? buildSmsUrl(activeEntry.learner.contactPhone, previewText)
        : buildMailtoUrl(
            activeEntry.learner.contactEmail,
            buildEmailSubject(school, activeEntry, termLabel),
            summaryText,
          )
    : '#';

  const isFilteredScope =
    subjectFilter !== 'All Subjects' || titleFilter !== 'All Assessments';
  const missingRecipient = activeEntry
    ? !hasContactForChannel(activeEntry.learner, channel)
    : false;
  const recipientDisplay = activeEntry
    ? channel === 'email'
      ? activeEntry.learner.contactEmail?.trim() || 'Not saved yet (pick in email app)'
      : activeEntry.learner.contactPhone?.trim() || 'Not saved yet (pick in messaging app)'
    : '';
  const progressPct = entries.length > 0 ? Math.round((sentCountInScope / entries.length) * 100) : 0;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Send to Class Queue (Free)"
      subtitle={`${gradeFilter} · ${termLabel}${isFilteredScope ? ' · Filtered' : ''} — step through each parent safely, one by one.`}
      maxWidthClass="max-w-2xl"
      backKey="send-to-class"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentIndex <= 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={currentIndex >= entries.length - 1}
              onClick={() => setCurrentIndex((i) => Math.min(entries.length - 1, i + 1))}
              className="inline-flex items-center gap-1 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
            >
              Skip
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              Close
            </button>

            {activeEntry && !allDone ? (
              confirmed ? (
                <a
                  href={href}
                  target={channel === 'whatsapp' ? '_blank' : undefined}
                  rel={channel === 'whatsapp' ? 'noopener noreferrer' : undefined}
                  onClick={() => {
                    onNotify(
                      channel === 'email'
                        ? `Opened email draft for ${activeEntry.learner.name}'s parent.`
                        : `Opened ${channelMeta.label} for ${activeEntry.learner.name}'s parent.`,
                      'info',
                    );
                    markSentAndAdvance(activeEntry.learner.id);
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <ChannelIcon className="w-4 h-4" />
                  <span>{channelMeta.action}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] opacity-45 cursor-not-allowed"
                >
                  <ChannelIcon className="w-4 h-4" />
                  <span>{channelMeta.action}</span>
                </button>
              )
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Channel Switcher + Progress */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-muted)] p-1 w-full sm:w-auto">
            {CHANNELS.map((c) => {
              const Icon = c.icon;
              const active = channel === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChannel(c.id)}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono-num">
              Sent <strong className="text-[var(--ink)]">{sentCountInScope}</strong> of{' '}
              <strong className="text-[var(--ink)]">{entries.length}</strong> ({progressPct}%)
            </span>
            {sentCountInScope > 0 ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            ) : null}
          </div>
        </div>

        {/* Thin progress bar */}
        <div className="h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {allDone ? (
          <div className="rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)]/40 p-6 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[var(--accent)] mx-auto" />
            <h3 className="text-base font-semibold text-[var(--ink)]">
              All {entries.length} learners marked as sent!
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
              Every learner in this filtered list has been stepped through for {channelMeta.label}. You can review any learner below or click Reset to send again.
            </p>
          </div>
        ) : null}

        {/* Active Learner Verification Card */}
        {activeEntry ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
              <span className="font-mono-num">
                Learner {currentIndex + 1} of {entries.length}
              </span>
              <button
                type="button"
                onClick={() => toggleSentManual(activeEntry.learner.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  sentSet.has(activeEntry.learner.id)
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border border-[var(--border)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <Check className="w-3 h-3" />
                {sentSet.has(activeEntry.learner.id) ? 'Sent (undo)' : 'Mark as sent'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5 text-sm">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Learner</div>
                <div className="mt-0.5 font-semibold text-[var(--ink)]">{activeEntry.learner.name}</div>
                <div className="text-xs text-[var(--ink-secondary)]">
                  {activeEntry.learner.grade} · {activeEntry.results.length} mark{activeEntry.results.length === 1 ? '' : 's'}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Parent / Guardian ({channelMeta.label})
                </div>
                <div className="mt-0.5 font-semibold text-[var(--ink)]">
                  {activeEntry.learner.parentName?.trim() || 'Parent / Guardian'}
                </div>
                <div className="text-xs font-mono-num text-[var(--ink-secondary)] break-all">
                  {recipientDisplay}
                </div>
              </div>
            </div>

            {sharedWithNames.length > 0 ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-xs text-[var(--ink)]">
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                <div>
                  <strong>Shared contact:</strong> Also saved on {sharedWithNames.join(', ')}. Verify this message belongs to {activeEntry.learner.name}.
                </div>
              </div>
            ) : null}

            {isFilteredScope ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-xs text-[var(--ink)]">
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                <div>
                  <strong>Partial filter active:</strong> Only sending{' '}
                  {[
                    subjectFilter !== 'All Subjects' ? subjectFilter : null,
                    titleFilter !== 'All Assessments' ? titleFilter : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  .
                </div>
              </div>
            ) : null}

            {missingRecipient ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-2.5 text-xs text-[var(--ink-secondary)]">
                No {channel === 'email' ? 'parent email' : 'parent phone number'} saved for {activeEntry.learner.name}. You can click <strong>Skip</strong> or still open {channelMeta.label} to pick manually.
              </div>
            ) : null}

            {channel === 'sms' ? (
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] font-mono-num">
                <span>Short SMS format</span>
                <span>
                  {getSmsSegmentInfo(previewText).chars}/{SMS_SINGLE_LIMIT} chars ·{' '}
                  {getSmsSegmentInfo(previewText).segments} SMS
                </span>
              </div>
            ) : null}

            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-sans text-xs text-[var(--ink)] leading-relaxed">
              {previewText}
            </pre>

            {!allDone ? (
              <label className="flex items-start gap-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)] rounded"
                />
                <span className="text-xs text-[var(--ink)] leading-relaxed flex items-start gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                  <span>
                    I verified these results belong to <strong>{activeEntry.learner.name}</strong> ({activeEntry.learner.grade}) and are going to the right parent/guardian.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
        ) : null}

        {/* Compact Class Queue List */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)] mb-2">
            Class Queue
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {entries.map((entry, idx) => {
              const isSent = sentSet.has(entry.learner.id);
              const isCurrent = idx === currentIndex;
              const hasContact = hasContactForChannel(entry.learner, channel);

              return (
                <button
                  key={entry.learner.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                    isCurrent
                      ? 'bg-[var(--accent-soft)]/60'
                      : 'hover:bg-[var(--surface-muted)]/50'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)] w-5 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className={`truncate ${isCurrent ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink)]'}`}>
                      {entry.learner.name}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)] truncate hidden sm:inline">
                      {entry.learner.parentName || (hasContact ? '' : 'No contact')}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-medium ${
                      isSent
                        ? 'text-[var(--accent)]'
                        : !hasContact
                          ? 'text-[var(--warning)]'
                          : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {isSent ? 'Sent' : !hasContact ? 'No contact' : 'Pending'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
