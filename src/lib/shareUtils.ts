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

export const SMS_SINGLE_LIMIT = 160;

const SUBJECT_ABBR: Record<string, string> = {
  mathematics: 'Math',
  'additional mathematics': 'AddM',
  'english language': 'Eng',
  'literature in english': 'Lit',
  biology: 'Bio',
  chemistry: 'Chem',
  physics: 'Phys',
  'integrated science': 'ISci',
  science: 'Sci',
  'civic education': 'Civ',
  geography: 'Geo',
  history: 'Hist',
  'religious education': 'RE',
  commerce: 'Comm',
  'principles of accounts': 'Accts',
  'business studies': 'Bus',
  'computer studies': 'Comp',
  'agricultural science': 'Agric',
  'social studies': 'Soc',
  'zambian languages': 'ZLang',
  french: 'Fr',
  'art and design': 'Art',
  'design and technology': 'D&T',
  'home economics': 'HE',
  'food and nutrition': 'F&N',
  'physical education': 'PE',
  'musical arts': 'Mus',
};

function shortSubject(subject: string): string {
  const key = subject.trim().toLowerCase();
  if (SUBJECT_ABBR[key]) return SUBJECT_ABBR[key];
  const compact = subject.trim().replace(/[^a-zA-Z0-9]/g, '');
  return compact.slice(0, 5) || subject.trim().slice(0, 5);
}

function shortTerm(termLabel: string): string {
  const m = /^term\s*(\d)$/i.exec(termLabel.trim());
  if (m) return `T${m[1]}`;
  if (termLabel === 'All Terms') return 'All';
  return termLabel.trim().slice(0, 6);
}

function shortGrade(grade: string): string {
  const m = /^grade\s*(\d+.*)$/i.exec(grade.trim());
  if (m) return `G${m[1].replace(/\s+/g, '')}`;
  const fm = /^form\s*(\d+.*)$/i.exec(grade.trim());
  if (fm) return `F${fm[1].replace(/\s+/g, '')}`;
  return grade.trim().slice(0, 6);
}

export function getSmsSegmentInfo(text: string): { chars: number; segments: number } {
  const chars = text.length;
  if (chars <= SMS_SINGLE_LIMIT) return { chars, segments: 1 };
  return { chars, segments: Math.ceil(chars / 153) };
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

  if (compact) {
    const avgShort = entry.averagePercent !== null ? `${Math.round(entry.averagePercent)}%` : '-';
    const posShort =
      entry.rank !== null && rankedCount > 0
        ? `${entry.rank}/${rankedCount}`
        : '-';
    const schoolShort = school.name.trim().slice(0, 22);
    const nameShort = entry.learner.name.trim().slice(0, 24);
    const header = `${schoolShort} ${shortTerm(termLabel)}\n${nameShort} (${shortGrade(entry.learner.grade)})\nAvg:${avgShort} Pos:${posShort}`;

    if (entry.results.length === 0) {
      return `${header}\nNo marks yet.`.slice(0, SMS_SINGLE_LIMIT);
    }

    // Try full abbreviated subject scores (no %) first; drop trailing items with +N if needed to stay <= 160 chars
    const tokens = entry.results.map(
      (r) => `${shortSubject(r.subject)}:${Math.round(calculatePercentage(r.score, r.maxScore))}`,
    );
    const fullBody = `${header}\n${tokens.join(' ')}`;
    if (fullBody.length <= SMS_SINGLE_LIMIT) {
      return fullBody;
    }

    const kept: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const remaining = tokens.length - (i + 1);
      const suffix = remaining > 0 ? ` +${remaining}` : '';
      const candidate = `${header}\n${[...kept, tokens[i]].join(' ')}${suffix}`;
      if (candidate.length <= SMS_SINGLE_LIMIT) {
        kept.push(tokens[i]);
      } else {
        break;
      }
    }

    if (kept.length === 0) {
      return header.slice(0, SMS_SINGLE_LIMIT);
    }
    const left = tokens.length - kept.length;
    return `${header}\n${kept.join(' ')}${left > 0 ? ` +${left}` : ''}`.slice(0, SMS_SINGLE_LIMIT);
  }

  const parentGreeting = entry.learner.parentName?.trim()
    ? `Dear ${entry.learner.parentName.trim()},`
    : 'Dear Parent/Guardian,';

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
      const titlePart = displayTitle ? ` [${displayTitle}]` : '';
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
