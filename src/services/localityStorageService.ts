import type { BioclimLocalityRecord, LocalityCollection } from '../types/comparison';

const DB_NAME = 'bioclima_localities_db';
const DB_VERSION = 1;
const STORE_COLLECTIONS = 'collections';
const WORKING_STORAGE_KEY = 'bioclima.working_localities.v1';
const FALLBACK_COLLECTIONS_KEY = 'bioclima.saved_collections.v1';

function hasIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
        db.createObjectStore(STORE_COLLECTIONS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error al abrir IndexedDB.'));
  });
}

function readFallbackCollections(): LocalityCollection[] {
  try {
    const raw = window.localStorage.getItem(FALLBACK_COLLECTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalityCollection[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackCollections(collections: LocalityCollection[]): void {
  try {
    window.localStorage.setItem(FALLBACK_COLLECTIONS_KEY, JSON.stringify(collections));
  } catch {
    // Ignorar error de cuota de almacenamiento local
  }
}

/**
 * Conserva la colección activa de trabajo de forma persistente entre sesiones.
 */
export async function saveWorkingLocalities(localities: BioclimLocalityRecord[]): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKING_STORAGE_KEY, JSON.stringify(localities));
  } catch {
    // Respaldo silencioso
  }

  if (!hasIndexedDB()) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
      const store = tx.objectStore(STORE_COLLECTIONS);
      const workingRecord: LocalityCollection = {
        id: '__working__',
        name: 'Sesión de trabajo actual',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        localities,
      };
      store.put(workingRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ya persistido en localStorage
  }
}

export async function loadWorkingLocalities(): Promise<BioclimLocalityRecord[]> {
  if (typeof window === 'undefined') return [];

  if (hasIndexedDB()) {
    try {
      const db = await openDatabase();
      const record = await new Promise<LocalityCollection | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readonly');
        const req = tx.objectStore(STORE_COLLECTIONS).get('__working__');
        req.onsuccess = () => resolve(req.result as LocalityCollection | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (record && Array.isArray(record.localities)) {
        return record.localities;
      }
    } catch {
      // Continuar a localStorage
    }
  }

  try {
    const raw = window.localStorage.getItem(WORKING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BioclimLocalityRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function listSavedCollections(): Promise<LocalityCollection[]> {
  if (typeof window === 'undefined') return [];

  if (hasIndexedDB()) {
    try {
      const db = await openDatabase();
      const all = await new Promise<LocalityCollection[]>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readonly');
        const req = tx.objectStore(STORE_COLLECTIONS).getAll();
        req.onsuccess = () => resolve((req.result as LocalityCollection[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return all
        .filter((item) => item.id !== '__working__')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return readFallbackCollections();
    }
  }

  return readFallbackCollections();
}

export async function saveNamedCollection(collection: LocalityCollection): Promise<void> {
  if (typeof window === 'undefined') return;

  if (hasIndexedDB()) {
    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
        tx.objectStore(STORE_COLLECTIONS).put(collection);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Continuar a respaldo
    }
  }

  const existing = readFallbackCollections().filter((c) => c.id !== collection.id);
  writeFallbackCollections([collection, ...existing]);
}

export async function deleteSavedCollection(collectionId: string): Promise<void> {
  if (typeof window === 'undefined') return;

  if (hasIndexedDB()) {
    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
        tx.objectStore(STORE_COLLECTIONS).delete(collectionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Continuar a respaldo
    }
  }

  const existing = readFallbackCollections().filter((c) => c.id !== collectionId);
  writeFallbackCollections(existing);
}
