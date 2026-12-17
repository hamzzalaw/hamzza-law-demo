'use client';

/**
 * طابور أوفلاين على الجهاز نفسه (IndexedDB): الملاحظة بتتحفظ محليًا الأول،
 * وبعدين تتحاول تترفع. كل ملاحظة ليها مفتاح (clientKey) بيتولد على الجهاز،
 * فلو الإرسال اتعاد بعد انقطاع السيرفر بيرفض التكرار.
 */
export interface QueuedNote {
  clientKey: string;
  caseId: string;
  caseLabel: string;
  body: string;
  createdAt: string;
  status: 'pending' | 'sent' | 'error';
  error?: string;
}

const DB_NAME = 'hamzza-offline';
const STORE = 'notes';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'clientKey' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function newClientKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function enqueueNote(note: QueuedNote): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(note);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listNotes(): Promise<QueuedNote[]> {
  const db = await openDb();
  const rows = await new Promise<QueuedNote[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as QueuedNote[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function updateNote(note: QueuedNote): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(note);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function removeNote(clientKey: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(clientKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** رفع ملاحظة واحدة. بيرجّع true لو وصلت للسيرفر. */
export async function pushNote(note: QueuedNote): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/sync/case-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ caseId: note.caseId, body: note.body, clientKey: note.clientKey, createdAt: note.createdAt }),
    });
    if (res.ok) return { ok: true };
    const body = await res.json().catch(() => null);
    return { ok: false, error: body?.message ?? `خطأ ${res.status}` };
  } catch {
    return { ok: false, error: 'مفيش اتصال' };
  }
}
