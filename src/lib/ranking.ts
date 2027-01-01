import {
  ACADEMIC_TERMS,
  type AcademicTerm,
  calculatePercentage,
  computeGradeLabel,
  type GradingScale,
  type TermFilter,
} from './constants';
import type { AssessmentResult, Learner, RankedLearner } from './types';

export interface RankingFilterOptions {
  term: TermFilter;
  grade: string; // 'All Grades' or specific grade
  subject: string; // 'All Subjects' or specific subject
  title: string; // 'All Assessments' or specific title
  gradingScale?: GradingScale;
}

export function buildRankedLearners(
  learners: Learner[],
  results: AssessmentResult[],
  filters: RankingFilterOptions,
): RankedLearner[] {
  const scale = filters.gradingScale ?? 'ecz';
  const visibleLearners =
    filters.grade === 'All Grades'
      ? learners
      : learners.filter((l) => l.grade === filters.grade);

  const resultsByLearner = new Map<string, AssessmentResult[]>();
  for (const r of results) {
    if (filters.term !== 'All Terms' && r.term !== filters.term) continue;
    if (filters.subject !== 'All Subjects' && r.subject !== filters.subject) continue;
    if (filters.title !== 'All Assessments' && r.title !== filters.title) continue;
    const arr = resultsByLearner.get(r.learnerId) ?? [];
    arr.push(r);
    resultsByLearner.set(r.learnerId, arr);
  }

  const summaries: RankedLearner[] = visibleLearners.map((learner) => {
    const learnerResults = (resultsByLearner.get(learner.id) ?? []).sort((a, b) => {
      const s = a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base' });
      if (s !== 0) return s;
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });

    const totalScore = learnerResults.reduce((acc, r) => acc + r.score, 0);
    const totalMaxScore = learnerResults.reduce((acc, r) => acc + r.maxScore, 0);
    const averagePercent =
      learnerResults.length > 0 && totalMaxScore > 0
        ? calculatePercentage(
            learnerResults.reduce((acc, r) => acc + calculatePercentage(r.score, r.maxScore), 0),
            learnerResults.length * 100,
          )
        : null;

    return {
      learner,
      results: learnerResults,
      totalScore: Math.round(totalScore * 10) / 10,
      totalMaxScore: Math.round(totalMaxScore * 10) / 10,
      averagePercent,
      gradeLabel: averagePercent !== null ? computeGradeLabel(averagePercent, scale) : '—',
      rank: null,
      isTied: false,
    };
  });

  // Sort ranked learners by average desc, then total score desc, then name asc
  summaries.sort((a, b) => {
    if (a.averagePercent === null && b.averagePercent === null) {
      return a.learner.name.localeCompare(b.learner.name, undefined, { sensitivity: 'base' });
    }
    if (a.averagePercent === null) return 1;
    if (b.averagePercent === null) return -1;
    if (b.averagePercent !== a.averagePercent) return b.averagePercent - a.averagePercent;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.learner.name.localeCompare(b.learner.name, undefined, { sensitivity: 'base' });
  });

  // Standard competition ranking (1, 2, 2, 4)
  const avgCounts = new Map<number, number>();
  for (const s of summaries) {
    if (s.averagePercent !== null) {
      avgCounts.set(s.averagePercent, (avgCounts.get(s.averagePercent) ?? 0) + 1);
    }
  }

  let rankedCount = 0;
  let lastAvg: number | null = null;
  let currentRank = 0;

  for (const s of summaries) {
    if (s.averagePercent === null) continue;
    rankedCount += 1;
    if (lastAvg === null || s.averagePercent !== lastAvg) {
      currentRank = rankedCount;
      lastAvg = s.averagePercent;
    }
    s.rank = currentRank;
    s.isTied = (avgCounts.get(s.averagePercent) ?? 0) > 1;
  }

  return summaries;
}

export interface SubjectAnalyticsRow {
  subject: string;
  count: number;
  learnerCount: number;
  averagePercent: number;
  passRate: number;
  highest: number;
  lowest: number;
  gradeLabel: string;
}

export function computeSubjectAnalytics(
  ranked: RankedLearner[],
  scale: GradingScale = 'ecz',
): SubjectAnalyticsRow[] {
  const map = new Map<string, { learnerIds: Set<string>; percentages: number[] }>();
  for (const entry of ranked) {
    for (const r of entry.results) {
      const pct = calculatePercentage(r.score, r.maxScore);
      const bucket = map.get(r.subject) ?? { learnerIds: new Set<string>(), percentages: [] };
      bucket.learnerIds.add(entry.learner.id);
      bucket.percentages.push(pct);
      map.set(r.subject, bucket);
    }
  }

  return Array.from(map.entries())
    .map(([subject, { learnerIds, percentages }]) => {
      const sum = percentages.reduce((acc, p) => acc + p, 0);
      const avg = Math.round((sum / percentages.length) * 10) / 10;
      const passed = percentages.filter((p) => p >= 50).length;
      const passRate = Math.round((passed / percentages.length) * 100);
      return {
        subject,
        count: percentages.length,
        learnerCount: learnerIds.size,
        averagePercent: avg,
        passRate,
        highest: Math.max(...percentages),
        lowest: Math.min(...percentages),
        gradeLabel: computeGradeLabel(avg, scale),
      };
    })
    .sort((a, b) => b.averagePercent - a.averagePercent);
}

export interface TermProgressItem {
  term: AcademicTerm;
  averagePercent: number | null;
  count: number;
}

export function computeTermProgression(
  learnerId: string,
  allResults: AssessmentResult[],
): TermProgressItem[] {
  return ACADEMIC_TERMS.map((term) => {
    const items = allResults.filter((r) => r.learnerId === learnerId && r.term === term);
    if (items.length === 0) {
      return { term, averagePercent: null, count: 0 };
    }
    const avg =
      Math.round(
        (items.reduce((sum, r) => sum + calculatePercentage(r.score, r.maxScore), 0) /
          items.length) *
          10,
      ) / 10;
    return { term, averagePercent: avg, count: items.length };
  });
}
