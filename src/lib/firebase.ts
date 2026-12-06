import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AdminOverviewResponse,
} from '../types/cbt';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();

export async function signInAdminWithGoogle() {
  const result = await signInWithPopup(auth, googleAuthProvider);
  return result.user;
}

export async function signOutAdminFirebase() {
  await signOut(auth);
}

export async function backupOverviewToFirestore(overview: AdminOverviewResponse): Promise<number> {
  if (!auth.currentUser) {
    throw new Error('Silakan masuk dengan akun Google Proktor terlebih dahulu.');
  }

  let syncedDocs = 0;

  try {
    await setDoc(doc(db, 'institution_settings', 'default'), {
      schoolName: overview.settings.schoolName,
      logoUrl: overview.settings.logoUrl,
      academicYear: overview.settings.academicYear,
      examEventName: overview.settings.examEventName,
      passingScore: overview.settings.passingScore,
      updatedAt: serverTimestamp(),
    });
    syncedDocs += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'institution_settings/default');
  }

  const batch = writeBatch(db);
  for (const exam of overview.exams.slice(0, 50)) {
    batch.set(doc(db, 'exams', exam.id), {
      title: exam.title,
      subjectName: exam.subjectName,
      durationMinutes: exam.durationMinutes,
      examDate: exam.examDate,
      isActive: exam.isActive,
      randomizeQuestions: exam.randomizeQuestions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    syncedDocs += 1;
  }

  for (const participant of overview.participants.slice(0, 200)) {
    batch.set(doc(db, 'participants', participant.id), {
      examNumber: participant.examNumber,
      fullName: participant.fullName,
      className: participant.className,
      nisn: participant.nisn || '',
      isActive: participant.isActive,
      createdAt: serverTimestamp(),
    });
    syncedDocs += 1;
  }

  for (const result of overview.results.slice(0, 200)) {
    batch.set(doc(db, 'exam_results', result.id), {
      examId: result.examId,
      participantId: result.participantId,
      totalCorrect: result.totalCorrect,
      totalWrong: result.totalWrong,
      totalEmpty: result.totalEmpty,
      finalScore: result.finalScore,
      passingStatus: result.passingStatus,
      completedAt: serverTimestamp(),
    });
    syncedDocs += 1;
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_sync');
  }

  return syncedDocs;
}
