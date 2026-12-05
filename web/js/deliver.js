import {
  config, currentStation, explain, formatTime, normaliseTracking, pad, pageUrl, showBanner, validTracking,
} from './common.js';
import {
  cancelDelivery, confirmDelivered, getShipment, loadBoard, logFailure, openForDelivery, releaseExpired,
  reserveLocker, sessionUid,
} from './lockers.js';
import { stationHeader } from './station.js';

const SAVED = 'parcelink.delivery';
const views = ['track', 'pick', 'reserved', 'opened', 'done'];
const stepFor = { track: 'track', pick: 'pick', reserved: 'pick', opened: 'open', done: 'done' };

const banner = document.querySelector('#banner');
const trackForm = document.querySelector('#track');
const trackingInput = document.querySelector('#tracking');
const grid = document.querySelector('#grid');
const closedBox = document.querySelector('#closed');
const deliveredBtn = document.querySelector('#delivered');

const station = currentStation();
const state = { key: '', lockerNo: 0 };
let pollTimer = null;
let swept = false;

stationHeader(station);

function show(view) {
  for (const name of views) document.querySelector(`#${name}`).classList.toggle('hidden', name !== view);
  const current = stepFor[view];
  let reached = true;
  for (const item of document.querySelectorAll('#steps li')) {
    const isCurrent = item.dataset.step === current;
    item.classList.toggle('current', isCurrent);
    item.classList.toggle('past', reached && !isCurrent);
    if (isCurrent) reached = false;
  }
  for (const node of document.querySelectorAll('[data-tracking]')) node.textContent = state.key;
  for (const node of document.querySelectorAll('[data-locker]')) node.textContent = state.lockerNo ? `Locker ${pad(state.lockerNo)}` : '';
  clearInterval(pollTimer);
  if (view === 'pick') pollTimer = setInterval(() => drawBoard().catch(() => {}), 5000);
  window.scrollTo({ top: 0 });
}

function save() {
  localStorage.setItem(SAVED, JSON.stringify({ stationId: station.id, key: state.key, lockerNo: state.lockerNo }));
}

function forget() {
  localStorage.removeItem(SAVED);
}

function reservationLive(shipment) {
  const at = shipment.updatedAt?.toMillis?.() || 0;
  return Date.now() - at < config.reserveMinutes * 60000;
}

async function fail(err, detail, lockerNo = state.lockerNo || null) {
  showBanner(banner, explain(err), 'bad');
  await logFailure({ stationId: station.id, lockerNo, trackingNo: state.key || null, detail: `${detail}: ${err?.code || err?.message || err}` });
}

// Free reservations older than the limit. The rules refuse any that are still live.
async function sweep(rows) {
  if (swept) return false;
  swept = true;
  const stale = rows.filter((row) => row.status === 'RESERVED');
  const results = await Promise.allSettled(stale.map((row) => releaseExpired(station.id, row.lockerNo)));
  return results.some((result) => result.status === 'fulfilled');
}

async function drawBoard() {
  let rows = await loadBoard(station);
  if (await sweep(rows)) rows = await loadBoard(station);
  const buttons = rows.map((row) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `locker-tile status-${row.status.toLowerCase()}`;
    button.disabled = row.status !== 'EMPTY';
    button.setAttribute('role', 'listitem');
    const number = document.createElement('strong');
    number.textContent = pad(row.lockerNo);
    const label = document.createElement('span');
    label.textContent = row.status === 'EMPTY' ? 'Empty' : row.status.charAt(0) + row.status.slice(1).toLowerCase();
    button.append(number, label);
    button.setAttribute('aria-label', `Locker ${pad(row.lockerNo)}, ${label.textContent}`);
    button.addEventListener('click', () => choose(row.lockerNo, button));
    return button;
  });
  grid.replaceChildren(...buttons);
  if (!rows.some((row) => row.status === 'EMPTY')) {
    showBanner(banner, 'No locker is empty right now. Wait for a collection or try later.', 'bad');
  }
}

async function choose(lockerNo, button) {
  for (const tile of grid.querySelectorAll('button')) tile.disabled = true;
  showBanner(banner, '');
  try {
    await reserveLocker(station.id, lockerNo, state.key);
    state.lockerNo = lockerNo;
    save();
    show('reserved');
  } catch (err) {
    await fail(err, 'Reserve failed', lockerNo);
    if (err?.code === 'permission-denied') {
      showBanner(banner, `Locker ${pad(lockerNo)} was just taken, or this parcel is already in progress. Pick again.`, 'bad');
    }
    button.blur();
    await drawBoard().catch(() => {});
  }
}

async function goPick() {
  state.lockerNo = 0;
  show('pick');
  grid.replaceChildren();
  try {
    await drawBoard();
  } catch (err) {
    showBanner(banner, explain(err), 'bad');
  }
}

// Decide where a tracking number stands before letting the driver pick a locker.
async function startWith(key) {
  const uid = await sessionUid();
  const shipment = await getShipment(key);
  state.key = key;
  if (!shipment || shipment.status === 'CANCELLED') return goPick();
  const mine = shipment.driverUid === uid && shipment.stationId === station.id;
  if (mine && shipment.status === 'DEPOSITING') {
    state.lockerNo = shipment.lockerNo;
    save();
    return show('opened');
  }
  if (shipment.status === 'RESERVED') {
    if (mine && reservationLive(shipment)) {
      state.lockerNo = shipment.lockerNo;
      save();
      return show('reserved');
    }
    if (!reservationLive(shipment)) return goPick();
  }
  state.key = '';
  const message = shipment.status === 'RESERVED' || shipment.status === 'DEPOSITING'
    ? 'This parcel is already being delivered from another phone.'
    : 'This tracking number is already registered. Each parcel can be delivered once.';
  await logFailure({ stationId: station.id, trackingNo: key, detail: `Duplicate tracking (${shipment.status})` });
  showBanner(banner, message, 'bad');
  show('track');
  return null;
}

trackForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showBanner(banner, '');
  const key = normaliseTracking(trackingInput.value);
  if (!validTracking(key)) {
    showBanner(banner, 'Enter a tracking number of 6 to 30 letters and numbers.', 'bad');
    return;
  }
  const submit = trackForm.querySelector('button');
  submit.disabled = true;
  try {
    await startWith(key);
  } catch (err) {
    showBanner(banner, explain(err), 'bad');
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#change').addEventListener('click', () => {
  state.key = '';
  showBanner(banner, '');
  show('track');
  trackingInput.focus();
});

document.querySelector('#open').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showBanner(banner, '');
  try {
    await openForDelivery(station.id, state.lockerNo, state.key);
    closedBox.checked = false;
    deliveredBtn.disabled = true;
    show('opened');
  } catch (err) {
    await fail(err, 'Open for delivery failed');
    if (err?.code === 'permission-denied') {
      forget();
      showBanner(banner, 'This reservation has ended. Choose a locker again.', 'bad');
      await goPick();
    }
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#release').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await cancelDelivery(station.id, state.lockerNo, state.key, 'Driver chose another locker');
  } catch (err) {
    await fail(err, 'Release failed');
  } finally {
    button.disabled = false;
  }
  forget();
  await goPick();
});

closedBox.addEventListener('change', () => {
  deliveredBtn.disabled = !closedBox.checked;
});

deliveredBtn.addEventListener('click', async () => {
  if (!closedBox.checked) return;
  deliveredBtn.disabled = true;
  showBanner(banner, '');
  try {
    await confirmDelivered(station.id, state.lockerNo, state.key);
    forget();
    document.querySelector('#done-time').textContent = new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    show('done');
    const shipment = await getShipment(state.key).catch(() => null);
    if (shipment?.deliveredAt) document.querySelector('#done-time').textContent = formatTime(shipment.deliveredAt);
  } catch (err) {
    await fail(err, 'Confirm delivery failed');
    deliveredBtn.disabled = false;
  }
});

document.querySelector('#abort').addEventListener('click', async (event) => {
  if (!window.confirm('Cancel this delivery? Take the parcel out and close the door first.')) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await cancelDelivery(station.id, state.lockerNo, state.key, 'Driver cancelled with the door open');
    forget();
    state.key = '';
    state.lockerNo = 0;
    trackForm.reset();
    showBanner(banner, 'Delivery cancelled. The locker is empty again.', 'good');
    show('track');
  } catch (err) {
    await fail(err, 'Cancel delivery failed');
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#again').addEventListener('click', () => {
  state.key = '';
  state.lockerNo = 0;
  trackForm.reset();
  showBanner(banner, '');
  show('track');
  trackingInput.focus();
});

async function init() {
  document.querySelector('[data-minutes]').textContent = String(config.reserveMinutes);
  if (!station) {
    showBanner(banner, 'Scan the QR code on the locker station to start.', 'bad');
    return;
  }
  document.querySelector('#home').href = pageUrl('index.html', { station: station.id });
  show('track');
  try {
    const uid = await sessionUid();
    const saved = JSON.parse(localStorage.getItem(SAVED) || 'null');
    if (saved && saved.stationId === station.id && validTracking(saved.key)) {
      // Pick up a delivery this phone left part way, after a reload or a lost signal.
      const shipment = await getShipment(saved.key);
      const unfinished = shipment && shipment.driverUid === uid && ['RESERVED', 'DEPOSITING'].includes(shipment.status);
      if (unfinished) {
        trackingInput.value = saved.key;
        await startWith(saved.key);
      } else {
        forget();
      }
    }
  } catch (err) {
    showBanner(banner, explain(err), 'bad');
  }
}

init();
