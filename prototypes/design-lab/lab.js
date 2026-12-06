// Trình xem: trang chọn 10 concept và khung xem từng concept ở mobile hoặc desktop.
import { concepts } from './shared/concepts.js';
import { SCREENS, icon, esc } from './shared/kit.js';

const lab = document.querySelector('#lab');
const DEVICES = { m: { w: 390, h: 844, label: 'Mobile 390' }, d: { w: 1440, h: 900, label: 'Desktop 1440' } };
let view = readUrl();

function readUrl() {
  const q = new URLSearchParams(location.search);
  return { c: q.get('c'), s: q.get('s') ?? 'splash', d: q.get('d') === 'd' ? 'd' : 'm', dark: q.get('dark') === '1' };
}

function writeUrl() {
  const q = new URLSearchParams();
  if (view.c) { q.set('c', view.c); q.set('s', view.s); q.set('d', view.d); if (view.dark) q.set('dark', '1'); }
  history.replaceState(null, '', q.toString() ? `?${q}` : '/');
}

const screensOf = (c) => c?.screens ?? SCREENS;

function cardHtml(c, i) {
  return `
        <li class="g-card ${c.kind}" style="--bg:${c.bg};--fg:${c.fg};--i:${i}">
          <a href="?c=${c.id}&s=${c.thumb ?? 'feed'}&d=m" data-open="${c.id}" aria-label="Mở concept ${esc(c.name)}">
            <div class="g-thumb"><iframe src="/concepts/${c.id}/?s=${c.thumb ?? 'feed'}" loading="lazy" tabindex="-1" title="${esc(c.name)}"></iframe></div>
            <div class="g-meta">
              <span class="g-no">${c.no}${c.kind === 'main' ? ' · Đề xuất' : ' · Tham khảo'}</span>
              <h2>${esc(c.name)}</h2>
              <p>${esc(c.ux)}</p>
              ${c.note ? `<p class="g-note">${esc(c.note)}</p>` : ''}
              <ul>${c.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
            </div>
          </a>
        </li>`;
}

function gallery() {
  document.body.className = 'is-gallery';
  const main = concepts.filter((c) => c.kind === 'main');
  const ref = concepts.filter((c) => c.kind !== 'main');
  lab.innerHTML = `
    <header class="g-head">
      <p class="g-kicker">LTT Confession · Phòng mẫu giao diện · Vòng 2</p>
      <h1>Một khung chung,<br>mỗi góc một chất riêng.</h1>
      <p class="g-lede">Sau vòng 1, hướng chính là LTT Hub: thanh 5 mục kiểu TikTok, Khám phá chia nhóm thay vì trải hết ra, mục Tôi chi tiết, thả cảm xúc nhấn giữ như Facebook. Lưu bút, Radio và Khoảnh khắc có giao diện riêng nhưng vẫn nằm trong cùng khung. Pulse là phương án thứ hai theo hướng X, Threads, TikTok, Facebook để so sánh.</p>
      <p class="g-keys"><kbd>←</kbd><kbd>→</kbd> đổi concept · <kbd>1</kbd>–<kbd>0</kbd> đổi màn · <kbd>D</kbd> đổi mobile/desktop · <kbd>R</kbd> phát lại · <kbd>Esc</kbd> quay lại</p>
    </header>
    <h2 class="g-sec">Đề xuất</h2>
    <ol class="g-grid main">${main.map(cardHtml).join('')}</ol>
    <h2 class="g-sec">Tham khảo từ vòng 1 <em>chỉ giữ phần anh khen</em></h2>
    <ol class="g-grid">${ref.map((c, i) => cardHtml(c, i + main.length)).join('')}</ol>`;
}

function viewer() {
  const c = concepts.find((x) => x.id === view.c) ?? concepts[0];
  view.c = c.id;
  // Lấy id màn từ chính danh sách của concept; giá trị trên URL chỉ dùng để so khớp, không bao giờ vào HTML.
  const known = screensOf(c).find(([id]) => id === view.s) ?? screensOf(c)[0];
  const screenId = known[0];
  view.s = screenId;
  document.body.className = 'is-viewer';
  // Mọi giá trị đưa vào HTML dưới đây là hằng hoặc boolean, không lấy chuỗi từ URL.
  const isDesk = view.d === 'd';
  const isDark = view.dark === true;
  const dev = isDesk ? DEVICES.d : DEVICES.m;
  const src = `/concepts/${encodeURIComponent(c.id)}/?s=${encodeURIComponent(screenId)}${isDark ? '&dark=1' : ''}`;
  lab.innerHTML = `
    <header class="v-head">
      <a href="/" class="v-home" data-home>${icon('grid')}<span>Tất cả concept</span></a>
      <div class="v-title"><span>${c.no}</span><strong>${esc(c.name)}</strong><em>${esc(c.ux)}</em></div>
    </header>
    <section class="v-stage">
      <div class="v-frame" style="--w:${dev.w}px;--h:${dev.h}px">
      </div>
    </section>
    <nav class="v-bar" aria-label="Điều khiển">
      <button data-step="-1" aria-label="Concept trước">${icon('back')}</button>
      <div class="v-screens" role="tablist">
        ${screensOf(c).map(([id, label], i) => `<button role="tab" data-screen="${id}">${i < 10 ? `<span>${(i + 1) % 10}</span>` : ''}${label}</button>`).join('')}
      </div>
      <button data-step="1" aria-label="Concept sau">${icon('next')}</button>
      <span class="v-sep"></span>
      <button data-device-toggle aria-label="Đổi khung">${icon(isDesk ? 'phone' : 'desktop')}<span>${isDesk ? 'Mobile' : 'Desktop'}</span></button>
      ${c.dark ? `<button data-dark-toggle aria-pressed="${isDark}" aria-label="Sáng tối">${icon(isDark ? 'sun' : 'moon')}</button>` : ''}
      <button data-replay aria-label="Phát lại animation">${icon('replay')}</button>
    </nav>`;
  // Tạo iframe bằng DOM để địa chỉ không đi qua innerHTML.
  const frame = document.createElement('iframe');
  frame.id = 'frame';
  frame.title = c.name;
  frame.src = src;
  lab.querySelector('.v-frame').append(frame);
  lab.querySelector('.v-stage').dataset.device = isDesk ? 'd' : 'm';
  lab.querySelectorAll('[data-screen]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.screen === screenId)));
  fit();
  writeUrl();
}

function fit() {
  const stage = document.querySelector('.v-stage');
  const frame = document.querySelector('.v-frame');
  if (!stage || !frame) return;
  const dev = DEVICES[view.d];
  const pad = view.d === 'm' ? 24 : 16;
  const scale = Math.min(1, (stage.clientWidth - pad * 2) / dev.w, (stage.clientHeight - pad * 2) / dev.h);
  frame.style.setProperty('--s', scale);
}

function render() { (view.c ? viewer : gallery)(); }
const post = (m) => document.querySelector('#frame')?.contentWindow?.postMessage(m, '*');

function step(d) {
  const i = concepts.findIndex((c) => c.id === view.c);
  const next = concepts[(i + d + concepts.length) % concepts.length];
  view.c = next.id;
  if (!screensOf(next).some(([id]) => id === view.s)) view.s = view.s === 'feed' || view.s === 'home' ? (screensOf(next).find(([id]) => id === 'home' || id === 'feed')?.[0] ?? 'splash') : screensOf(next)[0][0];
  render();
}
function screen(id) {
  view.s = id;
  post({ lab: 'go', screen: id });
  syncTabs();
  writeUrl();
}
function syncTabs() {
  document.querySelectorAll('[data-screen]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.screen === view.s)));
  document.querySelector(`[data-screen="${view.s}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}
function key(k) {
  if (!view.c) return;
  if (k === 'ArrowLeft') step(-1);
  else if (k === 'ArrowRight') step(1);
  else if (/^[0-9]$/.test(k)) { const list = screensOf(concepts.find((c) => c.id === view.c)); const it = list[(Number(k) + 9) % 10]; if (it) screen(it[0]); }
  else if (k === 'd' || k === 'D') { view.d = view.d === 'm' ? 'd' : 'm'; render(); }
  else if (k === 'r' || k === 'R') post({ lab: 'replay' });
  else if (k === 'Escape') { view.c = null; writeUrl(); render(); }
}

lab.addEventListener('click', (e) => {
  const t = e.target.closest('button,a');
  if (!t) return;
  if (t.dataset.open) { e.preventDefault(); view = { c: t.dataset.open, s: screensOf(concepts.find((c) => c.id === t.dataset.open))[0][0], d: 'm', dark: false }; render(); return; }
  if (t.hasAttribute('data-home')) { e.preventDefault(); view.c = null; writeUrl(); render(); return; }
  if (t.dataset.step) step(Number(t.dataset.step));
  if (t.dataset.screen) screen(t.dataset.screen);
  if (t.hasAttribute('data-device-toggle')) { view.d = view.d === 'm' ? 'd' : 'm'; render(); }
  if (t.hasAttribute('data-dark-toggle')) { view.dark = !view.dark; post({ lab: 'dark', on: view.dark }); t.setAttribute('aria-pressed', view.dark); t.innerHTML = icon(view.dark ? 'sun' : 'moon'); writeUrl(); }
  if (t.hasAttribute('data-replay')) post({ lab: 'replay' });
});

addEventListener('message', (e) => {
  const m = e.data ?? {};
  if (m.lab === 'screen' && e.source === document.querySelector('#frame')?.contentWindow && typeof m.screen === 'string') { const hit = screensOf(concepts.find((x) => x.id === view.c)).find(([id]) => id === m.screen); if (!hit) return; view.s = hit[0]; syncTabs(); writeUrl(); }
  if (m.lab === 'dark') { view.dark = m.on; writeUrl(); }
  if (m.lab === 'key') key(m.key);
});
addEventListener('keydown', (e) => { if (!e.target.closest('input,textarea')) key(e.key); });
addEventListener('resize', fit);
render();
