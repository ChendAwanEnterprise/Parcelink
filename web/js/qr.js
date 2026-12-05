import { currentStation, pageUrl, showBanner } from './common.js';

const station = currentStation();
const banner = document.querySelector('#banner');

if (!station) {
  showBanner(banner, 'Add ?station=PL01 to this page address.', 'bad');
} else {
  const url = pageUrl('index.html', { station: station.id });
  document.querySelector('#poster-station').textContent = `${station.name} · Station ${station.id}`;
  document.querySelector('#poster-url').textContent = url;
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  document.querySelector('#poster-qr').src = code.createDataURL(8, 2);
}

document.querySelector('#print').addEventListener('click', () => window.print());
