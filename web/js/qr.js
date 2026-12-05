import { currentStation, pageUrl } from './common.js';

const station = currentStation();
const sheet = document.querySelector('#sheet');
const stage = document.querySelector('#stage');

if (!station) {
  const banner = document.querySelector('#banner');
  banner.textContent = 'This station is not known. Use qr.html?station=PL01.';
  banner.hidden = false;
  stage.hidden = true;
} else {
  const url = pageUrl('index.html', { station: station.id });
  document.title = `Station ${station.id} poster · Parcelink`;
  document.querySelector('#station-id').textContent = station.id;
  document.querySelector('#station-line').textContent = `${station.name} · ${station.lockers} lockers`;
  document.querySelector('#url').textContent = url.replace(/^https?:\/\//, '');
  // High error correction leaves room for the logo in the middle.
  const code = qrcode(0, 'H');
  code.addData(url);
  code.make();
  document.querySelector('#qr').innerHTML = code.createSvgTag({ cellSize: 10, margin: 0, scalable: true, alt: `QR code for ${url}` });
}

// ?bare shows only the sheet at full size, for saving it as an image.
const bare = new URLSearchParams(location.search).has('bare');
document.body.classList.toggle('bare', bare);

// Show the whole A4 sheet on any screen. Printing uses the real size.
function fit() {
  sheet.style.transform = '';
  if (bare) return;
  stage.style.height = '';
  const room = stage.clientWidth;
  const scale = Math.min(1, room / sheet.offsetWidth);
  sheet.style.transform = `scale(${scale})`;
  stage.style.height = `${sheet.offsetHeight * scale}px`;
}

addEventListener('resize', fit);
document.fonts?.ready.then(fit);
fit();

document.querySelector('#print').addEventListener('click', () => window.print());
