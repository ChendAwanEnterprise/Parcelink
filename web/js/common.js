export const config = self.ParcelinkConfig;

export function siteRoot() {
  return new URL(config.base || './', location.href);
}

export function pageUrl(file, params) {
  const url = new URL(file, siteRoot());
  if (params) {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  }
  return url.href;
}

// The station named by the QR code. With no station in the link and only one
// station configured, use that one. Null if the link names an unknown station.
export function currentStation() {
  const ids = Object.keys(config.stations);
  const given = (new URLSearchParams(location.search).get('station') || '').trim().toUpperCase();
  const id = given || (ids.length === 1 ? ids[0] : '');
  const station = config.stations[id];
  return station ? { id, ...station } : null;
}

export function pad(n) {
  return String(n).padStart(2, '0');
}

// Tracking numbers are stored upper case without spaces or dashes.
export function normaliseTracking(value) {
  return String(value || '').toUpperCase().replace(/[\s-]+/g, '');
}

export function validTracking(key) {
  return /^[A-Z0-9]{6,30}$/.test(key);
}

export function withTimeout(promise, ms = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Could not reach Parcelink. Check the connection and try again.'));
    }, ms);
    promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    }, (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export function explain(err) {
  const code = (err && err.code) || '';
  const message = (err && err.message) || '';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'Parcelink cannot start a session. In the Firebase console, turn on Anonymous sign-in.';
  }
  if (code === 'unavailable' || /client is offline/i.test(message)) {
    return 'Could not reach Parcelink. Check the connection and try again.';
  }
  if (code === 'permission-denied') {
    return 'That step is no longer possible. The locker may have changed. Reload and try again.';
  }
  return message || 'Something went wrong.';
}

export function showBanner(node, message, kind) {
  node.textContent = message || '';
  node.classList.toggle('hidden', !message);
  node.classList.remove('bad', 'good');
  if (kind) node.classList.add(kind);
}

export async function registerWorker() {
  if (!('serviceWorker' in navigator)) return null;
  const root = siteRoot();
  return navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname });
}

export function formatTime(stamp) {
  if (!stamp || typeof stamp.toDate !== 'function') return '';
  return stamp.toDate().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
