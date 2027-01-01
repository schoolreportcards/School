import React, { useState } from 'react';
import { Download, Pencil, Printer } from 'lucide-react';
import { calculatePercentage, formatOrdinal } from '../lib/constants';
import { exportLearnerReportCardPdf } from '../lib/pdfExport';
import type { AssessmentResult, Learner, RankedLearner, School } from '../lib/types';
import { InlineLearnerEditor } from './InlineLearnerEditor';
import { ModalShell } from './ModalShell';

interface ReportCardPreviewModalProps {
  open: boolean;
  school: School;
  entry: RankedLearner | null;
  termLabel: string;
  rankedCount: number;
  onClose: () => void;
  onLearnerUpdated: (updated: Learner) => void;
  onResultUpdated: (updated: AssessmentResult) => void;
  onResultDeleted: (resultId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ReportCardPreviewModal: React.FC<ReportCardPreviewModalProps> = ({
  open,
  school,
  entry,
  termLabel,
  rankedCount,
  onClose,
  onLearnerUpdated,
  onResultUpdated,
  onResultDeleted,
  onNotify,
}) => {
  const [showEditor, setShowEditor] = useState(false);

  if (!entry) return null;

  const positionText =
    entry.rank !== null && rankedCount > 0
      ? `${formatOrdinal(entry.rank)} of ${rankedCount}${entry.isTied ? ' (Tied)' : ''}`
      : 'Not Ranked';
  const contactParts = [school.location, school.phone ? `Tel: ${school.phone}` : ''].filter(Boolean);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Report Card Preview"
      subtitle={`${entry.learner.name} · ${entry.learner.grade} · ${termLabel}`}
      maxWidthClass="max-w-4xl"
      printable
      backKey="report-preview"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setShowEditor((prev) => !prev)}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            <Pencil className="w-4 h-4" />
            <span>{showEditor ? 'Hide Editor' : 'Edit Results & Comment'}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportLearnerReportCardPdf(school, entry, termLabel, rankedCount);
                onNotify(`Downloaded report card PDF for ${entry.learner.name}.`, 'success');
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Printable Formal Report Card Sheet */}
        <section className="report-card-paper rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8 text-[var(--ink)]">
          {/* School Heading */}
          <div className="text-center border-b-2 border-[var(--accent)] pb-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)] uppercase">
              {school.name}
            </h2>
            {school.motto ? (
              <p className="paper-muted mt-1 text-sm italic text-[var(--ink-secondary)]">
                &ldquo;{school.motto}&rdquo;
              </p>
            ) : null}
            {contactParts.length > 0 ? (
              <p className="paper-muted mt-1 text-xs text-[var(--ink-muted)]">
                {contactParts.join(' · ')}
              </p>
            ) : null}
          </div>

          {/* Term Label */}
          <div className="py-3 text-center">
            <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
              Academic Report Card — {termLabel}
            </p>
          </div>

          {/* Learner Summary Band */}
          <div className="paper-band grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]/60 p-4 text-sm">
            <div>
              <div className="paper-muted text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Learner</div>
              <div className="mt-0.5 font-semibold text-[var(--ink)]">{entry.learner.name}</div>
            </div>
            <div>
              <div className="paper-muted text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Grade / Class</div>
              <div className="mt-0.5 font-semibold text-[var(--ink)]">{entry.learner.grade}</div>
            </div>
            <div>
              <div className="paper-muted text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Class Position</div>
              <div className="mt-0.5 font-semibold font-mono-num text-[var(--ink)]">{positionText}</div>
            </div>
            <div>
              <div className="paper-muted text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Average</div>
              <div className="mt-0.5 font-semibold font-mono-num text-[var(--ink)]">
                {entry.averagePercent !== null ? `${entry.averagePercent.toFixed(1)}%` : '—'}
                <span className="font-sans text-xs font-normal text-[var(--ink-secondary)]"> ({entry.gradeLabel})</span>
              </div>
            </div>
          </div>

          {/* Marks Table */}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-y border-[var(--border)] text-xs font-semibold text-[var(--ink-secondary)]">
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3">Assessment Title</th>
                  <th className="py-2.5 pr-3 text-right">Score</th>
                  <th className="py-2.5 pr-3 text-right">%</th>
                  <th className="py-2.5 pr-3 text-center">Grade</th>
                  <th className="py-2.5">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {entry.results.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs italic text-[var(--ink-muted)]">
                      No assessment results recorded for the selected filters.
                    </td>
                  </tr>
                ) : (
                  entry.results.map((r) => {
                    const pct = calculatePercentage(r.score, r.maxScore);
                    return (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{r.subject}</td>
                        <td className="py-2.5 pr-3 text-xs text-[var(--ink-secondary)]">{r.title}</td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-xs whitespace-nowrap">
                          {r.score} / {r.maxScore}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num font-medium whitespace-nowrap">
                          {pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pr-3 text-center text-xs font-medium whitespace-nowrap">
                          {r.gradeLabel}
                        </td>
                        <td className="py-2.5 text-xs text-[var(--ink-secondary)]">
                          {r.feedback || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {entry.results.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)] border-t border-[var(--border)] pt-3 font-mono-num">
              <span>Assessments: {entry.results.length}</span>
              <span>
                Aggregate: <strong className="text-[var(--ink)]">{entry.totalScore} / {entry.totalMaxScore}</strong>
              </span>
              <span>
                Average: <strong className="text-[var(--ink)]">{entry.averagePercent?.toFixed(1)}%</strong> ({entry.gradeLabel})
              </span>
            </div>
          ) : null}

          {/* General Comment */}
          <div className="mt-5 rounded-md border border-[var(--border)] p-4">
            <div className="paper-muted text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              General Comment
            </div>
            <p className="text-sm text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
              {entry.learner.notes.trim() || 'No general comment recorded.'}
            </p>
          </div>

          {/* Signature Lines: Bottom-left Head Teacher, Bottom-right Class Tutor / Examiner (NO Parent / Guardian field) */}
          <div className="mt-10 grid grid-cols-2 gap-8 sm:gap-16 pt-2">
            <div>
              <div className="border-b border-[var(--ink)] h-8" />
              <div className="mt-1.5 text-xs font-semibold text-[var(--ink)]">Head Teacher</div>
              {school.headTeacher ? (
                <div className="paper-muted text-xs text-[var(--ink-muted)]">{school.headTeacher}</div>
              ) : null}
            </div>
            <div>
              <div className="border-b border-[var(--ink)] h-8" />
              <div className="mt-1.5 text-xs font-semibold text-[var(--ink)]">Class Tutor / Examiner</div>
              <div className="paper-muted text-xs text-[var(--ink-muted)]">
                Date: {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>
        </section>

        {/* Inline Edit / Comment / Delete controls hidden in print */}
        {showEditor ? (
          <div className="no-print border-t border-[var(--border)] pt-5">
            <h3 className="text-sm font-semibold text-[var(--ink)] mb-3">
              Inline Edit, Comment &amp; Delete
            </h3>
            <InlineLearnerEditor
              learner={entry.learner}
              results={entry.results}
              onLearnerUpdated={onLearnerUpdated}
              onResultUpdated={onResultUpdated}
              onResultDeleted={onResultDeleted}
              onNotify={onNotify}
            />
          </div>
        ) : null}
      </div>
    </ModalShell>
  );
};
