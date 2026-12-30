// Biblioteca local (IndexedDB)
const open = new Promise((ok, no) => {
  const r = indexedDB.open('atril', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('items', {keyPath: 'id'}); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (stores, mode, fn) => {
  const t = (await open).transaction(stores, mode), r = fn(t);
  return new Promise((ok, no) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
};
export const all = () => tx(['items'], 'readonly', t => t.objectStore('items').getAll());
export const save = item => tx(['items'], 'readwrite', t => t.objectStore('items').put(item));
export const file = id => tx(['files'], 'readonly', t => t.objectStore('files').get(id));
export const add = (item, data) => tx(['items', 'files'], 'readwrite', t => { t.objectStore('files').put(data, item.id); t.objectStore('items').put(item); });
export const remove = id => tx(['items', 'files'], 'readwrite', t => { t.objectStore('files').delete(id); t.objectStore('items').delete(id); });
