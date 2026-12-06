'use strict';

// ============================================================================
// Engine Penyimpanan Offline Android (MAN 4 Sukabumi)
// 1. Penyimpanan File Internal Android (via window.AndroidBridge -> inventori-local.json)
// 2. IndexedDB ("InventoriMAN4_DB") + Persistent Storage API
// 3. localStorage mirror (< 4.5 MB)
// ============================================================================

const DB_NAME = 'InventoriMAN4_DB';
const DB_VERSION = 1;
const DB_MAX_BYTES = MAX_FILE;
const LS_MIRROR_LIMIT = 4.5 * 1024 * 1024;
const DB_CHANNEL_NAME = FORMAT + '-db-sync';

const hasAndroidBridge = () => typeof window.AndroidBridge === 'object' && window.AndroidBridge !== null;

const dbRuntime = {
  engine: 'init', // 'android-file' | 'indexeddb' | 'localstorage'
  engineLabel: 'Menyiapkan…',
  androidNative: false,
  persisted: false,
  lastSavedAt: '',
  bytes: 0,
  revision: '',
  channel: null
};

let dbInstancePromise = null;

function initSyncChannel(onExternalUpdate) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    dbRuntime.channel = new BroadcastChannel(DB_CHANNEL_NAME);
    dbRuntime.channel.addEventListener('message', (event) => {
      if (event.data?.type === 'db-updated' && event.data.revision !== dbRuntime.revision) {
        onExternalUpdate();
      }
    });
  } catch {
    dbRuntime.channel = null;
  }
}

function broadcastDbChange(revision) {
  try {
    dbRuntime.channel?.postMessage({ type: 'db-updated', revision, at: now() });
  } catch {}
}

function openLocalDB() {
  if (dbInstancePromise) return dbInstancePromise;
  dbInstancePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak didukung oleh browser ini.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('events')) {
        const store = db.createObjectStore('events', { keyPath: 'seq' });
        store.createIndex('by_id', 'id', { unique: true });
        store.createIndex('by_at', 'at', { unique: false });
        store.createIndex('by_type', 'type', { unique: false });
      }
      if (!db.objectStoreNames.contains('items')) {
        const store = db.createObjectStore('items', { keyPath: 'id' });
        store.createIndex('by_kind', 'kind', { unique: false });
      }
      if (!db.objectStoreNames.contains('people')) db.createObjectStore('people', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('loans')) db.createObjectStore('loans', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('requests')) db.createObjectStore('requests', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbInstancePromise = null;
      reject(request.error || new Error('Gagal membuka database lokal.'));
    };
  });
  return dbInstancePromise;
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Transaksi database lokal gagal.'));
    tx.onabort = () => reject(tx.error || new Error('Transaksi database lokal dibatalkan.'));
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persisted) {
      let granted = await navigator.storage.persisted();
      if (!granted && navigator.storage.persist) granted = await navigator.storage.persist();
      dbRuntime.persisted = Boolean(granted);
    }
  } catch {
    dbRuntime.persisted = false;
  }
}

function pack(records) {
  return JSON.stringify({ format: FORMAT, version: 5, events: records });
}

function unpack(value) {
  requireValue(value?.format === FORMAT && [1, 2, 3, 4, 5].includes(value.version), 'Format cadangan tidak dikenali.');
  const records = value.version === 1 ? legacyEvents(value.assets) : value.events;
  return { records, model: replay(records) };
}

function updateDbStatusIndicator() {
  const dot = $('db-status-dot');
  const label = $('db-status-label');
  if (!dot || !label) return;
  dot.classList.remove('warn', 'error');
  if (storageError) {
    dot.classList.add('error');
    label.textContent = 'Error DB';
    return;
  }
  if (dbRuntime.androidNative) {
    label.textContent = 'Offline';
    return;
  }
  if (dbRuntime.engine === 'indexeddb') {
    label.textContent = 'Offline';
  } else {
    dot.classList.add('warn');
    label.textContent = 'Cadangan';
  }
}

async function readIdbSnapshot() {
  const db = await openLocalDB();
  const tx = db.transaction(['meta', 'events'], 'readonly');
  const [metaRecord, rawEvents] = await Promise.all([
    reqPromise(tx.objectStore('meta').get('main')),
    reqPromise(tx.objectStore('events').getAll())
  ]);
  await txPromise(tx);
  const cleanEvents = rawEvents
    .sort((a, b) => a.seq - b.seq)
    .map(({ seq, ...record }) => record);
  return { meta: metaRecord || null, records: cleanEvents };
}

async function writeIdbSnapshot(records, model, revision, savedAt, bytes) {
  const db = await openLocalDB();
  const tx = db.transaction(['meta', 'events', 'items', 'people', 'loans', 'requests'], 'readwrite');

  const eventStore = tx.objectStore('events');
  eventStore.clear();
  records.forEach((record, index) => {
    eventStore.put({ ...record, seq: index + 1 });
  });

  const itemStore = tx.objectStore('items');
  itemStore.clear();
  for (const item of model.items.values()) itemStore.put(item);

  const peopleStore = tx.objectStore('people');
  peopleStore.clear();
  for (const person of model.people.values()) peopleStore.put(person);

  const loanStore = tx.objectStore('loans');
  loanStore.clear();
  for (const loan of model.loans.values()) loanStore.put(loan);

  const requestStore = tx.objectStore('requests');
  requestStore.clear();
  for (const req of model.requests.values()) requestStore.put(req);

  tx.objectStore('meta').put({
    key: 'main',
    format: FORMAT,
    version: 5,
    revision,
    updatedAt: savedAt,
    eventCount: records.length,
    bytes
  });

  await txPromise(tx);
}

async function storeData(records, model) {
  const data = pack(records);
  const bytes = new Blob([data]).size;
  requireValue(bytes <= DB_MAX_BYTES, 'Ukuran inventori melebihi batas penyimpanan lokal (50 MB).');

  const revision = newId();
  const savedAt = now();

  // Lapis 1: Penyimpanan internal Android (kebal hapus cache WebView)
  if (hasAndroidBridge() && typeof window.AndroidBridge.saveLocalBackup === 'function') {
    const rawResp = window.AndroidBridge.saveLocalBackup(JSON.stringify({
      format: FORMAT,
      version: 5,
      revision,
      updatedAt: savedAt,
      bytes,
      events: records
    }));
    let parsedResp = null;
    try { parsedResp = JSON.parse(rawResp); } catch { parsedResp = null; }
    if (!parsedResp?.ok) {
      throw new Error(parsedResp?.error || 'Gagal menyimpan data ke penyimpanan lokal Android.');
    }
    dbRuntime.androidNative = true;
    dbRuntime.engine = 'android-file';
    dbRuntime.engineLabel = 'Penyimpanan Lokal Android (Offline)';
  }

  // Lapis 2: IndexedDB
  let savedToIdb = false;
  try {
    await writeIdbSnapshot(records, model, revision, savedAt, bytes);
    savedToIdb = true;
    if (!dbRuntime.androidNative) {
      dbRuntime.engine = 'indexeddb';
      dbRuntime.engineLabel = 'IndexedDB Lokal (Offline)';
    }
  } catch {
    if (!dbRuntime.androidNative) {
      dbRuntime.engine = 'localstorage';
      dbRuntime.engineLabel = 'localStorage (Cadangan)';
    }
  }

  // Lapis 3: localStorage mirror
  if (bytes <= LS_MIRROR_LIMIT) {
    try {
      localStorage.setItem(STORAGE_KEY, data);
    } catch {
      if (!dbRuntime.androidNative && !savedToIdb) {
        throw new Error('Data gagal disimpan. Periksa ruang penyimpanan perangkat.');
      }
    }
  } else if (!dbRuntime.androidNative && !savedToIdb) {
    throw new Error('Ukuran data melebihi kapasitas penyimpanan.');
  } else {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }

  state = model;
  events = records;
  stored = revision;
  storageError = '';
  dbRuntime.revision = revision;
  dbRuntime.lastSavedAt = savedAt;
  dbRuntime.bytes = bytes;
  updateDbStatusIndicator();
  broadcastDbChange(revision);
}

async function load() {
  await requestPersistentStorage();
  try {
    // 1. Cek penyimpanan internal Android jika berjalan di dalam APK
    if (hasAndroidBridge() && typeof window.AndroidBridge.loadLocalBackup === 'function') {
      dbRuntime.androidNative = true;
      dbRuntime.engine = 'android-file';
      dbRuntime.engineLabel = 'Penyimpanan Lokal Android (Offline)';
      const rawNative = window.AndroidBridge.loadLocalBackup();
      if (rawNative && rawNative.trim()) {
        const parsed = JSON.parse(rawNative);
        const { records, model } = unpack(parsed);
        state = model;
        events = records;
        stored = parsed.revision || 'android-loaded';
        dbRuntime.revision = stored;
        dbRuntime.lastSavedAt = parsed.updatedAt || '';
        dbRuntime.bytes = parsed.bytes || new Blob([pack(records)]).size;
        storageError = '';
        updateDbStatusIndicator();
        writeIdbSnapshot(records, model, stored, dbRuntime.lastSavedAt || now(), dbRuntime.bytes).catch(() => {});
        return;
      }
    }

    // 2. IndexedDB
    try {
      const snapshot = await readIdbSnapshot();
      if (!dbRuntime.androidNative) {
        dbRuntime.engine = 'indexeddb';
        dbRuntime.engineLabel = 'IndexedDB Lokal (Offline)';
      }
      if (snapshot.meta) {
        const model = replay(snapshot.records);
        if (dbRuntime.androidNative && snapshot.records.length > 0) {
          await storeData(snapshot.records, model);
          return;
        }
        state = model;
        events = snapshot.records;
        stored = snapshot.meta.revision || 'idb-loaded';
        dbRuntime.revision = stored;
        dbRuntime.lastSavedAt = snapshot.meta.updatedAt || '';
        dbRuntime.bytes = snapshot.meta.bytes || new Blob([pack(snapshot.records)]).size;
        storageError = '';
        updateDbStatusIndicator();
        return;
      }
    } catch {
      if (!dbRuntime.androidNative) {
        dbRuntime.engine = 'localstorage';
        dbRuntime.engineLabel = 'localStorage (Cadangan)';
      }
    }

    // 3. localStorage fallback
    let rawCurrent = null;
    try { rawCurrent = localStorage.getItem(STORAGE_KEY); } catch { rawCurrent = null; }
    if (rawCurrent !== null) {
      const payload = unpack(JSON.parse(rawCurrent));
      await storeData(payload.records, payload.model);
      return;
    }

    state = emptyState();
    events = [];
    stored = 'empty';
    dbRuntime.revision = stored;
    dbRuntime.bytes = 0;
    storageError = '';
  } catch {
    storageError = 'Database lokal tidak dapat dibaca. Pulihkan dari Cadangan Excel Lengkap.';
  }
  updateDbStatusIndicator();
}

function withLock(actionFn) {
  return navigator.locks ? navigator.locks.request(STORAGE_KEY, actionFn) : Promise.resolve().then(actionFn);
}

async function getCurrentRevision() {
  if (dbRuntime.androidNative) return stored;
  if (dbRuntime.engine === 'indexeddb') {
    try {
      const db = await openLocalDB();
      const tx = db.transaction(['meta'], 'readonly');
      const meta = await reqPromise(tx.objectStore('meta').get('main'));
      await txPromise(tx);
      return meta ? (meta.revision || 'idb-loaded') : 'empty';
    } catch {
      return stored;
    }
  }
  return stored;
}

function save(type, data) {
  const event = { ...data, id: newId(), at: now(), type };
  return withLock(async () => {
    requireValue(!storageError, storageError);
    const liveRev = await getCurrentRevision();
    if (liveRev !== stored) {
      await load();
      render();
      throw new Error('Data berubah. Buka kembali formulir sebelum menyimpan.');
    }
    const model = apply(replay(events), event);
    await storeData([...events, event], model);
  });
}

function showDatabaseStatus() {
  const kb = (dbRuntime.bytes / 1024).toFixed(1);
  const rows = [
    ['Mesin database', dbRuntime.engineLabel || dbRuntime.engine],
    ['Mode', dbRuntime.androidNative ? 'Aplikasi Android (100% Offline)' : 'Mode Preview Browser (Offline)'],
    ['Total transaksi', number(events.length)],
    ['Data inventori', number(activeItems('asset').length) + ' aset · ' + number(activeItems('goods').length) + ' barang · ' + number(activeItems('place').length) + ' tempat'],
    ['Pegawai terdaftar', number(activePeople().length)],
    ['Ukuran data', kb + ' KB'],
    ['Terakhir disimpan', dbRuntime.lastSavedAt ? displayDate(dbRuntime.lastSavedAt) + ' · ' + localTime.format(new Date(dbRuntime.lastSavedAt)) : '—']
  ];

  const noteText = dbRuntime.androidNative
    ? 'Seluruh data tersimpan offline di memori internal aplikasi Android. Untuk mengirim data ke laptop TU, gunakan menu <strong>Ekspor &amp; Kirim → Cadangan Lengkap (.xlsx)</strong> ke Download atau WhatsApp.'
    : 'Aplikasi sedang berjalan di browser (mode preview). Seluruh data tersimpan offline di penyimpanan lokal browser.';

  openDialog(
    'Status Database Lokal',
    summary(rows) + '<p class="db-meta-note">' + noteText + '</p>' +
    detailActions([
      action('Ekspor & Kirim', 'go-export', {}, 'primary full-span', 'share'),
      action('Impor Data Excel', 'import-excel', {}, 'secondary full-span', 'upload')
    ])
  );
}
