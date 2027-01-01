import type { AcademicTerm } from './constants';

export interface School {
  id: string;
  name: string;
  location: string;
  phone: string;
  motto: string;
  headTeacher: string;
  adminEmail: string;
  linkedUid: string;
  createdAt?: number | null;
  updatedAt?: number | null;
}

export interface Learner {
  id: string;
  schoolId: string;
  name: string;
  grade: string;
  notes: string;
  createdAt?: number | null;
  updatedAt?: number | null;
}

export interface AssessmentResult {
  id: string;
  schoolId: string;
  learnerId: string;
  term: AcademicTerm;
  subject: string;
  title: string;
  score: number;
  maxScore: number;
  gradeLabel: string;
  feedback: string;
  createdAt?: number | null;
  updatedAt?: number | null;
}

export interface RankedLearner {
  learner: Learner;
  results: AssessmentResult[];
  totalScore: number;
  totalMaxScore: number;
  averagePercent: number | null;
  gradeLabel: string;
  rank: number | null;
  isTied: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface SchoolCacheData {
  learners: Learner[];
  results: AssessmentResult[];
  school: School;
  cachedAt: number;
}
