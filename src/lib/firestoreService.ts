import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  type AcademicTerm,
  ensureTermPrefix,
  LIMITS,
  normalizeEmail,
  sanitizeMultiline,
  sanitizeText,
} from './constants';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { AssessmentResult, Learner, School } from './types';

const MAX_BATCH_OPS = 450;

function toMillis(value: unknown): number | null {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function mapSchool(id: string, data: DocumentData): School {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Unnamed School',
    location: typeof data.location === 'string' ? data.location : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    motto: typeof data.motto === 'string' ? data.motto : '',
    headTeacher: typeof data.headTeacher === 'string' ? data.headTeacher : '',
    adminEmail: typeof data.adminEmail === 'string' ? data.adminEmail : '',
    linkedUid: typeof data.linkedUid === 'string' ? data.linkedUid : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapLearner(id: string, schoolId: string, data: DocumentData): Learner {
  return {
    id,
    schoolId: typeof data.schoolId === 'string' ? data.schoolId : schoolId,
    name: typeof data.name === 'string' ? data.name : 'Unnamed Learner',
    grade: typeof data.grade === 'string' ? data.grade : 'Unassigned',
    notes: typeof data.notes === 'string' ? data.notes : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapResult(id: string, schoolId: string, data: DocumentData): AssessmentResult {
  const validTerms: AcademicTerm[] = ['Term 1', 'Term 2', 'Term 3'];
  const term = validTerms.includes(data.term as AcademicTerm) ? (data.term as AcademicTerm) : 'Term 1';
  return {
    id,
    schoolId: typeof data.schoolId === 'string' ? data.schoolId : schoolId,
    learnerId: typeof data.learnerId === 'string' ? data.learnerId : '',
    term,
    subject: typeof data.subject === 'string' ? data.subject : 'General',
    title: typeof data.title === 'string' ? data.title : `${term} - Assessment`,
    score: typeof data.score === 'number' && Number.isFinite(data.score) ? data.score : 0,
    maxScore: typeof data.maxScore === 'number' && Number.isFinite(data.maxScore) && data.maxScore > 0 ? data.maxScore : 100,
    gradeLabel: typeof data.gradeLabel === 'string' ? data.gradeLabel : '—',
    feedback: typeof data.feedback === 'string' ? data.feedback : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

// ---------- Schools ----------

export async function listAllSchools(): Promise<School[]> {
  if (!auth.currentUser) return [];
  const path = 'schools';
  try {
    const q = query(collection(db, path), limit(LIMITS.SCHOOLS_QUERY_LIMIT));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSchool(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Finds the school belonging to the currently signed-in school account.
 * Queries by `linkedUid` first (works for newly created email/password accounts before verification),
 * then falls back to verified `adminEmail`.
 */
export async function findMySchool(): Promise<School | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const path = 'schools';

  try {
    const byUidQuery = query(
      collection(db, path),
      where('linkedUid', '==', user.uid),
      limit(5),
    );
    const byUidSnap = await getDocs(byUidQuery);
    if (!byUidSnap.empty) {
      const first = byUidSnap.docs[0];
      return mapSchool(first.id, first.data());
    }

    if (user.emailVerified && user.email) {
      const normalized = normalizeEmail(user.email);
      const byEmailQuery = query(
        collection(db, path),
        where('adminEmail', '==', normalized),
        limit(5),
      );
      const byEmailSnap = await getDocs(byEmailQuery);
      if (!byEmailSnap.empty) {
        const first = byEmailSnap.docs[0];
        return mapSchool(first.id, first.data());
      }
    }

    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SchoolInput {
  name: string;
  location: string;
  phone: string;
  motto: string;
  headTeacher: string;
  adminEmail: string;
  linkedUid?: string;
}

export async function createSchoolRecord(input: SchoolInput): Promise<School> {
  const ref = doc(collection(db, 'schools'));
  const payload = {
    name: sanitizeText(input.name, LIMITS.SCHOOL_NAME_MAX),
    location: sanitizeText(input.location, LIMITS.LOCATION_MAX),
    phone: sanitizeText(input.phone, LIMITS.PHONE_MAX),
    motto: sanitizeText(input.motto, LIMITS.MOTTO_MAX),
    headTeacher: sanitizeText(input.headTeacher, LIMITS.HEAD_TEACHER_MAX),
    adminEmail: normalizeEmail(input.adminEmail),
    linkedUid: input.linkedUid && LIMITS.ID_PATTERN.test(input.linkedUid) ? input.linkedUid.slice(0, LIMITS.ID_MAX) : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    const now = Date.now();
    return {
      id: ref.id,
      name: payload.name,
      location: payload.location,
      phone: payload.phone,
      motto: payload.motto,
      headTeacher: payload.headTeacher,
      adminEmail: payload.adminEmail,
      linkedUid: payload.linkedUid,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${ref.id}`);
  }
}

export async function updateSchoolByAdmin(existing: School, patch: SchoolInput): Promise<School> {
  const cleanName = sanitizeText(patch.name, LIMITS.SCHOOL_NAME_MAX);
  const cleanLocation = sanitizeText(patch.location, LIMITS.LOCATION_MAX);
  const cleanPhone = sanitizeText(patch.phone, LIMITS.PHONE_MAX);
  const cleanMotto = sanitizeText(patch.motto, LIMITS.MOTTO_MAX);
  const cleanHeadTeacher = sanitizeText(patch.headTeacher, LIMITS.HEAD_TEACHER_MAX);
  const cleanEmail = normalizeEmail(patch.adminEmail);
  const cleanUid =
    patch.linkedUid !== undefined
      ? (patch.linkedUid && LIMITS.ID_PATTERN.test(patch.linkedUid) ? patch.linkedUid.slice(0, LIMITS.ID_MAX) : '')
      : existing.linkedUid;

  // Skip no-op write
  if (
    cleanName === existing.name &&
    cleanLocation === existing.location &&
    cleanPhone === existing.phone &&
    cleanMotto === existing.motto &&
    cleanHeadTeacher === existing.headTeacher &&
    cleanEmail === existing.adminEmail &&
    cleanUid === existing.linkedUid
  ) {
    return existing;
  }

  const path = `schools/${existing.id}`;
  try {
    await updateDoc(doc(db, path), {
      name: cleanName,
      location: cleanLocation,
      phone: cleanPhone,
      motto: cleanMotto,
      headTeacher: cleanHeadTeacher,
      adminEmail: cleanEmail,
      linkedUid: cleanUid,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      name: cleanName,
      location: cleanLocation,
      phone: cleanPhone,
      motto: cleanMotto,
      headTeacher: cleanHeadTeacher,
      adminEmail: cleanEmail,
      linkedUid: cleanUid,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSchoolLinkedUid(existing: School, linkedUid: string): Promise<School> {
  if (existing.linkedUid === linkedUid) return existing;
  const path = `schools/${existing.id}`;
  try {
    await updateDoc(doc(db, path), {
      linkedUid: linkedUid.slice(0, LIMITS.ID_MAX),
      updatedAt: serverTimestamp(),
    });
    return { ...existing, linkedUid, updatedAt: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSchoolBranding(
  existing: School,
  patch: Pick<School, 'name' | 'location' | 'phone' | 'motto' | 'headTeacher'>,
): Promise<School> {
  const cleanName = sanitizeText(patch.name, LIMITS.SCHOOL_NAME_MAX);
  const cleanLocation = sanitizeText(patch.location, LIMITS.LOCATION_MAX);
  const cleanPhone = sanitizeText(patch.phone, LIMITS.PHONE_MAX);
  const cleanMotto = sanitizeText(patch.motto, LIMITS.MOTTO_MAX);
  const cleanHeadTeacher = sanitizeText(patch.headTeacher, LIMITS.HEAD_TEACHER_MAX);

  if (
    cleanName === existing.name &&
    cleanLocation === existing.location &&
    cleanPhone === existing.phone &&
    cleanMotto === existing.motto &&
    cleanHeadTeacher === existing.headTeacher
  ) {
    return existing;
  }

  const path = `schools/${existing.id}`;
  try {
    await updateDoc(doc(db, path), {
      name: cleanName,
      location: cleanLocation,
      phone: cleanPhone,
      motto: cleanMotto,
      headTeacher: cleanHeadTeacher,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      name: cleanName,
      location: cleanLocation,
      phone: cleanPhone,
      motto: cleanMotto,
      headTeacher: cleanHeadTeacher,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Deletes a school together with its `learners` and `results` subcollections via chunked writeBatch.
 */
export async function deleteSchoolCascade(schoolId: string): Promise<void> {
  const learnersPath = `schools/${schoolId}/learners`;
  const resultsPath = `schools/${schoolId}/results`;
  const schoolPath = `schools/${schoolId}`;

  try {
    // Delete results subcollection in batches
    while (true) {
      const snap = await getDocs(query(collection(db, resultsPath), limit(MAX_BATCH_OPS)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.size < MAX_BATCH_OPS) break;
    }

    // Delete learners subcollection in batches
    while (true) {
      const snap = await getDocs(query(collection(db, learnersPath), limit(MAX_BATCH_OPS)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.size < MAX_BATCH_OPS) break;
    }

    await deleteDoc(doc(db, schoolPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, schoolPath);
  }
}

// ---------- Learners ----------

export async function fetchSchoolLearners(schoolId: string): Promise<Learner[]> {
  const path = `schools/${schoolId}/learners`;
  try {
    const q = query(collection(db, path), limit(LIMITS.LEARNERS_QUERY_LIMIT));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLearner(d.id, schoolId, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addLearner(schoolId: string, name: string, grade: string): Promise<Learner> {
  const cleanName = sanitizeText(name, LIMITS.LEARNER_NAME_MAX);
  const cleanGrade = sanitizeText(grade, LIMITS.GRADE_MAX);
  const ref = doc(collection(db, `schools/${schoolId}/learners`));
  try {
    await setDoc(ref, {
      schoolId,
      name: cleanName,
      grade: cleanGrade,
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return { id: ref.id, schoolId, name: cleanName, grade: cleanGrade, notes: '', createdAt: now, updatedAt: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolId}/learners/${ref.id}`);
  }
}

export async function addLearnersBulk(schoolId: string, names: string[], grade: string): Promise<Learner[]> {
  const cleanGrade = sanitizeText(grade, LIMITS.GRADE_MAX);
  const created: Learner[] = [];
  const learnersCol = collection(db, `schools/${schoolId}/learners`);
  const now = Date.now();

  try {
    for (let i = 0; i < names.length; i += MAX_BATCH_OPS) {
      const slice = names.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const rawName of slice) {
        const cleanName = sanitizeText(rawName, LIMITS.LEARNER_NAME_MAX);
        if (!cleanName) continue;
        const ref = doc(learnersCol);
        batch.set(ref, {
          schoolId,
          name: cleanName,
          grade: cleanGrade,
          notes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created.push({
          id: ref.id,
          schoolId,
          name: cleanName,
          grade: cleanGrade,
          notes: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schools/${schoolId}/learners`);
  }
}

export async function updateLearnerDetails(
  existing: Learner,
  patch: Partial<Pick<Learner, 'name' | 'grade' | 'notes'>>,
): Promise<Learner> {
  const cleanName = patch.name !== undefined ? sanitizeText(patch.name, LIMITS.LEARNER_NAME_MAX) : existing.name;
  const cleanGrade = patch.grade !== undefined ? sanitizeText(patch.grade, LIMITS.GRADE_MAX) : existing.grade;
  const cleanNotes = patch.notes !== undefined ? sanitizeMultiline(patch.notes, LIMITS.NOTES_MAX) : existing.notes;

  if (cleanName === existing.name && cleanGrade === existing.grade && cleanNotes === existing.notes) {
    return existing;
  }

  const path = `schools/${existing.schoolId}/learners/${existing.id}`;
  try {
    await updateDoc(doc(db, path), {
      name: cleanName,
      grade: cleanGrade,
      notes: cleanNotes,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      name: cleanName,
      grade: cleanGrade,
      notes: cleanNotes,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLearnerAndResults(schoolId: string, learnerId: string, resultIds: string[]): Promise<void> {
  const path = `schools/${schoolId}/learners/${learnerId}`;
  try {
    const batch = writeBatch(db);
    // Delete associated results (chunk if huge)
    const firstChunk = resultIds.slice(0, MAX_BATCH_OPS - 1);
    for (const rId of firstChunk) {
      batch.delete(doc(db, `schools/${schoolId}/results/${rId}`));
    }
    batch.delete(doc(db, path));
    await batch.commit();

    // Any overflow results beyond 449
    for (let i = MAX_BATCH_OPS - 1; i < resultIds.length; i += MAX_BATCH_OPS) {
      const overflowBatch = writeBatch(db);
      resultIds.slice(i, i + MAX_BATCH_OPS).forEach((rId) => {
        overflowBatch.delete(doc(db, `schools/${schoolId}/results/${rId}`));
      });
      await overflowBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Assessment Results ----------

export async function fetchSchoolResults(schoolId: string): Promise<AssessmentResult[]> {
  const path = `schools/${schoolId}/results`;
  try {
    const q = query(collection(db, path), limit(LIMITS.RESULTS_QUERY_LIMIT));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapResult(d.id, schoolId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface BatchMarkEntryItem {
  learnerId: string;
  term: AcademicTerm;
  subject: string;
  title: string;
  score: number;
  maxScore: number;
  gradeLabel: string;
  feedback: string;
}

export async function saveBatchResults(schoolId: string, items: BatchMarkEntryItem[]): Promise<AssessmentResult[]> {
  if (items.length === 0) return [];
  const resultsCol = collection(db, `schools/${schoolId}/results`);
  const saved: AssessmentResult[] = [];
  const now = Date.now();

  try {
    for (let i = 0; i < items.length; i += MAX_BATCH_OPS) {
      const chunk = items.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(resultsCol);
        const maxScore = Math.min(LIMITS.MAX_SCORE_LIMIT, Math.max(0.5, Number(item.maxScore)));
        const score = Math.min(maxScore, Math.max(0, Number(item.score)));
        const cleanSubject = sanitizeText(item.subject, LIMITS.SUBJECT_MAX);
        const cleanTitle = ensureTermPrefix(item.title, item.term);
        const cleanGradeLabel = sanitizeText(item.gradeLabel, LIMITS.GRADE_LABEL_MAX) || '—';
        const cleanFeedback = sanitizeMultiline(item.feedback, LIMITS.FEEDBACK_MAX);

        batch.set(ref, {
          schoolId,
          learnerId: item.learnerId,
          term: item.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        saved.push({
          id: ref.id,
          schoolId,
          learnerId: item.learnerId,
          term: item.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
    }
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schools/${schoolId}/results`);
  }
}

export async function updateAssessmentResult(
  existing: AssessmentResult,
  patch: Pick<AssessmentResult, 'term' | 'subject' | 'title' | 'score' | 'maxScore' | 'gradeLabel' | 'feedback'>,
): Promise<AssessmentResult> {
  const maxScore = Math.min(LIMITS.MAX_SCORE_LIMIT, Math.max(0.5, Number(patch.maxScore)));
  const score = Math.min(maxScore, Math.max(0, Number(patch.score)));
  const cleanSubject = sanitizeText(patch.subject, LIMITS.SUBJECT_MAX);
  const cleanTitle = ensureTermPrefix(patch.title, patch.term);
  const cleanGradeLabel = sanitizeText(patch.gradeLabel, LIMITS.GRADE_LABEL_MAX) || '—';
  const cleanFeedback = sanitizeMultiline(patch.feedback, LIMITS.FEEDBACK_MAX);

  if (
    patch.term === existing.term &&
    cleanSubject === existing.subject &&
    cleanTitle === existing.title &&
    score === existing.score &&
    maxScore === existing.maxScore &&
    cleanGradeLabel === existing.gradeLabel &&
    cleanFeedback === existing.feedback
  ) {
    return existing;
  }

  const path = `schools/${existing.schoolId}/results/${existing.id}`;
  try {
    await updateDoc(doc(db, path), {
      term: patch.term,
      subject: cleanSubject,
      title: cleanTitle,
      score,
      maxScore,
      gradeLabel: cleanGradeLabel,
      feedback: cleanFeedback,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      term: patch.term,
      subject: cleanSubject,
      title: cleanTitle,
      score,
      maxScore,
      gradeLabel: cleanGradeLabel,
      feedback: cleanFeedback,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAssessmentResult(schoolId: string, resultId: string): Promise<void> {
  const path = `schools/${schoolId}/results/${resultId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
