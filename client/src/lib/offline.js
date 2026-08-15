/**
 * Offline-first report queue.
 *
 * Reports are submitted through `enqueueReport`. While online the request goes
 * straight to the API; on any network failure the *serializable* payload is
 * persisted in IndexedDB and automatically replayed by `syncQueue` when the
 * connection is restored (window 'online', or service worker restore).
 *
 * IndexedDB is used directly — no extra dependency. Payloads must be plain
 * JSON (files are only uploaded live; offline entries carry structured text).
 */

const DB_NAME = 'suraksha-offline';
const STORE = 'reports';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = openDb().then((db) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      const out = fn(store);
      // `out` may be an IDBRequest (e.g. store.getAll() / store.put() / store.delete()).
      // Resolve with the request's result when it is, otherwise with the raw value.
      if (out && typeof out.then === 'function') {
        out.then(resolve, reject);
      } else if (out && typeof out.addEventListener === 'function' && 'result' in out) {
        out.onsuccess = () => resolve(out.result);
        out.onerror = () => reject(out.error);
      } else {
        t.oncomplete = () => resolve(out);
      }
      t.onerror = () => reject(t.error);
    });
    req.catch(reject);
  });
}

/**
 * Enqueue a report.
 *  - `toQueue`: a JSON-serializable object describing the report + how to replay
 *    it: { endpoint, method='POST', json: {…body} }.
 *  - `submit`: the live network call for the current attempt (e.g. FormData).
 * Returns { ok, queued, result }.
 */
export async function enqueueReport(toQueue, submit) {
  try {
    const result = await submit();
    return { ok: true, queued: false, result };
  } catch (err) {
    const record = {
      id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      endpoint: toQueue.endpoint,
      method: toQueue.method || 'POST',
      json: toQueue.json,
      queued_at: new Date().toISOString(),
    };
    try {
      await tx('readwrite', (store) => store.put(record));
    } catch (_) {
      // IndexedDB full/unavailable — surface the original error.
      return { ok: false, queued: true, result: { error: err.message } };
    }
    return { ok: false, queued: true, result: { queued_id: record.id } };
  }
}

export async function listQueued() {
  try {
    const all = await tx('readonly', (store) => store.getAll());
    return all || [];
  } catch {
    return [];
  }
}

export async function queuedCount() {
  return (await listQueued()).length;
}

function replay(record) {
  return fetch(record.endpoint, {
    method: record.method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record.json),
  }).then((r) => {
    if (!r.ok) throw new Error('sync failed');
    return r.json();
  });
}

/** Replay every queued report. Returns how many synced. Failures stay queued. */
export async function syncQueue() {
  const queued = await listQueued();
  let synced = 0;
  for (const record of queued) {
    try {
      await replay(record);
      await tx('readwrite', (store) => store.delete(record.id));
      synced += 1;
    } catch (_) {
      // keep queued
    }
  }
  return synced;
}

export async function clearQueue() {
  try {
    await tx('readwrite', (store) => store.clear());
  } catch {
    /* noop */
  }
}