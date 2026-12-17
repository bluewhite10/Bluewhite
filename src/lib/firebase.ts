import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AlertLogRecord,
  AlertType,
  AssessmentRecord,
  JobMatchAlert,
  PublicCertificate,
  StudentProfile,
  TalentCandidate,
} from '../types';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const logOutFirebase = () => signOut(auth);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Required startup connection probe
export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testFirestoreConnection();

export async function loadStudentFromFirestore(uid: string): Promise<StudentProfile | null> {
  const path = `students/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'students', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      fullName: String(data.fullName || ''),
      birthDate: String(data.birthDate || '1968-05-14'),
      age: Number(data.age || 58),
      phone: String(data.phone || '+258 84 000 0000'),
      email: String(data.email || ''),
      consentAccepted: Boolean(data.consentAccepted),
      consentTimestamp: data.consentTimestamp ? String(data.consentTimestamp) : undefined,
      lat: Number(data.lat ?? -25.9692),
      lng: Number(data.lng ?? 32.5732),
      bairro: String(data.bairro || 'Polana Cimento'),
      distrito: String(data.distrito || 'KaMpfumo'),
      provincia: String(data.provincia || 'Maputo Cidade'),
      docType: (data.docType as StudentProfile['docType']) || 'BI',
      docNumber: String(data.docNumber || ''),
      ocrVerified: Boolean(data.ocrVerified),
      ocrNotes: String(data.ocrNotes || ''),
      hasSchoolCert: Boolean(data.hasSchoolCert),
      planId: (data.planId as StudentProfile['planId']) || 'tecnico',
      planName: String(data.planName || 'Técnico Médio em Industrialização'),
      monthlyFeeLabel: String(data.monthlyFeeLabel || '2.250 MT/mês'),
      paymentMethod: (data.paymentMethod as StudentProfile['paymentMethod']) || 'mpesa',
      paymentStatus: (data.paymentStatus as StudentProfile['paymentStatus']) || 'PENDENTE',
      paymentPaidUpToDate: Boolean(data.paymentPaidUpToDate),
      transactionRef: data.transactionRef ? String(data.transactionRef) : undefined,
      paymentReceiptSig: data.paymentReceiptSig ? String(data.paymentReceiptSig) : undefined,
      paymentConfirmedAt: data.paymentConfirmedAt ? String(data.paymentConfirmedAt) : undefined,
      attendanceRate: Number(data.attendanceRate ?? 82),
      examAverage: Number(data.examAverage ?? 78),
      completedLessonsCount: Number(data.completedLessonsCount ?? 2),
      certificateCode: data.certificateCode ? String(data.certificateCode) : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudentToFirestore(
  user: User,
  profile: StudentProfile,
  specialty: string,
): Promise<void> {
  const studentPath = `students/${user.uid}`;
  try {
    const ref = doc(db, 'students', user.uid);
    const existingSnap = await getDoc(ref);
    const safeEmail = (profile.email || user.email || '').slice(0, 120);
    const basePayload = {
      uid: user.uid,
      fullName: (profile.fullName || user.displayName || 'Estudante BLUEWHITE').slice(0, 120),
      birthDate: profile.birthDate.slice(0, 10) || '1968-05-14',
      age: Math.min(120, Math.max(15, Number(profile.age) || 58)),
      phone: (profile.phone || '+258 84 123 4567').slice(0, 30),
      email: safeEmail,
      consentAccepted: Boolean(profile.consentAccepted),
      ...(profile.consentTimestamp ? { consentTimestamp: profile.consentTimestamp.slice(0, 40) } : {}),
      lat: Number(profile.lat) || -25.9692,
      lng: Number(profile.lng) || 32.5732,
      bairro: (profile.bairro || 'Polana Cimento').slice(0, 100),
      distrito: (profile.distrito || 'KaMpfumo').slice(0, 100),
      provincia: (profile.provincia || 'Maputo Cidade').slice(0, 100),
      docType: profile.docType,
      docNumber: (profile.docNumber || '110100123456B').slice(0, 50),
      ocrVerified: Boolean(profile.ocrVerified),
      ocrNotes: (profile.ocrNotes || '').slice(0, 400),
      hasSchoolCert: Boolean(profile.hasSchoolCert),
      planId: profile.planId,
      planName: profile.planName.slice(0, 100),
      monthlyFeeLabel: profile.monthlyFeeLabel.slice(0, 60),
      paymentMethod: profile.paymentMethod,
      paymentStatus: profile.paymentStatus,
      paymentPaidUpToDate: Boolean(profile.paymentPaidUpToDate),
      ...(profile.transactionRef ? { transactionRef: profile.transactionRef.slice(0, 80) } : {}),
      ...(profile.paymentReceiptSig ? { paymentReceiptSig: profile.paymentReceiptSig.slice(0, 160) } : {}),
      ...(profile.paymentConfirmedAt ? { paymentConfirmedAt: profile.paymentConfirmedAt.slice(0, 40) } : {}),
      attendanceRate: Math.min(100, Math.max(0, Number(profile.attendanceRate) || 0)),
      examAverage: Math.min(100, Math.max(0, Number(profile.examAverage) || 0)),
      completedLessonsCount: Math.min(1000, Math.max(0, Number(profile.completedLessonsCount) || 0)),
      ...(profile.certificateCode ? { certificateCode: profile.certificateCode.slice(0, 64) } : {}),
      updatedAt: serverTimestamp(),
    };

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, basePayload);
    }

    // Sync non-PII Talent Pool record (never stores BI, phone, or email)
    const talentRef = doc(db, 'talentPool', user.uid);
    const talentPayload = {
      uid: user.uid,
      displayName: basePayload.fullName,
      planId: basePayload.planId,
      specialty: specialty.slice(0, 120),
      bairro: basePayload.bairro,
      distrito: basePayload.distrito,
      provincia: basePayload.provincia,
      lat: basePayload.lat,
      lng: basePayload.lng,
      examAverage: basePayload.examAverage,
      attendanceRate: basePayload.attendanceRate,
      certified: Boolean(
        profile.certificateCode &&
          basePayload.examAverage >= 60 &&
          basePayload.attendanceRate >= 75 &&
          basePayload.paymentStatus === 'ATIVO' &&
          basePayload.paymentPaidUpToDate,
      ),
      ...(profile.certificateCode ? { certificateCode: profile.certificateCode.slice(0, 64) } : {}),
      updatedAt: serverTimestamp(),
    };
    const existingTalent = await getDoc(talentRef);
    if (!existingTalent.exists()) {
      await setDoc(talentRef, talentPayload);
    } else {
      await updateDoc(talentRef, talentPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, studentPath);
  }
}

export async function deleteStudentDataFromFirestore(uid: string): Promise<void> {
  const basePath = `students/${uid}`;
  try {
    // 1. Delete subcollection assessments
    const assessmentsSnap = await getDocs(
      query(collection(db, 'students', uid, 'assessments'), where('uid', '==', uid), limit(50)),
    );
    await Promise.all(assessmentsSnap.docs.map((d) => deleteDoc(d.ref)));

    // 2. Delete subcollection alertLogs
    const alertsSnap = await getDocs(
      query(collection(db, 'students', uid, 'alertLogs'), where('uid', '==', uid), limit(50)),
    );
    await Promise.all(alertsSnap.docs.map((d) => deleteDoc(d.ref)));

    // 3. Delete non-PII talentPool entry
    await deleteDoc(doc(db, 'talentPool', uid));

    // 4. Delete main student profile document
    await deleteDoc(doc(db, 'students', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export async function saveAssessmentToFirestore(
  uid: string,
  record: AssessmentRecord,
): Promise<void> {
  const path = `students/${uid}/assessments/${record.id}`;
  try {
    await setDoc(doc(db, 'students', uid, 'assessments', record.id), {
      uid,
      title: record.title.slice(0, 120),
      type: record.type,
      score: Math.min(100, Math.max(0, Number(record.score))),
      feedback: record.feedback.slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAssessmentsFromFirestore(uid: string): Promise<AssessmentRecord[]> {
  const path = `students/${uid}/assessments`;
  try {
    const q = query(collection(db, 'students', uid, 'assessments'), where('uid', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || ''),
        type: (data.type as AssessmentRecord['type']) || 'daily',
        score: Number(data.score || 0),
        feedback: String(data.feedback || ''),
        createdAt: new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordIdempotentAlertInFirestore(
  uid: string,
  alertType: AlertType,
  dateKey: string,
): Promise<AlertLogRecord> {
  const docId = `${alertType}_${dateKey}`;
  const path = `students/${uid}/alertLogs/${docId}`;
  try {
    const ref = doc(db, 'students', uid, 'alertLogs', docId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        alertType,
        dateKey: dateKey.slice(0, 10),
        createdAt: serverTimestamp(),
      });
    }
    return {
      id: docId,
      alertType,
      dateKey,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listTodayAlertLogsFromFirestore(
  uid: string,
  dateKey: string,
): Promise<AlertLogRecord[]> {
  const path = `students/${uid}/alertLogs`;
  try {
    const q = query(
      collection(db, 'students', uid, 'alertLogs'),
      where('uid', '==', uid),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          alertType: (data.alertType as AlertType) || 'morning_0730',
          dateKey: String(data.dateKey || ''),
          createdAt: new Date().toISOString(),
        };
      })
      .filter((item) => item.dateKey === dateKey);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkIsB2BPartnerOrAdmin(user: User): Promise<boolean> {
  if (user.email === 'winebusiness10@gmail.com') return true;
  const path = `b2bPartners/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'b2bPartners', user.uid));
    return snap.exists() && Boolean(snap.data()?.active);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerB2BPartnerInFirestore(
  uid: string,
  companyName: string,
): Promise<void> {
  const path = `b2bPartners/${uid}`;
  try {
    const ref = doc(db, 'b2bPartners', uid);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        companyName: companyName.slice(0, 120),
        active: true,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function issueCertificateInFirestore(cert: PublicCertificate): Promise<void> {
  const path = `certificates/${cert.certificateCode}`;
  try {
    await setDoc(doc(db, 'certificates', cert.certificateCode), {
      certificateCode: cert.certificateCode,
      studentUid: cert.studentUid,
      studentName: cert.studentName.slice(0, 120),
      docMasked: cert.docMasked.slice(0, 30),
      courseName: cert.courseName.slice(0, 120),
      workloadHours: Math.max(1, Number(cert.workloadHours) || 120),
      finalScore: Math.min(100, Math.max(60, Number(cert.finalScore))),
      attendanceRate: Math.min(100, Math.max(75, Number(cert.attendanceRate))),
      provincia: cert.provincia.slice(0, 100),
      distrito: cert.distrito.slice(0, 100),
      bairro: cert.bairro.slice(0, 100),
      issuedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function verifyCertificateInFirestore(code: string): Promise<PublicCertificate | null> {
  const cleanCode = code.trim();
  if (!cleanCode) return null;
  const path = `certificates/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, 'certificates', cleanCode));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      certificateCode: String(data.certificateCode || cleanCode),
      studentUid: String(data.studentUid || ''),
      studentName: String(data.studentName || ''),
      docMasked: String(data.docMasked || ''),
      courseName: String(data.courseName || ''),
      workloadHours: Number(data.workloadHours || 0),
      finalScore: Number(data.finalScore || 0),
      attendanceRate: Number(data.attendanceRate || 0),
      provincia: String(data.provincia || ''),
      distrito: String(data.distrito || ''),
      bairro: String(data.bairro || ''),
      issuedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listTalentPoolFromFirestore(
  uid: string,
  canQueryAllCertified: boolean,
): Promise<TalentCandidate[]> {
  const path = 'talentPool';
  try {
    // Enforce RBAC in query: only certified candidates for B2B partners/admins; own profile otherwise
    const q = canQueryAllCertified
      ? query(collection(db, 'talentPool'), where('certified', '==', true), limit(50))
      : query(collection(db, 'talentPool'), where('uid', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Estudante'),
        planId: (data.planId as TalentCandidate['planId']) || 'tecnico',
        specialty: String(data.specialty || 'Formação Profissional'),
        bairro: String(data.bairro || ''),
        distrito: String(data.distrito || ''),
        provincia: String(data.provincia || ''),
        lat: Number(data.lat || -25.9692),
        lng: Number(data.lng || 32.5732),
        examAverage: Number(data.examAverage || 0),
        attendanceRate: Number(data.attendanceRate || 0),
        certified: Boolean(data.certified),
        certificateCode: data.certificateCode ? String(data.certificateCode) : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createJobMatchInFirestore(
  employerUid: string,
  match: Omit<JobMatchAlert, 'createdAt'>,
): Promise<void> {
  const path = `jobMatches/${match.id}`;
  try {
    await setDoc(doc(db, 'jobMatches', match.id), {
      studentUid: match.studentUid,
      employerUid,
      companyName: match.companyName.slice(0, 120),
      roleTitle: match.roleTitle.slice(0, 120),
      distanceKm: Number(match.distanceKm) || 0,
      interviewDate: match.interviewDate.slice(0, 60),
      status: match.status,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listJobMatchesForStudent(uid: string): Promise<JobMatchAlert[]> {
  const path = 'jobMatches';
  try {
    const q = query(collection(db, 'jobMatches'), where('studentUid', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        studentUid: String(data.studentUid || uid),
        companyName: String(data.companyName || ''),
        roleTitle: String(data.roleTitle || ''),
        distanceKm: Number(data.distanceKm || 0),
        interviewDate: String(data.interviewDate || ''),
        status: (data.status as JobMatchAlert['status']) || 'AGENDADA',
        createdAt: new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
