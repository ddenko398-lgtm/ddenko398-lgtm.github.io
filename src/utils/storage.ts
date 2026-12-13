import { BaldCatApp, RepoComment } from '../types';

const APPS_KEY = 'bald_cat_repo_apps_v2';
const COMMENTS_KEY = 'bald_cat_repo_comments_v1';
const IDB_NAME = 'bald_cat_repo_files_db';
const IDB_STORE = 'uploaded_archives';

export const DEFAULT_APPS: BaldCatApp[] = [];

export const DEFAULT_COMMENTS: RepoComment[] = [
  {
    id: 'seed-denn',
    name: 'Denn',
    comment: 'This is the bald cat repository',
    date: '2026-12-12',
  },
];

export function loadApps(): BaldCatApp[] {
  try {
    const raw = localStorage.getItem(APPS_KEY);
    if (!raw) return DEFAULT_APPS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return DEFAULT_APPS;
  } catch {
    return DEFAULT_APPS;
  }
}

export function saveApps(apps: BaldCatApp[]): void {
  try {
    localStorage.setItem(APPS_KEY, JSON.stringify(apps));
  } catch {
    // Ignore quota errors
  }
}

export function loadComments(): RepoComment[] {
  try {
    const raw = localStorage.getItem(COMMENTS_KEY);
    if (!raw) return DEFAULT_COMMENTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return DEFAULT_COMMENTS;
  } catch {
    return DEFAULT_COMMENTS;
  }
}

export function saveComments(comments: RepoComment[]): void {
  try {
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(comments));
  } catch {
    // Ignore quota errors
  }
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCustomArchiveFile(appId: string, file: Blob): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(file, appId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function getCustomArchiveFile(appId: string): Promise<Blob | null> {
  try {
    const db = await openFileDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(appId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteCustomArchiveFile(appId: string): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(appId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
