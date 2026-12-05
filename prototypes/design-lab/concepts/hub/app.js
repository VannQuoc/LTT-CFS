// LTT Hub: concept chính sau vòng nhận xét đầu.
// Thanh 5 mục kiểu TikTok (Trang chủ, Khám phá, Confession, Tin nhắn, Tôi), theme sổ tay của concept 01,
// Khám phá phân cấp theo nhóm, tính năng nâng cao có "skin" riêng nhưng vẫn nằm trong cùng một khung.
import { boot, D, icon, esc, av, n, toast, reduced } from '../../shared/kit.js';
import { reactBtn, rxSummary, installReactions } from '../../shared/rx.js';

const TABS = [
  ['home', 'Trang chủ', 'home'],
  ['explore', 'Khám phá', 'compass'],
  ['confession', 'Confession', 'mask'],
  ['chat', 'Tin nhắn', 'chat'],
  ['me', 'Tôi', 'user'],
];
const TAB_OF = { tkb: 'explore', teachers: 'explore', food: 'explore', guestbook: 'explore', radio: 'explore', moments: 'explore', compose: 'confession', post: 'confession', dm: 'chat', mod: 'me' };
const MOODS = { peach: 'var(--n-peach)', sky: 'var(--n-sky)', mint: 'var(--n-mint)', lilac: 'var(--n-lilac)', lemon: 'var(--n-lemon)' };
const moodOf = (p) => p.mood ?? 'peach';

// Dữ liệu riêng của concept (tính năng nâng cao chưa có trong data.js dùng chung).
const X = {
  guestbook: [
    { from: 'u2', text: 'Ba năm ngồi sau lưng bà, nghe bà kể chuyện trong giờ Sử nhiều hơn nghe cô giảng. Sau này đi đâu cũng nhớ gửi tin nhắn cho tui nha.', sealed: false, date: '12/11' },
    { from: 'u6', text: '', sealed: true, open: '31/05/2027', date: '02/12' },
    { from: 'u1', text: 'Cảm ơn ông đã chỉ tui code cái web lớp. Lần sau thi Tin nhớ chia đề cương.', sealed: false, date: '28/11' },
    { anon: true, text: '', sealed: true, open: '31/05/2027', date: '03/12' },
  ],
  radio: {
    channels: [['88.1', 'Tâm sự'], ['92.5', 'Crush'], ['96.3', 'Học tập'], ['101.7', 'Góc vui'], ['104.2', 'Đêm khuya']],
    onAir: { id: 1283, dj: 'DJ Mèo Mun', song: 'Ngày mai người ta lấy chồng (acoustic)', listeners: 312 },
    queue: ['Mình muốn cảm ơn bạn lớp 10A4 đã nhặt giùm ví…', 'Gửi crush 11A1: thứ Sáu này mình sẽ nói…', 'Có ai cũng sợ thi HK1 như mình không?'],
  },
  moments: [
    { user: 'u2', cap: 'Hoàng hôn dãy C', t: '5 phút', tone: 22 },
    { user: 'u1', cap: 'Đề Lý khó xỉu', t: '18 phút', tone: 210 },
    { user: 'u8', cap: 'Trà tắc +2k', t: '40 phút', tone: 95 },
    { user: 'u6', cap: 'Tập văn nghệ', t: '1 giờ', tone: 280 },
    { user: 'u5', cap: 'Sân bóng rổ', t: '2 giờ', tone: 12 },
    { user: 'u3', cap: 'Bình nước xanh?', t: '3 giờ', tone: 160 },
  ],
  quests: [['Chụp 1 khoảnh khắc', 1, 1, 20], ['Bình luận 3 bài', 2, 3, 15], ['Đọc 5 confession', 5, 5, 10]],
  badges: [['fire', 'Chuỗi 10 ngày'], ['pen', 'Cây bút'], ['heart', 'Được thương'], ['star', 'Người review'], ['radio', 'Thính giả'], ['trophy', 'Top lớp']],
};

let feedTab = 0;
let tkbDay = D.timetable.today;
let foodFilter = 'Tất cả';
let foodActive = 1;
let chatSeg = 'msg';
let meTab = 0;
let authMode = 'in';
let composeMood = 'peach';

/* ---------- Khung ---------- */

function logo(small = false) {
  return `<a class="logo ${small ? 'sm' : ''}" data-go="home" href="#" aria-label="LTT Hub"><span class="mark">${icon('mask')}</span><b>LTT</b><span class="hand">hub</span></a>`;
}

function tabbar(active) {
  return `<nav class="tabbar" aria-label="Điều hướng chính">${TABS.map(([id, label, ic]) => id === 'confession'
    ? `<button class="tb-cfs ${active === id ? 'on' : ''}" data-go="confession" aria-label="Confession" ${active === id ? 'aria-current="page"' : ''}><span class="cfs-btn"><i></i><i></i><span>${icon('mask')}</span></span><em>${label}</em></button>`
    : `<button class="tb ${active === id ? 'on' : ''}" data-go="${id}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic)}<em>${label}</em>${id === 'chat' ? '<span class="badge">3</span>' : ''}</button>`).join('')}</nav>`;
}

function side(active) {
  return `<aside class="side">
    ${logo()}
    <nav class="side-nav" aria-label="Điều hướng chính">${TABS.map(([id, label, ic]) => `<button class="sn ${active === id ? 'on' : ''}" data-go="${id}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${id === 'chat' ? '<span class="badge">3</span>' : ''}</button>`).join('')}</nav>
    <button class="btn wide" data-go="compose">${icon('pen')} Viết confession</button>
    <button class="side-me" data-go="me">${av('me')}<span><b>${esc(D.me.name)}</b><em>@${D.me.handle} · ${D.me.cls}</em></span></button>
  </aside>`;
}

function rail() {
  const t = D.timetable.next;
  return `<aside class="rail">
    <section class="r-card next" data-go="tkb"><p class="r-k">${icon('clock')} Tiết tiếp theo · còn ${t.inMin} phút</p><h3>${t.subject}</h3><p>${t.room} · ${t.teacher}</p></section>
    <section class="r-card"><h4>Xu hướng trong trường</h4>${D.trending.map((h, i) => `<button class="trend" data-toast="${h}"><span>${i + 1}</span><b>${h}</b><em>${[312, 208, 164, 120, 88][i]} bài</em></button>`).join('')}</section>
    <section class="r-card onair" data-go="radio"><span class="live">LIVE</span><div><b>LTT Radio · 88.1</b><em>${X.radio.onAir.listeners} người đang nghe</em></div><span class="eq"><i></i><i></i><i></i><i></i></span></section>
    <section class="r-card"><h4>Quán đang mở gần trường</h4>${D.food.filter((f) => f.open).slice(0, 3).map((f) => `<button class="r-food" data-go="food">${icon('food')}<span><b>${esc(f.name)}</b><em>${f.dist} · ${f.price}</em></span><i>${f.rating}</i></button>`).join('')}</section>
  </aside>`;
}

function top({ title, back, crumb, actions }) {
  if (back) {
    return `<header class="top sub"><button class="iconbtn" data-go="${back}" aria-label="Quay lại">${icon('back')}</button><div class="t-title">${crumb ? `<em>${crumb}</em>` : ''}<h1>${title}</h1></div><div class="t-act">${actions ?? ''}</div></header>`;
  }
  return `<header class="top">${logo(true)}<div class="t-act">${actions ?? `<button class="iconbtn" data-go="explore" aria-label="Tìm kiếm">${icon('search')}</button><button class="iconbtn" data-go="chat" data-id="noti" aria-label="Thông báo">${icon('bell')}<span class="dot"></span></button>`}</div></header>`;
}

function shell(screen, body, opts = {}) {
  const tab = TAB_OF[screen] ?? screen;
  return `<div class="app ${screen === 'confession' ? 'reel-mode' : ''} ${opts.wide ? 'wide' : ''} ${opts.skin ? `skin-${opts.skin}` : ''}" data-tab="${tab}">
    ${side(tab)}
    <div class="col">
      ${opts.noTop ? '' : top(opts)}
      <main class="main" id="main">${body}</main>
    </div>
    ${opts.rail === false ? '' : rail()}
    ${tabbar(tab)}
  </div>`;
}

/* ---------- Thẻ bài ---------- */

function author(p) {
  if (p.cfs) return `<span class="av anon">${icon('mask')}</span><div class="who"><b>Ẩn danh <span class="cfs-no">#${p.id}</span></b><em>${p.topic} · ${p.time}</em></div>`;
  const u = D.user(p.author);
  return `${av(p.author)}<div class="who"><b>${esc(u.name)}${u.verified ? `<span class="vf">${icon('verified')}</span>` : ''}</b><em>${esc(u.cls)} · ${p.time}${p.pinned ? ' · Đã ghim' : ''}</em></div>`;
}

function actions(p) {
  return `<div class="acts">
    ${reactBtn(p.likes, { label: 'Thích' })}
    <button class="act" data-go="post" data-id="${p.id}">${icon('comment')}<b>${p.comments}</b></button>
    <button class="act" data-toast="Đã sao chép liên kết">${icon('share')}<b>${p.shares}</b></button>
    <button class="act save" data-like aria-label="Lưu">${icon('bookmark')}</button>
  </div>`;
}

function poll(p) {
  return `<div class="poll"><b>${esc(p.poll.q)}</b>${p.poll.options.map(([o, v], i) => `<button class="opt ${i === 0 ? 'mine' : ''}" style="--v:${v}%"><span>${o}</span><em>${v}%</em></button>`).join('')}<p class="muted sm">1.284 lượt bình chọn · còn 2 ngày</p></div>`;
}

function card(p, i = 0) {
  if (p.cfs) {
    return `<article class="post cfs" style="--note:${MOODS[moodOf(p)]};--i:${i}">
      <span class="tape" aria-hidden="true"></span>
      <header>${author(p)}<button class="iconbtn sm" aria-label="Tuỳ chọn">${icon('more')}</button></header>
      <p class="txt hand" data-go="post" data-id="${p.id}">${esc(p.text)}</p>
      ${p.hot ? `<p class="hot">${icon('fire')} Đang hot trong khối 11</p>` : ''}
      <div class="sumrow">${rxSummary(p.likes)}<span>${p.comments} bình luận</span></div>
      ${actions(p)}
    </article>`;
  }
  return `<article class="post" style="--i:${i}">
    <header>${author(p)}<button class="iconbtn sm" aria-label="Tuỳ chọn">${icon('more')}</button></header>
    <p class="txt" data-go="post" data-id="${p.id}">${esc(p.text)}</p>
    ${p.image ? `<div class="media stage"><span>Đêm nhạc 20/11 · Sân trường</span></div>` : ''}
    ${p.poll ? poll(p) : ''}
    <div class="sumrow">${rxSummary(p.likes, ['heart', 'wow'])}<span>${p.comments} bình luận · ${p.shares} chia sẻ</span></div>
    ${actions(p)}
  </article>`;
}

/* ---------- Màn ---------- */

const S = {
  splash: () => `<div class="splash" data-go="auth">
    <div class="sp-chat" aria-hidden="true">
      <div class="sb s1">Ê</div><div class="sb s2 me">Gì đó</div><div class="sb s3">Có app mới của trường nè</div><div class="sb s4 typing"><i></i><i></i><i></i></div>
    </div>
    <div class="sp-notes" aria-hidden="true"><span class="sn1"></span><span class="sn2"></span><span class="sn3"></span></div>
    <div class="sp-brand">
      <span class="sp-mark">${icon('mask')}</span>
      <h1><b>LTT</b> <span class="hand">hub</span></h1>
      <p class="hand">nói điều bạn chưa dám nói</p>
      <svg class="sp-line" viewBox="0 0 220 14" aria-hidden="true"><path d="M3 9c40-6 80-7 120-3s64 4 94-2"/></svg>
    </div>
    <p class="sp-tap">Chạm để bắt đầu</p>
  </div>`,

  auth: () => `<div class="auth">
    <section class="auth-art" aria-hidden="true">
      ${logo()}
      <div class="wall">${D.cfsOnly().slice(0, 4).map((p, i) => `<div class="note w${i}" style="--note:${MOODS[moodOf(p)]}"><span class="tape"></span><p class="hand">${esc(p.text.slice(0, 90))}…</p><em>#${p.id}</em></div>`).join('')}</div>
      <p class="hand big">Hơn 2.000 học sinh Lý Tự Trọng đang ở đây.</p>
    </section>
    <section class="auth-card" data-mode="${authMode}">
      <div class="ac-head"><span class="mark lg">${icon('mask')}</span><h1>${authMode === 'in' ? 'Chào mừng trở lại' : 'Tạo tài khoản'}</h1><p class="muted">${authMode === 'in' ? 'Đăng nhập bằng email trường để tiếp tục.' : 'Dùng mã lớp giáo viên chủ nhiệm phát cho bạn.'}</p></div>
      <div class="seg2" role="tablist"><button role="tab" data-auth="in" aria-selected="${authMode === 'in'}">Đăng nhập</button><button role="tab" data-auth="up" aria-selected="${authMode === 'up'}">Đăng ký</button><i></i></div>
      ${authMode === 'in' ? `
      <label class="fl ok">${icon('mail')}<input id="em" value="quocvan@ltt.edu.vn" placeholder=" " autocomplete="username"><span>Email trường</span><i class="chk">${icon('check')}</i></label>
      <label class="fl">${icon('lock')}<input id="pw" type="password" value="hocsinh2026" placeholder=" " autocomplete="current-password"><span>Mật khẩu</span><button type="button" class="eye" data-eye aria-label="Hiện mật khẩu">${icon('eye')}</button></label>
      <div class="row-sb"><label class="cb"><input type="checkbox" checked><i>${icon('check')}</i>Ghi nhớ thiết bị này</label><a href="#" data-toast="Đã gửi liên kết đặt lại tới email trường">Quên mật khẩu?</a></div>
      <button class="btn wide big" data-submit>Đăng nhập</button>
      <div class="or"><span>hoặc</span></div>
      <div class="alt"><button class="btn ghost" data-go="home">${icon('shield')} Passkey</button><button class="btn ghost" data-toast="Quét mã trên máy đã đăng nhập">${icon('qr')} Mã QR</button></div>`
    : `
      <p class="lbl">Mã lớp</p>
      <div class="code" role="group" aria-label="Mã lớp 6 ký tự">${'11A3K7'.split('').map((c, i) => `<input maxlength="1" value="${i < 4 ? c : ''}" aria-label="Ký tự ${i + 1}">`).join('')}</div>
      <p class="hint">${icon('check')} Lớp 11A3 · GVCN Cô Nguyễn Hồng Nhung</p>
      <label class="fl">${icon('mail')}<input placeholder=" " value=""><span>Email trường (@ltt.edu.vn)</span></label>
      <button class="btn wide big" data-submit>Tiếp tục</button>
      <p class="muted sm center">Tên thật chỉ dùng để xác minh. Khi đăng ẩn danh, không ai thấy được, kể cả quản trị viên.</p>`}
    </section>
  </div>`,

  home: () => {
    const t = D.timetable.next;
    return shell('home', `
      <div class="stories" role="list">
        <button class="story add" data-go="moments" role="listitem"><span class="ring">${av('me')}<i>${icon('plus')}</i></span><em>Khoảnh khắc</em></button>
        ${D.stories.slice(1).map((s) => `<button class="story ${s.seen ? 'seen' : ''}" data-go="moments" role="listitem"><span class="ring">${av(s.user)}</span><em>${esc(s.label)}</em></button>`).join('')}
      </div>
      <button class="nextbar" data-go="tkb"><span class="nb-ring" style="--p:${(45 - t.inMin) / 45}"><b>${t.inMin}'</b></span><span><b>Tiết 4 · ${t.subject}</b><em>${t.room} · ${t.teacher}</em></span>${icon('next')}</button>
      <div class="ftabs" role="tablist" style="--at:${feedTab}">${['Dành cho bạn', 'Đang theo dõi', 'Trường'].map((x, i) => `<button role="tab" data-ftab="${i}" aria-selected="${i === feedTab}">${x}</button>`).join('')}<i></i></div>
      <div class="feed">${D.posts.slice(0, 8).map(card).join('')}</div>`);
  },

  explore: () => shell('explore', `
    <label class="search">${icon('search')}<input placeholder="Tìm bài, bạn bè, quán, thầy cô…" aria-label="Tìm kiếm"><kbd>/</kbd></label>
    <div class="recent"><span class="muted sm">Gần đây</span><button class="chip" data-go="food">${icon('food')} Bản đồ ăn vặt</button><button class="chip" data-go="tkb">${icon('calendar')} TKB 11A3</button><button class="chip" data-go="teachers">${icon('teacher')} Thầy Tuấn</button></div>
    ${group('Học tập', 'book', [
      ['tkb', 'calendar', 'Thời khoá biểu', 'Tiết 4 · Hoá · còn 20 phút', 'sky'],
      ['teachers', 'teacher', 'Đánh giá thầy cô', '58 thầy cô · 1.240 đánh giá', 'lilac'],
      ['', 'clock', 'Lịch thi', 'HK1 từ 16/12', 'lemon', 'Lịch thi HK1: 16/12 – 22/12'],
      ['', 'file', 'Tài liệu & đề cương', '312 tệp do bạn bè chia sẻ', 'mint', 'Thư viện tài liệu'],
    ])}
    ${group('Ăn uống & quanh trường', 'map', [
      ['food', 'food', 'Bản đồ ăn vặt', '12 quán đang mở', 'peach'],
      ['', 'pin', 'Gửi xe & lối đi', 'Bãi xe dãy C còn chỗ', 'sky', 'Bãi xe dãy C còn 40 chỗ'],
    ])}
    ${group('Cộng đồng', 'users', [
      ['', 'users', 'Nhóm & CLB', '24 nhóm đang hoạt động', 'mint', 'Nhóm & CLB'],
      ['', 'calendar', 'Sự kiện', 'Đêm nhạc 20/11', 'lemon', 'Sự kiện sắp tới'],
    ])}
    <section class="xgroup special">
      <h2>${icon('sparkle')} Góc đặc biệt <em>mỗi góc một giao diện riêng</em></h2>
      <div class="sp-grid">
        <button class="sp-card moments" data-go="moments"><span class="spc-ic">${icon('camera')}</span><b>Khoảnh khắc</b><em>Ảnh nhanh cho bạn thân, tự xoá sau 24 giờ. Chuỗi ngày và nhiệm vụ.</em><span class="flame">${icon('fire')} ${D.me.streak} ngày</span></button>
        <button class="sp-card radio" data-go="radio"><span class="spc-ic">${icon('radio')}</span><b>LTT Radio</b><em>Gửi tâm sự để DJ đọc lên sóng lúc 21 giờ.</em><span class="live">LIVE · 312</span></button>
        <button class="sp-card guestbook" data-go="guestbook"><span class="spc-ic">${icon('book')}</span><b>Lưu bút</b><em>Viết cho nhau, niêm phong tới ngày tốt nghiệp.</em><span class="seal-sm">182 ngày</span></button>
      </div>
    </section>
    <section class="xgroup"><h2>${icon('fire')} Xu hướng</h2><div class="tags">${D.trending.map((h) => `<button class="chip" data-toast="${h}">${h}</button>`).join('')}</div></section>
  `),

  tkb: () => {
    const t = D.timetable;
    const nowP = 4;
    return shell('tkb', `
      <section class="now-card">
        <div><p class="k">${icon('clock')} Tiết tiếp theo · 09:40</p><h2>${t.next.subject}</h2><p>${t.next.room}</p><p class="muted">${t.next.teacher}</p>
          <div class="nc-act"><button class="chip" data-toast="Đã bật nhắc trước 5 phút">${icon('bell')} Nhắc tôi</button><button class="chip" data-go="teachers">${icon('star')} Đánh giá cô</button></div></div>
        <div class="count" style="--p:${(45 - t.next.inMin) / 45}"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="p" cx="60" cy="60" r="52"/></svg><b>${t.next.inMin}<small>phút</small></b></div>
      </section>
      <div class="days" role="tablist">${D.days.map((d) => `<button role="tab" data-day="${d}" aria-selected="${d === tkbDay}">${d}${d === t.today ? '<i></i>' : ''}</button>`).join('')}</div>
      <ol class="periods">${t.periods.map((p) => {
        const sub = p[tkbDay];
        const state = tkbDay === t.today ? (p.p < nowP - 1 ? 'done' : p.p === nowP - 1 ? 'now' : p.p === nowP ? 'next' : '') : '';
        return `<li class="pd ${state} ${sub ? '' : 'empty'}"><span class="pt"><b>Tiết ${p.p}</b><em>${p.at}</em></span><span class="pdot"></span><div class="pc"><b>${sub || 'Nghỉ'}</b>${sub ? `<em>${state === 'now' ? 'Đang học · ' : state === 'next' ? 'Tiếp theo · ' : ''}P.${300 + p.p}</em>` : ''}</div></li>`;
      }).join('')}</ol>
      <details class="week"><summary>${icon('grid')} Xem cả tuần</summary>
        <div class="wk"><table><thead><tr><th></th>${D.days.map((d) => `<th class="${d === t.today ? 'tod' : ''}">${d}</th>`).join('')}</tr></thead><tbody>${t.periods.map((p) => `<tr><th>${p.p}</th>${D.days.map((d) => `<td class="${d === t.today ? 'tod' : ''}">${p[d] || ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      </details>`, { title: 'Thời khoá biểu', back: 'explore', crumb: 'Khám phá · Học tập', actions: `<button class="chip sm" data-toast="Đổi lớp">11A3 ${icon('next')}</button>` });
  },

  teachers: () => shell('teachers', `
    <label class="search">${icon('search')}<input placeholder="Tìm thầy cô hoặc môn" aria-label="Tìm thầy cô"></label>
    <div class="chips">${['Tất cả', 'Toán', 'Lý', 'Hoá', 'Văn', 'Anh', 'Sinh'].map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
    <article class="t-hero">
      <div class="th-top"><span class="t-av">LT</span><div><h2>${D.teachers[0].name}</h2><p class="muted">${D.teachers[0].subject} · dạy khối 11, 12</p></div></div>
      <div class="th-score"><b>${D.teachers[0].rating}</b><div>${stars(D.teachers[0].rating)}<em>${D.teachers[0].reviews} đánh giá ẩn danh</em></div></div>
      <div class="bars">${[[5, 78], [4, 16], [3, 4], [2, 1], [1, 1]].map(([s, v]) => `<div class="bar"><span>${s}</span><i style="--v:${v}%"></i><em>${v}%</em></div>`).join('')}</div>
      <div class="tags">${D.teachers[0].tags.map((x) => `<span class="tag">${x}</span>`).join('')}</div>
      <blockquote class="hand">“${D.teachers[0].quote}”</blockquote>
      <button class="btn wide" data-toggle="open" data-target="#rate">${icon('star')} Viết đánh giá</button>
    </article>
    <ul class="t-list">${D.teachers.slice(1).map((t) => `<li><span class="t-av">${t.name.split(' ').slice(-2).map((w) => w[0]).join('')}</span><div><b>${t.name}</b><em>${t.subject} · ${t.reviews} đánh giá</em><div class="tags">${t.tags.map((x) => `<span class="tag sm">${x}</span>`).join('')}</div></div><span class="score">${icon('star')}${t.rating}</span></li>`).join('')}</ul>
    <div class="sheet-wrap" id="rate"><div class="scrim" data-toggle="open" data-target="#rate"></div><section class="sheet" role="dialog" aria-label="Viết đánh giá">
      <span class="grab"></span><h3>Đánh giá ${D.teachers[0].name}</h3><p class="muted sm">${icon('mask')} Đánh giá luôn ẩn danh và qua kiểm duyệt trước khi hiện.</p>
      <div class="pick-stars" role="radiogroup" aria-label="Số sao">${[1, 2, 3, 4, 5].map((s) => `<button role="radio" data-star="${s}" aria-label="${s} sao" class="${s <= 4 ? 'on' : ''}">${icon('star')}</button>`).join('')}</div>
      <div class="chips wrap">${['Dễ hiểu', 'Nhiều thí nghiệm', 'Chấm công bằng', 'Vui tính', 'Bài tập nhiều', 'Giảng nhanh'].map((x, i) => `<button class="chip ${i < 2 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
      <textarea placeholder="Điều bạn thích hoặc mong thầy cô thay đổi (không bắt buộc)"></textarea>
      <button class="btn wide" data-toggle="open" data-target="#rate" data-toast="Đã gửi đánh giá · chờ duyệt">Gửi đánh giá</button>
    </section></div>`, { title: 'Đánh giá thầy cô', back: 'explore', crumb: 'Khám phá · Học tập' }),

  food: () => {
    const kinds = ['Tất cả', 'Đang mở', 'Ăn sáng', 'Ăn trưa', 'Ăn vặt', 'Đồ uống'];
    const list = D.food.map((f, i) => ({ ...f, i })).filter((f) => foodFilter === 'Tất cả' || (foodFilter === 'Đang mở' ? f.open : f.kind === foodFilter));
    return shell('food', `
      <div class="food">
        <div class="map" role="img" aria-label="Bản đồ quanh trường">
          <svg class="streets" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 48 H100 M46 0 V100 M0 82 C30 78 60 90 100 76 M78 0 C74 30 82 60 76 100" />
            <path class="small" d="M0 20 H46 M46 66 H100 M18 48 V100 M62 0 V48" />
          </svg>
          <div class="school"><span>${icon('book')}</span>THPT Lý Tự Trọng</div>
          <span class="me-dot" style="left:44%;top:52%"></span>
          ${D.food.map((f, i) => `<button class="pin ${f.open ? '' : 'closed'} ${i === foodActive ? 'on' : ''} ${list.some((x) => x.i === i) ? '' : 'hide'}" style="left:${f.x}%;top:${f.y}%" data-food="${i}" aria-label="${esc(f.name)}"><span>${icon('food')}</span><em>${f.rating}</em></button>`).join('')}
          <div class="map-ctl"><button class="iconbtn" aria-label="Vị trí của tôi" data-toast="Vị trí chỉ dùng trên máy bạn, không lưu lại">${icon('pin')}</button></div>
        </div>
        <div class="f-panel">
          <div class="chips">${kinds.map((k) => `<button class="chip ${k === foodFilter ? 'on' : ''}" data-ffilter="${k}">${k}</button>`).join('')}</div>
          <ul class="f-list">${list.map((f) => `<li class="fcard ${f.i === foodActive ? 'on' : ''}" data-food="${f.i}" tabindex="0">
            <span class="f-thumb" style="--h:${[28, 95, 12, 330, 200][f.i]}">${icon('food')}</span>
            <div><b>${esc(f.name)}</b><em>${f.kind} · ${f.price} · ${f.dist}</em><div class="tags">${f.tags.map((t) => `<span class="tag sm">${t}</span>`).join('')}</div></div>
            <div class="f-r"><span class="score">${icon('star')}${f.rating}</span><em class="${f.open ? 'op' : 'cl'}">${f.open ? 'Đang mở' : 'Đã đóng'}</em><button class="mini" data-toast="Mở chỉ đường">${icon('arrow')}</button></div>
          </li>`).join('') || '<li class="muted">Không có quán phù hợp.</li>'}</ul>
        </div>
      </div>`, { title: 'Bản đồ ăn vặt', back: 'explore', crumb: 'Khám phá · Ăn uống', rail: false, wide: true, actions: `<button class="chip sm" data-toast="Đã mở form thêm quán">${icon('plus')} Thêm quán</button>` });
  },

  guestbook: () => shell('guestbook', `
    <div class="gb">
      <header class="gb-mast"><p class="gb-k">Niên khoá 2024 – 2027 · Lớp 11A3</p><h2>Lưu bút</h2><p class="gb-sub"><i>Những điều viết hôm nay, đọc lại vào ngày bế giảng.</i></p>
        <div class="gb-count"><span><b>182</b> ngày</span><span><b>14</b> trang đã nhận</span><span><b>6</b> đang niêm phong</span></div></header>
      <div class="gb-tabs" role="tablist"><button role="tab" aria-selected="true">Trang của tôi</button><button role="tab" aria-selected="false" data-toast="Chọn bạn để viết">Viết cho bạn</button><button role="tab" aria-selected="false" data-toast="Lưu bút cả lớp">Cả lớp</button></div>
      <div class="gb-cols">${X.guestbook.map((g, i) => g.sealed ? `
        <article class="gb-entry sealed" style="--i:${i}"><span class="wax">${icon('mask')}</span><h3>Thư niêm phong</h3><p>Từ ${g.anon ? 'một người bạn giấu tên' : esc(D.user(g.from).name)}</p><em>Mở vào ${g.open}</em></article>` : `
        <article class="gb-entry" style="--i:${i}"><p class="dropcap">${esc(g.text)}</p><footer>${av(g.from)}<span><b>${esc(D.user(g.from).name)}</b><em>${g.date}</em></span></footer></article>`).join('')}</div>
      <section class="gb-write">
        <h3>Viết cho <u>Ngọc Anh</u></h3>
        <textarea aria-label="Nội dung lưu bút">Nhớ hồi lớp 10 tụi mình bị phạt trực nhật cả tuần vì nói chuyện…</textarea>
        <div class="gb-opts"><label class="sw"><input type="checkbox" checked><i></i>Niêm phong tới ngày bế giảng</label><label class="sw"><input type="checkbox"><i></i>Giấu tên tới khi mở</label></div>
        <button class="gb-btn" data-toast="Đã niêm phong · mở vào 31/05/2027">${icon('seal')} Niêm phong và gửi</button>
      </section>
    </div>`, { title: 'Lưu bút', back: 'explore', crumb: 'Khám phá · Góc đặc biệt', skin: 'paper', rail: false }),

  radio: () => {
    const r = X.radio;
    const p = D.findPost(r.onAir.id);
    return shell('radio', `
      <div class="rd">
        <section class="onair-card">
          <div class="oa-top"><span class="live">ON AIR</span><span>${icon('users')} ${r.onAir.listeners} đang nghe</span></div>
          <p class="oa-freq"><b>88.1</b> FM · Tâm sự</p>
          <div class="viz" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--d:${(i * 37) % 11}"></i>`).join('')}</div>
          <blockquote>${esc(p.text)}</blockquote>
          <p class="oa-dj">${icon('music')} ${r.onAir.dj} đang đọc · ${esc(r.onAir.song)}</p>
          <div class="oa-ctl"><button class="iconbtn" aria-label="Kênh trước">${icon('back')}</button><button class="play" data-toggle="paused" data-target=".rd" aria-label="Tạm dừng">${icon('volume')}</button><button class="iconbtn" aria-label="Kênh sau">${icon('next')}</button></div>
        </section>
        <div class="tuner" role="tablist" aria-label="Kênh">${r.channels.map(([f, l], i) => `<button role="tab" aria-selected="${i === 0}" data-toggle="on" class="${i === 0 ? 'on' : ''}"><b>${f}</b><em>${l}</em></button>`).join('')}</div>
        <section class="rd-send">
          <h3>Gửi tâm sự lên sóng</h3>
          <textarea placeholder="Điều bạn muốn DJ đọc tối nay…" aria-label="Tâm sự"></textarea>
          <div class="rd-row"><label class="sw"><input type="checkbox" checked><i></i>Ẩn danh</label><button class="chip" data-toast="Chọn bài hát đi kèm">${icon('music')} Kèm bài hát</button><button class="neon-btn" data-toast="Đã gửi · chờ DJ duyệt">${icon('send')} Gửi</button></div>
        </section>
        <section class="rd-queue"><h3>Hàng chờ tối nay</h3><ol>${r.queue.map((q, i) => `<li><span>${String(i + 2).padStart(2, '0')}</span><p>${esc(q)}</p></li>`).join('')}</ol></section>
      </div>`, { title: 'LTT Radio', back: 'explore', crumb: 'Khám phá · Góc đặc biệt', skin: 'neon', rail: false });
  },

  moments: () => shell('moments', `
    <div class="mo">
      <section class="cam">
        <div class="viewfinder"><span class="vf-c tl"></span><span class="vf-c tr"></span><span class="vf-c bl"></span><span class="vf-c br"></span><p>Chụp gì đó cho bạn thân</p></div>
        <div class="cam-row"><button class="clay-sm" aria-label="Thư viện ảnh">${icon('image')}</button><button class="shutter" data-toast="Đã gửi tới 12 bạn thân · tự xoá sau 24 giờ" aria-label="Chụp"></button><button class="clay-sm" aria-label="Đổi camera">${icon('replay')}</button></div>
        <p class="mo-note">${icon('hourglass')} Chỉ bạn thân thấy · tự xoá sau 24 giờ</p>
      </section>
      <section class="streak"><div class="flame-big">${icon('fire')}</div><div><b>${D.me.streak} ngày liên tiếp</b><em>Chụp hoặc đăng gì đó trước 23:59 để giữ chuỗi</em></div>
        <div class="week7">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d, i) => `<span class="${i < 3 ? 'ok' : i === 3 ? 'today' : ''}">${d}</span>`).join('')}</div></section>
      <section class="quests"><h3>Nhiệm vụ hôm nay <em>+45 XP</em></h3>${X.quests.map(([q, a, b, xp]) => `<div class="q ${a >= b ? 'done' : ''}"><span class="qi">${icon(a >= b ? 'check' : 'bolt')}</span><div><b>${q}</b><i style="--v:${(a / b) * 100}%"></i></div><em>${a}/${b} · +${xp}</em></div>`).join('')}</section>
      <section class="mo-grid"><h3>Bạn thân vừa chụp</h3><div class="mg">${X.moments.map((m, i) => `<button class="mshot" style="--h:${m.tone};--i:${i}" data-toast="${esc(m.cap)}">${av(m.user, 'sm')}<span>${esc(m.cap)}</span><em>${m.t}</em></button>`).join('')}</div></section>
    </div>`, { title: 'Khoảnh khắc', back: 'explore', crumb: 'Khám phá · Góc đặc biệt', skin: 'clay', rail: false }),

  confession: () => shell('confession', `
    <div class="cf-top"><div class="cf-tabs" role="tablist">${['Mới', 'Hot', 'Chủ đề'].map((x, i) => `<button role="tab" aria-selected="${i === 0}" data-toggle="on" class="${i === 0 ? 'on' : ''}">${x}</button>`).join('')}</div><button class="iconbtn" data-go="explore" aria-label="Tìm confession">${icon('search')}</button></div>
    <div class="reel" id="reel" tabindex="0" aria-label="Confession, cuộn dọc">${D.cfsOnly().map((p, i) => `
      <section class="slide" style="--note:${MOODS[moodOf(p)]}">
        <article class="big-note">
          <span class="tape"></span>
          <header><span class="av anon">${icon('mask')}</span><div><b>Ẩn danh</b><em>#${p.id} · ${p.topic} · ${p.time}</em></div></header>
          <p class="hand" data-go="post" data-id="${p.id}">${esc(p.text)}</p>
          <footer>${rxSummary(p.likes)}<span>${p.comments} bình luận</span></footer>
        </article>
        <div class="side-acts">
          ${reactBtn(p.likes, { cls: 'sa' })}
          <button class="sa" data-go="post" data-id="${p.id}" aria-label="Bình luận">${icon('comment')}<b>${p.comments}</b></button>
          <button class="sa" data-like aria-label="Lưu">${icon('bookmark')}<b>Lưu</b></button>
          <button class="sa" data-toast="Đã sao chép liên kết" aria-label="Chia sẻ">${icon('share')}<b>${p.shares}</b></button>
        </div>
        ${i === 0 ? `<p class="reel-hint">${icon('up')} Vuốt lên xem tiếp · nhấn giữ tim để chọn cảm xúc</p>` : ''}
      </section>`).join('')}</div>
    <button class="fab" data-go="compose" aria-label="Viết confession">${icon('pen')}</button>`, { noTop: true, rail: false }),

  compose: () => `<div class="compose" data-mood="${composeMood}">
    <header class="cp-head"><button class="txtbtn" data-go="confession">Huỷ</button><b>Confession mới</b><button class="btn sm" data-send>Gửi</button></header>
    <div class="cp-body">
      <div class="ident" role="radiogroup" aria-label="Danh tính"><button role="radio" aria-checked="true" class="on" data-ident="anon"><span class="av anon">${icon('mask')}</span><span><b>Ẩn danh</b><em>Không ai thấy tên, kể cả quản trị</em></span></button><button role="radio" aria-checked="false" data-ident="me">${av('me')}<span><b>${esc(D.me.name)}</b><em>Hiện tên và lớp</em></span></button></div>
      <div class="paper-wrap"><article class="note-edit" style="--note:${MOODS[composeMood]}"><span class="tape"></span><p class="ne-k">#mới · <span id="topicLbl">Tâm sự</span></p><textarea class="hand" aria-label="Nội dung" maxlength="800">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2: mình thích cách bạn cười mỗi khi thầy gọi lên bảng…</textarea><p class="ne-c"><span id="cnt">96</span>/800</p></article>
        <div class="envelope" aria-hidden="true"><span class="flap"></span></div></div>
      <p class="lbl">Màu giấy</p>
      <div class="moods" role="radiogroup" aria-label="Màu giấy">${Object.keys(MOODS).map((m) => `<button role="radio" aria-checked="${m === composeMood}" data-mood="${m}" style="--note:${MOODS[m]}" aria-label="${m}"></button>`).join('')}</div>
      <p class="lbl">Chủ đề</p>
      <div class="chips wrap">${D.topics.map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-topic="${x}">${x}</button>`).join('')}</div>
      <p class="lbl">Tự xoá sau</p>
      <div class="seg3" role="radiogroup">${['Không', '24 giờ', '7 ngày'].map((x, i) => `<button role="radio" aria-checked="${i === 1}" class="${i === 1 ? 'on' : ''}" data-ttl>${x}</button>`).join('')}</div>
      <label class="row-sw"><span>${icon('comment')} Cho phép bình luận</span><span class="sw"><input type="checkbox" checked><i></i></span></label>
      <label class="row-sw"><span>${icon('users')} Chỉ khối 11 thấy</span><span class="sw"><input type="checkbox"><i></i></span></label>
      <p class="muted sm">${icon('shield')} Confession ẩn danh được kiểm duyệt trước khi đăng, thường dưới 15 phút.</p>
    </div>
  </div>`,

  post: (ctx) => {
    const p = D.findPost(ctx.state.params.id ?? 1286);
    const c = D.comments[1286];
    return shell('post', `
      ${card({ ...p, comments: 47 })}
      <div class="cm-head"><b>Bình luận</b><button class="chip sm" data-toast="Sắp xếp">Hay nhất ${icon('filter')}</button></div>
      <ul class="cmts">
        ${cmt(c[0])}
        <li class="cm"><div class="cm-main">${anonAv(c[1])}<div class="cm-b"><p><b>${c[1].anon}</b> ${esc(c[1].text)}</p><span class="cm-meta">${c[1].time} · <button data-like class="lk">Thích <b>${c[1].likes}</b></button> · <button>Trả lời</button></span></div></div>
          <ul class="replies">${cmt(c[2])}${cmt(c[3])}</ul></li>
      </ul>
      <div class="cbox"><button class="anon-t" data-toggle="on" aria-label="Bình luận ẩn danh">${icon('mask')}</button><input placeholder="Viết bình luận…" aria-label="Bình luận"><button class="iconbtn" data-toast="Đã gửi bình luận" aria-label="Gửi">${icon('send')}</button></div>`,
      { title: p.cfs ? `Confession #${p.id}` : 'Bài viết', back: p.cfs ? 'confession' : 'home' });
  },

  chat: (ctx) => {
    if (ctx.state.params.id === 'noti') chatSeg = 'noti';
    return shell('chat', `
      <div class="chat-wrap">
        <section class="inbox">
          <div class="seg2 small" role="tablist"><button role="tab" data-seg="msg" aria-selected="${chatSeg === 'msg'}">Tin nhắn <span class="badge">3</span></button><button role="tab" data-seg="noti" aria-selected="${chatSeg === 'noti'}">Thông báo</button><i></i></div>
          ${chatSeg === 'msg' ? `
          <label class="search sm">${icon('search')}<input placeholder="Tìm cuộc trò chuyện" aria-label="Tìm"></label>
          <div class="online">${['u2', 'u1', 'u6', 'u5', 'u3'].map((u) => `<button>${av(u)}<i></i><em>${esc(D.user(u).name.split(' ').pop())}</em></button>`).join('')}</div>
          <ul class="threads">${D.chats.map((c, i) => `<li><button class="th ${i === 0 ? 'on' : ''}" data-go="dm">${c.user ? av(c.user) : `<span class="av grp" style="--h:${c.hue}">${c.initials}</span>`}<span class="th-m"><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><em>${esc(c.last)}</em></span><span class="th-r"><em>${c.time}</em>${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</span></button></li>`).join('')}</ul>`
          : `<ul class="notis">${D.notifications.map((x) => `<li class="${x.unread ? 'unread' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}<em>${x.time}</em></p></li>`).join('')}</ul>`}
        </section>
        <section class="convo">${convo()}</section>
      </div>`, { rail: false, wide: true, title: 'Tin nhắn', actions: `<button class="iconbtn" aria-label="Tin nhắn mới" data-toast="Tin nhắn mới">${icon('pen')}</button>` });
  },

  dm: () => shell('dm', `<section class="convo solo">${convo()}</section>`, { rail: false, title: 'Ngọc Anh', back: 'chat', crumb: 'Đang hoạt động' }),

  me: () => shell('me', `
    <section class="prof">
      <div class="cover"><span class="cv-note n1"></span><span class="cv-note n2"></span><button class="iconbtn" data-toast="Đổi ảnh bìa" aria-label="Đổi ảnh bìa">${icon('camera')}</button></div>
      <div class="pf-row">${av('me', 'xl')}<div class="pf-btns"><button class="btn sm ghost" data-toast="Chỉnh sửa hồ sơ">Sửa hồ sơ</button><button class="iconbtn" data-toast="Chia sẻ hồ sơ" aria-label="Chia sẻ">${icon('share')}</button></div></div>
      <h1>${esc(D.me.name)} <span class="lvl">Lv ${D.me.level}</span></h1>
      <p class="muted">@${D.me.handle} · Lớp ${D.me.cls} · Niên khoá 2024–2027</p>
      <p class="bio">${esc(D.me.bio)}</p>
      <div class="stats"><button><b>${D.me.posts}</b><em>Bài viết</em></button><button><b>${D.me.followers}</b><em>Người theo dõi</em></button><button><b>${D.me.following}</b><em>Đang theo dõi</em></button><button data-go="moments"><b>${D.me.streak}${icon('fire')}</b><em>Chuỗi ngày</em></button></div>
      <div class="xp"><span>Cấp ${D.me.level}</span><i style="--v:62%"></i><em>${n(D.me.xp)} / 3k XP</em></div>
    </section>
    <section class="shortcuts">${[['tkb', 'calendar', 'TKB của tôi'], ['guestbook', 'book', 'Lưu bút'], ['moments', 'camera', 'Khoảnh khắc'], ['teachers', 'star', 'Đánh giá đã viết']].map(([g, ic, l]) => `<button data-go="${g}">${icon(ic)}<span>${l}</span></button>`).join('')}</section>
    <section class="badges"><h3>Huy hiệu <em>${X.badges.length}/24</em></h3><div class="bd-row">${X.badges.map(([ic, l], i) => `<span class="bd" style="--i:${i}"><i>${icon(ic)}</i><em>${l}</em></span>`).join('')}</div></section>
    <div class="ptabs" role="tablist" style="--at:${meTab}">${['Bài viết', 'Confession', 'Đã lưu', 'Bình luận'].map((x, i) => `<button role="tab" data-mtab="${i}" aria-selected="${i === meTab}">${x}</button>`).join('')}<i></i></div>
    <div class="ptab-body">${meTab === 1 ? `<p class="private">${icon('lock')} Chỉ mình bạn thấy những confession này là của bạn.</p>${D.cfsOnly().slice(1, 3).map((p) => `<div class="my-cfs" style="--note:${MOODS[moodOf(p)]}"><p class="hand">${esc(p.text.slice(0, 120))}…</p><em>#${p.id} · ${p.likes} cảm xúc · ${p.comments} bình luận</em></div>`).join('')}`
      : meTab === 2 ? D.posts.slice(3, 5).map(card).join('')
      : meTab === 3 ? `<ul class="my-cm">${['Để mình tag hộ, ông bạn mình đây chứ ai.', 'Trà tắc Dì Năm là nhất rồi.', 'Cảm ơn thầy nhiều ạ.'].map((x, i) => `<li><p>${x}</p><em>Trong ${['confession #1286', 'Review quán', 'thông báo Đoàn trường'][i]} · ${['1 phút', '2 giờ', 'Hôm qua'][i]}</em></li>`).join('')}</ul>`
      : D.posts.filter((p) => !p.cfs).slice(0, 2).map((p) => card({ ...p, author: 'me' })).join('')}</div>
    <section class="settings">
      <h3>Cài đặt</h3>
      ${setGroup('Tài khoản', [['user', 'Thông tin cá nhân', 'Tên, lớp, ngày sinh'], ['lock', 'Mật khẩu & passkey', '2 passkey'], ['device', 'Thiết bị đăng nhập', '3 thiết bị']])}
      ${setGroup('Riêng tư & an toàn', [['mask', 'Ẩn danh mặc định khi đăng confession', '', 'sw-on'], ['chat', 'Ai được nhắn tin cho tôi', 'Bạn cùng trường'], ['shield', 'Danh sách chặn', '2 người'], ['eye', 'Hiện trạng thái hoạt động', '', 'sw']])}
      ${setGroup('Thông báo', [['bell', 'Thông báo đẩy', 'Bật'], ['clock', 'Nhắc tiết học', 'Trước 5 phút'], ['moon', 'Không làm phiền', '22:00 – 06:00']])}
      ${setGroup('Giao diện', [['sun', 'Chế độ tối', '', 'dark'], ['layers', 'Cỡ chữ', 'Vừa']])}
      ${setGroup('Khác', [['shield', 'Bảng kiểm duyệt', 'Bạn là Mod khối 11', 'mod'], ['help', 'Trợ giúp & góp ý', ''], ['file', 'Điều khoản & quyền riêng tư', '']])}
      <button class="logout" data-go="auth">${icon('logout')} Đăng xuất</button>
      <p class="muted sm center">LTT Hub 1.0 · Phòng mẫu</p>
    </section>`, { title: 'Tôi', noTop: false, actions: `<button class="iconbtn" data-dark aria-label="Sáng tối">${icon('moon')}</button><button class="iconbtn" aria-label="Cài đặt" data-toast="Cài đặt ở cuối trang">${icon('settings')}</button>` }),

  mod: () => shell('mod', `
    <p class="mod-note">${icon('shield')} Mod không bao giờ thấy danh tính người đăng ẩn danh. Mọi thao tác được ghi nhật ký.</p>
    <div class="kpis">${D.admin.kpis.map((k) => `<div class="kpi ${k.warn ? 'warn' : ''}"><em>${k.label}</em><b>${k.value}</b><span>${k.delta}</span></div>`).join('')}</div>
    <div class="chips">${['Chờ duyệt 23', 'Bị báo cáo 7', 'Đã xử lý'].map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
    <ul class="queue">${D.admin.queue.map((q) => `<li class="${q.risk ? 'risk' : ''}"><div class="q-top"><span class="tag sm">${q.kind} #${q.id}</span>${q.risk ? `<span class="tag sm red">${icon('flag')} ${q.flags} báo cáo · nêu tên người thật</span>` : ''}<em>${q.age}</em></div><p>${esc(q.text)}</p><div class="q-act"><button class="btn sm" data-toast="Đã duyệt">${icon('check')} Duyệt</button><button class="btn sm ghost" data-toast="Đã gỡ và báo người đăng">${icon('close')} Gỡ</button><button class="txtbtn" data-toast="Chuyển admin tổng">Chuyển lên</button></div></li>`).join('')}</ul>`,
    { title: 'Kiểm duyệt', back: 'me', crumb: 'Mod khối 11', rail: false }),
};

function group(title, ic, items) {
  return `<section class="xgroup"><h2>${icon(ic)} ${title}</h2><div class="xg">${items.map(([go, i2, t, s, tone, tst]) => `<button class="xt" ${go ? `data-go="${go}"` : `data-toast="${tst}"`} style="--note:var(--n-${tone})"><span class="xt-ic">${icon(i2)}</span><span><b>${t}</b><em>${s}</em></span>${icon('next', 'chev')}</button>`).join('')}</div></section>`;
}

function stars(v) {
  return `<span class="stars" style="--v:${(v / 5) * 100}%" aria-label="${v} trên 5 sao">${icon('star').repeat(5)}<span class="fill">${icon('star').repeat(5)}</span></span>`;
}

function anonAv(c) { return c.op ? `<span class="av anon op">${icon('mask')}</span>` : `<span class="av anon">${icon('mask')}</span>`; }

function cmt(c) {
  const name = c.author ? esc(D.user(c.author).name) : esc(c.anon);
  return `<li class="cm"><div class="cm-main">${c.author ? av(c.author) : anonAv(c)}<div class="cm-b"><p><b>${name}</b>${c.op ? ' <span class="opb">Tác giả</span>' : ''} ${esc(c.text)}</p><span class="cm-meta">${c.time} · <button data-like class="lk">Thích <b>${c.likes}</b></button> · <button>Trả lời</button></span></div></div></li>`;
}

function convo() {
  return `<header class="cv-h">${av('u2')}<div><b>Ngọc Anh</b><em>Đang hoạt động</em></div><button class="iconbtn" aria-label="Thông tin" data-toast="Thông tin cuộc trò chuyện">${icon('more')}</button></header>
    <div class="msgs">${D.thread.map((m, i, a) => `${m.time ? `<p class="mt">${m.time}</p>` : ''}<div class="msg ${m.from === 'me' ? 'me' : ''} ${a[i + 1]?.from === m.from ? 'grp' : ''}"><span>${esc(m.text)}</span></div>`).join('')}
      <div class="msg"><span class="note-msg hand">Gửi lại tờ note ôn Văn nè, nhớ đọc trước nha</span></div>
      <div class="msg typing"><span><i></i><i></i><i></i></span></div></div>
    <div class="cbox"><button class="iconbtn" aria-label="Ảnh">${icon('image')}</button><input placeholder="Nhắn tin…" aria-label="Tin nhắn"><button class="iconbtn send" data-toast="Đã gửi" aria-label="Gửi">${icon('send')}</button></div>`;
}

function setGroup(title, rows) {
  return `<div class="sg"><p class="sg-t">${title}</p>${rows.map(([ic, l, v, kind]) => {
    if (kind === 'sw' || kind === 'sw-on') return `<label class="srow">${icon(ic)}<span>${l}</span><span class="sw"><input type="checkbox" ${kind === 'sw-on' ? 'checked' : ''}><i></i></span></label>`;
    if (kind === 'dark') return `<label class="srow">${icon(ic)}<span>${l}</span><span class="sw"><input type="checkbox" data-darksw ${document.documentElement.classList.contains('dark') ? 'checked' : ''}><i></i></span></label>`;
    return `<button class="srow" ${kind === 'mod' ? 'data-go="mod"' : `data-toast="${l}"`}>${icon(ic)}<span>${l}</span><em>${v}</em>${icon('next', 'chev')}</button>`;
  }).join('')}</div>`;
}

/* ---------- Tương tác riêng từng màn ---------- */

function mount(screen, ctx) {
  installReactions();
  const $ = (s) => document.querySelector(s);
  const on = (sel, ev, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
  const rerender = () => ctx.render(false);

  on('[data-ftab]', 'click', (e) => { feedTab = Number(e.currentTarget.dataset.ftab); $('.ftabs').style.setProperty('--at', feedTab); document.querySelectorAll('[data-ftab]').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.ftab) === feedTab))); });
  on('[data-mtab]', 'click', (e) => { meTab = Number(e.currentTarget.dataset.mtab); rerender(); });
  on('[data-day]', 'click', (e) => { tkbDay = e.currentTarget.dataset.day; rerender(); });
  on('[data-ffilter]', 'click', (e) => { foodFilter = e.currentTarget.dataset.ffilter; rerender(); });
  on('[data-food]', 'click', (e) => {
    foodActive = Number(e.currentTarget.dataset.food);
    document.querySelectorAll('[data-food]').forEach((el) => el.classList.toggle('on', Number(el.dataset.food) === foodActive));
    document.querySelector(`.fcard[data-food="${foodActive}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  });
  on('[data-seg]', 'click', (e) => { chatSeg = e.currentTarget.dataset.seg; ctx.state.params = {}; rerender(); });
  on('[data-darksw]', 'change', () => document.querySelector('[data-dark]')?.click());

  if (screen === 'auth') {
    on('[data-auth]', 'click', (e) => { authMode = e.currentTarget.dataset.auth; rerender(); });
    on('[data-eye]', 'click', (e) => { e.preventDefault(); const pw = $('#pw'); pw.type = pw.type === 'password' ? 'text' : 'password'; e.currentTarget.classList.toggle('on'); });
    on('#em', 'input', (e) => e.currentTarget.closest('.fl').classList.toggle('ok', /^[^@\s]+@ltt\.edu\.vn$/.test(e.currentTarget.value)));
    on('[data-submit]', 'click', (e) => { const b = e.currentTarget; b.classList.add('loading'); b.innerHTML = '<span class="spin"></span>'; setTimeout(() => ctx.go('home'), 700); });
    const code = [...document.querySelectorAll('.code input')];
    code.forEach((inp, i) => inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase(); if (inp.value && code[i + 1]) code[i + 1].focus(); }));
  }

  if (screen === 'teachers') {
    on('[data-star]', 'click', (e) => { const s = Number(e.currentTarget.dataset.star); document.querySelectorAll('[data-star]').forEach((b) => b.classList.toggle('on', Number(b.dataset.star) <= s)); });
  }

  if (screen === 'confession') {
    const reel = $('#reel');
    reel?.focus({ preventScroll: true });
    reel?.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, j: 1, PageDown: 1, ArrowUp: -1, k: -1, PageUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      reel.scrollBy({ top: d * reel.clientHeight, behavior: reduced() ? 'auto' : 'smooth' });
    });
  }

  if (screen === 'compose') {
    const ta = $('.note-edit textarea');
    ta?.addEventListener('input', () => { $('#cnt').textContent = ta.value.length; });
    on('[data-mood]', 'click', (e) => {
      if (!e.currentTarget.matches('button')) return;
      composeMood = e.currentTarget.dataset.mood;
      $('.note-edit').style.setProperty('--note', MOODS[composeMood]);
      document.querySelectorAll('.moods [data-mood]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mood === composeMood)));
    });
    on('[data-topic]', 'click', (e) => { document.querySelectorAll('[data-topic]').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); $('#topicLbl').textContent = e.currentTarget.dataset.topic; });
    on('[data-ttl]', 'click', (e) => document.querySelectorAll('[data-ttl]').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', String(b === e.currentTarget)); }));
    on('[data-ident]', 'click', (e) => document.querySelectorAll('[data-ident]').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', String(b === e.currentTarget)); }));
    on('[data-send]', 'click', () => {
      const c = $('.compose');
      if (reduced()) { toast('Đã gửi · chờ duyệt'); ctx.go('confession'); return; }
      c.classList.add('sending');
      setTimeout(() => { toast('Đã gửi · thường được duyệt trong 15 phút'); ctx.go('confession'); }, 1500);
    });
  }

  if (screen === 'chat' || screen === 'dm') {
    const m = $('.convo .msgs');
    if (m) m.scrollTop = m.scrollHeight;
  }
}

// Phím "/" mở tìm kiếm ở Khám phá.
addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input,textarea')) {
    const s = document.querySelector('.search input');
    if (s) { e.preventDefault(); s.focus(); }
  }
});

boot({ screens: S, mount });
