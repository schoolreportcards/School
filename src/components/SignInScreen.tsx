import React, { useMemo, useState } from 'react';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { Eye, EyeOff, Loader2, Moon, Sun, ArrowLeft } from 'lucide-react';
import { auth, googleProvider, parseFriendlyError, triggerPasswordResetEmail } from '../lib/firebase';
import { isValidEmail, normalizeEmail } from '../lib/constants';
import { PWAInstallButton } from './PWAInstallButton';
import type { ThemeMode } from '../hooks/useTheme';

interface SignInScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  accessNotice?: string | null;
  onClearNotice?: () => void;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  theme,
  onToggleTheme,
  accessNotice,
  onClearNotice,
}) => {
  const prefilledSchoolName = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('name') || '').trim().slice(0, 120);
    } catch {
      return '';
    }
  }, []);

  const [mode, setMode] = useState<'signin' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    onClearNotice?.();

    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    onClearNotice?.();

    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Enter the email address registered to your school account.');
      return;
    }

    setSubmitting(true);
    try {
      await triggerPasswordResetEmail(cleanEmail);
      setInfoMsg(`Password reset link sent to ${cleanEmail}. Check your inbox and spam folder.`);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    onClearNotice?.();
    setGoogleBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--canvas)] text-[var(--ink)]">
      {/* Quiet top utility bar */}
      <header className="flex items-center justify-between gap-4 px-5 sm:px-8 h-16 border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./icon.svg"
            alt="School Report Card"
            className="w-7 h-7 rounded-md shrink-0"
          />
          <span className="font-display text-lg font-semibold tracking-tight text-[var(--ink)] whitespace-nowrap truncate">
            School Report Card
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Sign-In Area */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-[440px]">
          <div className="mb-7 text-center">
            {prefilledSchoolName ? (
              <p className="text-xs font-medium tracking-wide text-[var(--accent)] mb-2">
                {prefilledSchoolName}
              </p>
            ) : null}
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--ink)] text-balance">
              {prefilledSchoolName ? prefilledSchoolName : 'Report Cards Portal'}
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)] leading-relaxed">
              {mode === 'signin'
                ? 'Sign in to manage learners, enter marks, and export branded report cards.'
                : 'Enter your registered email address to receive a password reset link.'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7">
            {accessNotice ? (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-sm text-[var(--warning)] leading-snug"
              >
                {accessNotice}
              </div>
            ) : null}

            {errorMsg ? (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)] leading-snug"
              >
                {errorMsg}
              </div>
            ) : null}

            {infoMsg ? (
              <div
                role="status"
                className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm text-[var(--accent)] leading-snug"
              >
                {infoMsg}
              </div>
            ) : null}

            {mode === 'signin' ? (
              <form onSubmit={handleEmailSignIn} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="signin-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="school@example.com"
                    required
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label htmlFor="signin-password" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="signin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                      className="w-full min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-11 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || googleBusy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Sign In</span>
                </button>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-[var(--border)]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-[var(--surface)] px-3 text-[var(--ink-muted)]">or</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={submitting || googleBusy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-60 transition-colors"
                >
                  {googleBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  <span>Continue with Google</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="reset-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    School Login Email
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="school@example.com"
                    required
                    className="w-full min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Send Reset Link</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] py-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
