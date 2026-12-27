/* Android app only. A WebView cannot save downloads by itself, so finished files are handed to the app
   in pieces and written to the phone's storage. Also covers full screen and the Back button. */
'use strict';
(function () {
  const app = window.AndroidBridge;
  if (!app) return;
  const FF = window.FF;
  const CHUNK = 768 * 1024;
  const MIME = { mp4: 'video/mp4', webm: 'video/webm', png: 'image/png', zip: 'application/zip', json: 'application/json' };

  const base64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  async function save(blob, name) {
    const id = app.beginSave(name, MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream');
    if (id < 0) throw new Error('The phone would not create the file');
    try {
      for (let at = 0; at < blob.size; at += CHUNK) {
        if (!app.writeSave(id, await base64(blob.slice(at, at + CHUNK)))) throw new Error('Writing failed. Is the phone storage full?');
      }
      const where = app.endSave(id);
      if (!where) throw new Error('The file could not be finished');
      app.toast('Saved to ' + where);
    } catch (e) {
      app.cancelSave(id);
      throw e;
    }
  }

  let queue = Promise.resolve();
  FF.exporter.download = (blob, name) => {
    const job = queue.then(() => save(blob, name));
    queue = job.catch((e) => app.toast('Could not save ' + name + ': ' + e.message));
    return job;
  };

  // The app's own full screen layout works everywhere, so use it instead of the browser's.
  Element.prototype.requestFullscreen = undefined;

  /* Back button: close what is open. Returns false when there is nothing left to close. */
  window.ffBack = () => {
    const modal = document.getElementById('modal');
    if (!modal.hidden) {
      const close = [...modal.querySelectorAll('button')].find((b) => /^(close|cancel)$/i.test(b.textContent.trim()));
      if (close) close.click();
      else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    }
    if (document.getElementById('stage').classList.contains('faux')) {
      document.getElementById('exitFull').click();
      return true;
    }
    return false;
  };
})();
