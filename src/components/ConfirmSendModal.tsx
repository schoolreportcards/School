import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Mail, MessageCircle, MessageSquare, ShieldCheck } from 'lucide-react';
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
import { ModalShell } from './ModalShell';

export type ShareChannel = 'whatsapp' | 'email' | 'sms';

interface ConfirmSendModalProps {
  open: boolean;
  channel: ShareChannel;
  school: School;
  entry: RankedLearner | null;
  allLearners: Learner[];
  termLabel: string;
  subjectFilter: string;
  titleFilter: string;
  rankedCount: number;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CHANNEL_META: Record<ShareChannel, { label: string; action: string; icon: React.FC<{ className?: string }> }> = {
  whatsapp: { label: 'WhatsApp', action: 'Open WhatsApp', icon: MessageCircle },
  email: { label: 'Email', action: 'Open Email Draft', icon: Mail },
  sms: { label: 'SMS', action: 'Open SMS', icon: MessageSquare },
};

export const ConfirmSendModal: React.FC<ConfirmSendModalProps> = ({
  open,
  channel,
  school,
  entry,
  allLearners,
  termLabel,
  subjectFilter,
  titleFilter,
  rankedCount,
  onClose,
  onNotify,
}) => {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (open) {
      setConfirmed(false);
    }
  }, [open, entry?.learner.id, channel]);

  // Flag duplicate parent phone/email across learners (helps catch copy-paste mix-ups or confirm siblings)
  const sharedWithNames = useMemo(() => {
    if (!entry) return [];
    const current = entry.learner;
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
  }, [entry, allLearners, channel]);

  if (!entry) return null;

  const meta = CHANNEL_META[channel];
  const ChannelIcon = meta.icon;

  const summaryText = buildResultSummaryText(school, entry, termLabel, rankedCount);
  const previewText =
    channel === 'sms'
      ? buildResultSummaryText(school, entry, termLabel, rankedCount, { compact: true })
      : summaryText.replace(/^\*(.+)\*$/gm, '$1');

  const href =
    channel === 'whatsapp'
      ? buildWhatsAppUrl(entry.learner.contactPhone, summaryText)
      : channel === 'sms'
        ? buildSmsUrl(entry.learner.contactPhone, previewText)
        : buildMailtoUrl(
            entry.learner.contactEmail,
            buildEmailSubject(school, entry, termLabel),
            summaryText,
          );

  const missingRecipient =
    channel === 'email'
      ? !entry.learner.contactEmail?.trim()
      : !entry.learner.contactPhone?.trim();

  const isFilteredScope =
    subjectFilter !== 'All Subjects' || titleFilter !== 'All Assessments';

  const recipientDisplay =
    channel === 'email'
      ? entry.learner.contactEmail?.trim() || 'Not saved yet (you will pick in email app)'
      : entry.learner.contactPhone?.trim() || 'Not saved yet (you will pick in messaging app)';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={`Verify Before Sending via ${meta.label}`}
      subtitle="Double-check the learner and parent details so no one receives the wrong result."
      maxWidthClass="max-w-lg"
      backKey="confirm-send"
      footer={
        <div className="w-full flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            Cancel
          </button>
          {confirmed ? (
            <a
              href={href}
              target={channel === 'whatsapp' ? '_blank' : undefined}
              rel={channel === 'whatsapp' ? 'noopener noreferrer' : undefined}
              onClick={() => {
                onNotify(
                  channel === 'email'
                    ? `Opening email draft for ${entry.learner.name}'s parent — attach PDF if desired.`
                    : `Opening ${meta.label} for ${entry.learner.name}'s parent.`,
                  'info',
                );
                onClose();
              }}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <ChannelIcon className="w-4 h-4" />
              <span>{meta.action}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] opacity-45 cursor-not-allowed"
            >
              <ChannelIcon className="w-4 h-4" />
              <span>{meta.action}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Recipient & Learner Match Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Learner</div>
            <div className="mt-0.5 font-semibold text-[var(--ink)]">{entry.learner.name}</div>
            <div className="text-xs text-[var(--ink-secondary)]">
              {entry.learner.grade} · {termLabel}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
              Parent / Guardian ({meta.label})
            </div>
            <div className="mt-0.5 font-semibold text-[var(--ink)]">
              {entry.learner.parentName?.trim() || 'Parent / Guardian'}
            </div>
            <div className="text-xs font-mono-num text-[var(--ink-secondary)] break-all">
              {recipientDisplay}
            </div>
          </div>
        </div>

        {/* Safety Warnings */}
        {sharedWithNames.length > 0 ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
            <div>
              <strong>Shared contact number/email:</strong> This contact is also saved on{' '}
              {sharedWithNames.join(', ')}. Make sure you are sending {entry.learner.name}&rsquo;s result.
            </div>
          </div>
        ) : null}

        {isFilteredScope ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
            <div>
              <strong>Partial results filter active:</strong> You are only sending{' '}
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

        {entry.results.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              No assessment marks are recorded for {entry.learner.name} under the current filters.
            </div>
          </div>
        ) : null}

        {missingRecipient ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-xs text-[var(--ink-secondary)]">
            No {channel === 'email' ? 'parent email' : 'parent phone number'} is saved yet. Double-check the recipient you pick inside {meta.label}.
          </div>
        ) : null}

        {/* Exact Message Preview */}
        <div>
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
            <span>
              Exact message that will be sent ({entry.results.length} mark{entry.results.length === 1 ? '' : 's'})
            </span>
            {channel === 'sms' ? (
              <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                {getSmsSegmentInfo(previewText).chars}/{SMS_SINGLE_LIMIT} chars ·{' '}
                {getSmsSegmentInfo(previewText).segments} SMS
              </span>
            ) : null}
          </div>
          <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-sans text-xs text-[var(--ink)] leading-relaxed">
            {previewText}
          </pre>
        </div>

        {/* Mandatory verification check */}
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
              I verified these results belong to <strong>{entry.learner.name}</strong> ({entry.learner.grade}) and are going to the right parent/guardian.
            </span>
          </span>
        </label>
      </div>
    </ModalShell>
  );
};
