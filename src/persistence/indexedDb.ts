import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ProjectDocument, SavedProjectRecord } from '@/types';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import { createDressingSurMesureTemplate } from '@/data/templates/dressingSurMesure';
import { generateId } from '@/utils/id';
import {
  deleteServerProject,
  fetchServerProject,
  fetchServerProjects,
  pushProjectToServer,
} from './serverProjects';
import { generateThumbnailDataUrl } from './thumbnail';

const DB_NAME = 'atelier3d_projects';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const LAST_PROJECT_STORAGE_KEY = 'atelier3d_last_project_id';
const LEGACY_PROJECT_MIRROR_STORAGE_KEY = 'atelier3d_project_mirror_v1';
export const PROJECT_MIRROR_KEY_PREFIX = 'atelier3d_mirror_';

export type StorageWarningKind = 'mirror_quota' | 'indexeddb_unavailable' | null;

let currentStorageWarning: StorageWarningKind = null;
const storageWarningListeners = new Set<(warning: StorageWarningKind) => void>();

export function getStorageWarning(): StorageWarningKind {
  return currentStorageWarning;
}

export function clearStorageWarning(): void {
  if (currentStorageWarning !== null) {
    currentStorageWarning = null;
    for (const listener of storageWarningListeners) {
      listener(null);
    }
  }
}

export function subscribeStorageWarning(
  listener: (warning: StorageWarningKind) => void
): () => void {
  storageWarningListeners.add(listener);
  return () => {
    storageWarningListeners.delete(listener);
  };
}

function reportStorageWarning(kind: Exclude<StorageWarningKind, null>): void {
  if (currentStorageWarning !== kind) {
    currentStorageWarning = kind;
    for (const listener of storageWarningListeners) {
      listener(kind);
    }
  }
}

interface AtelierDBSchema extends DBSchema {
  projects: {
    key: string;
    value: SavedProjectRecord;
    indexes: {
      updatedAt: string;
    };
  };
}

const memoryFallback = new Map<string, SavedProjectRecord>();
let dbPromise: Promise<IDBPDatabase<AtelierDBSchema> | null> | null = null;

function mirrorKeyFor(id: string): string {
  return `${PROJECT_MIRROR_KEY_PREFIX}${id}`;
}

function parseMirroredRecord(raw: string, key: string): SavedProjectRecord | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavedProjectRecord> | null;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.document) {
      return null;
    }
    const thumb =
      typeof parsed.thumbnailDataUrl === 'string' && parsed.thumbnailDataUrl.length > 0
        ? parsed.thumbnailDataUrl
        : generateThumbnailDataUrl(parsed.document);
    return {
      id: parsed.id,
      name: parsed.name ?? parsed.document.name,
      createdAt: parsed.createdAt ?? parsed.document.createdAt,
      updatedAt: parsed.updatedAt ?? parsed.document.updatedAt,
      moduleCount: parsed.moduleCount ?? parsed.document.modules.length,
      wallCount: parsed.wallCount ?? parsed.document.walls.length,
      thumbnailDataUrl: thumb,
      document: parsed.document,
    };
  } catch (err) {
    console.warn(`[Atelier3D] Clé mirror localStorage corrompue ignorée (${key}) :`, err);
    return null;
  }
}

function readSingleMirroredProject(id: string): SavedProjectRecord | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const key = mirrorKeyFor(id);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return parseMirroredRecord(raw, key);
  } catch (err) {
    console.warn('[Atelier3D] Lecture mirror localStorage impossible :', err);
    return null;
  }
}

function readAllMirroredProjects(): Map<string, SavedProjectRecord> {
  const result = new Map<string, SavedProjectRecord>();
  try {
    if (typeof localStorage === 'undefined') return result;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PROJECT_MIRROR_KEY_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const record = parseMirroredRecord(raw, key);
      if (record) {
        result.set(record.id, record);
      }
    }
  } catch (err) {
    console.warn('[Atelier3D] Parcours mirror localStorage impossible :', err);
  }
  return result;
}

function writeMirroredRecord(record: SavedProjectRecord): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    // Exclude thumbnailDataUrl from localStorage mirror to save quota and main-thread time
    const mirrorPayload: SavedProjectRecord = {
      ...record,
      thumbnailDataUrl: '',
    };
    localStorage.setItem(mirrorKeyFor(record.id), JSON.stringify(mirrorPayload));
    return true;
  } catch (err) {
    console.warn(`[Atelier3D] Échec d'écriture du mirror localStorage pour ${record.id} :`, err);
    reportStorageWarning('mirror_quota');
    return false;
  }
}

function removeMirroredRecord(id: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(mirrorKeyFor(id));
    }
  } catch (err) {
    console.warn(`[Atelier3D] Échec de suppression du mirror localStorage pour ${id} :`, err);
  }
}

function isIndexedDbSupported(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

async function getDb(): Promise<IDBPDatabase<AtelierDBSchema> | null> {
  if (!isIndexedDbSupported()) {
    reportStorageWarning('indexeddb_unavailable');
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<AtelierDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt');
        }
      },
    }).catch((err) => {
      console.warn('[Atelier3D] IndexedDB indisponible :', err);
      reportStorageWarning('indexeddb_unavailable');
      return null;
    });
  }
  const db = await dbPromise;
  if (!db) {
    reportStorageWarning('indexeddb_unavailable');
  }
  return db ?? null;
}

function readLastProjectId(): string | null {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(LAST_PROJECT_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
}

function writeLastProjectId(id: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_PROJECT_STORAGE_KEY, id);
    }
  } catch {
    // Ignore storage quota or private-mode restriction
  }
}

function clearLastProjectId(id: string): void {
  try {
    if (
      typeof localStorage !== 'undefined'
      && localStorage.getItem(LAST_PROJECT_STORAGE_KEY) === id
    ) {
      localStorage.removeItem(LAST_PROJECT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

function toRecord(doc: ProjectDocument, thumbnailDataUrl?: string): SavedProjectRecord {
  const thumb = thumbnailDataUrl || generateThumbnailDataUrl(doc);
  return {
    id: doc.id,
    name: doc.name,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    moduleCount: doc.modules.length,
    wallCount: doc.walls.length,
    thumbnailDataUrl: thumb,
    document: doc,
  };
}

function sortByNewest(records: SavedProjectRecord[]): SavedProjectRecord[] {
  return [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function resetInMemoryProjectStore(): void {
  memoryFallback.clear();
  dbPromise = null;
  clearStorageWarning();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LAST_PROJECT_STORAGE_KEY);
      localStorage.removeItem(LEGACY_PROJECT_MIRROR_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(PROJECT_MIRROR_KEY_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore
  }
}

export async function listProjects(): Promise<SavedProjectRecord[]> {
  const merged = new Map<string, SavedProjectRecord>();
  const db = await getDb();
  if (db) {
    try {
      const all = await db.getAll(STORE_NAME);
      for (const rec of all) merged.set(rec.id, rec);
    } catch (err) {
      console.warn('[Atelier3D] Lecture IndexedDB échouée, repli mirror :', err);
      reportStorageWarning('indexeddb_unavailable');
    }
  } else {
    for (const rec of readAllMirroredProjects().values()) {
      merged.set(rec.id, rec);
    }
    for (const rec of memoryFallback.values()) {
      merged.set(rec.id, rec);
    }
  }

  // Merge shared projects from server so everyone connected sees saved projects
  const remote = await fetchServerProjects();
  if (remote) {
    for (const rec of remote) {
      const existing = merged.get(rec.id);
      if (!existing || rec.updatedAt > existing.updatedAt) {
        merged.set(rec.id, rec);
        if (db) {
          void db.put(STORE_NAME, rec).catch(() => {});
        }
      }
    }
  }

  return sortByNewest(Array.from(merged.values()));
}

export async function getProject(id: string): Promise<SavedProjectRecord | null> {
  let local: SavedProjectRecord | null = null;
  const db = await getDb();
  if (db) {
    try {
      local = (await db.get(STORE_NAME, id)) ?? null;
    } catch (err) {
      console.warn(`[Atelier3D] Lecture IndexedDB échouée pour ${id}, repli mirror :`, err);
      reportStorageWarning('indexeddb_unavailable');
    }
  } else {
    local = memoryFallback.get(id) ?? readSingleMirroredProject(id) ?? null;
  }

  const remote = await fetchServerProject(id);
  if (remote && (!local || remote.updatedAt > local.updatedAt)) {
    if (db) {
      void db.put(STORE_NAME, remote).catch(() => {});
    }
    return remote;
  }
  return local;
}

export async function saveProject(
  doc: ProjectDocument,
  thumbnailDataUrl?: string
): Promise<SavedProjectRecord> {
  const updatedDoc: ProjectDocument = {
    ...doc,
    updatedAt: doc.updatedAt || new Date().toISOString(),
  };
  const record = toRecord(updatedDoc, thumbnailDataUrl);

  const db = await getDb();
  if (db) {
    try {
      await db.put(STORE_NAME, record);
      writeMirroredRecord(record);
      writeLastProjectId(record.id);
      void pushProjectToServer(record);
      return record;
    } catch (err) {
      console.warn('[Atelier3D] Écriture IndexedDB échouée, repli mémoire/mirror :', err);
      reportStorageWarning('indexeddb_unavailable');
    }
  }

  memoryFallback.set(record.id, record);
  writeMirroredRecord(record);
  writeLastProjectId(record.id);
  void pushProjectToServer(record);
  return record;
}

export async function duplicateProject(id: string): Promise<SavedProjectRecord | null> {
  const existing = await getProject(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const clonedDoc: ProjectDocument = {
    ...structuredClone(existing.document),
    id: generateId('proj'),
    name: `${existing.document.name} (Copie)`,
    createdAt: now,
    updatedAt: now,
  };

  return saveProject(clonedDoc);
}

export async function renameProject(
  id: string,
  newName: string
): Promise<SavedProjectRecord | null> {
  const trimmed = newName.trim();
  if (!trimmed) return null;

  const existing = await getProject(id);
  if (!existing) return null;

  const updatedDoc: ProjectDocument = {
    ...existing.document,
    name: trimmed,
    updatedAt: new Date().toISOString(),
  };
  return saveProject(updatedDoc, existing.thumbnailDataUrl);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  if (db) {
    try {
      await db.delete(STORE_NAME, id);
      removeMirroredRecord(id);
      clearLastProjectId(id);
      memoryFallback.delete(id);
      void deleteServerProject(id);
      return;
    } catch {
      // Fallback below
    }
  }
  memoryFallback.delete(id);
  removeMirroredRecord(id);
  clearLastProjectId(id);
  void deleteServerProject(id);
}

export async function ensureStarterProjects(): Promise<SavedProjectRecord[]> {
  const current = await listProjects();
  if (current.length > 0) {
    return current;
  }

  const cuisine = createCuisineEnLTemplate();
  const dressing = createDressingSurMesureTemplate();
  // Ensure Cuisine en L appears as most recent default
  const older = new Date(Date.now() - 60_000).toISOString();
  dressing.createdAt = older;
  dressing.updatedAt = older;

  await saveProject(dressing);
  await saveProject(cuisine);
  writeLastProjectId(cuisine.id);

  return listProjects();
}

export async function loadInitialProject(): Promise<ProjectDocument> {
  const projects = await ensureStarterProjects();
  const lastId = readLastProjectId();
  if (lastId) {
    const found = projects.find((p) => p.id === lastId);
    if (found) {
      return found.document;
    }
  }
  if (projects.length > 0) {
    return projects[0].document;
  }
  return createCuisineEnLTemplate();
}
