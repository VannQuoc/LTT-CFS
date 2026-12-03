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

function gallery() {
  document.body.className = 'is-gallery';
  lab.innerHTML = `
    <header class="g-head">
      <p class="g-kicker">LTT Confession · Phòng mẫu giao diện</p>
      <h1>Mười cách để học sinh<br>muốn mở app mỗi ngày.</h1>
      <p class="g-lede">Mỗi concept là một sản phẩm khác nhau từ cách điều hướng, cách đọc, cách viết tới chuyển động. Tất cả đều giả định app đã đủ tính năng: bảng tin, story, confession ẩn danh, bình luận, tin nhắn, thời khoá biểu, đánh giá giáo viên, quán ăn quanh trường, hồ sơ và trang quản trị.</p>
      <p class="g-keys"><kbd>←</kbd><kbd>→</kbd> đổi concept · <kbd>1</kbd>–<kbd>0</kbd> đổi màn · <kbd>D</kbd> đổi mobile/desktop · <kbd>R</kbd> phát lại · <kbd>Esc</kbd> quay lại</p>
    </header>
    <ol class="g-grid">
      ${concepts.map((c, i) => `
        <li class="g-card" style="--bg:${c.bg};--fg:${c.fg};--i:${i}">
          <a href="?c=${c.id}&s=feed&d=m" data-open="${c.id}" aria-label="Mở concept ${esc(c.name)}">
            <div class="g-thumb"><iframe src="/concepts/${c.id}/?s=feed" loading="lazy" tabindex="-1" title="${esc(c.name)}"></iframe></div>
            <div class="g-meta">
              <span class="g-no">${c.no}</span>
              <h2>${esc(c.name)}</h2>
              <p>${esc(c.ux)}</p>
              <ul>${c.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
            </div>
          </a>
        </li>`).join('')}
    </ol>`;
}

function viewer() {
  const c = concepts.find((x) => x.id === view.c) ?? concepts[0];
  view.c = c.id;
  document.body.className = 'is-viewer';
  const dev = DEVICES[view.d];
  const src = `/concepts/${c.id}/?s=${view.s}${view.dark ? '&dark=1' : ''}`;
  lab.innerHTML = `
    <header class="v-head">
      <a href="/" class="v-home" data-home>${icon('grid')}<span>Tất cả concept</span></a>
      <div class="v-title"><span>${c.no}</span><strong>${esc(c.name)}</strong><em>${esc(c.ux)}</em></div>
    </header>
    <section class="v-stage" data-device="${view.d}">
      <div class="v-frame" style="--w:${dev.w}px;--h:${dev.h}px">
        <iframe id="frame" src="${src}" title="${esc(c.name)}"></iframe>
      </div>
    </section>
    <nav class="v-bar" aria-label="Điều khiển">
      <button data-step="-1" aria-label="Concept trước">${icon('back')}</button>
      <div class="v-screens" role="tablist">
        ${SCREENS.map(([id, label], i) => `<button role="tab" data-screen="${id}" aria-selected="${id === view.s}"><span>${(i + 1) % 10}</span>${label}</button>`).join('')}
      </div>
      <button data-step="1" aria-label="Concept sau">${icon('next')}</button>
      <span class="v-sep"></span>
      <button data-device-toggle aria-label="Đổi khung">${icon(view.d === 'm' ? 'desktop' : 'phone')}<span>${view.d === 'm' ? 'Desktop' : 'Mobile'}</span></button>
      ${c.dark ? `<button data-dark-toggle aria-pressed="${view.dark}" aria-label="Sáng tối">${icon(view.dark ? 'sun' : 'moon')}</button>` : ''}
      <button data-replay aria-label="Phát lại animation">${icon('replay')}</button>
    </nav>`;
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
  view.c = concepts[(i + d + concepts.length) % concepts.length].id;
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
  else if (/^[0-9]$/.test(k)) screen(SCREENS[(Number(k) + 9) % 10][0]);
  else if (k === 'd' || k === 'D') { view.d = view.d === 'm' ? 'd' : 'm'; render(); }
  else if (k === 'r' || k === 'R') post({ lab: 'replay' });
  else if (k === 'Escape') { view.c = null; writeUrl(); render(); }
}

lab.addEventListener('click', (e) => {
  const t = e.target.closest('button,a');
  if (!t) return;
  if (t.dataset.open) { e.preventDefault(); view = { c: t.dataset.open, s: 'splash', d: 'm', dark: false }; render(); return; }
  if (t.hasAttribute('data-home')) { e.preventDefault(); view.c = null; writeUrl(); render(); return; }
  if (t.dataset.step) step(Number(t.dataset.step));
  if (t.dataset.screen) screen(t.dataset.screen);
  if (t.hasAttribute('data-device-toggle')) { view.d = view.d === 'm' ? 'd' : 'm'; render(); }
  if (t.hasAttribute('data-dark-toggle')) { view.dark = !view.dark; post({ lab: 'dark', on: view.dark }); t.setAttribute('aria-pressed', view.dark); t.innerHTML = icon(view.dark ? 'sun' : 'moon'); writeUrl(); }
  if (t.hasAttribute('data-replay')) post({ lab: 'replay' });
});

addEventListener('message', (e) => {
  const m = e.data ?? {};
  if (m.lab === 'screen' && e.source === document.querySelector('#frame')?.contentWindow) { view.s = m.screen; syncTabs(); writeUrl(); }
  if (m.lab === 'dark') { view.dark = m.on; writeUrl(); }
  if (m.lab === 'key') key(m.key);
});
addEventListener('keydown', (e) => { if (!e.target.closest('input,textarea')) key(e.key); });
addEventListener('resize', fit);
render();
