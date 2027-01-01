import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyA-OsortEKZpy59lXnKoduxrEFK5quqkh8',
  authDomain: 'school-report-card-e8d42.firebaseapp.com',
  projectId: 'school-report-card-e8d42',
  storageBucket: 'school-report-card-e8d42.firebasestorage.app',
  messagingSenderId: '417281401943',
  appId: '1:417281401943:web:27feeca59eb3fc9dec2f12',
  measurementId: 'G-RB7WLFZ2JT',
};

export const app: FirebaseApp = initializeApp(firebaseConfig);
function createDbInstance(): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalForceLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}
export const db: Firestore = createDbInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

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

export function parseFriendlyError(error: unknown): string {
  const fallback = 'Something went wrong. Please try again.';
  if (!error) return fallback;
  const raw = error instanceof Error ? error.message : String(error);

  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed && typeof parsed.error === 'string') {
      const inner = parsed.error.toLowerCase();
      if (inner.includes('permission') || inner.includes('insufficient')) {
        return 'Permission denied by Firestore security rules. Make sure you are signed in with a verified developer email and that you published the latest firestore.rules in Firebase Console (school-report-card-e8d42).';
      }
      if (inner.includes('quota')) {
        return 'Daily Firestore quota exceeded. Quota resets at midnight Pacific time.';
      }
      if (inner.includes('offline')) {
        return 'You appear to be offline. Cached records remain available until you reconnect.';
      }
      return parsed.error;
    }
  } catch {
    // Not structured JSON error
  }

  const lower = raw.toLowerCase();
  if (lower.includes('auth/invalid-credential') || lower.includes('auth/wrong-password') || lower.includes('auth/user-not-found')) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (lower.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (lower.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists in Firebase Authentication.';
  }
  if (lower.includes('auth/weak-password')) {
    return 'Password must be at least 8 characters long.';
  }
  if (lower.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  if (lower.includes('auth/requires-recent-login')) {
    return 'For security, please sign out and sign back in before changing your password.';
  }
  if (lower.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing sign-in.';
  }
  if (lower.includes('auth/unauthorized-domain')) {
    return 'This app domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return 'This sign-in method is not enabled yet. Enable Email/Password and Google in Firebase Console → Authentication → Sign-in method.';
  }
  if (lower.includes('auth/network-request-failed')) {
    return 'Network request failed. Check your internet connection and try again.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Missing or insufficient Firestore permissions. Ensure firestore.rules is deployed to school-report-card-e8d42.';
  }
  return raw;
}

/**
 * Startup connectivity check against Firestore.
 * Uses getDocFromServer once at boot (permission errors are expected under default-deny rules).
 */
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('the client is offline')) {
      console.error('Please check your Firebase configuration or network connection.');
    }
  }
}

const PROVISIONER_APP_NAME = 'school-provisioner';
let provisionerAuth: Auth | null = null;

function getProvisionerAuth(): Auth {
  if (provisionerAuth) return provisionerAuth;
  const existing = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  try {
    provisionerAuth = initializeAuth(secondaryApp, { persistence: inMemoryPersistence });
  } catch {
    provisionerAuth = getAuth(secondaryApp);
  }
  return provisionerAuth;
}

/**
 * Creates a Firebase Auth Email/Password user using a reusable in-memory secondary app
 * so the currently signed-in Super Admin is NEVER signed out and provisioning stays fast.
 * Never persists plaintext passwords anywhere in Firestore.
 */
export async function createSchoolAuthAccount(email: string, password: string): Promise<string> {
  const secondaryAuth = getProvisionerAuth();
  const credential = await createUserWithEmailAndPassword(
    secondaryAuth,
    email.trim().toLowerCase(),
    password,
  );
  const uid = credential.user.uid;
  // Clear secondary in-memory session without blocking return
  void firebaseSignOut(secondaryAuth).catch(() => undefined);
  return uid;
}

export async function triggerPasswordResetEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}
