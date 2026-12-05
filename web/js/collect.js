import {
  currentStation, explain, formatTime, normaliseTracking, pad, pageUrl, registerWorker, showBanner, validTracking,
} from './common.js';
import { confirmCollected, getShipment, logFailure, openForCollection, sessionUid } from './lockers.js';
import { stationHeader } from './station.js';

const views = ['track', 'found', 'opened', 'done'];
const stepFor = { track: 'track', found: 'found', opened: 'open', done: 'done' };
// Same answer for unknown, cancelled, still-being-delivered and other-station
// parcels, so the page never says anything about someone else's parcel.
const NOT_HERE = 'No parcel with that tracking number is waiting at this station.';

const banner = document.querySelector('#banner');
const trackForm = document.querySelector('#track');
const trackingInput = document.querySelector('#tracking');
const closedBox = document.querySelector('#closed');
const collectedBtn = document.querySelector('#collected');

const station = currentStation();
let shipment = null;

registerWorker().catch(() => {});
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
  for (const node of document.querySelectorAll('[data-tracking]')) node.textContent = shipment?.id || '';
  for (const node of document.querySelectorAll('[data-locker]')) node.textContent = shipment ? `Locker ${pad(shipment.lockerNo)}` : '';
  window.scrollTo({ top: 0 });
}

async function fail(err, detail) {
  showBanner(banner, explain(err), 'bad');
  await logFailure({
    stationId: station.id,
    lockerNo: shipment?.lockerNo ?? null,
    trackingNo: shipment?.id ?? null,
    detail: `${detail}: ${err?.code || err?.message || err}`,
  });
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
    const found = await getShipment(key);
    const here = found && found.stationId === station.id;
    if (here && found.status === 'STORED') {
      shipment = found;
      document.querySelector('#found-time').textContent = formatTime(found.deliveredAt);
      show('found');
    } else if (here && found.status === 'COLLECTING') {
      // Opened earlier, from this phone or another; finish the collection.
      shipment = found;
      closedBox.checked = false;
      collectedBtn.disabled = true;
      show('opened');
    } else if (here && found.status === 'COLLECTED') {
      showBanner(banner, `This parcel was already collected on ${formatTime(found.collectedAt)}.`, 'bad');
    } else {
      await logFailure({ stationId: station.id, trackingNo: key, detail: 'Collection lookup found nothing' });
      showBanner(banner, NOT_HERE, 'bad');
    }
  } catch (err) {
    showBanner(banner, explain(err), 'bad');
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#back').addEventListener('click', () => {
  shipment = null;
  trackForm.reset();
  showBanner(banner, '');
  show('track');
  trackingInput.focus();
});

document.querySelector('#open').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showBanner(banner, '');
  try {
    await openForCollection(shipment);
    closedBox.checked = false;
    collectedBtn.disabled = true;
    show('opened');
  } catch (err) {
    await fail(err, 'Open for collection failed');
  } finally {
    button.disabled = false;
  }
});

closedBox.addEventListener('change', () => {
  collectedBtn.disabled = !closedBox.checked;
});

collectedBtn.addEventListener('click', async () => {
  if (!closedBox.checked) return;
  collectedBtn.disabled = true;
  showBanner(banner, '');
  try {
    await confirmCollected(shipment);
    document.querySelector('#done-time').textContent = new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    show('done');
    const fresh = await getShipment(shipment.id).catch(() => null);
    if (fresh?.collectedAt) document.querySelector('#done-time').textContent = formatTime(fresh.collectedAt);
  } catch (err) {
    await fail(err, 'Confirm collection failed');
    collectedBtn.disabled = false;
  }
});

async function init() {
  if (!station) {
    showBanner(banner, 'Scan the QR code on the locker station to start.', 'bad');
    return;
  }
  document.querySelector('#finish').href = pageUrl('index.html', { station: station.id });
  show('track');
  try {
    await sessionUid();
  } catch (err) {
    showBanner(banner, explain(err), 'bad');
  }
}

init();
