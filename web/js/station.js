import { currentStation, pageUrl, registerWorker, showBanner } from './common.js';

// Shared by every page: put the station in the header and keep links on it.
export function stationHeader(station) {
  const chip = document.querySelector('[data-station-chip]');
  if (chip && station) {
    chip.textContent = `Station ${station.id}`;
    chip.classList.remove('hidden');
  }
  const home = document.querySelector('[data-station-link]');
  if (home && station) home.href = pageUrl('index.html', { station: station.id });
}

// Home page only.
if (document.querySelector('#roles')) {
  registerWorker().catch(() => {});
  const station = currentStation();
  stationHeader(station);
  if (!station) {
    showBanner(document.querySelector('#banner'), 'Scan the QR code on the locker station to start.', 'bad');
  } else {
    document.querySelector('#hero-line').textContent = `${station.name} · ${station.lockers} lockers`;
    document.querySelector('#go-deliver').href = pageUrl('deliver.html', { station: station.id });
    document.querySelector('#go-collect').href = pageUrl('collect.html', { station: station.id });
    document.querySelector('#roles').classList.remove('hidden');
  }
}
