import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, UserPlus, Users } from 'lucide-react';
import { isValidEmail, LIMITS, parseBulkLearnerNames } from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import { addLearner, addLearnersBulk } from '../lib/firestoreService';
import type { Learner } from '../lib/types';
import { ModalShell } from './ModalShell';

interface AddLearnerModalProps {
  open: boolean;
  schoolId: string;
  availableGrades: string[];
  defaultGrade: string;
  onClose: () => void;
  onAdded: (learners: Learner[]) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CUSTOM_GRADE_VALUE = '__custom_grade__';

export const AddLearnerModal: React.FC<AddLearnerModalProps> = ({
  open,
  schoolId,
  availableGrades,
  defaultGrade,
  onClose,
  onAdded,
  onNotify,
}) => {
  const [tab, setTab] = useState<'single' | 'bulk'>('single');
  const [selectedGrade, setSelectedGrade] = useState(defaultGrade || 'Grade 1');
  const [customGrade, setCustomGrade] = useState('');
  const [singleName, setSingleName] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSingleName('');
    setParentName('');
    setParentPhone('');
    setParentEmail('');
    setBulkText('');
    setCustomGrade('');
    setSelectedGrade(
      defaultGrade && defaultGrade !== 'All Grades' ? defaultGrade : availableGrades[0] || 'Grade 1',
    );
  }, [open, defaultGrade, availableGrades]);

  const effectiveGrade =
    selectedGrade === CUSTOM_GRADE_VALUE ? customGrade.trim() : selectedGrade;

  const parsedBulk = useMemo(() => parseBulkLearnerNames(bulkText), [bulkText]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!effectiveGrade) {
      setErrorMsg('Select or enter a grade/class.');
      return;
    }

    if (tab === 'single') {
      const cleanName = singleName.trim();
      const cleanEmail = parentEmail.trim().toLowerCase();
      if (!cleanName) {
        setErrorMsg('Enter the learner name.');
        return;
      }
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        setErrorMsg('Enter a valid parent email address or leave it blank.');
        return;
      }
      setSaving(true);
      try {
        const created = await addLearner(schoolId, cleanName, effectiveGrade, {
          parentName,
          contactPhone: parentPhone,
          contactEmail: cleanEmail,
        });
        onAdded([created]);
        onNotify(`Added ${created.name} to ${created.grade}.`, 'success');
        onClose();
      } catch (err) {
        setErrorMsg(parseFriendlyError(err));
      } finally {
        setSaving(false);
      }
    } else {
      if (parsedBulk.length === 0) {
        setErrorMsg('Paste at least one learner name.');
        return;
      }
      setSaving(true);
      try {
        const created = await addLearnersBulk(schoolId, parsedBulk, effectiveGrade);
        onAdded(created);
        onNotify(`Added ${created.length} learners to ${effectiveGrade}.`, 'success');
        onClose();
      } catch (err) {
        setErrorMsg(parseFriendlyError(err));
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={tab === 'single' ? 'Add Learner' : 'Paste Class List'}
      subtitle="Assign learners to a grade or class. You can type a custom class name too."
      maxWidthClass="max-w-lg"
      backKey="add-learner"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="add-learner-form"
            disabled={saving || (tab === 'bulk' && parsedBulk.length === 0)}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>
              {tab === 'single'
                ? 'Add Learner'
                : `Add ${parsedBulk.length} ${parsedBulk.length === 1 ? 'Learner' : 'Learners'}`}
            </span>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Segmented mode selector */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('single');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-md px-3 text-xs font-medium transition-colors ${
              tab === 'single'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Single Learner
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('bulk');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-md px-3 text-xs font-medium transition-colors ${
              tab === 'bulk'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Paste Class List
          </button>
        </div>

        <form id="add-learner-form" onSubmit={handleSubmit} className="space-y-4">
          {errorMsg ? (
            <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]">
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label htmlFor="learner-grade" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Grade / Class
            </label>
            <select
              id="learner-grade"
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {availableGrades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
              <option value={CUSTOM_GRADE_VALUE}>+ Type another grade / class...</option>
            </select>
            {selectedGrade === CUSTOM_GRADE_VALUE ? (
              <input
                type="text"
                maxLength={LIMITS.GRADE_MAX}
                value={customGrade}
                onChange={(e) => setCustomGrade(e.target.value)}
                placeholder="e.g. Grade 12 Science A"
                className="mt-2 w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            ) : null}
          </div>

          {tab === 'single' ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="learner-single-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Learner Full Name
                </label>
                <input
                  id="learner-single-name"
                  type="text"
                  maxLength={LIMITS.LEARNER_NAME_MAX}
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  placeholder="e.g. Chanda Mulenga"
                  autoFocus
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="border-t border-[var(--border)] pt-3 space-y-3">
                <p className="text-xs font-medium text-[var(--ink-secondary)]">
                  Parent / Guardian Details <span className="font-normal text-[var(--ink-muted)]">(optional — used only to send results)</span>
                </p>
                <div>
                  <label htmlFor="learner-parent-name" className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                    Parent / Guardian Name
                  </label>
                  <input
                    id="learner-parent-name"
                    type="text"
                    maxLength={LIMITS.LEARNER_NAME_MAX}
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="e.g. Mr. Mulenga"
                    className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="learner-parent-phone" className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                      Parent Phone / WhatsApp
                    </label>
                    <input
                      id="learner-parent-phone"
                      type="tel"
                      maxLength={LIMITS.PHONE_MAX}
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      placeholder="e.g. 0971234567"
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-mono-num text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="learner-parent-email" className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                      Parent Email
                    </label>
                    <input
                      id="learner-parent-email"
                      type="email"
                      maxLength={LIMITS.EMAIL_MAX}
                      value={parentEmail}
                      onChange={(e) => setParentEmail(e.target.value)}
                      placeholder="e.g. parent@example.com"
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="learner-bulk-names" className="text-xs font-medium text-[var(--ink-secondary)]">
                  Paste Names (one per line or comma-separated)
                </label>
                <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                  {parsedBulk.length} ready
                </span>
              </div>
              <textarea
                id="learner-bulk-names"
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Chanda Mulenga\nMutale Banda\nThandiwe Phiri, Kelvin Lungu\n1. Mwila Kabwe'}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none leading-relaxed"
              />
              {parsedBulk.length > 0 ? (
                <p className="mt-2 text-xs text-[var(--ink-muted)] leading-relaxed">
                  Preview: {parsedBulk.slice(0, 6).join(', ')}
                  {parsedBulk.length > 6 ? `, +${parsedBulk.length - 6} more` : ''}
                </p>
              ) : null}
            </div>
          )}
        </form>
      </div>
    </ModalShell>
  );
};
