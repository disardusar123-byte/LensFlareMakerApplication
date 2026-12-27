/* Saved presets (IndexedDB) and small settings (localStorage). Falls back to memory if blocked. */
'use strict';
(function () {
  const FF = window.FF;
  const memory = new Map();
  let dbp = null;

  function db() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      try {
        const req = indexedDB.open('flareforge', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('presets', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbp;
  }

  async function tx(mode, fn) {
    const d = await db();
    if (!d) return null;
    return new Promise((resolve, reject) => {
      const t = d.transaction('presets', mode);
      const req = fn(t.objectStore('presets'));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = t.onabort = () => reject(t.error || new Error('Storage failed'));
    });
  }

  const store = {
    persistent: async () => !!(await db()),
    async all() {
      const rows = (await tx('readonly', (s) => s.getAll())) || [...memory.values()];
      return rows.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
    },
    async put(rows) {
      for (const r of rows) memory.set(r.id, r);
      await tx('readwrite', (s) => { for (const r of rows) s.put(r); });
    },
    async remove(id) {
      memory.delete(id);
      await tx('readwrite', (s) => { s.delete(id); });
    },
    get(key, fallback) {
      try { const v = localStorage.getItem('ff.' + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('ff.' + key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
  };

  FF.store = store;
})();
