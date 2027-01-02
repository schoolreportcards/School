import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  generateStrongPassword,
  isValidEmail,
  LIMITS,
  normalizeEmail,
} from '../lib/constants';
import {
  createSchoolAuthAccount,
  parseFriendlyError,
  triggerPasswordResetEmail,
} from '../lib/firebase';
import {
  addTeacherRecord,
  deleteTeacherRecord,
  fetchSchoolTeachers,
  updateTeacherLinkedUid,
  updateTeacherRecord,
} from '../lib/firestoreService';
import type { School, Teacher } from '../lib/types';
import { ConfirmButton } from './ConfirmButton';
import { ModalShell } from './ModalShell';

interface TeachersModalProps {
  open: boolean;
  school: School;
  availableGrades: string[];
  availableSubjects: string[];
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type ModalMode = 'list' | 'add' | 'edit' | 'password';

export const TeachersModal: React.FC<TeachersModalProps> = ({
  open,
  school,
  availableGrades,
  availableSubjects,
  onClose,
  onNotify,
}) => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<ModalMode>('list');
  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [assignedGrades, setAssignedGrades] = useState<string[]>([]);
  const [assignedSubjects, setAssignedSubjects] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode('list');
    setSelectedTeacher(null);
    setErrorMsg(null);
    setLoading(true);
    fetchSchoolTeachers(school.id)
      .then((list) => setTeachers(list))
      .catch((err) => setErrorMsg(parseFriendlyError(err)))
      .finally(() => setLoading(false));
  }, [open, school.id]);

  const openAdd = () => {
    setMode('add');
    setSelectedTeacher(null);
    setName('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setAssignedGrades([]);
    setAssignedSubjects([]);
    setActive(true);
    setErrorMsg(null);
  };

  const openEdit = (t: Teacher) => {
    setMode('edit');
    setSelectedTeacher(t);
    setName(t.name);
    setEmail(t.email);
    setPassword('');
    setShowPassword(false);
    setAssignedGrades(t.assignedGrades);
    setAssignedSubjects(t.assignedSubjects);
    setActive(t.active);
    setErrorMsg(null);
  };

  const openPassword = (t: Teacher) => {
    setMode('password');
    setSelectedTeacher(t);
    setPassword('');
    setShowPassword(false);
    setErrorMsg(null);
  };

  const toggleItem = (list: string[], value: string, max: number): string[] => {
    if (list.includes(value)) return list.filter((i) => i !== value);
    if (list.length >= max) return list;
    return [...list, value];
  };

  const handleToggleActive = async (t: Teacher) => {
    setBusyId(t.id);
    setErrorMsg(null);
    try {
      const updated = await updateTeacherRecord(t, {
        name: t.name,
        email: t.email,
        linkedUid: t.linkedUid,
        assignedGrades: t.assignedGrades,
        assignedSubjects: t.assignedSubjects,
        active: !t.active,
      });
      setTeachers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      onNotify(
        updated.active ? `${updated.name} reactivated.` : `${updated.name} suspended — access paused immediately.`,
        'success',
      );
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (t: Teacher) => {
    setBusyId(t.id);
    setErrorMsg(null);
    try {
      await deleteTeacherRecord(t);
      setTeachers((prev) => prev.filter((item) => item.id !== t.id));
      onNotify(`${t.name} removed from ${school.name}.`, 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReset = async (t: Teacher) => {
    setBusyId(t.id);
    setErrorMsg(null);
    try {
      await triggerPasswordResetEmail(t.email);
      onNotify(`Password reset email sent to ${t.email}.`, 'success');
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'password' && selectedTeacher) {
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      setSaving(true);
      try {
        const uid = await createSchoolAuthAccount(selectedTeacher.email, password);
        const updated = await updateTeacherLinkedUid(selectedTeacher, uid);
        setTeachers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        onNotify(`Password activated for ${selectedTeacher.name}.`, 'success');
        setMode('list');
      } catch (err) {
        setErrorMsg(parseFriendlyError(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = normalizeEmail(email);

    if (!cleanName) {
      setErrorMsg('Teacher name is required.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (cleanEmail === school.adminEmail.toLowerCase()) {
      setErrorMsg('This email is already the main school administrator login. Use a different teacher email.');
      return;
    }
    const dup = teachers.find(
      (t) => t.email.toLowerCase() === cleanEmail && t.id !== selectedTeacher?.id,
    );
    if (dup) {
      setErrorMsg(`This email is already assigned to ${dup.name}.`);
      return;
    }
    if (password && password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'add') {
        const created = await addTeacherRecord(school.id, {
          name: cleanName,
          email: cleanEmail,
          linkedUid: '',
          assignedGrades,
          assignedSubjects,
          active: true,
        });
        setTeachers((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
        );
        setMode('list');

        if (password) {
          onNotify(`${created.name} added — activating password login...`, 'info');
          void (async () => {
            try {
              const uid = await createSchoolAuthAccount(cleanEmail, password);
              const linked = await updateTeacherLinkedUid(created, uid);
              setTeachers((prev) => prev.map((item) => (item.id === linked.id ? linked : item)));
              onNotify(`${created.name} login password activated.`, 'success');
            } catch (authErr) {
              onNotify(
                `${created.name} was added, but password login failed: ${parseFriendlyError(authErr)} Retry via Set Password.`,
                'error',
              );
            }
          })();
        } else {
          onNotify(`${created.name} added. They can sign in with Google or you can set a password anytime.`, 'success');
        }
      } else if (mode === 'edit' && selectedTeacher) {
        const emailChanged = cleanEmail !== selectedTeacher.email.toLowerCase();
        const updated = await updateTeacherRecord(selectedTeacher, {
          name: cleanName,
          email: cleanEmail,
          linkedUid: emailChanged ? '' : selectedTeacher.linkedUid,
          assignedGrades,
          assignedSubjects,
          active,
        });
        setTeachers((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
        );
        onNotify(
          emailChanged
            ? `${updated.name} updated. Email changed — set a new password or ask them to sign in with Google.`
            : `${updated.name} updated.`,
          'success',
        );
        setMode('list');
      }
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'list'
      ? 'Teachers & Access'
      : mode === 'add'
        ? 'Add Teacher'
        : mode === 'password'
          ? 'Set Teacher Password'
          : 'Edit Teacher';

  const subtitle =
    mode === 'list'
      ? `Teachers for ${school.name} can enter marks for their assigned classes and subjects only.`
      : mode === 'password'
        ? selectedTeacher?.name
        : 'Assign classes and subjects (leave unchecked to allow all).';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-2xl"
      backKey="school-teachers"
      footer={
        mode === 'list' ? (
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Teacher</span>
            </button>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('list');
                setErrorMsg(null);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="submit"
              form="teacher-form"
              disabled={saving}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>
                {mode === 'add' ? 'Add Teacher' : mode === 'password' ? 'Set Password' : 'Save Changes'}
              </span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {errorMsg ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
          >
            {errorMsg}
          </div>
        ) : null}

        {mode === 'list' ? (
          loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-[var(--ink-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading teachers...</span>
            </div>
          ) : teachers.length === 0 ? (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--ink)]">No teachers added yet</p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-sm mx-auto leading-relaxed">
                Add subject teachers or class teachers so they can sign in and enter marks without accessing school settings, backups, or other schools.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] overflow-hidden">
              {teachers.map((t) => {
                const gradesText = t.assignedGrades.length > 0 ? t.assignedGrades.join(', ') : 'All classes';
                const subjectsText = t.assignedSubjects.length > 0 ? t.assignedSubjects.join(', ') : 'All subjects';
                const isBusy = busyId === t.id;

                return (
                  <div key={t.id} className="p-3.5 sm:p-4 space-y-2.5 bg-[var(--surface)]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="text-sm font-semibold text-[var(--ink)]">{t.name}</span>
                          <span
                            className={`text-xs font-medium ${
                              !t.active ? 'text-[var(--danger)]' : t.linkedUid ? 'text-[var(--accent)]' : 'text-[var(--warning)]'
                            }`}
                          >
                            {!t.active ? 'Suspended' : t.linkedUid ? 'Password Active' : 'Google / No Password'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--ink-secondary)] mt-0.5">{t.email}</div>
                      </div>
                    </div>

                    <div className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      <strong className="text-[var(--ink-secondary)]">Classes:</strong> {gradesText}
                      <span className="mx-2">·</span>
                      <strong className="text-[var(--ink-secondary)]">Subjects:</strong> {subjectsText}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {t.linkedUid ? (
                        <button
                          type="button"
                          onClick={() => void handleSendReset(t)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1 min-h-[32px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          <span>Reset Password</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPassword(t)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1 min-h-[32px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Set Password</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 min-h-[32px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(t)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 min-h-[32px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                      >
                        {t.active ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                        <span>{t.active ? 'Suspend' : 'Activate'}</span>
                      </button>

                      <ConfirmButton
                        label="Remove"
                        confirmLabel="Confirm"
                        onConfirm={() => handleDelete(t)}
                        compact
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <form id="teacher-form" onSubmit={handleSubmit} className="space-y-4">
            {mode === 'password' && selectedTeacher ? (
              <div className="space-y-3">
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Set a login password for <strong className="text-[var(--ink)]">{selectedTeacher.email}</strong>. Share it securely with the teacher.
                </p>
                <div className="flex items-center justify-between">
                  <label htmlFor="t-pw-only" className="text-xs font-medium text-[var(--ink-secondary)]">
                    Login Password (8+ chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPassword(generateStrongPassword(12));
                      setShowPassword(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Generate
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="t-pw-only"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-11 py-2 text-sm font-mono-num text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="t-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Teacher Name <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      id="t-name"
                      type="text"
                      maxLength={LIMITS.TEACHER_NAME_MAX}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Mr. Banda"
                      required
                      className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="t-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Teacher Login Email <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      id="t-email"
                      type="email"
                      maxLength={LIMITS.EMAIL_MAX}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="teacher@gmail.com"
                      required
                      className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                {mode === 'add' ? (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="t-pw" className="text-xs font-medium text-[var(--ink-secondary)]">
                        Optional Login Password (8+ chars)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPassword(generateStrongPassword(12));
                          setShowPassword(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="t-pw"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Leave blank if signing in with Google"
                        className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-11 py-2 text-sm font-mono-num text-[var(--ink)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-[var(--ink)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Active access (uncheck to immediately pause this teacher&apos;s access)</span>
                  </label>
                )}

                {/* Assigned Classes */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-[var(--ink-secondary)]">
                      Assigned Classes
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {assignedGrades.length === 0 ? 'All classes allowed' : `${assignedGrades.length} selected`}
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border)] p-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {Array.from(new Set([...availableGrades, ...assignedGrades])).map((g) => (
                      <label key={g} className="flex items-center gap-1.5 text-xs text-[var(--ink)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={assignedGrades.includes(g)}
                          onChange={() => setAssignedGrades((prev) => toggleItem(prev, g, LIMITS.TEACHER_GRADES_MAX))}
                          className="rounded border-[var(--border)] accent-[var(--accent)]"
                        />
                        <span className="truncate">{g}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Assigned Subjects */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-[var(--ink-secondary)]">
                      Assigned Subjects
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {assignedSubjects.length === 0 ? 'All subjects allowed' : `${assignedSubjects.length} selected`}
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border)] p-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {Array.from(new Set([...availableSubjects, ...assignedSubjects])).map((s) => (
                      <label key={s} className="flex items-center gap-1.5 text-xs text-[var(--ink)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={assignedSubjects.includes(s)}
                          onChange={() => setAssignedSubjects((prev) => toggleItem(prev, s, LIMITS.TEACHER_SUBJECTS_MAX))}
                          className="rounded border-[var(--border)] accent-[var(--accent)]"
                        />
                        <span className="truncate">{s}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </ModalShell>
  );
};
