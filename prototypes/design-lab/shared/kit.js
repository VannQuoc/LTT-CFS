// Bộ khung dùng chung cho mọi concept: icon, điều hướng giữa các màn, trao đổi với trình xem.
import * as D from './data.js';

export { D };

export const SCREENS = [
  ['splash', 'Splash'], ['landing', 'Trang chủ'], ['auth', 'Đăng nhập'], ['feed', 'Bảng tin'],
  ['compose', 'Soạn bài'], ['post', 'Chi tiết bài'], ['chat', 'Tin nhắn'], ['campus', 'Tiện ích trường'],
  ['profile', 'Hồ sơ'], ['admin', 'Quản trị'],
];

const P = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  heart: '<path d="M12 20s-7.5-4.6-9-9.2C1.8 7 4.4 4 7.6 4c2 0 3.4 1.1 4.4 2.6C13 5.1 14.4 4 16.4 4c3.2 0 5.8 3 4.6 6.8C19.5 15.4 12 20 12 20Z"/>',
  comment: '<path d="M4 5h16v11H9l-5 4Z"/>',
  share: '<path d="M4 12v7h16v-7"/><path d="M12 3v12M7 8l5-5 5 5"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
  mask: '<path d="M3 7c3 .6 6 1 9 1s6-.4 9-1c0 6-2.5 10-6 10-1.5 0-2.3-1-3-2-.7 1-1.5 2-3 2-3.5 0-6-4-6-10Z"/><path d="M7.5 11.5c.8-.6 1.7-.6 2.5 0M14 11.5c.8-.6 1.7-.6 2.5 0"/>',
  send: '<path d="M4 12 20 4l-5 16-3-7Z"/><path d="m12 13 8-9"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m3 18 6-5 4 3 3-2 5 4"/>',
  poll: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>',
  map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2Z"/><path d="M9 4v14M15 6v14"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4ZM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6Z"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
  fire: '<path d="M12 21c4 0 7-2.8 7-6.8 0-4.4-3.6-6.6-4.6-10.2-1.9 1.2-3.1 3.4-3 5.7-1-.8-1.7-2-1.9-3.3C7.3 8.2 5 10.8 5 14.2 5 18.2 8 21 12 21Z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8M9 17h6v3H9Z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  sparkle: '<path d="M12 3c.5 4.5 2.5 6.5 7 7-4.5.5-6.5 2.5-7 7-.5-4.5-2.5-6.5-7-7 4.5-.5 6.5-2.5 7-7Z"/>',
  laugh: '<circle cx="12" cy="12" r="9"/><path d="M7.5 13.5h9a4.5 4.5 0 0 1-9 0ZM8 9.5h2M14 9.5h2"/>',
  hug: '<circle cx="12" cy="12" r="9"/><path d="M8.5 15c1 1 2.2 1.5 3.5 1.5s2.5-.5 3.5-1.5M8.5 10l1 1M15.5 10l-1 1"/>',
  wow: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="15" r="2"/><path d="M8.5 9.5h1M14.5 9.5h1"/>',
  sad: '<circle cx="12" cy="12" r="9"/><path d="M8.5 16c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5M8.5 10h1M14.5 10h1"/>',
  verified: '<path d="m12 2 2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1 3 1 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1-3-1-3 2.8-1.6.9-3.1 3.2.3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="m7 15 4-4 3 3 5-6"/>',
  food: '<path d="M6 3v8a2 2 0 0 0 2 2v8M10 3v8a2 2 0 0 1-2 2M8 3v6M17 21V3c-2 0-3.5 2-3.5 6s1.5 5 3.5 5"/>',
  teacher: '<path d="M2 9 12 4l10 5-10 5Z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  pinned: '<path d="M9 4h6l-1 6 4 4H6l4-4ZM12 14v7"/>',
  filter: '<path d="M4 5h16l-6 8v6l-4-2v-4Z"/>',
  play: '<path d="M7 4v16l13-8Z"/>',
  volume: '<path d="M4 9h4l5-4v14l-5-4H4ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  desktop: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8Z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13 7 4 4"/>',
  radio: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8 17 3"/><circle cx="15" cy="14" r="3"/><path d="M6 12h4M6 16h4"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9s10 4 10 9"/>',
  reply: '<path d="M10 8 4 13l6 5"/><path d="M4 13h10a6 6 0 0 1 6 6"/>',
  repost: '<path d="M4 9V7a2 2 0 0 1 2-2h12l-3-3M20 15v2a2 2 0 0 1-2 2H6l3 3"/>',
  seal: '<circle cx="12" cy="12" r="8"/><path d="M12 7v10M7 12h10"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M3 13h18M12 9v12M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6-.9 6-1.5S14 5 12 9"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
  file: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/>',
  users2: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6Z"/>',
  device: '<rect x="3" y="4" width="13" height="10" rx="1.5"/><path d="M7 18h5"/><rect x="17" y="9" width="4" height="11" rx="1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17.5v.01"/>',
  qr: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
  hash: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  sticker: '<path d="M20 12V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6Z"/><path d="M20 12a8 8 0 0 0-8 8"/><path d="M12 20c0-4.4 3.6-8 8-8"/>',
  gif: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10H8.5a1.5 1.5 0 0 0-1.5 1.5v1A1.5 1.5 0 0 0 8.5 14H10v-2M13 10v4M16 14v-4h2.5M16 12h2"/>',
  medal: '<path d="m8 3 2.5 6M16 3l-2.5 6"/><circle cx="12" cy="15" r="6"/><path d="m12 12.5.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3Z"/>',
  replay: '<path d="M4 4v6h6"/><path d="M4.5 15a8 8 0 1 0 1.9-8.3L4 10"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(v));

// Avatar: concept tự tạo kiểu cho .av; --h là sắc độ riêng của từng người.
export function av(id, cls = '') {
  const u = D.user(id);
  return `<span class="av ${cls}" style="--h:${u.hue}" aria-hidden="true">${esc(u.initials)}</span>`;
}

export function spark(values, w = 120, h = 36) {
  const max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 4 - ((v - min) / (max - min || 1)) * (h - 8)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function toast(message) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Khởi động một concept.
 * screens: { [id]: (ctx) => html }, mount?: (screen, ctx) => void
 */
export function boot({ screens, mount, root = '#app', start = 'splash' }) {
  const host = document.querySelector(root);
  const qs = new URLSearchParams(location.search);
  const state = { screen: qs.get('s') ?? start, params: {}, dark: qs.get('dark') === '1' };
  const ctx = { D, icon, esc, av, n, spark, toast, state, go, render };

  function render(animate = true) {
    // Tên màn đến từ URL: chỉ gọi hàm màn có thật của concept, không tra theo khoá tuỳ ý.
    // Duyệt danh sách màn có thật rồi so khớp; tên trên URL không dùng để tra thuộc tính.
    let fn = null;
    let fallback = null;
    for (const [id, f] of Object.entries(screens)) {
      if (typeof f !== 'function') continue;
      fallback ??= f;
      if (id === state.screen) fn = f;
      else if (id === 'feed' && !fn) fallback = f;
    }
    fn ??= fallback;
    document.documentElement.dataset.screen = state.screen;
    document.documentElement.classList.toggle('dark', state.dark);
    host.innerHTML = fn(ctx);
    if (animate) {
      host.classList.remove('enter');
      void host.offsetWidth;
      host.classList.add('enter');
    }
    host.scrollTop = 0;
    window.scrollTo(0, 0);
    mount?.(state.screen, ctx);
    parent?.postMessage({ lab: 'screen', screen: state.screen }, '*');
  }

  function go(screen, params = {}) {
    state.screen = screen;
    state.params = params;
    if (document.startViewTransition && !reduced()) document.startViewTransition(() => render(false));
    else render();
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-like],[data-toggle],[data-toast],[data-dark]');
    if (!t) return;
    if (t.dataset.go) { e.preventDefault(); if (t.dataset.toast) setTimeout(() => toast(t.dataset.toast), 60); go(t.dataset.go, { id: t.dataset.id }); return; }
    if (t.hasAttribute('data-like')) {
      t.classList.toggle('on');
      const c = t.querySelector('b');
      if (c && /^\d+$/.test(c.textContent)) c.textContent = Number(c.textContent) + (t.classList.contains('on') ? 1 : -1);
      t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
    }
    if (t.dataset.toggle) {
      const target = t.dataset.target ? document.querySelector(t.dataset.target) : t;
      target?.classList.toggle(t.dataset.toggle);
      t.setAttribute('aria-pressed', target?.classList.contains(t.dataset.toggle) ? 'true' : 'false');
    }
    if (t.hasAttribute('data-dark')) { state.dark = !state.dark; document.documentElement.classList.toggle('dark', state.dark); parent?.postMessage({ lab: 'dark', on: state.dark }, '*'); }
    if (t.dataset.toast) toast(t.dataset.toast);
  });

  addEventListener('message', (e) => {
    const m = e.data ?? {};
    if (m.lab === 'go') go(m.screen);
    if (m.lab === 'replay') render();
    if (m.lab === 'dark') { state.dark = m.on; document.documentElement.classList.toggle('dark', m.on); }
  });

  addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,[contenteditable]')) return;
    if (/^(ArrowLeft|ArrowRight|[0-9])$/.test(e.key) && parent !== window) parent.postMessage({ lab: 'key', key: e.key }, '*');
  });

  render();
  return ctx;
}
