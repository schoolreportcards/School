import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { GradingScale } from '../lib/constants';
import { computeSubjectAnalytics } from '../lib/ranking';
import type { RankedLearner } from '../lib/types';

interface AnalyticsPanelProps {
  ranked: RankedLearner[];
  gradingScale: GradingScale;
  onSelectLearnerPreview: (learnerId: string) => void;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  ranked,
  gradingScale,
  onSelectLearnerPreview,
}) => {
  const subjects = useMemo(
    () => computeSubjectAnalytics(ranked, gradingScale),
    [ranked, gradingScale],
  );

  // Detect learners missing marks (either 0 results or fewer subjects than class max)
  const missingInfo = useMemo(() => {
    if (ranked.length === 0) return { noMarks: [] as RankedLearner[], partial: [] as Array<{ entry: RankedLearner; count: number; maxSubjects: number }> };
    const subjectCounts = ranked.map((e) => new Set(e.results.map((r) => r.subject)).size);
    const maxSubjects = Math.max(0, ...subjectCounts);
    const noMarks = ranked.filter((e) => e.results.length === 0);
    const partial =
      maxSubjects >= 2
        ? ranked
            .map((entry, idx) => ({ entry, count: subjectCounts[idx], maxSubjects }))
            .filter((item) => item.count > 0 && item.count < maxSubjects)
        : [];
    return { noMarks, partial };
  }, [ranked]);

  const hasMissing = missingInfo.noMarks.length > 0 || missingInfo.partial.length > 0;

  return (
    <div className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      {/* Missing-Marks Check */}
      {hasMissing ? (
        <div className="rounded-lg border border-[var(--warning-border)] bg-[var(--warning-soft)] px-4 py-3 text-xs text-[var(--warning)] space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Missing marks detected before printing</span>
          </div>
          {missingInfo.noMarks.length > 0 ? (
            <p className="leading-relaxed">
              <strong>No marks yet ({missingInfo.noMarks.length}):</strong>{' '}
              {missingInfo.noMarks.slice(0, 8).map((e, i) => (
                <React.Fragment key={e.learner.id}>
                  {i > 0 ? ', ' : null}
                  <button
                    type="button"
                    onClick={() => onSelectLearnerPreview(e.learner.id)}
                    className="underline underline-offset-2 hover:opacity-80"
                  >
                    {e.learner.name}
                  </button>
                </React.Fragment>
              ))}
              {missingInfo.noMarks.length > 8 ? ` +${missingInfo.noMarks.length - 8} more` : ''}
            </p>
          ) : null}
          {missingInfo.partial.length > 0 ? (
            <p className="leading-relaxed">
              <strong>Fewer subjects than classmates ({missingInfo.partial.length}):</strong>{' '}
              {missingInfo.partial.slice(0, 8).map((item, i) => (
                <React.Fragment key={item.entry.learner.id}>
                  {i > 0 ? ', ' : null}
                  <button
                    type="button"
                    onClick={() => onSelectLearnerPreview(item.entry.learner.id)}
                    className="underline underline-offset-2 hover:opacity-80"
                  >
                    {item.entry.learner.name} ({item.count}/{item.maxSubjects})
                  </button>
                </React.Fragment>
              ))}
              {missingInfo.partial.length > 8 ? ` +${missingInfo.partial.length - 8} more` : ''}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Subject Performance Table */}
      <div>
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Subject Performance Summary</h3>
          <span className="text-xs text-[var(--ink-muted)] font-mono-num">
            {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'} · pass mark 50%
          </span>
        </div>

        {subjects.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            Enter marks to view subject averages, pass rates, and highest/lowest scores.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--surface-muted)]/70 text-xs font-medium text-[var(--ink-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 border-b border-[var(--border)]">Subject</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-right">Learners</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-right">Average</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-right">Pass Rate</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-right">Highest</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-right">Lowest</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] text-center">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {subjects.map((row) => (
                  <tr key={row.subject} className="hover:bg-[var(--surface-muted)]/30">
                    <td className="py-2.5 px-3 font-medium text-[var(--ink)]">{row.subject}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-xs text-[var(--ink-secondary)]">
                      {row.learnerCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[var(--ink)]">
                      {row.averagePercent.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-xs text-[var(--ink-secondary)]">
                      {row.passRate}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-xs text-[var(--accent)]">
                      {row.highest.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-xs text-[var(--ink-muted)]">
                      {row.lowest.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-center text-xs font-medium text-[var(--ink)]">
                      {row.gradeLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
