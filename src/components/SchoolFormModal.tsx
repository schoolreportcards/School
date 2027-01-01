import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, RefreshCw, Send } from 'lucide-react';
import {
  buildSchoolLink,
  generateStrongPassword,
  isValidEmail,
  LIMITS,
  normalizeEmail,
} from '../lib/constants';
import { createSchoolAuthAccount, parseFriendlyError, triggerPasswordResetEmail } from '../lib/firebase';
import { createSchoolRecord, updateSchoolByAdmin, updateSchoolLinkedUid } from '../lib/firestoreService';
import type { School } from '../lib/types';
import { ModalShell } from './ModalShell';

export type SchoolModalMode = 'create' | 'edit' | 'password';

interface SchoolFormModalProps {
  open: boolean;
  mode: SchoolModalMode;
  school: School | null;
  existingSchools: School[];
  onClose: () => void;
  onSaved: (school: School, isNew: boolean) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SchoolFormModal: React.FC<SchoolFormModalProps> = ({
  open,
  mode,
  school,
  existingSchools,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [motto, setMotto] = useState('');
  const [headTeacher, setHeadTeacher] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSaving(false);
    setResetBusy(false);
    setPassword('');
    setShowPassword(false);
    setCopiedLink(false);

    if (school && mode !== 'create') {
      setName(school.name);
      setLocation(school.location);
      setPhone(school.phone);
      setMotto(school.motto);
      setHeadTeacher(school.headTeacher);
      setAdminEmail(school.adminEmail);
    } else {
      setName('');
      setLocation('');
      setPhone('');
      setMotto('');
      setHeadTeacher('');
      setAdminEmail('');
    }
  }, [open, mode, school]);

  const handleCopyLink = async () => {
    const link = buildSchoolLink(name || school?.name || '');
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      onNotify('School sign-in link copied.', 'success');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify('Could not copy automatically. Link: ' + link, 'info');
    }
  };

  const handleSendResetEmail = async () => {
    if (!school?.adminEmail) return;
    setResetBusy(true);
    setErrorMsg(null);
    try {
      await triggerPasswordResetEmail(school.adminEmail);
      onNotify(`Password reset email sent to ${school.adminEmail}.`, 'success');
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setResetBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'password' && school) {
      if (school.linkedUid) {
        onClose();
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Enter a password of at least 8 characters.');
        return;
      }
      setSaving(true);
      try {
        const uid = await createSchoolAuthAccount(school.adminEmail, password);
        const updated = await updateSchoolLinkedUid(school, uid);
        onSaved(updated, false);
        onNotify(`Login password activated for ${school.name}.`, 'success');
        onClose();
      } catch (err) {
        setErrorMsg(parseFriendlyError(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = normalizeEmail(adminEmail);

    if (!cleanName) {
      setErrorMsg('School name is required.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Enter a valid school login email.');
      return;
    }
    const duplicate = existingSchools.find(
      (s) => s.adminEmail.toLowerCase() === cleanEmail && s.id !== school?.id,
    );
    if (duplicate) {
      setErrorMsg(`This login email is already assigned to "${duplicate.name}". Each school must use a unique email.`);
      return;
    }
    if (password && password.length < 8) {
      setErrorMsg('Login password must be at least 8 characters long.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'create') {
        // Save the school record first so no orphan Auth account is created on rules errors,
        // then close immediately while the optional password login finishes in the background.
        const created = await createSchoolRecord({
          name: cleanName,
          location,
          phone,
          motto,
          headTeacher,
          adminEmail: cleanEmail,
          linkedUid: '',
        });
        onSaved(created, true);
        onClose();

        if (password) {
          onNotify(`${created.name} added — activating password login...`, 'info');
          void (async () => {
            try {
              const linkedUid = await createSchoolAuthAccount(cleanEmail, password);
              const linked = await updateSchoolLinkedUid(created, linkedUid);
              onSaved(linked, false);
              onNotify(`${created.name} login password activated.`, 'success');
            } catch (authErr) {
              onNotify(
                `${created.name} was added, but password login failed: ${parseFriendlyError(authErr)} Retry via Set Password.`,
                'error',
              );
            }
          })();
        } else {
          onNotify(`${created.name} created. You can set a login password anytime.`, 'success');
        }
      } else if (school) {
        let linkedUid = school.linkedUid;
        if (password && !linkedUid) {
          linkedUid = await createSchoolAuthAccount(cleanEmail, password);
        }
        const updated = await updateSchoolByAdmin(school, {
          name: cleanName,
          location,
          phone,
          motto,
          headTeacher,
          adminEmail: cleanEmail,
          linkedUid,
        });
        onSaved(updated, false);
        onNotify(`${updated.name} updated.`, 'success');
        onClose();
      }
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'create'
      ? 'Add New School'
      : mode === 'password'
        ? school?.linkedUid
          ? 'Password / Reset'
          : 'Set School Password'
        : 'Edit School';

  const subtitle =
    mode === 'create'
      ? 'Create an isolated school workspace. Passwords are sent directly to Firebase Auth and never stored in Firestore.'
      : mode === 'password'
        ? school?.name
        : 'Update school details, login email, or link a sign-in password.';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-xl"
      backKey={`school-${mode}`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            Cancel
          </button>
          {!(mode === 'password' && school?.linkedUid) ? (
            <button
              type="submit"
              form="school-form"
              disabled={saving}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{mode === 'create' ? 'Create School' : mode === 'password' ? 'Set Password' : 'Save Changes'}</span>
            </button>
          ) : null}
        </>
      }
    >
      <form id="school-form" onSubmit={handleSubmit} className="space-y-4">
        {errorMsg ? (
          <div
            ref={errorRef}
            role="alert"
            className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)] leading-snug"
          >
            {errorMsg}
          </div>
        ) : null}

        {mode === 'password' && school ? (
          school.linkedUid ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-4 space-y-1.5">
                <div className="text-xs font-medium text-[var(--ink-muted)]">Active School Login Account</div>
                <div className="text-sm font-medium text-[var(--ink)]">{school.adminEmail}</div>
                <div className="text-xs font-mono-num text-[var(--ink-muted)] break-all">UID: {school.linkedUid}</div>
              </div>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                This school already has an active login account. Send a secure password reset email so the school administrator can set a new password directly.
              </p>
              <button
                type="button"
                onClick={handleSendResetEmail}
                disabled={resetBusy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                {resetBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Send Reset Email</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Create an Email &amp; Password sign-in account for <strong className="text-[var(--ink)]">{school.adminEmail}</strong> without signing you out. Only the generated account UID is saved to Firestore.
              </p>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="set-pw-input" className="text-xs font-medium text-[var(--ink-secondary)]">
                    Login Password (8+ characters)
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
                    id="set-pw-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-11 py-2.5 text-sm font-mono-num text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  Copy and share this password securely with the school. It will not be shown again after saving.
                </p>
              </div>
            </div>
          )
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="school-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  School Name <span className="text-[var(--danger)]">*</span>
                </label>
                <input
                  id="school-name"
                  type="text"
                  maxLength={LIMITS.SCHOOL_NAME_MAX}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lusaka Academic Secondary School"
                  required
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="school-location" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Location / Address
                </label>
                <input
                  id="school-location"
                  type="text"
                  maxLength={LIMITS.LOCATION_MAX}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City, Province or Street"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="school-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Phone Number
                </label>
                <input
                  id="school-phone"
                  type="text"
                  maxLength={LIMITS.PHONE_MAX}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+260 ..."
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="school-motto" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  School Motto
                </label>
                <input
                  id="school-motto"
                  type="text"
                  maxLength={LIMITS.MOTTO_MAX}
                  value={motto}
                  onChange={(e) => setMotto(e.target.value)}
                  placeholder="e.g. Excellence Through Discipline"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="school-head" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Head Teacher
                </label>
                <input
                  id="school-head"
                  type="text"
                  maxLength={LIMITS.HEAD_TEACHER_MAX}
                  value={headTeacher}
                  onChange={(e) => setHeadTeacher(e.target.value)}
                  placeholder="Name on report card"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="school-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Login Email <span className="text-[var(--danger)]">*</span>
                </label>
                <input
                  id="school-email"
                  type="email"
                  maxLength={LIMITS.EMAIL_MAX}
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@school.edu"
                  required
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {mode === 'create' || (mode === 'edit' && !school?.linkedUid) ? (
              <div className="border-t border-[var(--border)] pt-4">
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="school-password" className="text-xs font-medium text-[var(--ink-secondary)] inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Optional Login Password (8+ chars)</span>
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
                    id="school-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank if using Google sign-in or setting later"
                    className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-11 py-2 text-sm font-mono-num text-[var(--ink)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  Creates a Firebase Auth account via an isolated secondary instance without signing you out. Plaintext passwords are never saved to Firestore.
                </p>
              </div>
            ) : (
              <div className="border-t border-[var(--border)] pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[var(--ink-secondary)]">
                  Login account active · <span className="font-mono-num text-[var(--ink-muted)]">{school?.adminEmail}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSendResetEmail}
                  disabled={resetBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-60 transition-colors"
                >
                  {resetBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Send Reset Email
                </button>
              </div>
            )}

            {name.trim() || school?.name ? (
              <div className="border-t border-[var(--border)] pt-4 flex items-center justify-between gap-3">
                <span className="text-xs text-[var(--ink-muted)] truncate">
                  Direct link pre-fills this school name on sign-in.
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied' : 'Copy School Link'}</span>
                </button>
              </div>
            ) : null}
          </>
        )}
      </form>
    </ModalShell>
  );
};
