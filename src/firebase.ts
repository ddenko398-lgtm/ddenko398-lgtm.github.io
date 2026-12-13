import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { RepoComment } from './types';

export const COMMENT_NAME_MIN = 1;
export const COMMENT_NAME_MAX = 40;
export const COMMENT_BODY_MIN = 1;
export const COMMENT_BODY_MAX = 500;
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const OWNER_EMAIL = 'undergroundmethods1@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function isReservedDennName(rawName: string): boolean {
  const trimmed = rawName.trim().toLowerCase();
  const alphaNum = rawName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return trimmed === 'denn' || alphaNum === 'denn';
}

export function isVerifiedOwnerUser(user: User | null): boolean {
  return Boolean(
    user && user.email === OWNER_EMAIL && user.emailVerified === true
  );
}

export function subscribeToOwnerAuth(
  onStatus: (verified: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    onStatus(isVerifiedOwnerUser(user));
  });
}

export async function signInOwnerWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ login_hint: OWNER_EMAIL });
  const cred = await signInWithPopup(auth, provider);
  if (!isVerifiedOwnerUser(cred.user)) {
    await signOut(auth);
    throw new Error(`Please sign in with ${OWNER_EMAIL}.`);
  }
}

export async function signOutOwnerAuth(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore
  }
}

export function subscribeToComments(
  onComments: (comments: RepoComment[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'comments';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RepoComment[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: typeof data.name === 'string' ? data.name : 'Anonymous',
          comment: typeof data.comment === 'string' ? data.comment : '',
          date: typeof data.date === 'string' ? data.date : '',
        };
      });
      onComments(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCommentInFirestore(
  rawName: string,
  rawComment: string
): Promise<void> {
  const name = (rawName.trim() || 'Anonymous').slice(0, COMMENT_NAME_MAX);
  const comment = rawComment.trim().slice(0, COMMENT_BODY_MAX);

  if (name.length < COMMENT_NAME_MIN || comment.length < COMMENT_BODY_MIN) {
    throw new Error('Please enter a comment.');
  }

  if (isReservedDennName(name) && !isVerifiedOwnerUser(auth.currentUser)) {
    throw new Error('The username "Denn" is reserved for the repository owner.');
  }

  const date = new Date().toISOString().slice(0, 10);
  if (!DATE_PATTERN.test(date)) {
    throw new Error('Invalid date format.');
  }

  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `comments/${commentId}`;

  try {
    await setDoc(doc(db, 'comments', commentId), {
      name,
      comment,
      date,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCommentInFirestore(commentId: string): Promise<void> {
  const path = `comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordAndFetchVisitorCount(): Promise<number | null> {
  const statsRef = doc(db, 'stats', 'visitors');
  const visitedKey = 'bald_cat_visited_v1';

  try {
    const alreadyCounted = sessionStorage.getItem(visitedKey) === '1';
    const snap = await getDoc(statsRef);

    if (!alreadyCounted) {
      if (!snap.exists()) {
        await setDoc(statsRef, {
          count: 1,
          updatedAt: serverTimestamp(),
        });
        sessionStorage.setItem(visitedKey, '1');
        return 1;
      }

      const currentCount =
        typeof snap.data()?.count === 'number' ? snap.data().count : 0;
      await updateDoc(statsRef, {
        count: increment(1),
        updatedAt: serverTimestamp(),
      });
      sessionStorage.setItem(visitedKey, '1');
      return currentCount + 1;
    }

    if (snap.exists() && typeof snap.data()?.count === 'number') {
      return snap.data().count;
    }
    return null;
  } catch {
    try {
      const snap = await getDoc(statsRef);
      if (snap.exists() && typeof snap.data()?.count === 'number') {
        return snap.data().count;
      }
    } catch {
      // Ignore offline/fallback
    }
    return null;
  }
}

export function toSafeAppStatId(appId: string): string {
  const cleaned = appId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'unknown_app';
}

export function subscribeToAppDownloads(
  onCounts: (counts: Record<string, number>) => void
): () => void {
  const q = query(collection(db, 'appDownloads'), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const counts: Record<string, number> = {};
      snapshot.docs.forEach((d) => {
        const val = d.data()?.count;
        if (typeof val === 'number' && Number.isFinite(val)) {
          counts[d.id] = val;
        }
      });
      onCounts(counts);
    },
    () => {
      // Keep UI quiet on transient offline/read failures
    }
  );
}

export async function incrementAppDownloadCount(appId: string): Promise<void> {
  const safeId = toSafeAppStatId(appId);
  const statRef = doc(db, 'appDownloads', safeId);

  try {
    const snap = await getDoc(statRef);
    if (!snap.exists()) {
      await setDoc(statRef, {
        count: 1,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await updateDoc(statRef, {
      count: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Do not interrupt user downloads if Firestore is unreachable or quota-limited
  }
}

export async function deleteAppDownloadCount(appId: string): Promise<void> {
  if (!isVerifiedOwnerUser(auth.currentUser)) return;
  const safeId = toSafeAppStatId(appId);
  try {
    await deleteDoc(doc(db, 'appDownloads', safeId));
  } catch {
    // Best-effort cleanup
  }
}

