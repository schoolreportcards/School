import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { getNextNaturalGrade, LIMITS } from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import { promoteClassLearners } from '../lib/firestoreService';
import type { Learner } from '../lib/types';
import { ModalShell } from './ModalShell';

interface PromoteClassModalProps {
  open: boolean;
  schoolId: string;
  learners: Learner[];
  availableGrades: string[];
  defaultSourceGrade: string;
  onClose: () => void;
  onPromoted: (updatedLearners: Learner[]) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CUSTOM_TARGET_VALUE = '__custom_target__';

export const PromoteClassModal: React.FC<PromoteClassModalProps> = ({
  open,
  schoolId,
  learners,
  availableGrades,
  defaultSourceGrade,
  onClose,
  onPromoted,
  onNotify,
}) => {
  const activeGrades = useMemo(() => {
    const set = new Set<string>();
    learners.forEach((l) => {
      if (l.grade.trim()) set.add(l.grade.trim());
    });
    return availableGrades.filter((g) => set.has(g));
  }, [learners, availableGrades]);

  const [sourceGrade, setSourceGrade] = useState('');
  const [targetChoice, setTargetChoice] = useState('');
  const [customTarget, setCustomTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const initialSource =
      defaultSourceGrade && defaultSourceGrade !== 'All Grades' && activeGrades.includes(defaultSourceGrade)
        ? defaultSourceGrade
        : activeGrades[0] || '';
    setSourceGrade(initialSource);
    const suggested = initialSource ? getNextNaturalGrade(initialSource) : '';
    setTargetChoice(suggested || availableGrades.find((g) => g !== initialSource) || CUSTOM_TARGET_VALUE);
    setCustomTarget('');
  }, [open, defaultSourceGrade, activeGrades, availableGrades]);

  const sourceLearners = useMemo(
    () => learners.filter((l) => l.grade === sourceGrade),
    [learners, sourceGrade],
  );

  const effectiveTarget = targetChoice === CUSTOM_TARGET_VALUE ? customTarget.trim() : targetChoice;

  const handleSourceChange = (nextSource: string) => {
    setSourceGrade(nextSource);
    const suggested = getNextNaturalGrade(nextSource);
    if (suggested) {
      setTargetChoice(suggested);
    }
  };

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!sourceGrade || sourceLearners.length === 0) {
      setErrorMsg('Select a class that has learners.');
      return;
    }
    if (!effectiveTarget) {
      setErrorMsg('Select or enter the new grade/class.');
      return;
    }
    if (effectiveTarget === sourceGrade) {
      setErrorMsg('Target grade/class must be different from the current grade/class.');
      return;
    }

    setSaving(true);
    try {
      const updatedBatch = await promoteClassLearners(schoolId, sourceLearners, effectiveTarget);
      const updatedMap = new Map(updatedBatch.map((l) => [l.id, l]));
      const merged = learners.map((l) => updatedMap.get(l.id) ?? l);
      onPromoted(merged);
      onNotify(
        `Promoted ${updatedBatch.length} learner${updatedBatch.length === 1 ? '' : 's'} from ${sourceGrade} to ${effectiveTarget}.`,
        'success',
      );
      onClose();
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Promote Class"
      subtitle="Move an entire class to the next grade/class. All past assessment results stay intact."
      maxWidthClass="max-w-lg"
      backKey="promote-class"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="promote-class-form"
            disabled={saving || sourceLearners.length === 0 || !effectiveTarget || effectiveTarget === sourceGrade}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>Promote {sourceLearners.length} Learner{sourceLearners.length === 1 ? '' : 's'}</span>
          </button>
        </>
      }
    >
      <form id="promote-class-form" onSubmit={handlePromote} className="space-y-4">
        {errorMsg ? (
          <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]">
            {errorMsg}
          </div>
        ) : null}

        {activeGrades.length === 0 ? (
          <p className="text-sm text-[var(--ink-secondary)]">
            Add learners to a class first before running a class promotion.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
              <div>
                <label htmlFor="promote-src" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Current Class
                </label>
                <select
                  id="promote-src"
                  value={sourceGrade}
                  onChange={(e) => handleSourceChange(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {activeGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hidden sm:flex h-[42px] items-center justify-center text-[var(--ink-muted)]">
                <ArrowRight className="w-4 h-4" />
              </div>

              <div>
                <label htmlFor="promote-dst" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Promote To
                </label>
                <select
                  id="promote-dst"
                  value={targetChoice}
                  onChange={(e) => setTargetChoice(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  <option value={CUSTOM_TARGET_VALUE}>+ Type another grade / class...</option>
                </select>
              </div>
            </div>

            {targetChoice === CUSTOM_TARGET_VALUE ? (
              <div>
                <label htmlFor="promote-custom" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Custom Target Grade / Class
                </label>
                <input
                  id="promote-custom"
                  type="text"
                  maxLength={LIMITS.GRADE_MAX}
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  placeholder="e.g. Grade 12 Science B or Alumni 2027"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            ) : null}

            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
              <strong className="text-[var(--ink)]">
                {sourceLearners.length} learner{sourceLearners.length === 1 ? '' : 's'}
              </strong>{' '}
              in {sourceGrade} will be moved to <strong>{effectiveTarget || '—'}</strong>.
              {sourceLearners.length > 0 ? (
                <div className="mt-1.5 text-[var(--ink-muted)]">
                  {sourceLearners
                    .slice(0, 8)
                    .map((l) => l.name)
                    .join(', ')}
                  {sourceLearners.length > 8 ? `, +${sourceLearners.length - 8} more` : ''}
                </div>
              ) : null}
            </div>
          </>
        )}
      </form>
    </ModalShell>
  );
};
