import React, { useEffect, useRef, useState } from 'react';
import { EmailAuthProvider, linkWithCredential, updatePassword } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImagePlus,
  KeyRound,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  exportSchoolBackupCsv,
  exportSchoolBackupJson,
  type ParsedBackupSummary,
  parseAndValidateBackupJson,
} from '../lib/backup';
import { buildSchoolLink, GRADING_SCALES, type GradingScale, LIMITS } from '../lib/constants';
import { auth, parseFriendlyError } from '../lib/firebase';
import { restoreSchoolBackup, updateSchoolBranding } from '../lib/firestoreService';
import { compressDateStampImage, compressSchoolLogo, compressSignatureImage } from '../lib/imageUtils';
import type { AssessmentResult, Learner, School } from '../lib/types';
import { ModalShell } from './ModalShell';

interface SchoolDetailsModalProps {
  open: boolean;
  school: School;
  learners: Learner[];
  results: AssessmentResult[];
  isSuperAdmin: boolean;
  onClose: () => void;
  onUpdated: (school: School) => void;
  onDataRestored: (nextLearners: Learner[], nextResults: AssessmentResult[]) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SchoolDetailsModal: React.FC<SchoolDetailsModalProps> = ({
  open,
  school,
  learners,
  results,
  isSuperAdmin,
  onClose,
  onUpdated,
  onDataRestored,
  onNotify,
}) => {
  const [name, setName] = useState(school.name);
  const [location, setLocation] = useState(school.location);
  const [phone, setPhone] = useState(school.phone);
  const [motto, setMotto] = useState(school.motto);
  const [headTeacher, setHeadTeacher] = useState(school.headTeacher);
  const [logoDataUrl, setLogoDataUrl] = useState(school.logoDataUrl ?? '');
  const [signatureDataUrl, setSignatureDataUrl] = useState(school.headTeacherSignatureDataUrl ?? '');
  const [classSignatureDataUrl, setClassSignatureDataUrl] = useState(school.classTeacherSignatureDataUrl ?? '');
  const [dateStampDataUrl, setDateStampDataUrl] = useState(school.dateStampDataUrl ?? '');
  const [academicYear, setAcademicYear] = useState(school.academicYear ?? '');
  const [closingDate, setClosingDate] = useState(school.closingDate ?? '');
  const [nextTermDate, setNextTermDate] = useState(school.nextTermDate ?? '');
  const [gradingScale, setGradingScale] = useState<GradingScale>(school.gradingScale ?? 'ecz');
  const [logoBusy, setLogoBusy] = useState(false);
  const [signatureBusy, setSignatureBusy] = useState(false);
  const [classSignatureBusy, setClassSignatureBusy] = useState(false);
  const [stampBusy, setStampBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const signatureInputRef = useRef<HTMLInputElement | null>(null);
  const classSignatureInputRef = useRef<HTMLInputElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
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

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<ParsedBackupSummary | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(school.name);
    setLocation(school.location);
    setPhone(school.phone);
    setMotto(school.motto);
    setHeadTeacher(school.headTeacher);
    setLogoDataUrl(school.logoDataUrl ?? '');
    setSignatureDataUrl(school.headTeacherSignatureDataUrl ?? '');
    setClassSignatureDataUrl(school.classTeacherSignatureDataUrl ?? '');
    setDateStampDataUrl(school.dateStampDataUrl ?? '');
    setAcademicYear(school.academicYear ?? '');
    setClosingDate(school.closingDate ?? '');
    setNextTermDate(school.nextTermDate ?? '');
    setGradingScale(school.gradingScale ?? 'ecz');
    setLogoBusy(false);
    setSignatureBusy(false);
    setClassSignatureBusy(false);
    setStampBusy(false);
    setErrorMsg(null);
    setCopiedLink(false);
    setNewPassword('');
    setConfirmPassword('');
    setPwError(null);
    setPwSuccess(null);
    setShowPw(false);
    setPendingBackup(null);
    setBackupError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
    if (signatureInputRef.current) {
      signatureInputRef.current.value = '';
    }
    if (classSignatureInputRef.current) {
      classSignatureInputRef.current.value = '';
    }
    if (stampInputRef.current) {
      stampInputRef.current.value = '';
    }
  }, [open, school]);

  const handleSelectLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setLogoBusy(true);
    try {
      const compressed = await compressSchoolLogo(file);
      setLogoDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process logo image.');
    } finally {
      setLogoBusy(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleSelectSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSignatureBusy(true);
    try {
      const compressed = await compressSignatureImage(file);
      setSignatureDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process signature image.');
    } finally {
      setSignatureBusy(false);
      if (signatureInputRef.current) {
        signatureInputRef.current.value = '';
      }
    }
  };

  const handleSelectClassSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setClassSignatureBusy(true);
    try {
      const compressed = await compressSignatureImage(file);
      setClassSignatureDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process Class Teacher signature image.');
    } finally {
      setClassSignatureBusy(false);
      if (classSignatureInputRef.current) {
        classSignatureInputRef.current.value = '';
      }
    }
  };

  const handleSelectStamp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStampBusy(true);
    try {
      const compressed = await compressDateStampImage(file);
      setDateStampDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process datestamp image.');
    } finally {
      setStampBusy(false);
      if (stampInputRef.current) {
        stampInputRef.current.value = '';
      }
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setPendingBackup(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setBackupError('Backup file is too large (max 10 MB).');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      setPendingBackup(parsed);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not read backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setBackupError(null);
    setRestoreBusy(true);
    try {
      const stats = await restoreSchoolBackup(
        school.id,
        learners,
        results,
        pendingBackup.backup,
      );
      onDataRestored(stats.learners, stats.results);
      setPendingBackup(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      const totalChanges =
        stats.learnersCreated +
        stats.learnersUpdated +
        stats.resultsCreated +
        stats.resultsUpdated;
      if (totalChanges === 0) {
        onNotify('All pupils and marks in this backup are already up to date.', 'info');
      } else {
        onNotify(
          `Restored ${stats.learnersCreated + stats.learnersUpdated} pupils and ${stats.resultsCreated + stats.resultsUpdated} results.`,
          'success',
        );
      }
    } catch (err) {
      setBackupError(parseFriendlyError(err));
    } finally {
      setRestoreBusy(false);
    }
  };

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
        logoDataUrl,
        headTeacherSignatureDataUrl: signatureDataUrl,
        classTeacherSignatureDataUrl: classSignatureDataUrl,
        dateStampDataUrl,
        academicYear,
        closingDate,
        nextTermDate,
        gradingScale,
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

          {/* School Crest / Logo Upload */}
          <div className="flex flex-wrap items-center gap-4 pb-3 border-b border-[var(--border)]">
            <div className="h-16 w-16 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 flex items-center justify-center overflow-hidden shrink-0">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="School crest preview"
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <ImagePlus className="w-5 h-5 text-[var(--ink-muted)]" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                School Crest / Logo
              </div>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Optional PNG or JPEG printed on report cards and PDFs (automatically resized).
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={logoBusy}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
                >
                  {logoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{logoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                </button>
                {logoDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="inline-flex items-center gap-1 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                ) : null}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleSelectLogo(e)}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Head Teacher Signature, Class Teacher Signature & Official School Datestamp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-[var(--border)]">
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Head Teacher Signature
              </div>
              <div className="h-16 w-full rounded-lg border border-[var(--border)] bg-white flex items-center justify-center overflow-hidden px-2">
                {signatureDataUrl ? (
                  <img
                    src={signatureDataUrl}
                    alt="Head Teacher signature preview"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No signature uploaded</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => signatureInputRef.current?.click()}
                  disabled={signatureBusy}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
                >
                  {signatureBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{signatureDataUrl ? 'Change' : 'Upload Signature'}</span>
                </button>
                {signatureDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setSignatureDataUrl('')}
                    className="inline-flex items-center gap-1 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                ) : null}
                <input
                  ref={signatureInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleSelectSignature(e)}
                  className="hidden"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Official Datestamp / Stamp
              </div>
              <div className="h-16 w-full rounded-lg border border-[var(--border)] bg-white flex items-center justify-center overflow-hidden px-2">
                {dateStampDataUrl ? (
                  <img
                    src={dateStampDataUrl}
                    alt="School datestamp preview"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No datestamp uploaded</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => stampInputRef.current?.click()}
                  disabled={stampBusy}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
                >
                  {stampBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{dateStampDataUrl ? 'Change' : 'Upload Datestamp'}</span>
                </button>
                {dateStampDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setDateStampDataUrl('')}
                    className="inline-flex items-center gap-1 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                ) : null}
                <input
                  ref={stampInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleSelectStamp(e)}
                  className="hidden"
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Class Teacher Signature
              </div>
              <div className="h-16 w-full rounded-lg border border-[var(--border)] bg-white flex items-center justify-center overflow-hidden px-2">
                {classSignatureDataUrl ? (
                  <img
                    src={classSignatureDataUrl}
                    alt="Class Teacher signature preview"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No signature uploaded</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => classSignatureInputRef.current?.click()}
                  disabled={classSignatureBusy}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
                >
                  {classSignatureBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{classSignatureDataUrl ? 'Change' : 'Upload Signature'}</span>
                </button>
                {classSignatureDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setClassSignatureDataUrl('')}
                    className="inline-flex items-center gap-1 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                ) : null}
                <input
                  ref={classSignatureInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleSelectClassSignature(e)}
                  className="hidden"
                />
              </div>
            </div>
            <p className="sm:col-span-2 text-[11px] text-[var(--ink-muted)] leading-relaxed">
              White paper backgrounds are removed automatically. Uploaded signatures and stamps print automatically on report cards and PDFs — only school admins can change or remove them.
            </p>
          </div>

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

            <div>
              <label htmlFor="detail-year" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Academic Year
              </label>
              <input
                id="detail-year"
                type="text"
                maxLength={LIMITS.ACADEMIC_YEAR_MAX}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 2027"
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-scale" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Grading Scale
              </label>
              <select
                id="detail-scale"
                value={gradingScale}
                onChange={(e) => setGradingScale(e.target.value as GradingScale)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                {GRADING_SCALES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="detail-closing" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Term Closing Date
              </label>
              <input
                id="detail-closing"
                type="text"
                maxLength={LIMITS.DATE_LABEL_MAX}
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                placeholder="e.g. 11 April 2027"
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="detail-next-term" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Next Term Opens
              </label>
              <input
                id="detail-next-term"
                type="text"
                maxLength={LIMITS.DATE_LABEL_MAX}
                value={nextTermDate}
                onChange={(e) => setNextTermDate(e.target.value)}
                placeholder="e.g. 5 May 2027"
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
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

        {/* Backups & Restore */}
        <section className="border-t border-[var(--border)] pt-5 space-y-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink)]">Backups &amp; Restore</h3>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)] leading-relaxed">
              Save a copy of your {learners.length} pupil{learners.length === 1 ? '' : 's'} and {results.length} result{results.length === 1 ? '' : 's'} to Google Drive, a flash drive, or your computer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exportSchoolBackupJson(school, learners, results);
                onNotify('JSON backup downloaded.', 'success');
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Backup (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportSchoolBackupCsv(school, learners, results);
                onNotify('CSV marks spreadsheet downloaded.', 'success');
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV (Excel)</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={restoreBusy}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restore Backup</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleSelectBackupFile(e)}
              className="hidden"
            />
          </div>

          {backupError ? (
            <div role="alert" className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {backupError}
            </div>
          ) : null}

          {pendingBackup ? (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3.5 space-y-2.5 text-xs">
              <div className="text-[var(--ink)] leading-relaxed">
                Ready to merge <strong>{pendingBackup.backup.learners.length}</strong> pupil{pendingBackup.backup.learners.length === 1 ? '' : 's'} and{' '}
                <strong>{pendingBackup.backup.results.length}</strong> result{pendingBackup.backup.results.length === 1 ? '' : 's'} from{' '}
                <strong>{pendingBackup.backup.school.name}</strong>
                {pendingBackup.backup.exportedAt
                  ? ` (${new Date(pendingBackup.backup.exportedAt).toLocaleDateString()})`
                  : ''}
                . Existing records not in the backup are kept intact.
              </div>
              {pendingBackup.backup.school.id && pendingBackup.backup.school.id !== school.id ? (
                <div className="text-[var(--warning)]">
                  Note: This backup was exported from a different school record ({pendingBackup.backup.school.name}). Restoring will import its pupils and marks into <strong>{school.name}</strong>.
                </div>
              ) : null}
              {pendingBackup.skippedResults > 0 ? (
                <div className="text-[var(--ink-muted)]">
                  {pendingBackup.skippedResults} invalid or orphaned result{pendingBackup.skippedResults === 1 ? '' : 's'} will be skipped.
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleConfirmRestore()}
                  disabled={restoreBusy}
                  className="inline-flex items-center gap-1.5 min-h-[36px] rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {restoreBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Confirm Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingBackup(null);
                    setBackupError(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  disabled={restoreBusy}
                  className="min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </section>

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
