import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ACADEMIC_TERMS,
  type AcademicTerm,
  ASSESSMENT_TYPES,
  calculatePercentage,
  computeAutoFeedback,
  computeGradeLabel,
  CUSTOM_ASSESSMENT_OPTION,
  CUSTOM_SUBJECT_OPTION,
  ensureTermPrefix,
  type GradingScale,
  LIMITS,
} from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import { type BatchMarkEntryItem, saveBatchResults } from '../lib/firestoreService';
import type { AssessmentResult, Learner } from '../lib/types';
import { ModalShell } from './ModalShell';

interface BatchMarkEntryModalProps {
  open: boolean;
  schoolId: string;
  learners: Learner[];
  availableGrades: string[];
  availableSubjects: string[];
  defaultTerm: AcademicTerm;
  defaultGrade: string;
  defaultSubject: string;
  gradingScale?: GradingScale;
  allowCustomSubject?: boolean;
  allowAllGrades?: boolean;
  onClose: () => void;
  onSaved: (results: AssessmentResult[]) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface DraftRow {
  score: string;
  feedback: string;
  manualFeedback?: boolean;
}

export const BatchMarkEntryModal: React.FC<BatchMarkEntryModalProps> = ({
  open,
  schoolId,
  learners,
  availableGrades,
  availableSubjects,
  defaultTerm,
  defaultGrade,
  defaultSubject,
  gradingScale = 'ecz',
  allowCustomSubject = true,
  allowAllGrades = true,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [term, setTerm] = useState<AcademicTerm>(defaultTerm);
  const [grade, setGrade] = useState<string>(defaultGrade);
  const [subjectChoice, setSubjectChoice] = useState<string>(defaultSubject);
  const [customSubject, setCustomSubject] = useState('');
  const [titleChoice, setTitleChoice] = useState<string>(ASSESSMENT_TYPES[0]);
  const [customTitle, setCustomTitle] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTerm(defaultTerm);
    const initialGrade =
      defaultGrade &&
      defaultGrade !== 'All Grades' &&
      availableGrades.includes(defaultGrade)
        ? defaultGrade
        : availableGrades.find((g) => learners.some((l) => l.grade === g)) ||
          availableGrades[0] ||
          learners[0]?.grade ||
          'Grade 1';
    setGrade(initialGrade);
    const initialSubject =
      defaultSubject &&
      defaultSubject !== 'All Subjects' &&
      availableSubjects.includes(defaultSubject)
        ? defaultSubject
        : availableSubjects[0] || 'Mathematics';
    setSubjectChoice(initialSubject);
    setCustomSubject('');
    setTitleChoice(ASSESSMENT_TYPES[0]);
    setCustomTitle('');
    setMaxScore('100');
    setDrafts({});
    setErrorMsg(null);
  }, [open, defaultTerm, defaultGrade, defaultSubject, availableGrades, availableSubjects, learners]);

  const classLearners = useMemo(
    () =>
      learners
        .filter((l) => (grade === 'All Grades' ? true : l.grade === grade))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [learners, grade],
  );

  const effectiveSubject =
    subjectChoice === CUSTOM_SUBJECT_OPTION ? customSubject.trim() : subjectChoice;

  const numericMax = Number(maxScore);
  const validMax = Number.isFinite(numericMax) && numericMax > 0 && numericMax <= LIMITS.MAX_SCORE_LIMIT;

  const enteredCount = useMemo(() => {
    return classLearners.filter((l) => {
      const val = drafts[l.id]?.score?.trim();
      return val !== undefined && val !== '';
    }).length;
  }, [classLearners, drafts]);

  const effectiveTitle =
    titleChoice === CUSTOM_ASSESSMENT_OPTION ? customTitle.trim() : titleChoice;
  const previewTitle = ensureTermPrefix(effectiveTitle, term);

  const setRowField = (learnerId: string, field: 'score' | 'feedback', value: string) => {
    setDrafts((prev) => {
      const existing = prev[learnerId] ?? { score: '', feedback: '', manualFeedback: false };
      if (field === 'feedback') {
        const isCleared = value.trim() === '';
        return {
          ...prev,
          [learnerId]: {
            ...existing,
            feedback: value,
            manualFeedback: !isCleared,
          },
        };
      }
      return {
        ...prev,
        [learnerId]: {
          ...existing,
          score: value,
        },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!effectiveSubject) {
      setErrorMsg('Choose a subject or type a custom subject name.');
      return;
    }
    if (!effectiveTitle) {
      setErrorMsg('Choose an assessment type or type a custom title.');
      return;
    }
    if (!validMax) {
      setErrorMsg(`Max score must be between 1 and ${LIMITS.MAX_SCORE_LIMIT}.`);
      return;
    }

    const items: BatchMarkEntryItem[] = [];
    for (const learner of classLearners) {
      const rawScore = drafts[learner.id]?.score?.trim() ?? '';
      if (!rawScore) continue;
      const numericScore = Number(rawScore);
      if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > numericMax) {
        setErrorMsg(`Invalid score for ${learner.name}. Enter a number between 0 and ${numericMax}.`);
        return;
      }
      const pct = calculatePercentage(numericScore, numericMax);
      const rowDraft = drafts[learner.id];
      const resolvedFeedback =
        rowDraft?.manualFeedback && rowDraft.feedback.trim()
          ? rowDraft.feedback
          : computeAutoFeedback(pct);
      items.push({
        learnerId: learner.id,
        term,
        subject: effectiveSubject,
        title: previewTitle,
        score: numericScore,
        maxScore: numericMax,
        gradeLabel: computeGradeLabel(pct, gradingScale),
        feedback: resolvedFeedback,
      });
    }

    if (items.length === 0) {
      setErrorMsg('Enter at least one score before saving.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveBatchResults(schoolId, items);
      onSaved(saved);
      onNotify(`Saved ${saved.length} mark${saved.length === 1 ? '' : 's'} for ${effectiveSubject}.`, 'success');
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
      title="Batch Mark Entry"
      subtitle="Enter marks for an entire class at once. Blank rows are skipped."
      maxWidthClass="max-w-4xl"
      backKey="batch-marks"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">
            {enteredCount} of {classLearners.length} pupils have marks entered
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="batch-marks-form"
              disabled={saving || enteredCount === 0}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Save {enteredCount} Mark{enteredCount === 1 ? '' : 's'}</span>
            </button>
          </div>
        </div>
      }
    >
      <form id="batch-marks-form" onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]">
            {errorMsg}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="bm-term" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Term
            </label>
            <select
              id="bm-term"
              value={term}
              onChange={(e) => setTerm(e.target.value as AcademicTerm)}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {ACADEMIC_TERMS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bm-grade" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Grade / Class
            </label>
            <select
              id="bm-grade"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {allowAllGrades ? <option value="All Grades">All Grades</option> : null}
              {availableGrades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bm-subject" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Subject
            </label>
            <select
              id="bm-subject"
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {allowCustomSubject ? (
                <option value={CUSTOM_SUBJECT_OPTION}>+ Type another subject...</option>
              ) : null}
            </select>
          </div>

          <div>
            <label htmlFor="bm-max" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Out Of (Max Score)
            </label>
            <input
              id="bm-max"
              type="number"
              min={1}
              max={LIMITS.MAX_SCORE_LIMIT}
              step="any"
              value={maxScore}
              onChange={(e) => setMaxScore(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-mono-num text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {subjectChoice === CUSTOM_SUBJECT_OPTION ? (
            <div>
              <label htmlFor="bm-custom-subject" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Custom Subject Name
              </label>
              <input
                id="bm-custom-subject"
                type="text"
                maxLength={LIMITS.SUBJECT_MAX}
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="e.g. Fashion & Fabrics"
                className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          ) : null}

          <div className={subjectChoice === CUSTOM_SUBJECT_OPTION ? '' : 'sm:col-span-2'}>
            <label htmlFor="bm-title-choice" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Assessment Type
              {previewTitle ? (
                <span className="ml-2 font-normal text-[var(--ink-muted)]">Saved as: {previewTitle}</span>
              ) : null}
            </label>
            <select
              id="bm-title-choice"
              value={titleChoice}
              onChange={(e) => setTitleChoice(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {ASSESSMENT_TYPES.map((typeLabel) => (
                <option key={typeLabel} value={typeLabel}>
                  {typeLabel}
                </option>
              ))}
              <option value={CUSTOM_ASSESSMENT_OPTION}>+ Type another title...</option>
            </select>
            {titleChoice === CUSTOM_ASSESSMENT_OPTION ? (
              <input
                id="bm-title"
                type="text"
                maxLength={LIMITS.TITLE_MAX}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Weekly Quiz 2"
                className="mt-2 w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            ) : null}
          </div>
        </div>

        {/* Marks Table */}
        {classLearners.length === 0 ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 p-6 text-center text-sm text-[var(--ink-secondary)]">
            No pupils found in {grade}. Add pupils first or switch to another class.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[var(--surface-muted)] text-xs font-medium text-[var(--ink-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 border-b border-[var(--border)]">Pupil</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] w-28">Score</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] w-28 text-right">% / Grade</th>
                  <th className="py-2.5 px-3 border-b border-[var(--border)] min-w-[180px]">Feedback (auto)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {classLearners.map((learner) => {
                  const row = drafts[learner.id] ?? { score: '', feedback: '', manualFeedback: false };
                  const raw = row.score.trim();
                  const parsed = raw !== '' ? Number(raw) : NaN;
                  const isBad = raw !== '' && (!Number.isFinite(parsed) || parsed < 0 || !validMax || parsed > numericMax);
                  const pct = !isBad && raw !== '' ? calculatePercentage(parsed, numericMax) : null;
                  const displayedFeedback = row.manualFeedback
                    ? row.feedback
                    : pct !== null
                      ? computeAutoFeedback(pct)
                      : '';

                  return (
                    <tr key={learner.id} className="hover:bg-[var(--surface-muted)]/30">
                      <td className="py-2 px-3">
                        <div className="font-medium text-[var(--ink)]">{learner.name}</div>
                        <div className="text-xs text-[var(--ink-muted)]">{learner.grade}</div>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={validMax ? numericMax : undefined}
                          step="any"
                          value={row.score}
                          onChange={(e) => setRowField(learner.id, 'score', e.target.value)}
                          placeholder={`/ ${maxScore || '100'}`}
                          aria-label={`Score for ${learner.name}`}
                          className={`w-full min-h-[38px] rounded-md border px-2.5 py-1.5 text-sm font-mono-num bg-[var(--surface)] focus:outline-none ${
                            isBad
                              ? 'border-[var(--danger)] text-[var(--danger)]'
                              : 'border-[var(--border)] text-[var(--ink)] focus:border-[var(--accent)]'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-xs whitespace-nowrap">
                        {isBad ? (
                          <span className="text-[var(--danger)]">Out of range</span>
                        ) : pct !== null ? (
                          <span>
                            <strong className="text-[var(--ink)]">{pct.toFixed(1)}%</strong>
                            <span className="text-[var(--ink-muted)]"> · {computeGradeLabel(pct, gradingScale)}</span>
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          maxLength={LIMITS.FEEDBACK_MAX}
                          value={displayedFeedback}
                          onChange={(e) => setRowField(learner.id, 'feedback', e.target.value)}
                          placeholder="Auto-filled from score"
                          aria-label={`Feedback for ${learner.name}`}
                          className="w-full min-h-[38px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </form>
    </ModalShell>
  );
};
