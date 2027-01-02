import {
  type AcademicTerm,
  ACADEMIC_TERMS,
  calculatePercentage,
  computeGradeLabel,
  ensureTermPrefix,
  LIMITS,
  sanitizeMultiline,
  sanitizeText,
} from './constants';
import type { AssessmentResult, Learner, School } from './types';

export interface BackupLearner {
  id: string;
  name: string;
  grade: string;
  notes: string;
  daysPresent?: number | null;
  totalDays?: number | null;
  conduct?: string;
  parentName?: string;
  contactPhone?: string;
  contactEmail?: string;
}

export interface BackupResult {
  id: string;
  learnerId: string;
  term: AcademicTerm;
  subject: string;
  title: string;
  score: number;
  maxScore: number;
  gradeLabel: string;
  feedback: string;
}

export interface SchoolBackupFile {
  format: 'school-report-card-backup';
  version: 1;
  exportedAt: string;
  school: {
    id: string;
    name: string;
    location: string;
    phone: string;
    motto: string;
    headTeacher: string;
  };
  learners: BackupLearner[];
  results: BackupResult[];
}

function safeFileName(value: string): string {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'school'
  );
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSchoolBackupJson(
  school: School,
  learners: Learner[],
  results: AssessmentResult[],
): void {
  const payload: SchoolBackupFile = {
    format: 'school-report-card-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    school: {
      id: school.id,
      name: school.name,
      location: school.location,
      phone: school.phone,
      motto: school.motto,
      headTeacher: school.headTeacher,
    },
    learners: learners.map((l) => ({
      id: l.id,
      name: l.name,
      grade: l.grade,
      notes: l.notes,
      ...(l.daysPresent !== null && l.daysPresent !== undefined ? { daysPresent: l.daysPresent } : {}),
      ...(l.totalDays !== null && l.totalDays !== undefined ? { totalDays: l.totalDays } : {}),
      ...(l.conduct ? { conduct: l.conduct } : {}),
      ...(l.parentName ? { parentName: l.parentName } : {}),
      ...(l.contactPhone ? { contactPhone: l.contactPhone } : {}),
      ...(l.contactEmail ? { contactEmail: l.contactEmail } : {}),
    })),
    results: results.map((r) => ({
      id: r.id,
      learnerId: r.learnerId,
      term: r.term,
      subject: r.subject,
      title: r.title,
      score: r.score,
      maxScore: r.maxScore,
      gradeLabel: r.gradeLabel,
      feedback: r.feedback,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `${safeFileName(school.name)}_Backup_${todayStamp()}.json`);
}

export function exportSchoolBackupCsv(
  school: School,
  learners: Learner[],
  results: AssessmentResult[],
): void {
  const resultsByLearner = new Map<string, AssessmentResult[]>();
  for (const r of results) {
    const arr = resultsByLearner.get(r.learnerId) ?? [];
    arr.push(r);
    resultsByLearner.set(r.learnerId, arr);
  }

  const header = [
    'Learner Name',
    'Grade / Class',
    'Term',
    'Subject',
    'Assessment Title',
    'Score',
    'Max Score',
    'Percentage',
    'Grade',
    'Feedback',
    'Attendance',
    'Conduct',
    'Parent / Guardian Name',
    'Parent Phone',
    'Parent Email',
    'General Comment',
  ];

  const rows: string[] = [header.map(csvCell).join(',')];

  const sortedLearners = [...learners].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );

  for (const learner of sortedLearners) {
    const attendance =
      learner.totalDays !== null && learner.totalDays !== undefined && learner.totalDays > 0
        ? `${learner.daysPresent ?? 0}/${learner.totalDays}`
        : '';
    const conduct = learner.conduct ?? '';
    const parentName = learner.parentName ?? '';
    const contactPhone = learner.contactPhone ?? '';
    const contactEmail = learner.contactEmail ?? '';
    const learnerResults = resultsByLearner.get(learner.id) ?? [];
    if (learnerResults.length === 0) {
      rows.push(
        [learner.name, learner.grade, '', '', '', '', '', '', '', '', attendance, conduct, parentName, contactPhone, contactEmail, learner.notes]
          .map(csvCell)
          .join(','),
      );
      continue;
    }

    for (const r of learnerResults) {
      const pct = calculatePercentage(r.score, r.maxScore);
      rows.push(
        [
          learner.name,
          learner.grade,
          r.term,
          r.subject,
          r.title,
          r.score,
          r.maxScore,
          `${pct.toFixed(1)}%`,
          r.gradeLabel,
          r.feedback,
          attendance,
          conduct,
          parentName,
          contactPhone,
          contactEmail,
          learner.notes,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }

  // UTF-8 BOM so Microsoft Excel reads Unicode characters cleanly
  const blob = new Blob([`\uFEFF${rows.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  triggerDownload(blob, `${safeFileName(school.name)}_Marks_${todayStamp()}.csv`);
}

function isSafeId(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 1 &&
    val.length <= LIMITS.ID_MAX &&
    LIMITS.ID_PATTERN.test(val)
  );
}

export interface ParsedBackupSummary {
  backup: SchoolBackupFile;
  skippedResults: number;
}

export function parseAndValidateBackupJson(rawText: string): ParsedBackupSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('This file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'school-report-card-backup' || obj.version !== 1) {
    throw new Error('Unrecognized backup file. Choose a JSON backup exported from School Report Card.');
  }

  if (!Array.isArray(obj.learners) || !Array.isArray(obj.results)) {
    throw new Error('Backup file is missing learners or results lists.');
  }

  const rawSchool = (obj.school && typeof obj.school === 'object' ? obj.school : {}) as Record<string, unknown>;

  const seenLearners = new Set<string>();
  const learners: BackupLearner[] = [];
  for (const item of obj.learners) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? sanitizeText(rec.name, LIMITS.LEARNER_NAME_MAX) : '';
    const grade = typeof rec.grade === 'string' ? sanitizeText(rec.grade, LIMITS.GRADE_MAX) : '';
    if (!name || !grade) continue;
    const id = isSafeId(rec.id) ? rec.id : '';
    if (!id || seenLearners.has(id)) continue;
    seenLearners.add(id);
    const totalDaysRaw = typeof rec.totalDays === 'number' && Number.isFinite(rec.totalDays)
      ? Math.min(LIMITS.DAYS_MAX, Math.max(0, Math.round(rec.totalDays)))
      : undefined;
    const daysPresentRaw = typeof rec.daysPresent === 'number' && Number.isFinite(rec.daysPresent)
      ? Math.min(
          totalDaysRaw && totalDaysRaw > 0 ? totalDaysRaw : LIMITS.DAYS_MAX,
          Math.max(0, Math.round(rec.daysPresent)),
        )
      : undefined;
    const conductRaw = typeof rec.conduct === 'string' ? sanitizeText(rec.conduct, LIMITS.CONDUCT_MAX) : '';
    const parentNameRaw = typeof rec.parentName === 'string' ? sanitizeText(rec.parentName, LIMITS.LEARNER_NAME_MAX) : '';
    const contactPhoneRaw = typeof rec.contactPhone === 'string' ? sanitizeText(rec.contactPhone, LIMITS.PHONE_MAX) : '';
    const contactEmailRaw = typeof rec.contactEmail === 'string' ? sanitizeText(rec.contactEmail, LIMITS.EMAIL_MAX).toLowerCase() : '';

    learners.push({
      id,
      name,
      grade,
      notes: typeof rec.notes === 'string' ? sanitizeMultiline(rec.notes, LIMITS.NOTES_MAX) : '',
      ...(daysPresentRaw !== undefined ? { daysPresent: daysPresentRaw } : {}),
      ...(totalDaysRaw !== undefined ? { totalDays: totalDaysRaw } : {}),
      ...(conductRaw ? { conduct: conductRaw } : {}),
      ...(parentNameRaw ? { parentName: parentNameRaw } : {}),
      ...(contactPhoneRaw ? { contactPhone: contactPhoneRaw } : {}),
      ...(contactEmailRaw ? { contactEmail: contactEmailRaw } : {}),
    });
  }

  const seenResults = new Set<string>();
  const results: BackupResult[] = [];
  let skippedResults = 0;

  for (const item of obj.results) {
    if (!item || typeof item !== 'object') {
      skippedResults += 1;
      continue;
    }
    const rec = item as Record<string, unknown>;
    const learnerId = isSafeId(rec.learnerId) ? rec.learnerId : '';
    const id = isSafeId(rec.id) ? rec.id : '';
    if (!id || !learnerId || !seenLearners.has(learnerId) || seenResults.has(id)) {
      skippedResults += 1;
      continue;
    }

    const term = ACADEMIC_TERMS.includes(rec.term as AcademicTerm)
      ? (rec.term as AcademicTerm)
      : 'Term 1';
    const subject = typeof rec.subject === 'string' ? sanitizeText(rec.subject, LIMITS.SUBJECT_MAX) : '';
    const rawTitle = typeof rec.title === 'string' ? rec.title : '';
    const title = ensureTermPrefix(rawTitle, term);
    const maxScore = Number(rec.maxScore);
    const score = Number(rec.score);

    if (
      !subject ||
      !title ||
      !Number.isFinite(maxScore) ||
      maxScore <= 0 ||
      maxScore > LIMITS.MAX_SCORE_LIMIT ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > maxScore
    ) {
      skippedResults += 1;
      continue;
    }

    seenResults.add(id);
    const gradeLabel =
      typeof rec.gradeLabel === 'string' && sanitizeText(rec.gradeLabel, LIMITS.GRADE_LABEL_MAX)
        ? sanitizeText(rec.gradeLabel, LIMITS.GRADE_LABEL_MAX)
        : computeGradeLabel(calculatePercentage(score, maxScore));

    results.push({
      id,
      learnerId,
      term,
      subject,
      title,
      score,
      maxScore,
      gradeLabel,
      feedback: typeof rec.feedback === 'string' ? sanitizeMultiline(rec.feedback, LIMITS.FEEDBACK_MAX) : '',
    });
  }

  if (learners.length === 0 && results.length === 0) {
    throw new Error('This backup file does not contain any valid learners or results.');
  }

  return {
    backup: {
      format: 'school-report-card-backup',
      version: 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
      school: {
        id: typeof rawSchool.id === 'string' ? rawSchool.id : '',
        name: typeof rawSchool.name === 'string' ? sanitizeText(rawSchool.name, LIMITS.SCHOOL_NAME_MAX) : 'Unknown School',
        location: typeof rawSchool.location === 'string' ? sanitizeText(rawSchool.location, LIMITS.LOCATION_MAX) : '',
        phone: typeof rawSchool.phone === 'string' ? sanitizeText(rawSchool.phone, LIMITS.PHONE_MAX) : '',
        motto: typeof rawSchool.motto === 'string' ? sanitizeText(rawSchool.motto, LIMITS.MOTTO_MAX) : '',
        headTeacher: typeof rawSchool.headTeacher === 'string' ? sanitizeText(rawSchool.headTeacher, LIMITS.HEAD_TEACHER_MAX) : '',
      },
      learners,
      results,
    },
    skippedResults,
  };
}
