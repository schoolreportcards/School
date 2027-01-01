import React, { useEffect, useState } from 'react';
import { EmailAuthProvider, linkWithCredential, updatePassword } from 'firebase/auth';
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { buildSchoolLink, LIMITS } from '../lib/constants';
import { auth, parseFriendlyError } from '../lib/firebase';
import { updateSchoolBranding } from '../lib/firestoreService';
import type { School } from '../lib/types';
import { ModalShell } from './ModalShell';

interface SchoolDetailsModalProps {
  open: boolean;
  school: School;
  isSuperAdmin: boolean;
  onClose: () => void;
  onUpdated: (school: School) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SchoolDetailsModal: React.FC<SchoolDetailsModalProps> = ({
  open,
  school,
  isSuperAdmin,
  onClose,
  onUpdated,
  onNotify,
}) => {
  const [name, setName] = useState(school.name);
  const [location, setLocation] = useState(school.location);
  const [phone, setPhone] = useState(school.phone);
  const [motto, setMotto] = useState(school.motto);
  const [headTeacher, setHeadTeacher] = useState(school.headTeacher);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Self password change (school accounts only)
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(school.name);
    setLocation(school.location);
    setPhone(school.phone);
    setMotto(school.motto);
    setHeadTeacher(school.headTeacher);
    setErrorMsg(null);
    setCopiedLink(false);
    setNewPassword('');
    setConfirmPassword('');
    setPwError(null);
    setPwSuccess(null);
    setShowPw(false);
  }, [open, school]);

  const currentUser = auth.currentUser;
  const hasPasswordProvider = Boolean(
    currentUser?.providerData.some((p) => p.providerId === 'password'),
  );
  const canChangeOwnPassword = !isSuperAdmin && Boolean(currentUser);

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg('School name is required.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateSchoolBranding(school, {
        name,
        location,
        phone,
        motto,
        headTeacher,
      });
      onUpdated(updated);
      onNotify('School details updated.', 'success');
      onClose();
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    const link = buildSchoolLink(name || school.name);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      onNotify('School sign-in link copied.', 'success');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify(`Link: ${link}`, 'info');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentUser) return;
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }

    setPwBusy(true);
    try {
      if (hasPasswordProvider) {
        await updatePassword(currentUser, newPassword);
        setPwSuccess('Your login password has been updated.');
      } else if (currentUser.email) {
        const cred = EmailAuthProvider.credential(currentUser.email, newPassword);
        await linkWithCredential(currentUser, cred);
        setPwSuccess('Password sign-in has been linked to your account.');
      } else {
        setPwError('Your account does not have an email address to link a password.');
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      onNotify('Password updated.', 'success');
    } catch (err) {
      setPwError(parseFriendlyError(err));
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="School Details"
      subtitle="Branding printed on report cards and PDF exports."
      maxWidthClass="max-w-xl"
      backKey="school-details"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            Close
          </button>
          <button
            type="submit"
            form="school-branding-form"
            disabled={saving}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>Save Details</span>
          </button>
        </>
      }
    >
      <div className="space-y-6">
        <form id="school-branding-form" onSubmit={handleSaveBranding} className="space-y-4">
          {errorMsg ? (
            <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]">
              {errorMsg}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="detail-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                School Name
              </label>
              <input
                id="detail-name"
                type="text"
                maxLength={LIMITS.SCHOOL_NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-location" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Location
              </label>
              <input
                id="detail-location"
                type="text"
                maxLength={LIMITS.LOCATION_MAX}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Phone
              </label>
              <input
                id="detail-phone"
                type="text"
                maxLength={LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="detail-motto" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Motto
              </label>
              <input
                id="detail-motto"
                type="text"
                maxLength={LIMITS.MOTTO_MAX}
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-head" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Head Teacher
              </label>
              <input
                id="detail-head"
                type="text"
                maxLength={LIMITS.HEAD_TEACHER_MAX}
                value={headTeacher}
                onChange={(e) => setHeadTeacher(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Assigned Login Email
              </label>
              <input
                id="detail-email"
                type="email"
                value={school.adminEmail}
                readOnly
                disabled
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--ink-muted)] cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[var(--ink-muted)]">
              Share a link that pre-fills this school name on sign-in.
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
        </form>

        {canChangeOwnPassword ? (
          <form onSubmit={handleChangePassword} className="border-t border-[var(--border)] pt-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" />
              <span>{hasPasswordProvider ? 'Change Login Password' : 'Add Email & Password Login'}</span>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              {hasPasswordProvider
                ? 'Update the password used to sign in to this school account.'
                : 'You signed in with Google. Set a password here so you can also sign in with Email & Password.'}
            </p>

            {pwError ? (
              <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                {pwError}
              </div>
            ) : null}
            {pwSuccess ? (
              <div role="status" className="rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
                {pwSuccess}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (8+ chars)"
                  className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3 pr-10 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => !p)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <input
                type={showPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={pwBusy || !newPassword}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
            >
              {pwBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>{hasPasswordProvider ? 'Update Password' : 'Link Password'}</span>
            </button>
          </form>
        ) : null}
      </div>
    </ModalShell>
  );
};
