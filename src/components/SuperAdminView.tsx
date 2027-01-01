import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Copy,
  KeyRound,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import { buildSchoolLink } from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import { deleteSchoolCascade } from '../lib/firestoreService';
import type { School } from '../lib/types';
import { ConfirmButton } from './ConfirmButton';
import { PWAInstallButton } from './PWAInstallButton';
import { SchoolFormModal, type SchoolModalMode } from './SchoolFormModal';

interface SuperAdminViewProps {
  schools: School[];
  loading: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
  onOpenSchool: (school: School) => void;
  onSchoolsChange: (next: School[] | ((prev: School[]) => School[])) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  schools,
  loading,
  error,
  lastSyncedAt,
  theme,
  onToggleTheme,
  onRefresh,
  onSignOut,
  onOpenSchool,
  onSchoolsChange,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: SchoolModalMode;
    school: School | null;
  }>({ open: false, mode: 'create', school: null });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        s.adminEmail.toLowerCase().includes(q) ||
        s.headTeacher.toLowerCase().includes(q),
    );
  }, [schools, search]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopySchoolLink = async (school: School) => {
    const link = buildSchoolLink(school.name);
    try {
      await navigator.clipboard.writeText(link);
      onNotify(`Copied sign-in link for ${school.name}.`, 'success');
    } catch {
      onNotify(`Link: ${link}`, 'info');
    }
  };

  const handleSavedSchool = (saved: School, isNew: boolean) => {
    onSchoolsChange((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      const next =
        isNew && !exists
          ? [...prev, saved]
          : exists
            ? prev.map((item) => (item.id === saved.id ? saved : item))
            : [...prev, saved];
      return [...next].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    });
  };

  const handleDeleteSchool = async (school: School) => {
    try {
      await deleteSchoolCascade(school.id);
      onSchoolsChange(schools.filter((s) => s.id !== school.id));
      onNotify(`Deleted ${school.name} and all its records.`, 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="./icon.svg" alt="School Report Card" className="w-7 h-7 rounded-md shrink-0" />
            <span className="font-display text-lg font-semibold text-[var(--ink)] whitespace-nowrap truncate">
              School Report Card
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh schools"
              title="Refresh schools"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {/* Heading + Primary CTA */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div>
            <p className="text-xs text-[var(--ink-muted)] mb-1">
              Super Admin Console · {schools.length} {schools.length === 1 ? 'school' : 'schools'}
              {lastSyncedAt ? ` · Cached ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
              Registered Schools
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: 'create', school: null })}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add School</span>
          </button>
        </div>

        {/* Search */}
        <div className="mt-5 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search schools by name, email, or city..."
              className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">
            Showing {filtered.length} of {schools.length}
          </span>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}

        {/* Loading skeleton */}
        {loading && schools.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
            {[1, 2, 3].map((row) => (
              <div key={row} className="p-5 animate-pulse flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-56 rounded bg-[var(--surface-muted)]" />
                  <div className="h-3 w-72 rounded bg-[var(--surface-muted)]" />
                </div>
                <div className="h-9 w-28 rounded bg-[var(--surface-muted)]" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
            <h2 className="text-base font-semibold text-[var(--ink)]">
              {schools.length === 0 ? 'No schools registered yet' : 'No matching schools'}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
              {schools.length === 0
                ? 'Add your first school to create its isolated report card workspace and optional login password.'
                : 'Try adjusting your search query.'}
            </p>
            {schools.length === 0 ? (
              <button
                type="button"
                onClick={() => setModalState({ open: true, mode: 'create', school: null })}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add First School</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
            {filtered.map((school) => {
              const metaParts = [
                school.location || 'No location',
                school.headTeacher ? `Head: ${school.headTeacher}` : null,
                school.phone || null,
              ].filter(Boolean);

              return (
                <article
                  key={school.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[var(--surface-muted)]/40 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h2 className="text-base font-semibold text-[var(--ink)] truncate">
                        {school.name}
                      </h2>
                      <span
                        className={`text-xs font-medium ${
                          school.linkedUid ? 'text-[var(--accent)]' : 'text-[var(--warning)]'
                        }`}
                      >
                        {school.linkedUid ? 'Password Active' : 'No Password Set'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {school.adminEmail}
                      <span className="mx-1.5 text-[var(--ink-muted)]" aria-hidden="true">·</span>
                      {metaParts.join(' · ')}
                    </p>
                    {school.motto ? (
                      <p className="text-xs italic text-[var(--ink-muted)] truncate">&ldquo;{school.motto}&rdquo;</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenSchool(school)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopySchoolLink(school)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy School Link</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModalState({ open: true, mode: 'password', school })}
                      className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{school.linkedUid ? 'Password / Reset' : 'Set Password'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModalState({ open: true, mode: 'edit', school })}
                      className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <ConfirmButton
                      label="Delete School"
                      confirmLabel="Confirm"
                      onConfirm={() => handleDeleteSchool(school)}
                      compact
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <SchoolFormModal
        open={modalState.open}
        mode={modalState.mode}
        school={modalState.school}
        existingSchools={schools}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSaved={handleSavedSchool}
        onNotify={onNotify}
      />
    </div>
  );
};
