import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2, LogOut, Moon, Sun } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/OfflineBanner';
import { SchoolWorkspace } from './components/SchoolWorkspace';
import { SignInScreen } from './components/SignInScreen';
import { SuperAdminView } from './components/SuperAdminView';
import { ToastContainer } from './components/ToastContainer';
import { useTheme } from './hooks/useTheme';
import { clearUserCache, readCache, writeCache } from './lib/cache';
import { isDeveloperEmail } from './lib/constants';
import { auth, parseFriendlyError, testConnection } from './lib/firebase';
import {
  fetchSchoolLearners,
  fetchSchoolResults,
  findMySchool,
  findMyTeacherAccess,
  listAllSchools,
} from './lib/firestoreService';
import type { AssessmentResult, Learner, School, SchoolCacheData, Teacher, ToastItem } from './lib/types';

function checkIsSuperAdmin(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      isDeveloperEmail(user.email),
  );
}

function SchoolReportCardApp() {
  const { theme, toggleTheme } = useTheme();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessNotice, setAccessNotice] = useState<string | null>(null);

  // Super Admin state
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [schoolsError, setSchoolsError] = useState<string | null>(null);
  const [schoolsSyncedAt, setSchoolsSyncedAt] = useState<number | null>(null);

  // Active School Workspace state (used by School Accounts, Teachers, and Super Admin opening a school)
  const [activeSchool, setActiveSchool] = useState<School | null>(null);
  const [teacherProfile, setTeacherProfile] = useState<Teacher | null>(null);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceSyncedAt, setWorkspaceSyncedAt] = useState<number | null>(null);
  const [noLinkedSchool, setNoLinkedSchool] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(0);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `t-${Date.now()}-${++toastSeqRef.current}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, tone === 'error' ? 6000 : 3500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const isSuperAdmin = checkIsSuperAdmin(user);

  // One-time startup Firestore connection validation
  useEffect(() => {
    void testConnection();
  }, []);

  const loadSchoolWorkspaceData = useCallback(
    async (uid: string, school: School, useCacheFirst = true) => {
      setWorkspaceError(null);
      if (useCacheFirst) {
        const cached = readCache<SchoolCacheData>(uid, `workspace:${school.id}`);
        if (cached) {
          setActiveSchool(cached.school);
          setLearners(cached.learners);
          setResults(cached.results);
          setWorkspaceSyncedAt(cached.cachedAt);
        }
      }

      setWorkspaceLoading(true);
      try {
        const [fetchedLearners, fetchedResults] = await Promise.all([
          fetchSchoolLearners(school.id),
          fetchSchoolResults(school.id),
        ]);
        const now = Date.now();
        setLearners(fetchedLearners);
        setResults(fetchedResults);
        setWorkspaceSyncedAt(now);
        writeCache<SchoolCacheData>(uid, `workspace:${school.id}`, {
          school,
          learners: fetchedLearners,
          results: fetchedResults,
          cachedAt: now,
        });
      } catch (err) {
        setWorkspaceError(parseFriendlyError(err));
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [],
  );

  const loadAdminSchools = useCallback(async (uid: string, useCacheFirst = true) => {
    setSchoolsError(null);
    if (useCacheFirst) {
      const cached = readCache<{ schools: School[]; cachedAt: number }>(uid, 'admin-schools');
      if (cached) {
        setSchools(cached.schools);
        setSchoolsSyncedAt(cached.cachedAt);
      }
    }

    setSchoolsLoading(true);
    try {
      const fetched = await listAllSchools();
      const now = Date.now();
      setSchools(fetched);
      setSchoolsSyncedAt(now);
      writeCache(uid, 'admin-schools', { schools: fetched, cachedAt: now });
    } catch (err) {
      setSchoolsError(parseFriendlyError(err));
    } finally {
      setSchoolsLoading(false);
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setNoLinkedSchool(false);
      setWorkspaceError(null);
      setSchoolsError(null);

      if (!nextUser) {
        setActiveSchool(null);
        setTeacherProfile(null);
        setLearners([]);
        setResults([]);
        setSchools([]);
        setAuthReady(true);
        return;
      }

      setAccessNotice(null);
      setAuthReady(true);

      if (checkIsSuperAdmin(nextUser)) {
        setActiveSchool(null);
        setTeacherProfile(null);
        await loadAdminSchools(nextUser.uid, true);
      } else {
        // Hydrate cached school immediately for fast perceived boot & offline support
        const cachedSchool = readCache<School>(nextUser.uid, 'my-school');
        const cachedTeacher = readCache<Teacher | null>(nextUser.uid, 'my-teacher');
        if (cachedSchool) {
          setActiveSchool(cachedSchool);
          setTeacherProfile(cachedTeacher ?? null);
          const cachedWs = readCache<SchoolCacheData>(nextUser.uid, `workspace:${cachedSchool.id}`);
          if (cachedWs) {
            setLearners(cachedWs.learners);
            setResults(cachedWs.results);
            setWorkspaceSyncedAt(cachedWs.cachedAt);
          }
        }

        setWorkspaceLoading(true);
        try {
          const found = await findMySchool();
          if (found) {
            if (cachedSchool && cachedSchool.id !== found.id) {
              clearUserCache(nextUser.uid);
              setLearners([]);
              setResults([]);
            }
            setActiveSchool(found);
            setTeacherProfile(null);
            writeCache(nextUser.uid, 'my-school', found);
            writeCache(nextUser.uid, 'my-teacher', null);
            await loadSchoolWorkspaceData(nextUser.uid, found, true);
            return;
          }

          const teacherAccess = await findMyTeacherAccess();
          if (teacherAccess) {
            if (cachedSchool && cachedSchool.id !== teacherAccess.school.id) {
              clearUserCache(nextUser.uid);
              setLearners([]);
              setResults([]);
            }
            setActiveSchool(teacherAccess.school);
            setTeacherProfile(teacherAccess.teacher);
            writeCache(nextUser.uid, 'my-school', teacherAccess.school);
            writeCache(nextUser.uid, 'my-teacher', teacherAccess.teacher);
            await loadSchoolWorkspaceData(nextUser.uid, teacherAccess.school, true);
            return;
          }

          clearUserCache(nextUser.uid);
          setActiveSchool(null);
          setTeacherProfile(null);
          setLearners([]);
          setResults([]);
          setNoLinkedSchool(true);
          setWorkspaceLoading(false);
        } catch (err) {
          setWorkspaceError(parseFriendlyError(err));
          setWorkspaceLoading(false);
        }
      }
    });

    return unsubscribe;
  }, [loadAdminSchools, loadSchoolWorkspaceData]);

  const handleSignOut = async () => {
    const uidToClear = user?.uid;
    try {
      await signOut(auth);
      if (uidToClear) {
        clearUserCache(uidToClear);
      }
      setActiveSchool(null);
      setTeacherProfile(null);
      setLearners([]);
      setResults([]);
      setSchools([]);
      setNoLinkedSchool(false);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  // Sync localStorage cache whenever admin updates schools list
  const handleSchoolsChange = useCallback(
    (nextOrUpdater: School[] | ((prev: School[]) => School[])) => {
      setSchools((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        if (user) {
          const now = Date.now();
          setSchoolsSyncedAt(now);
          writeCache(user.uid, 'admin-schools', { schools: next, cachedAt: now });
        }
        return next;
      });
    },
    [user],
  );

  // Sync localStorage cache whenever school workspace data changes
  const persistWorkspaceCache = useCallback(
    (nextSchool: School, nextLearners: Learner[], nextResults: AssessmentResult[]) => {
      if (!user) return;
      const now = Date.now();
      setWorkspaceSyncedAt(now);
      writeCache<SchoolCacheData>(user.uid, `workspace:${nextSchool.id}`, {
        school: nextSchool,
        learners: nextLearners,
        results: nextResults,
        cachedAt: now,
      });
      if (!isSuperAdmin) {
        writeCache(user.uid, 'my-school', nextSchool);
      }
    },
    [user, isSuperAdmin],
  );

  const handleSchoolUpdated = useCallback(
    (updated: School) => {
      setActiveSchool(updated);
      persistWorkspaceCache(updated, learners, results);
      if (isSuperAdmin) {
        handleSchoolsChange(
          schools
            .map((s) => (s.id === updated.id ? updated : s))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
        );
      }
    },
    [learners, results, persistWorkspaceCache, isSuperAdmin, schools, handleSchoolsChange],
  );

  const handleLearnersChange = useCallback(
    (next: Learner[]) => {
      setLearners(next);
      if (activeSchool) {
        persistWorkspaceCache(activeSchool, next, results);
      }
    },
    [activeSchool, results, persistWorkspaceCache],
  );

  const handleResultsChange = useCallback(
    (next: AssessmentResult[]) => {
      setResults(next);
      if (activeSchool) {
        persistWorkspaceCache(activeSchool, learners, next);
      }
    },
    [activeSchool, learners, persistWorkspaceCache],
  );

  const handleOpenSchoolAsAdmin = async (school: School) => {
    setActiveSchool(school);
    setLearners([]);
    setResults([]);
    if (user) {
      await loadSchoolWorkspaceData(user.uid, school, true);
    }
  };

  // Initial auth loading gate
  if (!authReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--canvas)] text-[var(--ink-secondary)]">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
          <span>Loading portal...</span>
        </div>
      </div>
    );
  }

  // Signed-out view -> Straight to Sign-In page
  if (!user) {
    return (
      <>
        <SignInScreen
          theme={theme}
          onToggleTheme={toggleTheme}
          accessNotice={accessNotice}
          onClearNotice={() => setAccessNotice(null)}
        />
        <OfflineBanner />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Authenticated non-admin account with no linked school yet
  if (!isSuperAdmin && noLinkedSchool) {
    return (
      <div className="min-h-dvh flex flex-col bg-[var(--canvas)] text-[var(--ink)]">
        <header className="flex items-center justify-between px-5 sm:px-8 h-16 border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center gap-2.5">
            <img src="./icon.svg" alt="School Report Card" className="w-7 h-7 rounded-md" />
            <span className="font-display text-lg font-semibold">School Report Card</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <h1 className="font-display text-xl font-semibold text-[var(--ink)]">
              No school or teacher account linked
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)] leading-relaxed">
              You are signed in as <strong className="text-[var(--ink)]">{user.email}</strong>, but no active school or teacher workspace is assigned to this account yet.
            </p>
            {!user.emailVerified ? (
              <p className="mt-2 text-xs text-[var(--warning)]">
                If your school uses Google sign-in or email verification, verify your email address or ask the Head Teacher or administrator to link your account password.
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </main>
        <OfflineBanner />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Super Admin viewing a specific school workspace
  if (isSuperAdmin && activeSchool) {
    return (
      <>
        <SchoolWorkspace
          school={activeSchool}
          learners={learners}
          results={results}
          loading={workspaceLoading}
          error={workspaceError}
          lastSyncedAt={workspaceSyncedAt}
          isSuperAdmin
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackToAdmin={() => {
            setActiveSchool(null);
            setLearners([]);
            setResults([]);
          }}
          onRefresh={() => loadSchoolWorkspaceData(user.uid, activeSchool, false)}
          onSignOut={() => void handleSignOut()}
          onSchoolUpdated={handleSchoolUpdated}
          onLearnersChange={handleLearnersChange}
          onResultsChange={handleResultsChange}
          onNotify={notify}
        />
        <OfflineBanner />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Super Admin console
  if (isSuperAdmin) {
    return (
      <>
        <SuperAdminView
          schools={schools}
          loading={schoolsLoading}
          error={schoolsError}
          lastSyncedAt={schoolsSyncedAt}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRefresh={() => loadAdminSchools(user.uid, false)}
          onSignOut={() => void handleSignOut()}
          onOpenSchool={(school) => void handleOpenSchoolAsAdmin(school)}
          onSchoolsChange={handleSchoolsChange}
          onNotify={notify}
        />
        <OfflineBanner />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // School Account or Teacher workspace (isolated to their own school only)
  if (activeSchool) {
    return (
      <>
        <SchoolWorkspace
          school={activeSchool}
          learners={learners}
          results={results}
          loading={workspaceLoading}
          error={workspaceError}
          lastSyncedAt={workspaceSyncedAt}
          isSuperAdmin={false}
          teacherProfile={teacherProfile}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRefresh={() => loadSchoolWorkspaceData(user.uid, activeSchool, false)}
          onSignOut={() => void handleSignOut()}
          onSchoolUpdated={handleSchoolUpdated}
          onLearnersChange={handleLearnersChange}
          onResultsChange={handleResultsChange}
          onNotify={notify}
        />
        <OfflineBanner />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Loading school account workspace
  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--canvas)] text-[var(--ink-secondary)]">
      <div className="flex flex-col items-center gap-3 p-6 text-center max-w-md">
        {workspaceError ? (
          <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-5 text-sm text-[var(--danger)] space-y-4">
            <p>{workspaceError}</p>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            <span>Opening school workspace...</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SchoolReportCardApp />
    </ErrorBoundary>
  );
}
