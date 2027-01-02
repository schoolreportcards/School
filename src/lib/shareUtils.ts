import {
  calculatePercentage,
  formatAssessmentTitleForReport,
  formatOrdinal,
} from './constants';
import type { RankedLearner, School } from './types';

/**
 * Normalizes a phone number into digits suitable for wa.me links.
 * Converts local Zambian 10-digit numbers starting with 0 (e.g. 0971234567) to 260971234567,
 * strips leading 00, and keeps explicit international country codes intact.
 */
export function normalizeWhatsAppPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (trimmed.startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) {
    return `260${digits.slice(1)}`;
  }
  return digits;
}

/** Keeps a clean phone string suitable for sms: URIs. */
export function normalizeSmsPhone(raw: string): string {
  return raw.trim().replace(/[^\d+]/g, '');
}

export function buildResultSummaryText(
  school: School,
  entry: RankedLearner,
  termLabel: string,
  rankedCount: number,
  options?: { compact?: boolean },
): string {
  const compact = Boolean(options?.compact);
  const fullTermHeading = school.academicYear ? `${termLabel} (${school.academicYear})` : termLabel;
  const positionText =
    entry.rank !== null && rankedCount > 0
      ? `${formatOrdinal(entry.rank)} of ${rankedCount}${entry.isTied ? ' (Tied)' : ''}`
      : 'Not Ranked';

  const avgText =
    entry.averagePercent !== null
      ? `${entry.averagePercent.toFixed(1)}% (${entry.gradeLabel})`
      : '—';

  const parentGreeting = entry.learner.parentName?.trim()
    ? `Dear ${entry.learner.parentName.trim()},`
    : 'Dear Parent/Guardian,';

  if (compact) {
    const subjectLine = entry.results
      .map((r) => {
        const pct = calculatePercentage(r.score, r.maxScore);
        return `${r.subject}: ${pct.toFixed(0)}% (${r.gradeLabel})`;
      })
      .join(', ');

    const parts = [
      parentGreeting,
      `${school.name} - ${fullTermHeading}`,
      `${entry.learner.name} (${entry.learner.grade})`,
      `Avg: ${avgText} | Pos: ${positionText}`,
    ];
    if (subjectLine) parts.push(subjectLine);
    if (school.nextTermDate?.trim()) parts.push(`Next term: ${school.nextTermDate}`);
    return parts.join('\n');
  }

  const lines: string[] = [
    `*${school.name}*`,
    `Report Summary — ${fullTermHeading}`,
    '',
    parentGreeting,
    `Here are the ${fullTermHeading} results for ${entry.learner.name} (${entry.learner.grade}):`,
    '',
    `Average: ${avgText}`,
    `Position: ${positionText}`,
  ];

  const hasAttendance =
    entry.learner.daysPresent !== null &&
    entry.learner.daysPresent !== undefined &&
    entry.learner.totalDays !== null &&
    entry.learner.totalDays !== undefined &&
    entry.learner.totalDays > 0;
  if (hasAttendance) {
    lines.push(`Attendance: ${entry.learner.daysPresent}/${entry.learner.totalDays} days`);
  }
  if (entry.learner.conduct?.trim()) {
    lines.push(`Conduct: ${entry.learner.conduct.trim()}`);
  }

  if (entry.results.length > 0) {
    lines.push('', 'Subjects:');
    for (const r of entry.results) {
      const pct = calculatePercentage(r.score, r.maxScore);
      const displayTitle = formatAssessmentTitleForReport(r.title, r.term, termLabel);
      const titlePart = displayTitle && displayTitle.toLowerCase() !== 'end of term exam'
        ? ` [${displayTitle}]`
        : '';
      lines.push(`• ${r.subject}${titlePart}: ${r.score}/${r.maxScore} (${pct.toFixed(1)}%, ${r.gradeLabel})`);
    }
  } else {
    lines.push('', 'No assessment results recorded for the selected filters.');
  }

  if (entry.learner.notes.trim()) {
    lines.push('', `Comment: ${entry.learner.notes.trim()}`);
  }

  if (school.nextTermDate?.trim()) {
    lines.push('', `Next Term Opens: ${school.nextTermDate.trim()}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(phone: string | undefined, text: string): string {
  const digits = normalizeWhatsAppPhone(phone ?? '');
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(phone: string | undefined, text: string): string {
  const cleaned = normalizeSmsPhone(phone ?? '');
  return `sms:${cleaned}?body=${encodeURIComponent(text)}`;
}

export function buildEmailSubject(school: School, entry: RankedLearner, termLabel: string): string {
  const fullTermHeading = school.academicYear ? `${termLabel} ${school.academicYear}` : termLabel;
  return `${school.name} — ${entry.learner.name} Report Card (${fullTermHeading})`;
}

export function buildMailtoUrl(email: string | undefined, subject: string, body: string): string {
  const cleanEmail = (email ?? '').trim();
  // Keep plain-text email free of WhatsApp markdown asterisks
  const plainBody = body.replace(/^\*(.+)\*$/gm, '$1');
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainBody)}`;
}
