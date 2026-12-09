// Public client settings. The station list must match stationOk() in firestore.rules.
self.ParcelinkConfig = {
  base: './',
  stations: {
    PL01: { name: 'Parcelink Station', lockers: 4 },
  },
  reserveMinutes: 10,
  firebaseConfig: {
    apiKey: 'AIzaSyBc2sKyFbCTo_0PWtrPfbS1jVqJGndupHQ',
    authDomain: 'smartparcel-304b1.firebaseapp.com',
    projectId: 'smartparcel-304b1',
    storageBucket: 'smartparcel-304b1.firebasestorage.app',
    messagingSenderId: '378763263160',
    appId: '1:378763263160:web:ae7fee4b95322c5437484d',
    measurementId: 'G-JLRD8FC1K9',
  },
};
