// Locker operations shared by the driver and owner pages.
// Each step is one atomic batch: public board, hidden locker, shipment and an
// audit entry. firestore.rules decides whether the step is allowed, so a stale
// page or a hand-made request cannot skip a step or take another locker.
import { withTimeout } from './common.js';
import { collection, db, doc, ensureSession, getDoc, serverTimestamp, writeBatch } from './store.js';

export const LOCKER_STATUSES = ['EMPTY', 'RESERVED', 'OPEN', 'OCCUPIED', 'UNAVAILABLE'];

const boardRef = (stationId) => doc(db, 'stations', stationId);
const lockerRef = (stationId, lockerNo) => doc(db, 'stations', stationId, 'lockers', String(lockerNo));
const shipRef = (key) => doc(db, 'shipments', key);

function addAudit(batch, uid, type, { stationId, lockerNo = null, trackingNo = null, detail = '', ok = true }) {
  const ref = doc(collection(db, 'audit'));
  batch.set(ref, {
    type,
    stationId,
    lockerNo,
    trackingNo,
    uid,
    ok,
    detail: String(detail).slice(0, 200),
    at: serverTimestamp(),
  });
  return ref.id;
}

function moveLocker(batch, stationId, lockerNo, status, fields) {
  const n = String(lockerNo);
  batch.update(boardRef(stationId), {
    [`lockers.${n}`]: status,
    lastLocker: n,
    updatedAt: serverTimestamp(),
  });
  batch.update(lockerRef(stationId, n), { status, ...fields, updatedAt: serverTimestamp() });
}

function commit(batch) {
  return withTimeout(batch.commit(), 12000);
}

// Best effort: a failed step is recorded, but a logging error never hides the real one.
export async function logFailure({ stationId, lockerNo = null, trackingNo = null, detail }) {
  try {
    const uid = await ensureSession();
    const batch = writeBatch(db);
    addAudit(batch, uid, 'FAILED', { stationId, lockerNo, trackingNo, detail, ok: false });
    await batch.commit();
  } catch {
    // Nothing else to do.
  }
}

async function createStation(stationId, count) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const lockers = {};
  for (let n = 1; n <= count; n += 1) lockers[String(n)] = 'EMPTY';
  batch.set(boardRef(stationId), { stationId, lockers, lastLocker: null, updatedAt: serverTimestamp() });
  for (let n = 1; n <= count; n += 1) {
    batch.set(lockerRef(stationId, n), {
      lockerNo: n,
      status: 'EMPTY',
      op: null,
      parcelKey: null,
      holderUid: null,
      updatedAt: serverTimestamp(),
      auditId: null,
    });
  }
  addAudit(batch, uid, 'STATION_CREATED', { stationId, detail: `${count} lockers` });
  await commit(batch);
}

// Returns [{ lockerNo, status }] for the station, creating it on first use.
export async function loadBoard(station) {
  await ensureSession();
  let snap = await withTimeout(getDoc(boardRef(station.id)));
  if (!snap.exists()) {
    try {
      await createStation(station.id, station.lockers);
    } catch {
      // Another phone may have created it first. Read again below.
    }
    snap = await withTimeout(getDoc(boardRef(station.id)));
    if (!snap.exists()) throw new Error('This locker station could not be set up.');
  }
  const map = snap.data().lockers || {};
  const rows = [];
  for (let n = 1; n <= station.lockers; n += 1) {
    const status = LOCKER_STATUSES.includes(map[String(n)]) ? map[String(n)] : 'UNAVAILABLE';
    rows.push({ lockerNo: n, status });
  }
  return rows;
}

export async function getShipment(key) {
  await ensureSession();
  const snap = await withTimeout(getDoc(shipRef(key)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export function sessionUid() {
  return ensureSession();
}

// Driver: hold an EMPTY locker for this tracking number.
export async function reserveLocker(stationId, lockerNo, key) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'DELIVERY_RESERVED', { stationId, lockerNo, trackingNo: key });
  batch.set(shipRef(key), {
    trackingNo: key,
    stationId,
    lockerNo,
    status: 'RESERVED',
    driverUid: uid,
    collectorUid: null,
    reservedAt: serverTimestamp(),
    deliveredAt: null,
    collectedAt: null,
    updatedAt: serverTimestamp(),
    auditId,
  });
  moveLocker(batch, stationId, lockerNo, 'RESERVED', { op: 'DELIVERY', parcelKey: key, holderUid: uid, auditId });
  await commit(batch);
}

// Driver: record that the reserved locker was opened.
export async function openForDelivery(stationId, lockerNo, key) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'DELIVERY_OPENED', { stationId, lockerNo, trackingNo: key });
  batch.update(shipRef(key), { status: 'DEPOSITING', updatedAt: serverTimestamp(), auditId });
  moveLocker(batch, stationId, lockerNo, 'OPEN', { op: 'DELIVERY', parcelKey: key, holderUid: uid, auditId });
  await commit(batch);
}

// Driver: parcel is inside and the door is closed.
export async function confirmDelivered(stationId, lockerNo, key) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'DELIVERED', { stationId, lockerNo, trackingNo: key, detail: 'Door closed' });
  batch.update(shipRef(key), {
    status: 'STORED',
    deliveredAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    auditId,
  });
  moveLocker(batch, stationId, lockerNo, 'OCCUPIED', { op: null, parcelKey: key, holderUid: null, auditId });
  await commit(batch);
}

// Driver: back out before the parcel is stored. The locker becomes EMPTY again.
export async function cancelDelivery(stationId, lockerNo, key, detail) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'DELIVERY_CANCELLED', { stationId, lockerNo, trackingNo: key, detail });
  batch.update(shipRef(key), { status: 'CANCELLED', updatedAt: serverTimestamp(), auditId });
  moveLocker(batch, stationId, lockerNo, 'EMPTY', { op: null, parcelKey: null, holderUid: null, auditId });
  await commit(batch);
}

// Anyone: free a reservation nobody opened in time. The rules refuse it otherwise.
export async function releaseExpired(stationId, lockerNo) {
  const uid = await ensureSession();
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'RESERVATION_EXPIRED', { stationId, lockerNo });
  moveLocker(batch, stationId, lockerNo, 'EMPTY', { op: null, parcelKey: null, holderUid: null, auditId });
  await commit(batch);
}

// Owner: open the locker that holds this shipment.
export async function openForCollection(shipment) {
  const uid = await ensureSession();
  const { stationId, lockerNo, id: key } = shipment;
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'COLLECTION_OPENED', { stationId, lockerNo, trackingNo: key });
  batch.update(shipRef(key), { status: 'COLLECTING', collectorUid: uid, updatedAt: serverTimestamp(), auditId });
  moveLocker(batch, stationId, lockerNo, 'OPEN', { op: 'COLLECTION', parcelKey: key, holderUid: uid, auditId });
  await commit(batch);
}

// Owner: parcel is out and the door is closed.
export async function confirmCollected(shipment) {
  const uid = await ensureSession();
  const { stationId, lockerNo, id: key } = shipment;
  const batch = writeBatch(db);
  const auditId = addAudit(batch, uid, 'COLLECTED', { stationId, lockerNo, trackingNo: key, detail: 'Door closed' });
  batch.update(shipRef(key), {
    status: 'COLLECTED',
    collectedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    auditId,
  });
  moveLocker(batch, stationId, lockerNo, 'EMPTY', { op: null, parcelKey: null, holderUid: null, auditId });
  await commit(batch);
}
