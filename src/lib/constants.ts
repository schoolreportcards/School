export const DEVELOPER_EMAILS = [
  'schoolreportc@gmail.com',
  'startechsolutions88@gmail.com',
  'kingsbridgetuitioncenter@gmail.com',
  'levaskamwajo@gmail.com',
] as const;

export function isDeveloperEmail(email?: string | null): boolean {
  if (!email) return false;
  return (DEVELOPER_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export const ACADEMIC_TERMS = ['Term 1', 'Term 2', 'Term 3'] as const;
export type AcademicTerm = (typeof ACADEMIC_TERMS)[number];
export type TermFilter = AcademicTerm | 'All Terms';

export const ASSESSMENT_TYPES = [
  'Test 1',
  'Midtest',
  'End of Term',
] as const;
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];
export const CUSTOM_ASSESSMENT_OPTION = '__custom_assessment__';

export const GRADING_SCALES = [
  { id: 'ecz', label: 'ECZ 1–9 (Distinction / Merit / Credit / Pass / Fail)' },
  { id: 'letter', label: 'Letter Grades (A+ to F)' },
  { id: 'percentage', label: 'Performance Bands (Distinction to Needs Work)' },
] as const;
export type GradingScale = (typeof GRADING_SCALES)[number]['id'];

export const CONDUCT_OPTIONS = [
  'Excellent',
  'Very Good',
  'Good',
  'Satisfactory',
  'Needs Improvement',
] as const;

export const QUICK_COMMENT_TEMPLATES = [
  { label: 'Outstanding', text: 'Outstanding performance across subjects. Keep up the excellent focus and discipline.' },
  { label: 'Very Good', text: 'Very good progress this term. Consistent effort and active participation are paying off.' },
  { label: 'Good & Steady', text: 'A solid and steady performance. With more revision in weaker topics, even higher marks are within reach.' },
  { label: 'Average Effort', text: 'Fair performance. Needs more consistent daily practice and attentiveness during lessons.' },
  { label: 'Needs Support', text: 'Below expected standard. Regular homework, extra revision, and closer follow-up are strongly encouraged next term.' },
  { label: 'Good Conduct', text: 'Well-behaved, respectful, and cooperative throughout the term.' },
] as const;

export const STANDARD_GRADES = [
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4',
  'Form 5',
  'Form 6',
  'GCE Candidate',
] as const;

export const STANDARD_SUBJECTS = [
  'Mathematics',
  'English Language',
  'Biology',
  'Chemistry',
  'Physics',
  'Integrated Science',
  'Science',
  'Additional Mathematics',
  'Civic Education',
  'Geography',
  'History',
  'Religious Education',
  'Commerce',
  'Principles of Accounts',
  'Business Studies',
  'Computer Studies',
  'Agricultural Science',
  'Social Studies',
  'Zambian Languages',
  'French',
  'Literature in English',
  'Art and Design',
  'Design and Technology',
  'Home Economics',
  'Food and Nutrition',
  'Physical Education',
  'Musical Arts',
] as const;

export const CUSTOM_SUBJECT_OPTION = '__custom_subject__';

/** Exact limits and patterns synced with firebase-blueprint.json & firestore.rules */
export const LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  SCHOOL_NAME_MAX: 120,
  LOCATION_MAX: 160,
  PHONE_MAX: 40,
  MOTTO_MAX: 160,
  HEAD_TEACHER_MAX: 100,
  LOGO_DATA_URL_MAX: 60000,
  SIGNATURE_DATA_URL_MAX: 60000,
  DATESTAMP_DATA_URL_MAX: 60000,
  ACADEMIC_YEAR_MAX: 20,
  DATE_LABEL_MAX: 40,
  CONDUCT_MAX: 40,
  DAYS_MAX: 366,
  EMAIL_MIN: 5,
  EMAIL_MAX: 120,
  EMAIL_PATTERN: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  LEARNER_NAME_MAX: 120,
  GRADE_MAX: 60,
  TEACHER_NAME_MAX: 120,
  TEACHER_GRADES_MAX: 20,
  TEACHER_SUBJECTS_MAX: 30,
  NOTES_MAX: 1000,
  SUBJECT_MAX: 80,
  TITLE_MAX: 140,
  GRADE_LABEL_MAX: 24,
  FEEDBACK_MAX: 500,
  MAX_SCORE_LIMIT: 10000,
  SCHOOLS_QUERY_LIMIT: 150,
  LEARNERS_QUERY_LIMIT: 500,
  RESULTS_QUERY_LIMIT: 2500,
} as const;

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function sanitizeMultiline(value: string, maxLen: number): string {
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase().slice(0, LIMITS.EMAIL_MAX);
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= LIMITS.EMAIL_MIN &&
    normalized.length <= LIMITS.EMAIL_MAX &&
    LIMITS.EMAIL_PATTERN.test(normalized)
  );
}

export function ensureTermPrefix(title: string, term: AcademicTerm): string {
  const cleaned = sanitizeText(title, LIMITS.TITLE_MAX);
  if (!cleaned) return '';
  const prefix = `${term} - `;
  const lower = cleaned.toLowerCase();
  if (lower.startsWith(`${term.toLowerCase()} - `) || lower.startsWith(`${term.toLowerCase()} -`) || lower.startsWith(`${term.toLowerCase()}: `)) {
    return cleaned.slice(0, LIMITS.TITLE_MAX);
  }
  return `${prefix}${cleaned}`.slice(0, LIMITS.TITLE_MAX);
}

/**
 * Formats an assessment title for PDFs and report cards:
 * - Normalizes standard aliases to "Test 1", "Midtest", or "End of Term".
 * - Removes the redundant "Term X - " prefix when scoped to a single term,
 *   while keeping it when viewing "All Terms" so rows remain distinguishable.
 */
export function formatAssessmentTitleForReport(
  title: string,
  term: AcademicTerm,
  termLabel: string,
): string {
  const cleaned = title.trim();
  if (!cleaned) return '';
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = cleaned.replace(new RegExp(`^${escaped}\\s*[-:]\\s*`, 'i'), '').trim() || cleaned;

  let normalized = stripped;
  if (/^(first\s*test|test\s*1)$/i.test(stripped)) {
    normalized = 'Test 1';
  } else if (/^(mid\s*[- ]?\s*term(\s*test|\s*exam)?|mid\s*[- ]?\s*test)$/i.test(stripped)) {
    normalized = 'Midtest';
  } else if (/^(end\s+of\s+term(\s*test|\s*exam)?)$/i.test(stripped)) {
    normalized = 'End of Term';
  }

  if (termLabel === 'All Terms') {
    return `${term} - ${normalized}`;
  }
  return normalized;
}

export function calculatePercentage(score: number, maxScore: number): number {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) return 0;
  return Math.round(((score / maxScore) * 100) * 10) / 10;
}

/** Computes grade label using the school's selected grading scale (defaults to ECZ 1–9). */
export function computeGradeLabel(percent: number, scale: GradingScale = 'ecz'): string {
  if (scale === 'letter') {
    if (percent >= 90) return 'A+';
    if (percent >= 80) return 'A';
    if (percent >= 75) return 'B+';
    if (percent >= 70) return 'B';
    if (percent >= 65) return 'C+';
    if (percent >= 60) return 'C';
    if (percent >= 50) return 'D';
    if (percent >= 40) return 'E';
    return 'F';
  }
  if (scale === 'percentage') {
    if (percent >= 80) return 'Distinction';
    if (percent >= 65) return 'Merit';
    if (percent >= 50) return 'Credit';
    if (percent >= 40) return 'Pass';
    return 'Needs Work';
  }
  if (percent >= 75) return 'Dist 1';
  if (percent >= 70) return 'Dist 2';
  if (percent >= 65) return 'Merit 3';
  if (percent >= 60) return 'Merit 4';
  if (percent >= 55) return 'Credit 5';
  if (percent >= 50) return 'Credit 6';
  if (percent >= 45) return 'Pass 7';
  if (percent >= 40) return 'Pass 8';
  return 'Fail 9';
}

const AUTO_FEEDBACK_LABELS = [
  'Excellent performance',
  'Very good work',
  'Good work',
  'Commendable effort',
  'Good progress',
  'Satisfactory',
  'Fair, aim higher',
  'Needs more effort',
  'Needs extra support',
] as const;

/** Computes a concise automatic teacher remark from a percentage score. */
export function computeAutoFeedback(percent: number): string {
  if (!Number.isFinite(percent)) return '';
  if (percent >= 80) return 'Excellent performance';
  if (percent >= 75) return 'Very good work';
  if (percent >= 70) return 'Good work';
  if (percent >= 65) return 'Commendable effort';
  if (percent >= 60) return 'Good progress';
  if (percent >= 55) return 'Satisfactory';
  if (percent >= 50) return 'Fair, aim higher';
  if (percent >= 40) return 'Needs more effort';
  return 'Needs extra support';
}

/** Returns true if a feedback string matches one of the system-generated defaults. */
export function isAutoGeneratedFeedback(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return true;
  return AUTO_FEEDBACK_LABELS.some((label) => label.toLowerCase() === normalized);
}

export function getNextNaturalGrade(grade: string): string {
  const trimmed = grade.trim();
  const gradeMatch = /^grade\s*(\d+)$/i.exec(trimmed);
  if (gradeMatch) {
    const n = parseInt(gradeMatch[1], 10);
    return n < 12 ? `Grade ${n + 1}` : 'GCE Candidate';
  }
  const formMatch = /^form\s*(\d+)$/i.exec(trimmed);
  if (formMatch) {
    const n = parseInt(formMatch[1], 10);
    return n < 6 ? `Form ${n + 1}` : 'GCE Candidate';
  }
  return '';
}

export function gradeRankOrder(grade: string): [number, number, string] {
  const trimmed = grade.trim();
  const gradeMatch = /^grade\s*(\d+)/i.exec(trimmed);
  if (gradeMatch) return [0, parseInt(gradeMatch[1], 10), trimmed.toLowerCase()];
  const formMatch = /^form\s*(\d+)/i.exec(trimmed);
  if (formMatch) return [1, parseInt(formMatch[1], 10), trimmed.toLowerCase()];
  if (/^gce/i.test(trimmed)) return [2, 0, trimmed.toLowerCase()];
  return [3, 0, trimmed.toLowerCase()];
}

export function compareGradesNaturally(a: string, b: string): number {
  const [ga, na, sa] = gradeRankOrder(a);
  const [gb, nb, sb] = gradeRankOrder(b);
  if (ga !== gb) return ga - gb;
  if (na !== nb) return na - nb;
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
}

export function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const getRandomInt = (max: number) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  };

  const chars = [
    upper[getRandomInt(upper.length)],
    lower[getRandomInt(lower.length)],
    digits[getRandomInt(digits.length)],
    symbols[getRandomInt(symbols.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[getRandomInt(all.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function parseBulkLearnerNames(raw: string): string[] {
  const pieces = raw
    .split(/[\n,;]+/)
    .map((line) => line.replace(/^\s*(?:\d+[\.\)\-:]|\-|\*)\s*/, ''))
    .map((name) => sanitizeText(name, LIMITS.LEARNER_NAME_MAX))
    .filter((name) => name.length > 0);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of pieces) {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  return unique;
}

export function buildSchoolLink(schoolName: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  if (schoolName.trim()) {
    params.set('name', schoolName.trim());
  }
  return params.toString() ? `${base}?${params.toString()}` : base;
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
