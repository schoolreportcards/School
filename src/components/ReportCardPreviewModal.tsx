import React, { useState } from 'react';
import { Copy, Download, Mail, MessageCircle, MessageSquare, Pencil, Printer } from 'lucide-react';
import {
  calculatePercentage,
  computeAutoFeedback,
  formatAssessmentTitleForReport,
  formatOrdinal,
  type GradingScale,
} from '../lib/constants';
import { exportLearnerReportCardPdf } from '../lib/pdfExport';
import { buildSubjectMatrix, computeTermProgression } from '../lib/ranking';
import { buildResultSummaryText } from '../lib/shareUtils';
import type { AssessmentResult, Learner, RankedLearner, School } from '../lib/types';
import type { ShareChannel } from './ConfirmSendModal';
import { InlineLearnerEditor } from './InlineLearnerEditor';
import { ModalShell } from './ModalShell';

interface ReportCardPreviewModalProps {
  open: boolean;
  school: School;
  entry: RankedLearner | null;
  allResults: AssessmentResult[];
  termLabel: string;
  rankedCount: number;
  gradingScale?: GradingScale;
  isTeacher?: boolean;
  allowedSubjects?: string[];
  availableGrades?: string[];
  availableSubjects?: string[];
  onClose: () => void;
  onRequestSend: (channel: ShareChannel, entry: RankedLearner) => void;
  onLearnerUpdated: (updated: Learner) => void;
  onResultUpdated: (updated: AssessmentResult) => void;
  onResultDeleted: (resultId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ReportCardPreviewModal: React.FC<ReportCardPreviewModalProps> = ({
  open,
  school,
  entry,
  allResults,
  termLabel,
  rankedCount,
  gradingScale = 'ecz',
  isTeacher = false,
  allowedSubjects,
  availableGrades,
  availableSubjects,
  onClose,
  onRequestSend,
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
  const fullTermHeading = school.academicYear ? `${termLabel} · ${school.academicYear}` : termLabel;

  const hasAttendance =
    entry.learner.daysPresent !== null &&
    entry.learner.daysPresent !== undefined &&
    entry.learner.totalDays !== null &&
    entry.learner.totalDays !== undefined &&
    entry.learner.totalDays > 0;
  const attendanceText = hasAttendance
    ? `${entry.learner.daysPresent} / ${entry.learner.totalDays} days`
    : '';
  const hasConduct = Boolean(entry.learner.conduct?.trim());
  const hasTermDates = Boolean(school.closingDate?.trim() || school.nextTermDate?.trim());

  const termProgression = computeTermProgression(entry.learner.id, allResults);
  const populatedTerms = termProgression.filter((t) => t.averagePercent !== null);
  const showProgression = populatedTerms.length >= 2;
  const useColumnar = termLabel !== 'All Terms';
  const subjectMatrix = useColumnar ? buildSubjectMatrix(entry.results, gradingScale) : null;

  const renderScoreCell = (cell: AssessmentResult | null) => {
    if (!cell) return <span className="paper-muted text-[var(--ink-muted)]">—</span>;
    const pct = calculatePercentage(cell.score, cell.maxScore);
    return (
      <div className="leading-tight">
        <div className="font-mono-num text-xs font-medium text-[var(--ink)]">{pct.toFixed(0)}%</div>
        {cell.maxScore !== 100 ? (
          <div className="paper-muted font-mono-num text-[10px] text-[var(--ink-muted)]">
            {cell.score}/{cell.maxScore}
          </div>
        ) : null}
      </div>
    );
  };

  const shareSummaryText = buildResultSummaryText(school, entry, termLabel, rankedCount);

  const handleCopySummary = async () => {
    const plain = shareSummaryText.replace(/^\*(.+)\*$/gm, '$1');
    try {
      await navigator.clipboard.writeText(plain);
      onNotify(`Copied result summary for ${entry.learner.name}.`, 'success');
    } catch {
      onNotify('Could not copy automatically. Select and copy from the report.', 'error');
    }
  };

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
            <span>
              {showEditor
                ? 'Hide Editor'
                : isTeacher
                  ? 'Edit My Marks'
                  : 'Edit Results & Comment'}
            </span>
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
                exportLearnerReportCardPdf(school, entry, termLabel, rankedCount, allResults);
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
            {school.logoDataUrl ? (
              <img
                src={school.logoDataUrl}
                alt={`${school.name} crest`}
                className="mx-auto mb-2.5 h-16 w-16 object-contain"
              />
            ) : null}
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
              Academic Report Card — {fullTermHeading}
            </p>
          </div>

          {/* Learner Summary Band */}
          <div className="paper-band rounded-md border border-[var(--border)] bg-[var(--surface-muted)]/60 p-4 text-sm space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="paper-muted text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Pupil</div>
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

            {hasAttendance || hasConduct ? (
              <div className="grid grid-cols-2 gap-4 border-t border-[var(--border)]/70 pt-2.5 text-xs">
                <div>
                  <span className="paper-muted uppercase tracking-wider text-[var(--ink-muted)]">Attendance: </span>
                  <span className="font-semibold font-mono-num text-[var(--ink)]">
                    {attendanceText || '—'}
                  </span>
                </div>
                <div>
                  <span className="paper-muted uppercase tracking-wider text-[var(--ink-muted)]">Conduct: </span>
                  <span className="font-semibold text-[var(--ink)]">
                    {hasConduct ? entry.learner.conduct : '—'}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Marks Table */}
          {useColumnar && subjectMatrix ? (
            <div className="mt-5 space-y-4">
              {subjectMatrix.rows.length > 0 || subjectMatrix.otherResults.length === 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] text-xs font-semibold text-[var(--ink-secondary)]">
                        <th className="py-2.5 pr-3">Subject</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">Test 1</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">Midtest</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">End of Term</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">Avg</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">Grade</th>
                        <th className="py-2.5 pl-2">Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {subjectMatrix.rows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-xs italic text-[var(--ink-muted)]">
                            No assessment results recorded for the selected filters.
                          </td>
                        </tr>
                      ) : (
                        subjectMatrix.rows.map((row) => (
                          <tr key={row.subject}>
                            <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{row.subject}</td>
                            <td className="py-2.5 px-2 text-center">{renderScoreCell(row.test1)}</td>
                            <td className="py-2.5 px-2 text-center">{renderScoreCell(row.midtest)}</td>
                            <td className="py-2.5 px-2 text-center">{renderScoreCell(row.endOfTerm)}</td>
                            <td className="py-2.5 px-2 text-right font-mono-num font-semibold whitespace-nowrap">
                              {row.averagePercent.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-2 text-center text-xs font-medium whitespace-nowrap">
                              {row.gradeLabel}
                            </td>
                            <td className="py-2.5 pl-2 text-xs text-[var(--ink-secondary)]">
                              {row.feedback || computeAutoFeedback(row.averagePercent)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {subjectMatrix.otherResults.length > 0 ? (
                <div className="overflow-x-auto">
                  <div className="paper-muted text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                    Other Assessments
                  </div>
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-y border-[var(--border)] text-xs font-semibold text-[var(--ink-secondary)]">
                        <th className="py-2 pr-3">Subject</th>
                        <th className="py-2 pr-3">Assessment Title</th>
                        <th className="py-2 pr-3 text-right">Score</th>
                        <th className="py-2 pr-3 text-right">%</th>
                        <th className="py-2 pr-3 text-center">Grade</th>
                        <th className="py-2">Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {subjectMatrix.otherResults.map((r) => {
                        const pct = calculatePercentage(r.score, r.maxScore);
                        return (
                          <tr key={r.id}>
                            <td className="py-2 pr-3 font-medium text-[var(--ink)]">{r.subject}</td>
                            <td className="py-2 pr-3 text-xs text-[var(--ink-secondary)]">
                              {formatAssessmentTitleForReport(r.title, r.term, termLabel)}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono-num text-xs whitespace-nowrap">
                              {r.score} / {r.maxScore}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono-num font-medium whitespace-nowrap">
                              {pct.toFixed(1)}%
                            </td>
                            <td className="py-2 pr-3 text-center text-xs font-medium whitespace-nowrap">
                              {r.gradeLabel}
                            </td>
                            <td className="py-2 text-xs text-[var(--ink-secondary)]">
                              {r.feedback || computeAutoFeedback(pct)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : (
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
                          <td className="py-2.5 pr-3 text-xs text-[var(--ink-secondary)]">
                            {formatAssessmentTitleForReport(r.title, r.term, termLabel)}
                          </td>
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
                            {r.feedback || computeAutoFeedback(pct)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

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

          {/* Term-over-Term Progress Strip */}
          {showProgression ? (
            <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]/40 px-4 py-2.5">
              <div className="paper-muted text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1.5">
                Term Progress Overview
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                {termProgression.map((tp) => (
                  <div key={tp.term} className="flex items-baseline justify-between gap-2 border-r last:border-r-0 border-[var(--border)]/70 pr-3 last:pr-0">
                    <span className="paper-muted text-[var(--ink-secondary)]">{tp.term}</span>
                    <span className="font-semibold font-mono-num text-[var(--ink)]">
                      {tp.averagePercent !== null ? `${tp.averagePercent.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>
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

          {/* Closing & Next Term Dates */}
          {hasTermDates ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-[var(--ink-secondary)]">
              {school.closingDate?.trim() ? (
                <span>
                  <strong className="text-[var(--ink)]">Term Closing Date:</strong> {school.closingDate}
                </span>
              ) : <span />}
              {school.nextTermDate?.trim() ? (
                <span>
                  <strong className="text-[var(--ink)]">Next Term Opens:</strong> {school.nextTermDate}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Signature Lines: Bottom-left Head Teacher, Bottom-right Class Teacher (NO Parent / Guardian field) */}
          <div
            className={`mt-8 grid gap-6 sm:gap-10 pt-2 items-end ${
              school.dateStampDataUrl ? 'grid-cols-2 sm:grid-cols-[1fr_auto_1fr]' : 'grid-cols-2 sm:gap-16'
            }`}
          >
            <div className="w-full max-w-[168px]">
              <div className="border-b border-[var(--ink)] h-12 flex items-end justify-center pb-0.5">
                {school.headTeacherSignatureDataUrl ? (
                  <img
                    src={school.headTeacherSignatureDataUrl}
                    alt="Head Teacher signature"
                    className="max-h-11 max-w-full object-contain object-bottom dark:bg-white/95 dark:rounded-sm dark:px-1 print:bg-transparent print:p-0"
                  />
                ) : null}
              </div>
              <div className="mt-1.5 text-xs font-semibold text-[var(--ink)]">Head Teacher</div>
              {school.headTeacher ? (
                <div className="paper-muted text-xs text-[var(--ink-muted)]">{school.headTeacher}</div>
              ) : null}
            </div>
            {school.dateStampDataUrl ? (
              <div className="hidden sm:flex flex-col items-center justify-end pb-1">
                <img
                  src={school.dateStampDataUrl}
                  alt="Official school datestamp"
                  className="max-h-20 max-w-[112px] object-contain dark:bg-white/95 dark:rounded-sm dark:p-1 print:bg-transparent print:p-0"
                />
              </div>
            ) : null}
            <div className="w-full max-w-[168px] ml-auto">
              <div className="border-b border-[var(--ink)] h-12 flex items-end justify-center pb-0.5">
                {school.classTeacherSignatureDataUrl ? (
                  <img
                    src={school.classTeacherSignatureDataUrl}
                    alt="Class Teacher signature"
                    className="max-h-11 max-w-full object-contain object-bottom dark:bg-white/95 dark:rounded-sm dark:px-1 print:bg-transparent print:p-0"
                  />
                ) : null}
              </div>
              <div className="mt-1.5 text-xs font-semibold text-[var(--ink)]">Class Teacher</div>
              <div className="paper-muted text-xs text-[var(--ink-muted)]">
                Date: {new Date().toLocaleDateString()}
              </div>
            </div>
            {school.dateStampDataUrl ? (
              <div className="col-span-2 flex sm:hidden justify-center pt-1">
                <img
                  src={school.dateStampDataUrl}
                  alt="Official school datestamp"
                  className="max-h-20 max-w-[120px] object-contain dark:bg-white/95 dark:rounded-sm dark:p-1 print:bg-transparent print:p-0"
                />
              </div>
            ) : null}
          </div>
        </section>

        {/* Free one-click sharing bar (hidden when printing) */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 px-4 py-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--ink)]">Send to Parent / Guardian</div>
            <p className="text-[11px] text-[var(--ink-muted)] truncate">
              {entry.learner.parentName || entry.learner.contactPhone || entry.learner.contactEmail
                ? [entry.learner.parentName, entry.learner.contactPhone, entry.learner.contactEmail]
                    .filter(Boolean)
                    .join(' · ')
                : 'No parent contact saved yet — add parent phone/email in Edit to send straight to them.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRequestSend('whatsapp', entry)}
              className="inline-flex items-center gap-1.5 min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestSend('email', entry)}
              className="inline-flex items-center gap-1.5 min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
              <span>Email</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestSend('sms', entry)}
              className="inline-flex items-center gap-1.5 min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
              <span>SMS</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>
        </div>

        {/* Inline Edit / Comment / Delete controls hidden in print */}
        {showEditor ? (
          <div className="no-print border-t border-[var(--border)] pt-5">
            <h3 className="text-sm font-semibold text-[var(--ink)] mb-3">
              {isTeacher ? 'Edit Subject Marks' : 'Inline Edit, Comment & Delete'}
            </h3>
            <InlineLearnerEditor
              learner={entry.learner}
              results={entry.results}
              gradingScale={gradingScale}
              isTeacher={isTeacher}
              allowedSubjects={allowedSubjects}
              availableGrades={availableGrades}
              availableSubjects={availableSubjects}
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
