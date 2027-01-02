import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import {
  ACADEMIC_TERMS,
  type AcademicTerm,
  calculatePercentage,
  computeGradeLabel,
  CONDUCT_OPTIONS,
  type GradingScale,
  isValidEmail,
  LIMITS,
  QUICK_COMMENT_TEMPLATES,
  STANDARD_GRADES,
  STANDARD_SUBJECTS,
} from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import {
  deleteAssessmentResult,
  updateAssessmentResult,
  updateLearnerDetails,
} from '../lib/firestoreService';
import type { AssessmentResult, Learner } from '../lib/types';
import { ConfirmButton } from './ConfirmButton';

const CUSTOM_GRADE_OPTION = '__custom_grade__';
const CUSTOM_SUBJECT_OPTION = '__custom_subject__';

interface InlineLearnerEditorProps {
  learner: Learner;
  results: AssessmentResult[];
  gradingScale?: GradingScale;
  isTeacher?: boolean;
  allowedSubjects?: string[];
  availableGrades?: string[];
  availableSubjects?: string[];
  onLearnerUpdated: (updated: Learner) => void;
  onResultUpdated: (updated: AssessmentResult) => void;
  onResultDeleted: (resultId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const InlineLearnerEditor: React.FC<InlineLearnerEditorProps> = ({
  learner,
  results,
  gradingScale = 'ecz',
  isTeacher = false,
  allowedSubjects,
  availableGrades,
  availableSubjects,
  onLearnerUpdated,
  onResultUpdated,
  onResultDeleted,
  onNotify,
}) => {
  const allowedSubjectSet =
    isTeacher && allowedSubjects && allowedSubjects.length > 0
      ? new Set(allowedSubjects.map((s) => s.trim().toLowerCase()))
      : null;
  const editableResults = allowedSubjectSet
    ? results.filter((r) => allowedSubjectSet.has(r.subject.trim().toLowerCase()))
    : results;

  const gradeOptions = Array.from(
    new Set([...(availableGrades && availableGrades.length > 0 ? availableGrades : STANDARD_GRADES), learner.grade].filter(Boolean)),
  );
  const subjectOptions = Array.from(
    new Set([
      ...(availableSubjects && availableSubjects.length > 0 ? availableSubjects : STANDARD_SUBJECTS),
      ...results.map((r) => r.subject),
    ].filter(Boolean)),
  );

  const [nameDraft, setNameDraft] = useState(learner.name);
  const [gradeSelection, setGradeSelection] = useState(
    gradeOptions.includes(learner.grade) ? learner.grade : CUSTOM_GRADE_OPTION,
  );
  const [customGradeDraft, setCustomGradeDraft] = useState(
    gradeOptions.includes(learner.grade) ? '' : learner.grade,
  );
  const [notesDraft, setNotesDraft] = useState(learner.notes);
  const [daysPresentDraft, setDaysPresentDraft] = useState(
    learner.daysPresent !== null && learner.daysPresent !== undefined ? String(learner.daysPresent) : '',
  );
  const [totalDaysDraft, setTotalDaysDraft] = useState(
    learner.totalDays !== null && learner.totalDays !== undefined ? String(learner.totalDays) : '',
  );
  const [conductDraft, setConductDraft] = useState(learner.conduct ?? '');
  const [parentNameDraft, setParentNameDraft] = useState(learner.parentName ?? '');
  const [contactPhoneDraft, setContactPhoneDraft] = useState(learner.contactPhone ?? '');
  const [contactEmailDraft, setContactEmailDraft] = useState(learner.contactEmail ?? '');
  const [savingNotes, setSavingNotes] = useState(false);

  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const [rTerm, setRTerm] = useState<AcademicTerm>('Term 1');
  const [rSubjectSelection, setRSubjectSelection] = useState('');
  const [rCustomSubject, setRCustomSubject] = useState('');
  const [rTitle, setRTitle] = useState('');
  const [rScore, setRScore] = useState('');
  const [rMax, setRMax] = useState('');
  const [rGrade, setRGrade] = useState('');
  const [rFeedback, setRFeedback] = useState('');
  const [savingResult, setSavingResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(learner.name);
    if (gradeOptions.includes(learner.grade)) {
      setGradeSelection(learner.grade);
      setCustomGradeDraft('');
    } else {
      setGradeSelection(CUSTOM_GRADE_OPTION);
      setCustomGradeDraft(learner.grade);
    }
    setNotesDraft(learner.notes);
    setDaysPresentDraft(
      learner.daysPresent !== null && learner.daysPresent !== undefined ? String(learner.daysPresent) : '',
    );
    setTotalDaysDraft(
      learner.totalDays !== null && learner.totalDays !== undefined ? String(learner.totalDays) : '',
    );
    setConductDraft(learner.conduct ?? '');
    setParentNameDraft(learner.parentName ?? '');
    setContactPhoneDraft(learner.contactPhone ?? '');
    setContactEmailDraft(learner.contactEmail ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    learner.id,
    learner.name,
    learner.grade,
    learner.notes,
    learner.daysPresent,
    learner.totalDays,
    learner.conduct,
    learner.parentName,
    learner.contactPhone,
    learner.contactEmail,
  ]);

  const savedPresentStr =
    learner.daysPresent !== null && learner.daysPresent !== undefined ? String(learner.daysPresent) : '';
  const savedTotalStr =
    learner.totalDays !== null && learner.totalDays !== undefined ? String(learner.totalDays) : '';

  const resolvedGrade =
    gradeSelection === CUSTOM_GRADE_OPTION ? customGradeDraft.trim() : gradeSelection.trim();

  const detailsDirty =
    nameDraft.trim() !== learner.name.trim() ||
    resolvedGrade !== learner.grade.trim() ||
    notesDraft.trim() !== learner.notes.trim() ||
    daysPresentDraft.trim() !== savedPresentStr ||
    totalDaysDraft.trim() !== savedTotalStr ||
    conductDraft.trim() !== (learner.conduct ?? '').trim() ||
    parentNameDraft.trim() !== (learner.parentName ?? '').trim() ||
    contactPhoneDraft.trim() !== (learner.contactPhone ?? '').trim() ||
    contactEmailDraft.trim().toLowerCase() !== (learner.contactEmail ?? '').trim().toLowerCase();

  const handleSaveDetails = async () => {
    const cleanName = nameDraft.trim();
    const cleanGrade = resolvedGrade;
    const rawPresent = daysPresentDraft.trim();
    const rawTotal = totalDaysDraft.trim();
    const parsedPresent = rawPresent === '' ? null : Math.round(Number(rawPresent));
    const parsedTotal = rawTotal === '' ? null : Math.round(Number(rawTotal));
    const cleanEmail = contactEmailDraft.trim().toLowerCase();

    if (!cleanName) {
      onNotify('Pupil name cannot be empty.', 'error');
      return;
    }
    if (!cleanGrade) {
      onNotify('Grade / class cannot be empty.', 'error');
      return;
    }
    if (parsedPresent !== null && (!Number.isFinite(parsedPresent) || parsedPresent < 0 || parsedPresent > LIMITS.DAYS_MAX)) {
      onNotify(`Days present must be between 0 and ${LIMITS.DAYS_MAX}.`, 'error');
      return;
    }
    if (parsedTotal !== null && (!Number.isFinite(parsedTotal) || parsedTotal < 0 || parsedTotal > LIMITS.DAYS_MAX)) {
      onNotify(`Total school days must be between 0 and ${LIMITS.DAYS_MAX}.`, 'error');
      return;
    }
    if (parsedPresent !== null && parsedTotal !== null && parsedTotal > 0 && parsedPresent > parsedTotal) {
      onNotify('Days present cannot be greater than total school days.', 'error');
      return;
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      onNotify('Enter a valid contact email address or leave it blank.', 'error');
      return;
    }

    setSavingNotes(true);
    try {
      const updated = await updateLearnerDetails(learner, {
        name: cleanName,
        grade: cleanGrade,
        notes: notesDraft,
        daysPresent: parsedPresent,
        totalDays: parsedTotal,
        conduct: conductDraft,
        parentName: parentNameDraft,
        contactPhone: contactPhoneDraft,
        contactEmail: cleanEmail,
      });
      onLearnerUpdated(updated);
      onNotify('Pupil details saved.', 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    } finally {
      setSavingNotes(false);
    }
  };

  const applyTemplate = (templateText: string) => {
    setNotesDraft((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return templateText.slice(0, LIMITS.NOTES_MAX);
      if (trimmed.includes(templateText)) return prev;
      return `${trimmed} ${templateText}`.slice(0, LIMITS.NOTES_MAX);
    });
  };

  const startEditResult = (result: AssessmentResult) => {
    setEditingResultId(result.id);
    setRTerm(result.term);
    if (subjectOptions.includes(result.subject)) {
      setRSubjectSelection(result.subject);
      setRCustomSubject('');
    } else {
      setRSubjectSelection(CUSTOM_SUBJECT_OPTION);
      setRCustomSubject(result.subject);
    }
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
    const resolvedSubject = isTeacher
      ? existing.subject
      : (rSubjectSelection === CUSTOM_SUBJECT_OPTION ? rCustomSubject.trim() : rSubjectSelection.trim());
    const resolvedTerm = isTeacher ? existing.term : rTerm;
    const maxNum = Number(rMax);
    const scoreNum = Number(rScore);
    if (!resolvedSubject) {
      setResultError('Subject cannot be empty.');
      return;
    }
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
        term: resolvedTerm,
        subject: resolvedSubject,
        title: rTitle,
        score: scoreNum,
        maxScore: maxNum,
        gradeLabel: rGrade.trim() || computeGradeLabel(calculatePercentage(scoreNum, maxNum), gradingScale),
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
      {!isTeacher ? (
        <>
          {/* Pupil Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`pupil-name-${learner.id}`}
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Pupil Full Name
              </label>
              <input
                id={`pupil-name-${learner.id}`}
                type="text"
                maxLength={LIMITS.LEARNER_NAME_MAX}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="e.g. Chanda Mulenga"
                className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`pupil-grade-${learner.id}`}
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Grade / Class
              </label>
              <select
                id={`pupil-grade-${learner.id}`}
                value={gradeSelection}
                onChange={(e) => setGradeSelection(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                <option value={CUSTOM_GRADE_OPTION}>+ Type another grade / class...</option>
              </select>
              {gradeSelection === CUSTOM_GRADE_OPTION ? (
                <input
                  type="text"
                  maxLength={LIMITS.GRADE_MAX}
                  value={customGradeDraft}
                  onChange={(e) => setCustomGradeDraft(e.target.value)}
                  placeholder="e.g. Grade 8B"
                  className="mt-2 w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              ) : null}
            </div>
          </div>

          {/* Attendance & Conduct */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label
            htmlFor={`present-${learner.id}`}
            className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
          >
            Days Present
          </label>
          <input
            id={`present-${learner.id}`}
            type="number"
            min={0}
            max={LIMITS.DAYS_MAX}
            step={1}
            value={daysPresentDraft}
            onChange={(e) => setDaysPresentDraft(e.target.value)}
            placeholder="e.g. 62"
            className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-mono-num text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`total-days-${learner.id}`}
            className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
          >
            Total School Days
          </label>
          <input
            id={`total-days-${learner.id}`}
            type="number"
            min={0}
            max={LIMITS.DAYS_MAX}
            step={1}
            value={totalDaysDraft}
            onChange={(e) => setTotalDaysDraft(e.target.value)}
            placeholder="e.g. 65"
            className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-mono-num text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`conduct-${learner.id}`}
            className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
          >
            Conduct / Behaviour
          </label>
          <select
            id={`conduct-${learner.id}`}
            value={conductDraft}
            onChange={(e) => setConductDraft(e.target.value)}
            className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="">Not specified</option>
            {CONDUCT_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Off-card parent/guardian contacts for sending results (never printed on report card) */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-[var(--ink-secondary)]">
          Parent / Guardian Details <span className="font-normal text-[var(--ink-muted)]">(for sending results — not printed on report card)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor={`parent-name-${learner.id}`}
              className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1"
            >
              Parent / Guardian Name
            </label>
            <input
              id={`parent-name-${learner.id}`}
              type="text"
              maxLength={LIMITS.LEARNER_NAME_MAX}
              value={parentNameDraft}
              onChange={(e) => setParentNameDraft(e.target.value)}
              placeholder="e.g. Mr. Mulenga"
              className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`phone-${learner.id}`}
              className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1"
            >
              Parent Phone / WhatsApp
            </label>
            <input
              id={`phone-${learner.id}`}
              type="tel"
              maxLength={LIMITS.PHONE_MAX}
              value={contactPhoneDraft}
              onChange={(e) => setContactPhoneDraft(e.target.value)}
              placeholder="e.g. 0971234567"
              className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-mono-num text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`email-${learner.id}`}
              className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1"
            >
              Parent Email
            </label>
            <input
              id={`email-${learner.id}`}
              type="email"
              maxLength={LIMITS.EMAIL_MAX}
              value={contactEmailDraft}
              onChange={(e) => setContactEmailDraft(e.target.value)}
              placeholder="e.g. parent@example.com"
              className="w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* General Comment + Quick Templates */}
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
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[var(--ink-muted)] mr-0.5">Quick insert:</span>
          {QUICK_COMMENT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl.text)}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink)] transition-colors"
            >
              {tpl.label}
            </button>
          ))}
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
          {detailsDirty ? (
            <button
              type="button"
              onClick={() => {
                setNameDraft(learner.name);
                if (gradeOptions.includes(learner.grade)) {
                  setGradeSelection(learner.grade);
                  setCustomGradeDraft('');
                } else {
                  setGradeSelection(CUSTOM_GRADE_OPTION);
                  setCustomGradeDraft(learner.grade);
                }
                setNotesDraft(learner.notes);
                setDaysPresentDraft(savedPresentStr);
                setTotalDaysDraft(savedTotalStr);
                setConductDraft(learner.conduct ?? '');
                setParentNameDraft(learner.parentName ?? '');
                setContactPhoneDraft(learner.contactPhone ?? '');
                setContactEmailDraft(learner.contactEmail ?? '');
              }}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            >
              Revert
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleSaveDetails()}
            disabled={!detailsDirty || savingNotes}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
          >
            {savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>Save Details</span>
          </button>
        </div>
      </div>
        </>
      ) : null}

      {/* Individual Results */}
      <div className={isTeacher ? '' : 'border-t border-[var(--border)] pt-4'}>
        <div className="flex items-center justify-between mb-2.5">
          <h4 className="text-xs font-semibold text-[var(--ink-secondary)]">
            {allowedSubjectSet
              ? `Your Assigned Subject Results (${editableResults.length})`
              : `Assessment Results (${editableResults.length})`}
          </h4>
        </div>

        {editableResults.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            {allowedSubjectSet
              ? 'No results recorded in your assigned subjects for the current filters.'
              : 'No results recorded for the current filters.'}
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg bg-[var(--surface)] overflow-hidden">
            {editableResults.map((r) => {
              const isEditing = editingResultId === r.id;
              const pct = calculatePercentage(r.score, r.maxScore);

              if (isEditing) {
                return (
                  <div key={r.id} className="p-3.5 space-y-3 bg-[var(--surface-muted)]/40">
                    {resultError ? (
                      <div className="text-xs text-[var(--danger)]">{resultError}</div>
                    ) : null}
                    {isTeacher ? (
                      <div className="text-xs font-medium text-[var(--ink-muted)]">
                        {r.subject} · {r.term}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Subject</label>
                          <select
                            value={rSubjectSelection}
                            onChange={(e) => setRSubjectSelection(e.target.value)}
                            className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                          >
                            {subjectOptions.map((subj) => (
                              <option key={subj} value={subj}>
                                {subj}
                              </option>
                            ))}
                            <option value={CUSTOM_SUBJECT_OPTION}>+ Type another subject...</option>
                          </select>
                          {rSubjectSelection === CUSTOM_SUBJECT_OPTION ? (
                            <input
                              type="text"
                              maxLength={LIMITS.SUBJECT_MAX}
                              value={rCustomSubject}
                              onChange={(e) => setRCustomSubject(e.target.value)}
                              placeholder="Enter subject name"
                              className="mt-1.5 w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                            />
                          ) : null}
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Term</label>
                          <select
                            value={rTerm}
                            onChange={(e) => setRTerm(e.target.value as AcademicTerm)}
                            className="w-full min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                          >
                            {ACADEMIC_TERMS.map((termOpt) => (
                              <option key={termOpt} value={termOpt}>
                                {termOpt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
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
                              setRGrade(computeGradeLabel(calculatePercentage(sn, mn), gradingScale));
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
                              setRGrade(computeGradeLabel(calculatePercentage(sn, mn), gradingScale));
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
                    {!isTeacher ? (
                      <ConfirmButton
                        label="Delete"
                        confirmLabel="Confirm"
                        onConfirm={() => handleDeleteResult(r)}
                        compact
                      />
                    ) : null}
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
