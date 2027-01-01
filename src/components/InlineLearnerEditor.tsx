import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import { calculatePercentage, computeGradeLabel, LIMITS } from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import {
  deleteAssessmentResult,
  updateAssessmentResult,
  updateLearnerDetails,
} from '../lib/firestoreService';
import type { AssessmentResult, Learner } from '../lib/types';
import { ConfirmButton } from './ConfirmButton';

interface InlineLearnerEditorProps {
  learner: Learner;
  results: AssessmentResult[];
  onLearnerUpdated: (updated: Learner) => void;
  onResultUpdated: (updated: AssessmentResult) => void;
  onResultDeleted: (resultId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const InlineLearnerEditor: React.FC<InlineLearnerEditorProps> = ({
  learner,
  results,
  onLearnerUpdated,
  onResultUpdated,
  onResultDeleted,
  onNotify,
}) => {
  const [notesDraft, setNotesDraft] = useState(learner.notes);
  const [savingNotes, setSavingNotes] = useState(false);

  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const [rTitle, setRTitle] = useState('');
  const [rScore, setRScore] = useState('');
  const [rMax, setRMax] = useState('');
  const [rGrade, setRGrade] = useState('');
  const [rFeedback, setRFeedback] = useState('');
  const [savingResult, setSavingResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);

  useEffect(() => {
    setNotesDraft(learner.notes);
  }, [learner.id, learner.notes]);

  const notesDirty = notesDraft.trim() !== learner.notes.trim();

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      const updated = await updateLearnerDetails(learner, { notes: notesDraft });
      onLearnerUpdated(updated);
      onNotify('General comment saved.', 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    } finally {
      setSavingNotes(false);
    }
  };

  const startEditResult = (result: AssessmentResult) => {
    setEditingResultId(result.id);
    setRTitle(result.title);
    setRScore(String(result.score));
    setRMax(String(result.maxScore));
    setRGrade(result.gradeLabel);
    setRFeedback(result.feedback);
    setResultError(null);
  };

  const cancelEditResult = () => {
    setEditingResultId(null);
    setResultError(null);
  };

  const handleSaveResult = async (existing: AssessmentResult) => {
    setResultError(null);
    const maxNum = Number(rMax);
    const scoreNum = Number(rScore);
    if (!rTitle.trim()) {
      setResultError('Title cannot be empty.');
      return;
    }
    if (!Number.isFinite(maxNum) || maxNum <= 0 || maxNum > LIMITS.MAX_SCORE_LIMIT) {
      setResultError(`Max score must be between 1 and ${LIMITS.MAX_SCORE_LIMIT}.`);
      return;
    }
    if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > maxNum) {
      setResultError(`Score must be between 0 and ${maxNum}.`);
      return;
    }

    setSavingResult(true);
    try {
      const updated = await updateAssessmentResult(existing, {
        term: existing.term,
        subject: existing.subject,
        title: rTitle,
        score: scoreNum,
        maxScore: maxNum,
        gradeLabel: rGrade.trim() || computeGradeLabel(calculatePercentage(scoreNum, maxNum)),
        feedback: rFeedback,
      });
      onResultUpdated(updated);
      setEditingResultId(null);
      onNotify('Result updated.', 'success');
    } catch (err) {
      setResultError(parseFriendlyError(err));
    } finally {
      setSavingResult(false);
    }
  };

  const handleDeleteResult = async (result: AssessmentResult) => {
    try {
      await deleteAssessmentResult(result.schoolId, result.id);
      onResultDeleted(result.id);
      if (editingResultId === result.id) {
        setEditingResultId(null);
      }
      onNotify('Result deleted.', 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    }
  };

  return (
    <div className="no-print space-y-5">
      {/* General Comment */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor={`notes-${learner.id}`}
            className="text-xs font-medium text-[var(--ink-secondary)]"
          >
            General Comment (printed on report card)
          </label>
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">
            {notesDraft.length}/{LIMITS.NOTES_MAX}
          </span>
        </div>
        <textarea
          id={`notes-${learner.id}`}
          rows={2}
          maxLength={LIMITS.NOTES_MAX}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="Write overall remarks on conduct, effort, and next steps..."
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none leading-relaxed"
        />
        <div className="mt-2 flex items-center justify-end gap-2">
          {notesDirty ? (
            <button
              type="button"
              onClick={() => setNotesDraft(learner.notes)}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            >
              Revert
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleSaveNotes()}
            disabled={!notesDirty || savingNotes}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
          >
            {savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>Save Comment</span>
          </button>
        </div>
      </div>

      {/* Individual Results */}
      <div className="border-t border-[var(--border)] pt-4">
        <div className="flex items-center justify-between mb-2.5">
          <h4 className="text-xs font-semibold text-[var(--ink-secondary)]">
            Assessment Results ({results.length})
          </h4>
        </div>

        {results.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            No results recorded for the current filters.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg bg-[var(--surface)] overflow-hidden">
            {results.map((r) => {
              const isEditing = editingResultId === r.id;
              const pct = calculatePercentage(r.score, r.maxScore);

              if (isEditing) {
                return (
                  <div key={r.id} className="p-3.5 space-y-3 bg-[var(--surface-muted)]/40">
                    {resultError ? (
                      <div className="text-xs text-[var(--danger)]">{resultError}</div>
                    ) : null}
                    <div className="text-xs font-medium text-[var(--ink-muted)]">
                      {r.subject} · {r.term}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Title</label>
                        <input
                          type="text"
                          maxLength={LIMITS.TITLE_MAX}
                          value={rTitle}
                          onChange={(e) => setRTitle(e.target.value)}
                          className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Score</label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={rScore}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRScore(val);
                            const sn = Number(val);
                            const mn = Number(rMax);
                            if (Number.isFinite(sn) && Number.isFinite(mn) && mn > 0 && sn >= 0 && sn <= mn) {
                              setRGrade(computeGradeLabel(calculatePercentage(sn, mn)));
                            }
                          }}
                          className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Max Score</label>
                        <input
                          type="number"
                          step="any"
                          min={1}
                          value={rMax}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRMax(val);
                            const sn = Number(rScore);
                            const mn = Number(val);
                            if (Number.isFinite(sn) && Number.isFinite(mn) && mn > 0 && sn >= 0 && sn <= mn) {
                              setRGrade(computeGradeLabel(calculatePercentage(sn, mn)));
                            }
                          }}
                          className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Grade Label</label>
                        <input
                          type="text"
                          maxLength={LIMITS.GRADE_LABEL_MAX}
                          value={rGrade}
                          onChange={(e) => setRGrade(e.target.value)}
                          className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Feedback</label>
                        <input
                          type="text"
                          maxLength={LIMITS.FEEDBACK_MAX}
                          value={rFeedback}
                          onChange={(e) => setRFeedback(e.target.value)}
                          className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEditResult}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveResult(r)}
                        disabled={savingResult}
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                      >
                        {savingResult ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={r.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-semibold text-[var(--ink)]">{r.subject}</span>
                      <span className="text-xs text-[var(--ink-muted)]">· {r.title}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-secondary)] font-mono-num">
                      <span>
                        {r.score}/{r.maxScore} ({pct.toFixed(1)}%)
                      </span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="font-sans font-medium text-[var(--ink)]">{r.gradeLabel}</span>
                      {r.feedback ? (
                        <>
                          <span className="text-[var(--ink-muted)]">·</span>
                          <span className="font-sans text-[var(--ink-muted)]">{r.feedback}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditResult(r)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] min-h-[34px]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <ConfirmButton
                      label="Delete"
                      confirmLabel="Confirm"
                      onConfirm={() => handleDeleteResult(r)}
                      compact
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
