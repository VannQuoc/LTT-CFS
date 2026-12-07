// Thả cảm xúc kiểu Facebook: chạm nhanh để thích, nhấn giữ (hoặc rê chuột) để mở bảng cảm xúc,
// kéo ngón tay qua bảng rồi thả để chọn. Dùng chung cho mọi concept qua data-react.
import { icon } from './kit.js';

export const RX = [
  ['heart', 'Thương', '#e0457b'],
  ['laugh', 'Haha', '#e9a019'],
  ['hug', 'Ôm', '#ef7d3a'],
  ['wow', 'Wow', '#d9a90b'],
  ['sad', 'Buồn', '#4b86d4'],
  ['fire', 'Cháy', '#e2502b'],
];

const HOLD_MS = 380;
const HOVER_MS = 520;

/** Nút cảm xúc. label: chữ hiện bên cạnh (bỏ trống để chỉ hiện số). */
export function reactBtn(count, { label = '', cls = '' } = {}) {
  return `<button class="rxb ${cls}" data-react aria-label="Thích. Nhấn giữ để chọn cảm xúc" aria-haspopup="menu">`
    + `<span class="rx-cur">${icon('heart')}</span>${count != null ? `<b>${count}</b>` : ''}${label ? `<span class="rx-lb">${label}</span>` : ''}</button>`;
}

/** Cụm 3 cảm xúc xếp chồng kèm tổng, như dòng tóm tắt dưới bài Facebook. */
export function rxSummary(total, keys = ['heart', 'laugh', 'hug']) {
  return `<span class="rx-sum">${keys.map((k) => {
    const c = RX.find((r) => r[0] === k)[2];
    return `<i style="--c:${c}">${icon(k)}</i>`;
  }).join('')}<b>${total}</b></span>`;
}

let installed = false;

export function installReactions() {
  if (installed) return;
  installed = true;
  let timer = 0;
  let closeTimer = 0;
  let pop = null;
  let owner = null;
  let hovered = null;
  let suppressClick = false;

  const close = () => {
    clearTimeout(closeTimer);
    if (!pop) return;
    const el = pop;
    el.classList.add('out');
    setTimeout(() => el.remove(), 160);
    owner?.classList.remove('rx-open');
    pop = null;
    hovered = null;
  };

  const open = (btn) => {
    close();
    owner = btn;
    pop = document.createElement('div');
    pop.className = 'rx-pop';
    pop.setAttribute('role', 'menu');
    pop.innerHTML = RX.map(([k, l, c], i) => `<button role="menuitem" data-rx="${k}" style="--c:${c};--i:${i}" aria-label="${l}"><span class="rx-ic">${icon(k)}</span><em>${l}</em></button>`).join('');
    document.body.append(pop);
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    let top = r.top - h - 10;
    if (top < 8) top = r.bottom + 10;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    btn.classList.add('rx-open');
    pop.addEventListener('pointerenter', () => clearTimeout(closeTimer));
    pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') closeTimer = setTimeout(close, 280); });
    pop.querySelector('[data-rx]').focus({ preventScroll: true });
  };

  const setCount = (btn, delta) => {
    const b = btn.querySelector('b');
    if (b && /^\d+$/.test(b.textContent)) b.textContent = Number(b.textContent) + delta;
  };

  const pick = (btn, key) => {
    const [, label, color] = RX.find((r) => r[0] === key);
    if (!btn.dataset.picked) setCount(btn, 1);
    btn.dataset.picked = key;
    btn.classList.add('on');
    btn.style.setProperty('--rx', color);
    btn.querySelector('.rx-cur').innerHTML = icon(key);
    const lb = btn.querySelector('.rx-lb');
    if (lb) lb.textContent = label;
    btn.setAttribute('aria-label', `Đã thả ${label}. Nhấn để bỏ`);
    btn.classList.remove('pop');
    void btn.offsetWidth;
    btn.classList.add('pop');
  };

  const unpick = (btn) => {
    delete btn.dataset.picked;
    btn.classList.remove('on');
    btn.style.removeProperty('--rx');
    btn.querySelector('.rx-cur').innerHTML = icon('heart');
    const lb = btn.querySelector('.rx-lb');
    if (lb) lb.textContent = 'Thích';
    btn.setAttribute('aria-label', 'Thích. Nhấn giữ để chọn cảm xúc');
    setCount(btn, -1);
  };

  document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-react]')) e.preventDefault(); });

  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('[data-react]');
    if (!btn) {
      if (pop && !e.target.closest('.rx-pop')) close();
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      suppressClick = true;
      open(btn);
      navigator.vibrate?.(12);
    }, HOLD_MS);
  });

  document.addEventListener('pointermove', (e) => {
    if (!pop || e.pointerType === 'mouse') return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-rx]') ?? null;
    if (el === hovered) return;
    hovered = el;
    pop.querySelectorAll('[data-rx]').forEach((x) => x.classList.toggle('hover', x === el));
  });

  document.addEventListener('pointerup', (e) => {
    clearTimeout(timer);
    if (pop && hovered && e.pointerType !== 'mouse') {
      pick(owner, hovered.dataset.rx);
      close();
    }
  });
  document.addEventListener('pointercancel', () => clearTimeout(timer));

  // Rê chuột trên máy tính: giữ yên một nhịp thì mở bảng, giống Facebook.
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const btn = e.target.closest('[data-react]');
    if (!btn || btn === owner && pop) { if (btn) clearTimeout(closeTimer); return; }
    clearTimeout(timer);
    timer = setTimeout(() => open(btn), HOVER_MS);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    const btn = e.target.closest('[data-react]');
    if (!btn || btn.contains(e.relatedTarget)) return;
    clearTimeout(timer);
    if (pop && owner === btn) closeTimer = setTimeout(close, 280);
  });

  document.addEventListener('click', (e) => {
    const choice = e.target.closest('[data-rx]');
    if (choice && owner) { pick(owner, choice.dataset.rx); close(); return; }
    const btn = e.target.closest('[data-react]');
    if (!btn) return;
    if (suppressClick) { suppressClick = false; return; }
    clearTimeout(timer);
    close();
    if (btn.dataset.picked) unpick(btn); else pick(btn, 'heart');
  });

  document.addEventListener('keydown', (e) => {
    if (!pop) {
      // Bàn phím: Shift+Enter trên nút cảm xúc mở bảng chọn.
      const btn = e.target.closest?.('[data-react]');
      if (btn && e.key === 'Enter' && e.shiftKey) { e.preventDefault(); suppressClick = false; open(btn); }
      return;
    }
    const items = [...pop.querySelectorAll('[data-rx]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); const o = owner; close(); o?.focus(); }
    if (e.key === 'Tab') { e.preventDefault(); items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus(); }
  }, true);

  addEventListener('scroll', close, { passive: true, capture: true });
}
