import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileDown,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  PenLine,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import {
  ACADEMIC_TERMS,
  type AcademicTerm,
  buildSchoolLink,
  compareGradesNaturally,
  CUSTOM_SUBJECT_OPTION,
  formatOrdinal,
  STANDARD_GRADES,
  STANDARD_SUBJECTS,
  type TermFilter,
} from '../lib/constants';
import { parseFriendlyError } from '../lib/firebase';
import { deleteLearnerAndResults } from '../lib/firestoreService';
import {
  exportAllReportCardsPdf,
  exportClassRankingPdf,
  exportLearnerReportCardPdf,
} from '../lib/pdfExport';
import { buildRankedLearners } from '../lib/ranking';
import type { AssessmentResult, Learner, RankedLearner, School, Teacher } from '../lib/types';
import { AddLearnerModal } from './AddLearnerModal';
import { AnalyticsPanel } from './AnalyticsPanel';
import { BatchMarkEntryModal } from './BatchMarkEntryModal';
import { ConfirmButton } from './ConfirmButton';
import { ConfirmSendModal, type ShareChannel } from './ConfirmSendModal';
import { InlineLearnerEditor } from './InlineLearnerEditor';
import { PromoteClassModal } from './PromoteClassModal';
import { PWAInstallButton } from './PWAInstallButton';
import { ReportCardPreviewModal } from './ReportCardPreviewModal';
import { SchoolDetailsModal } from './SchoolDetailsModal';
import { SendToClassModal } from './SendToClassModal';
import { TeachersModal } from './TeachersModal';

interface SchoolWorkspaceProps {
  school: School;
  learners: Learner[];
  results: AssessmentResult[];
  loading: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  isSuperAdmin: boolean;
  teacherProfile?: Teacher | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToAdmin?: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
  onSchoolUpdated: (school: School) => void;
  onLearnersChange: (next: Learner[]) => void;
  onResultsChange: (next: AssessmentResult[]) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SchoolWorkspace: React.FC<SchoolWorkspaceProps> = ({
  school,
  learners,
  results,
  loading,
  error,
  lastSyncedAt,
  isSuperAdmin,
  teacherProfile = null,
  theme,
  onToggleTheme,
  onBackToAdmin,
  onRefresh,
  onSignOut,
  onSchoolUpdated,
  onLearnersChange,
  onResultsChange,
  onNotify,
}) => {
  const isTeacher = Boolean(teacherProfile);
  const [termFilter, setTermFilter] = useState<TermFilter>('Term 1');
  const [gradeFilter, setGradeFilter] = useState<string>('All Grades');
  const [subjectChoice, setSubjectChoice] = useState<string>('All Subjects');
  const [customSubjectFilter, setCustomSubjectFilter] = useState<string>('');
  const [titleFilter, setTitleFilter] = useState<string>('All Assessments');
  const [search, setSearch] = useState<string>('');

  const [expandedLearnerId, setExpandedLearnerId] = useState<string | null>(null);
  const [previewLearnerId, setPreviewLearnerId] = useState<string | null>(null);
  const [sendRequest, setSendRequest] = useState<{ channel: ShareChannel; learnerId: string } | null>(null);
  const [showSendToClass, setShowSendToClass] = useState(false);
  const [showAddLearner, setShowAddLearner] = useState(false);
  const [showBatchMarks, setShowBatchMarks] = useState(false);
  const [showSchoolDetails, setShowSchoolDetails] = useState(false);
  const [showTeachers, setShowTeachers] = useState(false);
  const [showPromote, setShowPromote] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const gradingScale = school.gradingScale ?? 'ecz';

  const effectiveSubjectFilter =
    subjectChoice === CUSTOM_SUBJECT_OPTION
      ? customSubjectFilter.trim() || 'All Subjects'
      : subjectChoice;

  const hasRestrictedGrades = Boolean(
    isTeacher && teacherProfile && teacherProfile.assignedGrades.length > 0,
  );
  const hasRestrictedSubjects = Boolean(
    isTeacher && teacherProfile && teacherProfile.assignedSubjects.length > 0,
  );

  const assignedGradeSet = useMemo(
    () =>
      hasRestrictedGrades && teacherProfile
        ? new Set(teacherProfile.assignedGrades.map((g) => g.trim().toLowerCase()))
        : null,
    [hasRestrictedGrades, teacherProfile],
  );

  const scopedLearners = useMemo(
    () =>
      assignedGradeSet
        ? learners.filter((l) => assignedGradeSet.has(l.grade.trim().toLowerCase()))
        : learners,
    [learners, assignedGradeSet],
  );

  // Natural-ordered grades: standard + any custom grades found on learners
  const availableGrades = useMemo(() => {
    const set = new Set<string>(STANDARD_GRADES);
    for (const l of learners) {
      if (l.grade.trim()) set.add(l.grade.trim());
    }
    return Array.from(set).sort(compareGradesNaturally);
  }, [learners]);

  // Existing grades on actual learners (scoped for teachers when assignedGrades is set)
  const filterGrades = useMemo(() => {
    if (hasRestrictedGrades && teacherProfile) {
      return [...teacherProfile.assignedGrades].sort(compareGradesNaturally);
    }
    return availableGrades;
  }, [hasRestrictedGrades, teacherProfile, availableGrades]);

  // Subjects: standard ECZ + any subjects present in saved results
  const availableSubjects = useMemo(() => {
    const set = new Set<string>(STANDARD_SUBJECTS);
    for (const r of results) {
      if (r.subject.trim()) set.add(r.subject.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [results]);

  const markEntrySubjects = useMemo(() => {
    if (hasRestrictedSubjects && teacherProfile) {
      return [...teacherProfile.assignedSubjects].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      );
    }
    return availableSubjects;
  }, [hasRestrictedSubjects, teacherProfile, availableSubjects]);

  // Keep grade filter aligned if a teacher has assigned classes
  const activeGradeFilter =
    gradeFilter !== 'All Grades' && !filterGrades.includes(gradeFilter)
      ? 'All Grades'
      : gradeFilter;

  // Existing assessment titles filtered by selected term & subject
  const availableTitles = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      if (termFilter !== 'All Terms' && r.term !== termFilter) continue;
      if (effectiveSubjectFilter !== 'All Subjects' && r.subject.toLowerCase() !== effectiveSubjectFilter.toLowerCase()) continue;
      if (r.title.trim()) set.add(r.title.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [results, termFilter, effectiveSubjectFilter]);

  // Reset invalid assessment title when term/subject changes
  const activeTitleFilter =
    titleFilter !== 'All Assessments' && !availableTitles.includes(titleFilter)
      ? 'All Assessments'
      : titleFilter;

  // Build rankings for selected filters
  const rankedAll = useMemo(
    () =>
      buildRankedLearners(scopedLearners, results, {
        term: termFilter,
        grade: activeGradeFilter,
        subject: effectiveSubjectFilter,
        title: activeTitleFilter,
        gradingScale,
      }),
    [scopedLearners, results, termFilter, activeGradeFilter, effectiveSubjectFilter, activeTitleFilter, gradingScale],
  );

  const visibleRanked = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rankedAll;
    return rankedAll.filter(
      (entry) =>
        entry.learner.name.toLowerCase().includes(q) ||
        entry.learner.grade.toLowerCase().includes(q),
    );
  }, [rankedAll, search]);

  const rankedCount = useMemo(
    () => rankedAll.filter((entry) => entry.rank !== null).length,
    [rankedAll],
  );

  const classAverage = useMemo(() => {
    const withAvg = rankedAll.filter((e) => e.averagePercent !== null);
    if (withAvg.length === 0) return null;
    const sum = withAvg.reduce((acc, e) => acc + (e.averagePercent ?? 0), 0);
    return Math.round((sum / withAvg.length) * 10) / 10;
  }, [rankedAll]);

  const previewEntry: RankedLearner | null = useMemo(
    () => rankedAll.find((e) => e.learner.id === previewLearnerId) ?? null,
    [rankedAll, previewLearnerId],
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopySchoolLink = async () => {
    const link = buildSchoolLink(school.name);
    try {
      await navigator.clipboard.writeText(link);
      onNotify(`Copied sign-in link for ${school.name}.`, 'success');
    } catch {
      onNotify(`Link: ${link}`, 'info');
    }
  };

  const handleDeleteLearner = async (learner: Learner) => {
    try {
      const learnerResultIds = results
        .filter((r) => r.learnerId === learner.id)
        .map((r) => r.id);
      await deleteLearnerAndResults(school.id, learner.id, learnerResultIds);
      onLearnersChange(learners.filter((l) => l.id !== learner.id));
      onResultsChange(results.filter((r) => r.learnerId !== learner.id));
      if (expandedLearnerId === learner.id) setExpandedLearnerId(null);
      if (previewLearnerId === learner.id) setPreviewLearnerId(null);
      onNotify(`Deleted ${learner.name}.`, 'success');
    } catch (err) {
      onNotify(parseFriendlyError(err), 'error');
    }
  };

  const handleLearnerUpdated = (updated: Learner) => {
    onLearnersChange(learners.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleResultUpdated = (updated: AssessmentResult) => {
    onResultsChange(results.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleResultDeleted = (resultId: string) => {
    onResultsChange(results.filter((r) => r.id !== resultId));
  };

  const defaultBatchTerm: AcademicTerm = termFilter === 'All Terms' ? 'Term 1' : termFilter;

  const schoolMetaLine = [
    school.location || null,
    school.phone || null,
    school.headTeacher ? `Head Teacher: ${school.headTeacher}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      {/* Sticky Single-Row Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isSuperAdmin && onBackToAdmin ? (
              <button
                type="button"
                onClick={onBackToAdmin}
                className="inline-flex items-center gap-1 min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Schools</span>
              </button>
            ) : school.logoDataUrl ? (
              <img src={school.logoDataUrl} alt={school.name} className="w-7 h-7 rounded-md object-contain shrink-0" />
            ) : (
              <img src="./icon.svg" alt="School Report Card" className="w-7 h-7 rounded-md shrink-0" />
            )}
            <span className="font-display text-base sm:text-lg font-semibold text-[var(--ink)] whitespace-nowrap truncate">
              {school.name}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh school data"
              title="Refresh data"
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

      <main className="no-print flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* School Title & Primary Actions */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--border)]">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)] text-balance">
              Report Cards &amp; Class Rankings
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
              {schoolMetaLine || (isTeacher ? school.name : 'Add school details to print address, phone, motto, and Head Teacher on report cards.')}
              {lastSyncedAt ? (
                <span className="text-[var(--ink-muted)]">
                  {' '}· Updated {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              ) : null}
            </p>
            {teacherProfile ? (
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Teacher: <strong className="text-[var(--ink)]">{teacherProfile.name}</strong>
                {hasRestrictedGrades
                  ? ` · Classes: ${teacherProfile.assignedGrades.join(', ')}`
                  : ' · All classes'}
                {hasRestrictedSubjects
                  ? ` · Subjects: ${teacherProfile.assignedSubjects.join(', ')}`
                  : ' · All subjects'}
              </p>
            ) : null}
            {school.motto ? (
              <p className="mt-0.5 text-xs italic text-[var(--ink-muted)]">&ldquo;{school.motto}&rdquo;</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isTeacher ? (
              <button
                type="button"
                onClick={() => setShowAddLearner(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add Pupils</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setShowBatchMarks(true)}
              disabled={scopedLearners.length === 0}
              className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 ${
                isTeacher
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]'
                  : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <PenLine className="w-4 h-4" />
              <span>Enter Marks</span>
            </button>

            {!isTeacher ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowPromote(true)}
                  disabled={learners.length === 0}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>Promote Class</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTeachers(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="w-4 h-4" />
                  <span>Teachers</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSchoolDetails(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Settings2 className="w-4 h-4" />
                  <span>School Details</span>
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={() => void handleCopySchoolLink()}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-4 h-4" />
              <span>Copy School Link</span>
            </button>
          </div>
        </section>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}

        {/* Filters & Export Bar */}
        <section className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="filter-term" className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                Term
              </label>
              <select
                id="filter-term"
                value={termFilter}
                onChange={(e) => {
                  setTermFilter(e.target.value as TermFilter);
                  setTitleFilter('All Assessments');
                }}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="All Terms">All Terms</option>
                {ACADEMIC_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-grade" className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                Grade / Class
              </label>
              <select
                id="filter-grade"
                value={activeGradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="All Grades">
                  {hasRestrictedGrades ? 'All Assigned Classes' : 'All Grades'}
                </option>
                {filterGrades.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-subject" className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                Subject
              </label>
              <select
                id="filter-subject"
                value={subjectChoice}
                onChange={(e) => {
                  setSubjectChoice(e.target.value);
                  setTitleFilter('All Assessments');
                }}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="All Subjects">All Subjects</option>
                {availableSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value={CUSTOM_SUBJECT_OPTION}>+ Type another subject...</option>
              </select>
              {subjectChoice === CUSTOM_SUBJECT_OPTION ? (
                <input
                  type="text"
                  value={customSubjectFilter}
                  onChange={(e) => setCustomSubjectFilter(e.target.value)}
                  placeholder="Type subject name..."
                  className="mt-2 w-full min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              ) : null}
            </div>

            <div>
              <label htmlFor="filter-title" className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                Assessment Title
              </label>
              <select
                id="filter-title"
                value={activeTitleFilter}
                onChange={(e) => setTitleFilter(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="All Assessments">All Assessments</option>
                {availableTitles.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-search" className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                Search Pupils
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="filter-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by name..."
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Summary Row + Bulk PDF Exports */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-secondary)] font-mono-num">
              <span>
                <strong className="text-[var(--ink)]">{rankedAll.length}</strong> pupils
              </span>
              <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
              <span>
                <strong className="text-[var(--ink)]">{rankedCount}</strong> ranked
              </span>
              <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
              <span>
                Class avg:{' '}
                <strong className="text-[var(--ink)]">
                  {classAverage !== null ? `${classAverage.toFixed(1)}%` : '—'}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAnalytics((prev) => !prev)}
                aria-expanded={showAnalytics}
                className={`inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showAnalytics
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{showAnalytics ? 'Hide Analytics' : 'Analytics'}</span>
              </button>

              <button
                type="button"
                disabled={rankedAll.length === 0}
                onClick={() => {
                  exportClassRankingPdf(
                    school,
                    rankedAll,
                    termFilter,
                    activeGradeFilter,
                    effectiveSubjectFilter,
                  );
                  onNotify('Class ranking summary PDF downloaded.', 'success');
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Class Ranking PDF</span>
              </button>

              <button
                type="button"
                disabled={rankedAll.length === 0}
                onClick={() => {
                  exportAllReportCardsPdf(school, rankedAll, termFilter, activeGradeFilter, results);
                  onNotify(`Downloaded ${rankedAll.length} report cards in one PDF.`, 'success');
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download All PDF</span>
              </button>

              <button
                type="button"
                disabled={rankedAll.length === 0}
                onClick={() => setShowSendToClass(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send to Class</span>
              </button>
            </div>
          </div>
        </section>

        {/* Subject Analytics & Missing-Marks Panel */}
        {showAnalytics ? (
          <AnalyticsPanel
            ranked={rankedAll}
            gradingScale={gradingScale}
            onSelectLearnerPreview={(learnerId) => setPreviewLearnerId(learnerId)}
          />
        ) : null}

        {/* Rankings & Learners List */}
        <section>
          {loading && learners.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                  <div className="h-4 w-10 rounded bg-[var(--surface-muted)]" />
                  <div className="h-4 flex-1 max-w-xs rounded bg-[var(--surface-muted)]" />
                  <div className="h-4 w-16 rounded bg-[var(--surface-muted)]" />
                  <div className="h-8 w-28 rounded bg-[var(--surface-muted)]" />
                </div>
              ))}
            </div>
          ) : visibleRanked.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
              <h2 className="text-base font-semibold text-[var(--ink)]">
                {scopedLearners.length === 0
                  ? isTeacher && hasRestrictedGrades
                    ? 'No pupils in your assigned classes yet'
                    : 'No pupils enrolled yet'
                  : 'No pupils match the current filters'}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
                {scopedLearners.length === 0
                  ? isTeacher
                    ? 'Ask the Head Teacher or school administrator to add pupils to your classes.'
                    : 'Add a pupil or paste an entire class list to start entering marks and generating report cards.'
                  : 'Change the Grade / Class filter or clear your search query to view pupils.'}
              </p>
              {scopedLearners.length === 0 && !isTeacher ? (
                <button
                  type="button"
                  onClick={() => setShowAddLearner(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add or Paste Class List</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              {/* Desktop column header */}
              <div className="hidden md:grid grid-cols-[64px_minmax(0,1.4fr)_120px_76px_100px_88px_auto] gap-3 items-center px-4 py-2.5 border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-medium text-[var(--ink-secondary)]">
                <div>Rank</div>
                <div>Pupil</div>
                <div>Grade / Class</div>
                <div className="text-right">Results</div>
                <div className="text-right">Average</div>
                <div className="text-center">Grade</div>
                <div className="text-right pr-1">Actions</div>
              </div>

              <div className="divide-y divide-[var(--border)]">
                {visibleRanked.map((entry) => {
                  const isExpanded = expandedLearnerId === entry.learner.id;
                  const rankDisplay =
                    entry.rank !== null ? `${formatOrdinal(entry.rank)}${entry.isTied ? '=' : ''}` : '—';

                  return (
                    <div key={entry.learner.id} className="transition-colors">
                      {/* Row */}
                      <div className="px-4 py-3 flex flex-col md:grid md:grid-cols-[64px_minmax(0,1.4fr)_120px_76px_100px_88px_auto] gap-3 md:items-center hover:bg-[var(--surface-muted)]/35">
                        {/* Rank + Name mobile layout */}
                        <div className="flex items-center justify-between gap-2 md:contents">
                          <div className="font-mono-num text-sm font-semibold text-[var(--ink)] md:text-left">
                            {rankDisplay}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-[var(--ink)] truncate">
                              {entry.learner.name}
                            </div>
                            {entry.learner.notes ? (
                              <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                                {entry.learner.notes}
                              </div>
                            ) : null}
                          </div>
                          <div className="md:hidden font-mono-num text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                            {entry.averagePercent !== null ? `${entry.averagePercent.toFixed(1)}%` : '—'}
                          </div>
                        </div>

                        {/* Metadata strip on mobile, separate cells on desktop */}
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-secondary)] md:contents">
                          <span className="md:text-sm md:text-[var(--ink-secondary)] truncate">
                            {entry.learner.grade}
                          </span>
                          <span className="md:hidden text-[var(--ink-muted)]">·</span>
                          <span className="font-mono-num md:text-right md:text-sm">
                            {entry.results.length}
                            <span className="md:hidden"> result{entry.results.length === 1 ? '' : 's'}</span>
                          </span>
                          <span className="hidden md:block font-mono-num text-sm font-semibold text-right text-[var(--ink)]">
                            {entry.averagePercent !== null ? `${entry.averagePercent.toFixed(1)}%` : '—'}
                          </span>
                          <span className="md:hidden text-[var(--ink-muted)]">·</span>
                          <span className="md:text-center text-xs font-medium text-[var(--ink)]">
                            {entry.gradeLabel}
                          </span>
                        </div>

                        {/* Row Actions */}
                        <div className="flex flex-wrap items-center md:justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewLearnerId(entry.learner.id)}
                            className="inline-flex items-center gap-1 min-h-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLearnerId((prev) =>
                                prev === entry.learner.id ? null : entry.learner.id,
                              )
                            }
                            aria-expanded={isExpanded}
                            className={`inline-flex items-center gap-1 min-h-[34px] rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              isExpanded
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <span>{isTeacher ? 'Marks' : 'Edit'}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              exportLearnerReportCardPdf(school, entry, termFilter, rankedCount, results);
                              onNotify(`Downloaded report card for ${entry.learner.name}.`, 'success');
                            }}
                            title="Download report card PDF"
                            aria-label={`Download PDF for ${entry.learner.name}`}
                            className="inline-flex items-center justify-center min-h-[34px] w-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          {entry.learner.contactPhone ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSendRequest({ channel: 'whatsapp', learnerId: entry.learner.id })
                              }
                              title={`Send results to ${entry.learner.parentName || 'parent'} on WhatsApp`}
                              aria-label={`Send results to parent of ${entry.learner.name} on WhatsApp`}
                              className="inline-flex items-center justify-center min-h-[34px] w-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors shrink-0"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </button>
                          ) : entry.learner.contactEmail ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSendRequest({ channel: 'email', learnerId: entry.learner.id })
                              }
                              title={`Email results to ${entry.learner.parentName || 'parent'}`}
                              aria-label={`Email results to parent of ${entry.learner.name}`}
                              className="inline-flex items-center justify-center min-h-[34px] w-[34px] rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors shrink-0"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                          ) : null}

                          {!isTeacher ? (
                            <ConfirmButton
                              label="Delete"
                              confirmLabel="Confirm"
                              onConfirm={() => handleDeleteLearner(entry.learner)}
                              compact
                              iconOnly
                            />
                          ) : null}
                        </div>
                      </div>

                      {/* Inline Edit Drawer */}
                      {isExpanded ? (
                        <div className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 px-4 sm:px-6 py-4">
                          <InlineLearnerEditor
                            learner={entry.learner}
                            results={entry.results}
                            gradingScale={gradingScale}
                            isTeacher={isTeacher}
                            allowedSubjects={hasRestrictedSubjects ? teacherProfile?.assignedSubjects : undefined}
                            availableGrades={availableGrades}
                            availableSubjects={availableSubjects}
                            onLearnerUpdated={handleLearnerUpdated}
                            onResultUpdated={handleResultUpdated}
                            onResultDeleted={handleResultDeleted}
                            onNotify={onNotify}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Modals */}
      {!isTeacher ? (
        <AddLearnerModal
          open={showAddLearner}
          schoolId={school.id}
          availableGrades={availableGrades}
          defaultGrade={activeGradeFilter}
          onClose={() => setShowAddLearner(false)}
          onAdded={(added) => {
            const next = [...learners, ...added].sort((a, b) =>
              a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
            );
            onLearnersChange(next);
          }}
          onNotify={onNotify}
        />
      ) : null}

      <BatchMarkEntryModal
        open={showBatchMarks}
        schoolId={school.id}
        learners={scopedLearners}
        availableGrades={filterGrades}
        availableSubjects={markEntrySubjects}
        defaultTerm={defaultBatchTerm}
        defaultGrade={activeGradeFilter}
        defaultSubject={effectiveSubjectFilter}
        gradingScale={gradingScale}
        allowCustomSubject={!hasRestrictedSubjects}
        allowAllGrades={!hasRestrictedGrades}
        onClose={() => setShowBatchMarks(false)}
        onSaved={(saved) => onResultsChange([...results, ...saved])}
        onNotify={onNotify}
      />

      {!isTeacher ? (
        <PromoteClassModal
          open={showPromote}
          schoolId={school.id}
          learners={learners}
          availableGrades={availableGrades}
          defaultSourceGrade={activeGradeFilter}
          onClose={() => setShowPromote(false)}
          onPromoted={(merged) => onLearnersChange(merged)}
          onNotify={onNotify}
        />
      ) : null}

      <ReportCardPreviewModal
        open={Boolean(previewEntry)}
        school={school}
        entry={previewEntry}
        allResults={results}
        termLabel={termFilter}
        rankedCount={rankedCount}
        gradingScale={gradingScale}
        isTeacher={isTeacher}
        allowedSubjects={hasRestrictedSubjects ? teacherProfile?.assignedSubjects : undefined}
        availableGrades={availableGrades}
        availableSubjects={availableSubjects}
        onClose={() => setPreviewLearnerId(null)}
        onRequestSend={(channel, entry) =>
          setSendRequest({ channel, learnerId: entry.learner.id })
        }
        onLearnerUpdated={handleLearnerUpdated}
        onResultUpdated={handleResultUpdated}
        onResultDeleted={handleResultDeleted}
        onNotify={onNotify}
      />

      <ConfirmSendModal
        open={Boolean(sendRequest)}
        channel={sendRequest?.channel ?? 'whatsapp'}
        school={school}
        entry={
          sendRequest
            ? rankedAll.find((e) => e.learner.id === sendRequest.learnerId) ?? null
            : null
        }
        allLearners={learners}
        termLabel={termFilter}
        subjectFilter={effectiveSubjectFilter}
        titleFilter={activeTitleFilter}
        rankedCount={rankedCount}
        onClose={() => setSendRequest(null)}
        onNotify={onNotify}
      />

      <SendToClassModal
        open={showSendToClass}
        school={school}
        entries={rankedAll}
        allLearners={learners}
        termLabel={termFilter}
        gradeFilter={activeGradeFilter}
        subjectFilter={effectiveSubjectFilter}
        titleFilter={activeTitleFilter}
        rankedCount={rankedCount}
        onClose={() => setShowSendToClass(false)}
        onNotify={onNotify}
      />

      {!isTeacher ? (
        <>
          <TeachersModal
            open={showTeachers}
            school={school}
            availableGrades={availableGrades}
            availableSubjects={availableSubjects}
            onClose={() => setShowTeachers(false)}
            onNotify={onNotify}
          />

          <SchoolDetailsModal
            open={showSchoolDetails}
            school={school}
            learners={learners}
            results={results}
            isSuperAdmin={isSuperAdmin}
            onClose={() => setShowSchoolDetails(false)}
            onUpdated={onSchoolUpdated}
            onDataRestored={(nextLearners, nextResults) => {
              onLearnersChange(nextLearners);
              onResultsChange(nextResults);
            }}
            onNotify={onNotify}
          />
        </>
      ) : null}
    </div>
  );
};
