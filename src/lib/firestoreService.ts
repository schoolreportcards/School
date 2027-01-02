import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  type GradingScale,
  LIMITS,
  normalizeEmail,
  sanitizeMultiline,
  sanitizeText,
} from './constants';
import type { SchoolBackupFile } from './backup';
import { auth, db, firebaseConfig, handleFirestoreError, OperationType, withTimeout } from './firebase';
import type { AssessmentResult, Learner, School, Teacher } from './types';

const MAX_BATCH_OPS = 450;

function toMillis(value: unknown): number | null {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function parseGradingScale(val: unknown): GradingScale {
  if (val === 'letter' || val === 'percentage' || val === 'ecz') return val;
  return 'ecz';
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
    logoDataUrl: typeof data.logoDataUrl === 'string' ? data.logoDataUrl : '',
    headTeacherSignatureDataUrl:
      typeof data.headTeacherSignatureDataUrl === 'string' ? data.headTeacherSignatureDataUrl : '',
    classTeacherSignatureDataUrl:
      typeof data.classTeacherSignatureDataUrl === 'string' ? data.classTeacherSignatureDataUrl : '',
    dateStampDataUrl: typeof data.dateStampDataUrl === 'string' ? data.dateStampDataUrl : '',
    academicYear: typeof data.academicYear === 'string' ? data.academicYear : '',
    closingDate: typeof data.closingDate === 'string' ? data.closingDate : '',
    nextTermDate: typeof data.nextTermDate === 'string' ? data.nextTermDate : '',
    gradingScale: parseGradingScale(data.gradingScale),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapLearner(id: string, schoolId: string, data: DocumentData): Learner {
  return {
    id,
    schoolId: typeof data.schoolId === 'string' ? data.schoolId : schoolId,
    name: typeof data.name === 'string' ? data.name : 'Unnamed Pupil',
    grade: typeof data.grade === 'string' ? data.grade : 'Unassigned',
    notes: typeof data.notes === 'string' ? data.notes : '',
    daysPresent: typeof data.daysPresent === 'number' && Number.isFinite(data.daysPresent) ? data.daysPresent : null,
    totalDays: typeof data.totalDays === 'number' && Number.isFinite(data.totalDays) ? data.totalDays : null,
    conduct: typeof data.conduct === 'string' ? data.conduct : '',
    parentName: typeof data.parentName === 'string' ? data.parentName : '',
    contactPhone: typeof data.contactPhone === 'string' ? data.contactPhone : '',
    contactEmail: typeof data.contactEmail === 'string' ? data.contactEmail : '',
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

function mapTeacher(id: string, schoolId: string, data: DocumentData): Teacher {
  return {
    id,
    schoolId: typeof data.schoolId === 'string' ? data.schoolId : schoolId,
    name: typeof data.name === 'string' ? data.name : 'Unnamed Teacher',
    email: typeof data.email === 'string' ? data.email : '',
    linkedUid: typeof data.linkedUid === 'string' ? data.linkedUid : '',
    assignedGrades: Array.isArray(data.assignedGrades)
      ? data.assignedGrades.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
      : [],
    assignedSubjects: Array.isArray(data.assignedSubjects)
      ? data.assignedSubjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [],
    active: data.active !== false,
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
    await withTimeout(
      setDoc(ref, payload),
      15000,
      `Could not reach Firestore (timed out after 15 seconds). Check your internet connection and verify database ${firebaseConfig.firestoreDatabaseId} in project ${firebaseConfig.projectId}.`,
    );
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
  patch: Pick<
    School,
    | 'name'
    | 'location'
    | 'phone'
    | 'motto'
    | 'headTeacher'
    | 'logoDataUrl'
    | 'headTeacherSignatureDataUrl'
    | 'classTeacherSignatureDataUrl'
    | 'dateStampDataUrl'
    | 'academicYear'
    | 'closingDate'
    | 'nextTermDate'
    | 'gradingScale'
  >,
): Promise<School> {
  const cleanName = sanitizeText(patch.name, LIMITS.SCHOOL_NAME_MAX);
  const cleanLocation = sanitizeText(patch.location, LIMITS.LOCATION_MAX);
  const cleanPhone = sanitizeText(patch.phone, LIMITS.PHONE_MAX);
  const cleanMotto = sanitizeText(patch.motto, LIMITS.MOTTO_MAX);
  const cleanHeadTeacher = sanitizeText(patch.headTeacher, LIMITS.HEAD_TEACHER_MAX);
  const cleanLogo =
    patch.logoDataUrl !== undefined
      ? patch.logoDataUrl.slice(0, LIMITS.LOGO_DATA_URL_MAX)
      : (existing.logoDataUrl ?? '');
  const cleanSignature =
    patch.headTeacherSignatureDataUrl !== undefined
      ? patch.headTeacherSignatureDataUrl.slice(0, LIMITS.SIGNATURE_DATA_URL_MAX)
      : (existing.headTeacherSignatureDataUrl ?? '');
  const cleanClassSignature =
    patch.classTeacherSignatureDataUrl !== undefined
      ? patch.classTeacherSignatureDataUrl.slice(0, LIMITS.SIGNATURE_DATA_URL_MAX)
      : (existing.classTeacherSignatureDataUrl ?? '');
  const cleanStamp =
    patch.dateStampDataUrl !== undefined
      ? patch.dateStampDataUrl.slice(0, LIMITS.DATESTAMP_DATA_URL_MAX)
      : (existing.dateStampDataUrl ?? '');
  const cleanYear = sanitizeText(patch.academicYear ?? existing.academicYear ?? '', LIMITS.ACADEMIC_YEAR_MAX);
  const cleanClosing = sanitizeText(patch.closingDate ?? existing.closingDate ?? '', LIMITS.DATE_LABEL_MAX);
  const cleanNextTerm = sanitizeText(patch.nextTermDate ?? existing.nextTermDate ?? '', LIMITS.DATE_LABEL_MAX);
  const cleanScale: GradingScale = parseGradingScale(patch.gradingScale ?? existing.gradingScale);

  if (
    cleanName === existing.name &&
    cleanLocation === existing.location &&
    cleanPhone === existing.phone &&
    cleanMotto === existing.motto &&
    cleanHeadTeacher === existing.headTeacher &&
    cleanLogo === (existing.logoDataUrl ?? '') &&
    cleanSignature === (existing.headTeacherSignatureDataUrl ?? '') &&
    cleanClassSignature === (existing.classTeacherSignatureDataUrl ?? '') &&
    cleanStamp === (existing.dateStampDataUrl ?? '') &&
    cleanYear === (existing.academicYear ?? '') &&
    cleanClosing === (existing.closingDate ?? '') &&
    cleanNextTerm === (existing.nextTermDate ?? '') &&
    cleanScale === (existing.gradingScale ?? 'ecz')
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
      logoDataUrl: cleanLogo,
      headTeacherSignatureDataUrl: cleanSignature,
      classTeacherSignatureDataUrl: cleanClassSignature,
      dateStampDataUrl: cleanStamp,
      academicYear: cleanYear,
      closingDate: cleanClosing,
      nextTermDate: cleanNextTerm,
      gradingScale: cleanScale,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      name: cleanName,
      location: cleanLocation,
      phone: cleanPhone,
      motto: cleanMotto,
      headTeacher: cleanHeadTeacher,
      logoDataUrl: cleanLogo,
      headTeacherSignatureDataUrl: cleanSignature,
      classTeacherSignatureDataUrl: cleanClassSignature,
      dateStampDataUrl: cleanStamp,
      academicYear: cleanYear,
      closingDate: cleanClosing,
      nextTermDate: cleanNextTerm,
      gradingScale: cleanScale,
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
  const teachersPath = `schools/${schoolId}/teachers`;
  const learnersPath = `schools/${schoolId}/learners`;
  const resultsPath = `schools/${schoolId}/results`;
  const schoolPath = `schools/${schoolId}`;

  try {
    // Delete teachers and their direct lookup records
    while (true) {
      const snap = await getDocs(query(collection(db, teachersPath), limit(150)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => {
        const data = d.data();
        const email = typeof data.email === 'string' ? normalizeEmail(data.email) : '';
        const uid = typeof data.linkedUid === 'string' ? data.linkedUid.trim() : '';
        if (email) batch.delete(doc(db, 'teacherEmails', email));
        if (uid) batch.delete(doc(db, 'teacherUids', uid));
        batch.delete(d.ref);
      });
      await batch.commit();
      if (snap.size < 150) break;
    }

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

// ---------- Teachers ----------

export async function findMyTeacherAccess(): Promise<{ school: School; teacher: Teacher } | null> {
  const user = auth.currentUser;
  if (!user) return null;

  try {
    let schoolId = '';
    let teacherId = '';

    const uidSnap = await getDoc(doc(db, 'teacherUids', user.uid));
    if (uidSnap.exists()) {
      const data = uidSnap.data();
      if (data.active === true && typeof data.schoolId === 'string' && typeof data.teacherId === 'string') {
        schoolId = data.schoolId;
        teacherId = data.teacherId;
      }
    }

    if ((!schoolId || !teacherId) && user.emailVerified && user.email) {
      const emailKey = normalizeEmail(user.email);
      const emailSnap = await getDoc(doc(db, 'teacherEmails', emailKey));
      if (emailSnap.exists()) {
        const data = emailSnap.data();
        if (data.active === true && typeof data.schoolId === 'string' && typeof data.teacherId === 'string') {
          schoolId = data.schoolId;
          teacherId = data.teacherId;
        }
      }
    }

    if (!schoolId || !teacherId) return null;

    const [schoolSnap, teacherSnap] = await Promise.all([
      getDoc(doc(db, 'schools', schoolId)),
      getDoc(doc(db, `schools/${schoolId}/teachers`, teacherId)),
    ]);

    if (!schoolSnap.exists() || !teacherSnap.exists()) return null;
    const teacher = mapTeacher(teacherSnap.id, schoolId, teacherSnap.data());
    if (!teacher.active) return null;

    return {
      school: mapSchool(schoolSnap.id, schoolSnap.data()),
      teacher,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'teacherUids');
  }
}

export async function fetchSchoolTeachers(schoolId: string): Promise<Teacher[]> {
  const path = `schools/${schoolId}/teachers`;
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapTeacher(d.id, schoolId, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface TeacherInput {
  name: string;
  email: string;
  linkedUid?: string;
  assignedGrades: string[];
  assignedSubjects: string[];
  active?: boolean;
}

function cleanStringList(items: string[], maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = sanitizeText(raw, 80);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxLen) break;
  }
  return out;
}

export async function addTeacherRecord(schoolId: string, input: TeacherInput): Promise<Teacher> {
  const cleanName = sanitizeText(input.name, LIMITS.TEACHER_NAME_MAX);
  const cleanEmail = normalizeEmail(input.email);
  const cleanUid =
    input.linkedUid && LIMITS.ID_PATTERN.test(input.linkedUid)
      ? input.linkedUid.slice(0, LIMITS.ID_MAX)
      : '';
  const cleanGrades = cleanStringList(input.assignedGrades, LIMITS.TEACHER_GRADES_MAX);
  const cleanSubjects = cleanStringList(input.assignedSubjects, LIMITS.TEACHER_SUBJECTS_MAX);
  const active = input.active !== false;

  const ref = doc(collection(db, `schools/${schoolId}/teachers`));
  const batch = writeBatch(db);
  batch.set(ref, {
    schoolId,
    name: cleanName,
    email: cleanEmail,
    linkedUid: cleanUid,
    assignedGrades: cleanGrades,
    assignedSubjects: cleanSubjects,
    active,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'teacherEmails', cleanEmail), {
    schoolId,
    teacherId: ref.id,
    email: cleanEmail,
    active,
    updatedAt: serverTimestamp(),
  });
  if (cleanUid) {
    batch.set(doc(db, 'teacherUids', cleanUid), {
      schoolId,
      teacherId: ref.id,
      linkedUid: cleanUid,
      active,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    const now = Date.now();
    return {
      id: ref.id,
      schoolId,
      name: cleanName,
      email: cleanEmail,
      linkedUid: cleanUid,
      assignedGrades: cleanGrades,
      assignedSubjects: cleanSubjects,
      active,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schools/${schoolId}/teachers/${ref.id}`);
  }
}

export async function updateTeacherRecord(existing: Teacher, patch: TeacherInput): Promise<Teacher> {
  const cleanName = sanitizeText(patch.name, LIMITS.TEACHER_NAME_MAX);
  const cleanEmail = normalizeEmail(patch.email);
  const cleanUid =
    patch.linkedUid !== undefined
      ? (patch.linkedUid && LIMITS.ID_PATTERN.test(patch.linkedUid) ? patch.linkedUid.slice(0, LIMITS.ID_MAX) : '')
      : existing.linkedUid;
  const cleanGrades = cleanStringList(patch.assignedGrades, LIMITS.TEACHER_GRADES_MAX);
  const cleanSubjects = cleanStringList(patch.assignedSubjects, LIMITS.TEACHER_SUBJECTS_MAX);
  const active = patch.active !== undefined ? patch.active : existing.active;

  const batch = writeBatch(db);
  batch.update(doc(db, `schools/${existing.schoolId}/teachers`, existing.id), {
    name: cleanName,
    email: cleanEmail,
    linkedUid: cleanUid,
    assignedGrades: cleanGrades,
    assignedSubjects: cleanSubjects,
    active,
    updatedAt: serverTimestamp(),
  });

  if (existing.email && existing.email !== cleanEmail) {
    batch.delete(doc(db, 'teacherEmails', existing.email));
  }
  batch.set(doc(db, 'teacherEmails', cleanEmail), {
    schoolId: existing.schoolId,
    teacherId: existing.id,
    email: cleanEmail,
    active,
    updatedAt: serverTimestamp(),
  });

  if (existing.linkedUid && existing.linkedUid !== cleanUid) {
    batch.delete(doc(db, 'teacherUids', existing.linkedUid));
  }
  if (cleanUid) {
    batch.set(doc(db, 'teacherUids', cleanUid), {
      schoolId: existing.schoolId,
      teacherId: existing.id,
      linkedUid: cleanUid,
      active,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ...existing,
      name: cleanName,
      email: cleanEmail,
      linkedUid: cleanUid,
      assignedGrades: cleanGrades,
      assignedSubjects: cleanSubjects,
      active,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${existing.schoolId}/teachers/${existing.id}`);
  }
}

export async function updateTeacherLinkedUid(existing: Teacher, linkedUid: string): Promise<Teacher> {
  const cleanUid = linkedUid.slice(0, LIMITS.ID_MAX);
  const batch = writeBatch(db);
  batch.update(doc(db, `schools/${existing.schoolId}/teachers`, existing.id), {
    linkedUid: cleanUid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'teacherUids', cleanUid), {
    schoolId: existing.schoolId,
    teacherId: existing.id,
    linkedUid: cleanUid,
    active: existing.active,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return { ...existing, linkedUid: cleanUid, updatedAt: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${existing.schoolId}/teachers/${existing.id}`);
  }
}

export async function deleteTeacherRecord(teacher: Teacher): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, `schools/${teacher.schoolId}/teachers`, teacher.id));
  if (teacher.email) {
    batch.delete(doc(db, 'teacherEmails', normalizeEmail(teacher.email)));
  }
  if (teacher.linkedUid) {
    batch.delete(doc(db, 'teacherUids', teacher.linkedUid));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schools/${teacher.schoolId}/teachers/${teacher.id}`);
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

export async function addLearner(
  schoolId: string,
  name: string,
  grade: string,
  parentDetails?: { parentName?: string; contactPhone?: string; contactEmail?: string },
): Promise<Learner> {
  const cleanName = sanitizeText(name, LIMITS.LEARNER_NAME_MAX);
  const cleanGrade = sanitizeText(grade, LIMITS.GRADE_MAX);
  const cleanParentName = parentDetails?.parentName ? sanitizeText(parentDetails.parentName, LIMITS.LEARNER_NAME_MAX) : '';
  const cleanContactPhone = parentDetails?.contactPhone ? sanitizeText(parentDetails.contactPhone, LIMITS.PHONE_MAX) : '';
  const cleanContactEmail = parentDetails?.contactEmail ? sanitizeText(parentDetails.contactEmail, LIMITS.EMAIL_MAX).toLowerCase() : '';
  const ref = doc(collection(db, `schools/${schoolId}/learners`));
  const payload: Record<string, unknown> = {
    schoolId,
    name: cleanName,
    grade: cleanGrade,
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanParentName) payload.parentName = cleanParentName;
  if (cleanContactPhone) payload.contactPhone = cleanContactPhone;
  if (cleanContactEmail) payload.contactEmail = cleanContactEmail;

  try {
    await setDoc(ref, payload);
    const now = Date.now();
    return {
      id: ref.id,
      schoolId,
      name: cleanName,
      grade: cleanGrade,
      notes: '',
      parentName: cleanParentName,
      contactPhone: cleanContactPhone,
      contactEmail: cleanContactEmail,
      createdAt: now,
      updatedAt: now,
    };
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
  patch: Partial<Pick<Learner, 'name' | 'grade' | 'notes' | 'daysPresent' | 'totalDays' | 'conduct' | 'parentName' | 'contactPhone' | 'contactEmail'>>,
): Promise<Learner> {
  const cleanName = patch.name !== undefined ? sanitizeText(patch.name, LIMITS.LEARNER_NAME_MAX) : existing.name;
  const cleanGrade = patch.grade !== undefined ? sanitizeText(patch.grade, LIMITS.GRADE_MAX) : existing.grade;
  const cleanNotes = patch.notes !== undefined ? sanitizeMultiline(patch.notes, LIMITS.NOTES_MAX) : existing.notes;
  const cleanConduct =
    patch.conduct !== undefined
      ? sanitizeText(patch.conduct, LIMITS.CONDUCT_MAX)
      : (existing.conduct ?? '');
  const cleanParentName =
    patch.parentName !== undefined
      ? sanitizeText(patch.parentName, LIMITS.LEARNER_NAME_MAX)
      : (existing.parentName ?? '');
  const cleanContactPhone =
    patch.contactPhone !== undefined
      ? sanitizeText(patch.contactPhone, LIMITS.PHONE_MAX)
      : (existing.contactPhone ?? '');
  const cleanContactEmail =
    patch.contactEmail !== undefined
      ? sanitizeText(patch.contactEmail, LIMITS.EMAIL_MAX).toLowerCase()
      : (existing.contactEmail ?? '');

  const rawTotal = patch.totalDays !== undefined ? patch.totalDays : existing.totalDays;
  const rawPresent = patch.daysPresent !== undefined ? patch.daysPresent : existing.daysPresent;

  const cleanTotalDays =
    typeof rawTotal === 'number' && Number.isFinite(rawTotal)
      ? Math.min(LIMITS.DAYS_MAX, Math.max(0, Math.round(rawTotal)))
      : 0;
  const cleanDaysPresent =
    typeof rawPresent === 'number' && Number.isFinite(rawPresent)
      ? Math.min(
          cleanTotalDays > 0 ? cleanTotalDays : LIMITS.DAYS_MAX,
          Math.max(0, Math.round(rawPresent)),
        )
      : 0;

  if (
    cleanName === existing.name &&
    cleanGrade === existing.grade &&
    cleanNotes === existing.notes &&
    cleanConduct === (existing.conduct ?? '') &&
    cleanParentName === (existing.parentName ?? '') &&
    cleanContactPhone === (existing.contactPhone ?? '') &&
    cleanContactEmail === (existing.contactEmail ?? '') &&
    cleanDaysPresent === (existing.daysPresent ?? 0) &&
    cleanTotalDays === (existing.totalDays ?? 0)
  ) {
    return existing;
  }

  const path = `schools/${existing.schoolId}/learners/${existing.id}`;
  const updatePayload: Record<string, unknown> = {
    name: cleanName,
    grade: cleanGrade,
    notes: cleanNotes,
    conduct: cleanConduct,
    parentName: cleanParentName,
    contactPhone: cleanContactPhone,
    contactEmail: cleanContactEmail,
    updatedAt: serverTimestamp(),
  };

  if (patch.daysPresent !== undefined || existing.daysPresent !== null && existing.daysPresent !== undefined) {
    updatePayload.daysPresent = cleanDaysPresent;
  }
  if (patch.totalDays !== undefined || existing.totalDays !== null && existing.totalDays !== undefined) {
    updatePayload.totalDays = cleanTotalDays;
  }

  try {
    await updateDoc(doc(db, path), updatePayload);
    return {
      ...existing,
      name: cleanName,
      grade: cleanGrade,
      notes: cleanNotes,
      conduct: cleanConduct,
      parentName: cleanParentName,
      contactPhone: cleanContactPhone,
      contactEmail: cleanContactEmail,
      daysPresent: cleanTotalDays > 0 || cleanDaysPresent > 0 ? cleanDaysPresent : null,
      totalDays: cleanTotalDays > 0 || cleanDaysPresent > 0 ? cleanTotalDays : null,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Promotes a group of learners to a new grade/class in chunked batches while preserving all past results.
 */
export async function promoteClassLearners(
  schoolId: string,
  learnersToPromote: Learner[],
  targetGrade: string,
): Promise<Learner[]> {
  const cleanTarget = sanitizeText(targetGrade, LIMITS.GRADE_MAX);
  if (!cleanTarget || learnersToPromote.length === 0) return [];
  const learnersPath = `schools/${schoolId}/learners`;
  const now = Date.now();
  const updated: Learner[] = [];

  try {
    for (let i = 0; i < learnersToPromote.length; i += MAX_BATCH_OPS) {
      const chunk = learnersToPromote.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const l of chunk) {
        if (l.grade === cleanTarget) {
          updated.push(l);
          continue;
        }
        batch.update(doc(db, learnersPath, l.id), {
          grade: cleanTarget,
          updatedAt: serverTimestamp(),
        });
        updated.push({ ...l, grade: cleanTarget, updatedAt: now });
      }
      await batch.commit();
    }
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, learnersPath);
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

export interface RestoreBackupStats {
  learnersCreated: number;
  learnersUpdated: number;
  resultsCreated: number;
  resultsUpdated: number;
  learners: Learner[];
  results: AssessmentResult[];
}

/**
 * Restores a validated JSON backup strictly into `targetSchoolId`.
 * Non-destructive merge: never deletes existing records, never touches adminEmail/linkedUid,
 * commits learners first so result creation passes Firestore's exists() rule, and skips no-ops.
 */
export async function restoreSchoolBackup(
  targetSchoolId: string,
  existingLearners: Learner[],
  existingResults: AssessmentResult[],
  backup: SchoolBackupFile,
): Promise<RestoreBackupStats> {
  const now = Date.now();
  const learnersMap = new Map(existingLearners.map((l) => [l.id, l]));
  const resultsMap = new Map(existingResults.map((r) => [r.id, r]));

  const learnerOps: Array<{ type: 'create' | 'update'; docId: string; data: Record<string, unknown>; next: Learner }> = [];
  let learnersCreated = 0;
  let learnersUpdated = 0;

  for (const b of backup.learners) {
    const cleanName = sanitizeText(b.name, LIMITS.LEARNER_NAME_MAX);
    const cleanGrade = sanitizeText(b.grade, LIMITS.GRADE_MAX);
    const cleanNotes = sanitizeMultiline(b.notes, LIMITS.NOTES_MAX);
    const hasConduct = typeof b.conduct === 'string' && b.conduct.trim().length > 0;
    const cleanConduct = hasConduct ? sanitizeText(b.conduct ?? '', LIMITS.CONDUCT_MAX) : '';
    const hasParentName = typeof b.parentName === 'string' && b.parentName.trim().length > 0;
    const cleanParentName = hasParentName ? sanitizeText(b.parentName ?? '', LIMITS.LEARNER_NAME_MAX) : '';
    const hasPhone = typeof b.contactPhone === 'string' && b.contactPhone.trim().length > 0;
    const cleanPhone = hasPhone ? sanitizeText(b.contactPhone ?? '', LIMITS.PHONE_MAX) : '';
    const hasEmail = typeof b.contactEmail === 'string' && b.contactEmail.trim().length > 0;
    const cleanEmail = hasEmail ? sanitizeText(b.contactEmail ?? '', LIMITS.EMAIL_MAX).toLowerCase() : '';
    const hasTotal = typeof b.totalDays === 'number' && Number.isFinite(b.totalDays);
    const hasPresent = typeof b.daysPresent === 'number' && Number.isFinite(b.daysPresent);
    const cleanTotal = hasTotal ? Math.min(LIMITS.DAYS_MAX, Math.max(0, Math.round(b.totalDays!))) : null;
    const cleanPresent = hasPresent
      ? Math.min(cleanTotal && cleanTotal > 0 ? cleanTotal : LIMITS.DAYS_MAX, Math.max(0, Math.round(b.daysPresent!)))
      : null;

    const prev = learnersMap.get(b.id);

    if (!prev) {
      const data: Record<string, unknown> = {
        schoolId: targetSchoolId,
        name: cleanName,
        grade: cleanGrade,
        notes: cleanNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanConduct) data.conduct = cleanConduct;
      if (cleanParentName) data.parentName = cleanParentName;
      if (cleanPhone) data.contactPhone = cleanPhone;
      if (cleanEmail) data.contactEmail = cleanEmail;
      if (cleanPresent !== null) data.daysPresent = cleanPresent;
      if (cleanTotal !== null) data.totalDays = cleanTotal;

      learnerOps.push({
        type: 'create',
        docId: b.id,
        data,
        next: {
          id: b.id,
          schoolId: targetSchoolId,
          name: cleanName,
          grade: cleanGrade,
          notes: cleanNotes,
          conduct: cleanConduct,
          parentName: cleanParentName,
          contactPhone: cleanPhone,
          contactEmail: cleanEmail,
          daysPresent: cleanPresent,
          totalDays: cleanTotal,
          createdAt: now,
          updatedAt: now,
        },
      });
      learnersCreated += 1;
    } else {
      const nextConduct = hasConduct ? cleanConduct : (prev.conduct ?? '');
      const nextParentName = hasParentName ? cleanParentName : (prev.parentName ?? '');
      const nextPhone = hasPhone ? cleanPhone : (prev.contactPhone ?? '');
      const nextEmail = hasEmail ? cleanEmail : (prev.contactEmail ?? '');
      const nextPresent = hasPresent ? cleanPresent : (prev.daysPresent ?? null);
      const nextTotal = hasTotal ? cleanTotal : (prev.totalDays ?? null);

      const changed =
        prev.name !== cleanName ||
        prev.grade !== cleanGrade ||
        prev.notes !== cleanNotes ||
        (hasConduct && (prev.conduct ?? '') !== nextConduct) ||
        (hasParentName && (prev.parentName ?? '') !== nextParentName) ||
        (hasPhone && (prev.contactPhone ?? '') !== nextPhone) ||
        (hasEmail && (prev.contactEmail ?? '') !== nextEmail) ||
        (hasPresent && (prev.daysPresent ?? null) !== nextPresent) ||
        (hasTotal && (prev.totalDays ?? null) !== nextTotal);

      if (changed) {
        const data: Record<string, unknown> = {
          name: cleanName,
          grade: cleanGrade,
          notes: cleanNotes,
          updatedAt: serverTimestamp(),
        };
        if (hasConduct) data.conduct = nextConduct;
        if (hasParentName) data.parentName = nextParentName;
        if (hasPhone) data.contactPhone = nextPhone;
        if (hasEmail) data.contactEmail = nextEmail;
        if (hasPresent) data.daysPresent = nextPresent;
        if (hasTotal) data.totalDays = nextTotal;

        learnerOps.push({
          type: 'update',
          docId: b.id,
          data,
          next: {
            ...prev,
            name: cleanName,
            grade: cleanGrade,
            notes: cleanNotes,
            conduct: nextConduct,
            parentName: nextParentName,
            contactPhone: nextPhone,
            contactEmail: nextEmail,
            daysPresent: nextPresent,
            totalDays: nextTotal,
            updatedAt: now,
          },
        });
        learnersUpdated += 1;
      }
    }
  }

  // Phase 1: Commit learners in chunked batches
  const learnersColPath = `schools/${targetSchoolId}/learners`;
  try {
    for (let i = 0; i < learnerOps.length; i += MAX_BATCH_OPS) {
      const chunk = learnerOps.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, learnersColPath, op.docId);
        if (op.type === 'create') {
          batch.set(ref, op.data);
        } else {
          batch.update(ref, op.data);
        }
        learnersMap.set(op.docId, op.next);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, learnersColPath);
  }

  // Phase 2: Commit results in chunked batches (all referenced learners now exist)
  const resultsColPath = `schools/${targetSchoolId}/results`;
  const resultsCol = collection(db, resultsColPath);
  const resultOps: Array<{ type: 'create' | 'update'; docId: string; data: Record<string, unknown>; next: AssessmentResult }> = [];
  let resultsCreated = 0;
  let resultsUpdated = 0;

  for (const b of backup.results) {
    if (!learnersMap.has(b.learnerId)) continue;
    const maxScore = Math.min(LIMITS.MAX_SCORE_LIMIT, Math.max(0.5, Number(b.maxScore)));
    const score = Math.min(maxScore, Math.max(0, Number(b.score)));
    const cleanSubject = sanitizeText(b.subject, LIMITS.SUBJECT_MAX);
    const cleanTitle = ensureTermPrefix(b.title, b.term);
    const cleanGradeLabel = sanitizeText(b.gradeLabel, LIMITS.GRADE_LABEL_MAX) || '—';
    const cleanFeedback = sanitizeMultiline(b.feedback, LIMITS.FEEDBACK_MAX);

    const prev = resultsMap.get(b.id);
    if (!prev) {
      resultOps.push({
        type: 'create',
        docId: b.id,
        data: {
          schoolId: targetSchoolId,
          learnerId: b.learnerId,
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        next: {
          id: b.id,
          schoolId: targetSchoolId,
          learnerId: b.learnerId,
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: now,
          updatedAt: now,
        },
      });
      resultsCreated += 1;
    } else if (prev.learnerId !== b.learnerId) {
      // Avoid violating immutable learnerId rule if ID collides across learners
      const freshRef = doc(resultsCol);
      resultOps.push({
        type: 'create',
        docId: freshRef.id,
        data: {
          schoolId: targetSchoolId,
          learnerId: b.learnerId,
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        next: {
          id: freshRef.id,
          schoolId: targetSchoolId,
          learnerId: b.learnerId,
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          createdAt: now,
          updatedAt: now,
        },
      });
      resultsCreated += 1;
    } else if (
      prev.term !== b.term ||
      prev.subject !== cleanSubject ||
      prev.title !== cleanTitle ||
      prev.score !== score ||
      prev.maxScore !== maxScore ||
      prev.gradeLabel !== cleanGradeLabel ||
      prev.feedback !== cleanFeedback
    ) {
      resultOps.push({
        type: 'update',
        docId: b.id,
        data: {
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          updatedAt: serverTimestamp(),
        },
        next: {
          ...prev,
          term: b.term,
          subject: cleanSubject,
          title: cleanTitle,
          score,
          maxScore,
          gradeLabel: cleanGradeLabel,
          feedback: cleanFeedback,
          updatedAt: now,
        },
      });
      resultsUpdated += 1;
    }
  }

  try {
    for (let i = 0; i < resultOps.length; i += MAX_BATCH_OPS) {
      const chunk = resultOps.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, resultsColPath, op.docId);
        if (op.type === 'create') {
          batch.set(ref, op.data);
        } else {
          batch.update(ref, op.data);
        }
        resultsMap.set(op.docId, op.next);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, resultsColPath);
  }

  const nextLearners = Array.from(learnersMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
  const nextResults = Array.from(resultsMap.values());

  return {
    learnersCreated,
    learnersUpdated,
    resultsCreated,
    resultsUpdated,
    learners: nextLearners,
    results: nextResults,
  };
}
