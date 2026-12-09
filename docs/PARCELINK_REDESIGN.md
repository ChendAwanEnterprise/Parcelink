# Parcelink redesign: driver and owner only

Parcelink is a demo companion for a box prototype. It has one locker station, `PL01`, with four fixed lockers. There is no lock or door sensor. The person at the box opens and closes the door by hand. The app records each step only after that person confirms it, and the Firestore rules refuse any step that is out of order.

## What was removed

| Before | After |
| --- | --- |
| Admin sign-in, locker owners, add/delete locker (`admin.html`) | Removed. Four lockers are created automatically on first use. `UNAVAILABLE` is set in the Firebase console. |
| Staff registration and EMP IDs (`register.html`, `employees`) | Removed. The tracking number is the only key. |
| Owner dashboard and push alerts (`owner.html`, `devices`, `functions/`, `firebase-messaging-sw.js`) | Removed. The owner scans the station QR and enters the tracking number. |
| One QR per locker (`drop.html?locker=N`) | One QR per station (`index.html?station=PL01`). Print it from `qr.html?station=PL01`. |
| Parcel photo on Cloudinary | Removed. |

## Roles

There are only two roles, and neither has an account. The page signs each phone in anonymously, which gives the phone a session ID. The rules use that ID to tie each delivery step to the phone that started it.

- **Driver:** scan the QR, enter the tracking number, pick an `EMPTY` locker (it becomes `RESERVED`), tap Open Locker (`OPEN`), place the parcel and close the door, then tick "door is closed" and tap Item Delivered (`OCCUPIED`).
- **Owner:** scan the QR, enter the tracking number, see the locker number, tap Open Locker (`OPEN`), take the parcel and close the door, then tick "door is closed" and tap Confirm Collection (`EMPTY`).

## Data

| Path | Who can read | Contents |
| --- | --- | --- |
| `stations/PL01` | anyone | `lockers` map `"1".."4"` → status. This is the public board the driver picks from. |
| `stations/PL01/lockers/{n}` | nobody | `status`, `op` (`DELIVERY`/`COLLECTION`), `parcelKey`, `holderUid`, `updatedAt`, `auditId`. Hidden so the board never shows tracking numbers. |
| `shipments/{trackingNo}` | get by exact ID only, never listed | `stationId`, `lockerNo`, `status`, `driverUid`, `collectorUid`, `reservedAt`, `deliveredAt`, `collectedAt`. The document ID is the normalised tracking number, so it is unique. |
| `audit/{id}` | nobody (console only) | Every step and every failed attempt: `type`, `stationId`, `lockerNo`, `trackingNo`, `uid`, `ok`, `detail`, `at`. |

Locker status: `EMPTY → RESERVED → OPEN (delivery) → OCCUPIED → OPEN (collection) → EMPTY`. A driver can cancel from `RESERVED` or their own `OPEN`. A reservation nobody opened is released after 10 minutes. `UNAVAILABLE` is never selectable.

Shipment status: `RESERVED → DEPOSITING → STORED → COLLECTING → COLLECTED`, or `CANCELLED`.

Every step is one batched write: the board, the hidden locker, the shipment and an audit entry. The rules check each document against the others and against the state before the write. A step that no longer applies, such as two drivers picking the same locker, fails as a whole and changes nothing.

## Migration

The old `employees`, `lockers`, `parcels` and `devices` collections are left in Firestore unchanged as history. The new rules close them to the app, so they are only visible in the Firebase console. Nothing is copied: old parcels had no required tracking number, and the old lockers belonged to named staff. Empty the physical boxes before the first demo, because the new board starts with all four lockers `EMPTY`.

## Setup

1. Firebase console → Authentication → Sign-in method → enable **Anonymous**.
2. Deploy `firestore.rules` (Firestore → Rules, paste and publish, or `firebase deploy --only firestore:rules`).
3. Delete the old push function: `firebase functions:delete onParcelCreated`, or in the console under Functions.
4. Push `main`. GitHub Pages publishes `web/`.
5. Open `qr.html?station=PL01`, print the poster and stick it on the box.
6. To take a locker out of use, set `stations/PL01` → `lockers.N` and `stations/PL01/lockers/N` → `status` to `UNAVAILABLE` in the console. Set both back to `EMPTY` to return it.
