// IndexedDB の薄いラッパー。保存場所: chats / messages / prompts / kv
const NAME = 'sousaku';
const VERSION = 2;
let opening;

function open() {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      const has = (name) => d.objectStoreNames.contains(name);
      if (!has('chats')) d.createObjectStore('chats', { keyPath: 'id' });
      if (!has('messages')) d.createObjectStore('messages', { keyPath: 'id' }).createIndex('chatId', 'chatId');
      if (!has('prompts')) d.createObjectStore('prompts', { keyPath: 'id' });
      if (!has('kv')) d.createObjectStore('kv', { keyPath: 'key' });
      if (!has('chars')) d.createObjectStore('chars', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };   // 失敗したら、次は開き直せるように
  }));
}

async function run(stores, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => resolve(out?.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

// 保存するたびに「最後に保存した日時」を付ける（読み込み時に、手元とファイルのどちらが新しいか比べるため）
const STAMPED = new Set(['chats', 'messages', 'prompts', 'chars']);
const stamp = (store, v) => {
  if (STAMPED.has(store) && v && typeof v === 'object') v.savedAt = Date.now();
  return v;
};

export const db = {
  all: (store) => run(store, 'readonly', (t) => t.objectStore(store).getAll()),
  put: (store, value) => run(store, 'readwrite', (t) => t.objectStore(store).put(stamp(store, value))),
  // keepStamp: 読み込んだデータは、ファイルに入っていた保存日時のまま入れる
  putMany: (store, values, { keepStamp = false } = {}) =>
    run(store, 'readwrite', (t) => { for (const v of values) t.objectStore(store).put(keepStamp ? v : stamp(store, v)); }),
  del: (store, id) => run(store, 'readwrite', (t) => t.objectStore(store).delete(id)),
  delMany: (store, ids) =>
    run(store, 'readwrite', (t) => { for (const id of ids) t.objectStore(store).delete(id); }),
  messagesOf: (chatId) =>
    run('messages', 'readonly', (t) => t.objectStore('messages').index('chatId').getAll(chatId)),
  kvGet: async (key) =>
    (await run('kv', 'readonly', (t) => t.objectStore('kv').get(key)))?.value,
  kvSet: (key, value) => run('kv', 'readwrite', (t) => t.objectStore('kv').put({ key, value })),
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
