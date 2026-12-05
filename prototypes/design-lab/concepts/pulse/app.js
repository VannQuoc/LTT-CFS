// Pulse: concept gợi ý theo hướng X / Threads / TikTok / Facebook.
// Bảng tin dạng luồng (Threads), Confession cuộn dọc toàn màn (TikTok), thả cảm xúc nhấn giữ và tin dạng thẻ (Facebook),
// tìm kiếm và xu hướng (X). Cùng thanh 5 mục với LTT Hub để hai concept so sánh được.
import { boot, D, icon, esc, av, n, reduced } from '../../shared/kit.js';
import { reactBtn, rxSummary, installReactions } from '../../shared/rx.js';

const TABS = [['home', 'Trang chủ', 'home'], ['explore', 'Khám phá', 'search'], ['confession', 'Confession', 'mask'], ['chat', 'Tin nhắn', 'chat'], ['me', 'Tôi', 'user']];
const TAB_OF = { post: 'home', mod: 'me' };
const GRAD = { peach: [18, 340], sky: [205, 250], mint: [150, 190], lilac: [265, 300], lemon: [45, 15] };

let feed = 0;
let meTab = 0;

function nav(active) {
  return `<nav class="nav" aria-label="Điều hướng chính">
    <a class="n-logo" href="#" data-go="home" aria-label="Pulse">${icon('mask')}</a>
    ${TABS.map(([id, label, ic]) => `<button class="n-i ${id === 'confession' ? 'n-cfs' : ''} ${active === id ? 'on' : ''}" data-go="${id}" aria-label="${label}" ${active === id ? 'aria-current="page"' : ''}><span class="n-ic">${icon(ic)}</span><em>${label}</em>${id === 'chat' ? '<i class="pip">3</i>' : ''}</button>`).join('')}
    <button class="n-i n-more" data-go="mod" aria-label="Thêm"><span class="n-ic">${icon('settings')}</span></button>
  </nav>`;
}

function shell(screen, body, { head, aside = true, dark = false } = {}) {
  const tab = TAB_OF[screen] ?? screen;
  return `<div class="app ${dark ? 'is-dark' : ''}" data-screen="${screen}">
    ${nav(tab)}
    <div class="center">${head ? `<header class="head">${head}</header>` : ''}<main class="main">${body}</main></div>
    ${aside ? side() : ''}
  </div>`;
}

function side() {
  return `<aside class="aside">
    <label class="srch">${icon('search')}<input placeholder="Tìm trên Pulse" aria-label="Tìm"></label>
    <section class="box"><h3>Đang thịnh hành tại LTT</h3>${D.trending.map((t, i) => `<button class="tr"><em>${['Học tập', 'Sự kiện', 'Ẩm thực', 'Confession', 'Học tập'][i]} · Thịnh hành</em><b>${t}</b><span>${[3.1, 2.4, 1.8, 1.2, .9][i].toString().replace('.', ',')}k bài</span></button>`).join('')}</section>
    <section class="box"><h3>Gợi ý theo dõi</h3>${['u7', 'u4', 'u6'].map((u) => `<div class="sug">${av(u)}<span><b>${esc(D.user(u).name)}</b><em>@${D.user(u).handle}</em></span><button class="pill sm" data-toggle="on">Theo dõi</button></div>`).join('')}</section>
  </aside>`;
}

function who(p) {
  if (p.cfs) return { name: 'Ẩn danh', sub: `#${p.id}`, av: `<span class="av anon">${icon('mask')}</span>` };
  const u = D.user(p.author);
  return { name: u.name, sub: `@${u.handle}`, av: av(p.author), verified: u.verified };
}

function thread(p, { big = false, line = false, i = 0 } = {}) {
  const w = who(p);
  return `<article class="th ${big ? 'big' : ''} ${line ? 'line' : ''}" style="--i:${i}">
    <div class="th-l">${w.av}${line ? '<span class="tl"></span>' : ''}</div>
    <div class="th-r">
      <header><b>${esc(w.name)}</b>${w.verified ? `<span class="vf">${icon('verified')}</span>` : ''}<em>${w.sub} · ${p.time}</em>${p.cfs ? `<span class="tag">${p.topic}</span>` : ''}<button class="ib sm" aria-label="Tuỳ chọn">${icon('more')}</button></header>
      <p class="body" data-go="post" data-id="${p.id}">${esc(p.text)}</p>
      ${p.image ? `<div class="car"><div class="ph g1"><span>Sân khấu</span></div><div class="ph g2"><span>Tập dượt</span></div><div class="ph g3"><span>Hậu trường</span></div></div>` : ''}
      ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v], k) => `<button class="${k === 0 ? 'mine' : ''}" style="--v:${v}%"><span>${o}</span><em>${v}%</em></button>`).join('')}<p>1.284 lượt · còn 2 ngày</p></div>` : ''}
      ${p.id === 'p4' ? `<div class="quote">${av('u8', 'xs')}<b>Thảo Vy</b><p>Trà tắc căn tin tăng giá 2k rồi mọi người ơi</p></div>` : ''}
      <div class="bar">
        ${reactBtn(p.likes, { cls: 'b' })}
        <button class="b" data-go="post" data-id="${p.id}" aria-label="Trả lời">${icon('comment')}<b>${p.comments}</b></button>
        <button class="b" data-like aria-label="Đăng lại">${icon('repost')}<b>${p.shares}</b></button>
        <button class="b" data-toast="Đã sao chép liên kết" aria-label="Chia sẻ">${icon('send')}</button>
      </div>
      ${big ? '' : `<p class="meta">${rxSummary(p.likes)}${p.comments > 20 ? '<span class="dotsep"></span><span class="faces">' + ['u2', 'u5', 'u3'].map((u) => av(u, 'xs')).join('') + `</span><span>${p.comments} trả lời</span>` : ''}</p>`}
    </div>
  </article>`;
}

const S = {
  splash: () => `<div class="splash" data-go="auth"><div class="ripple"><i></i><i></i><i></i><span class="sp-logo">${icon('mask')}</span></div><h1>pulse<b>.</b></h1><p>Nhịp sống Lý Tự Trọng</p></div>`,

  auth: () => `<div class="auth">
    <div class="au-art" aria-hidden="true">${D.posts.slice(0, 6).map((p, i) => `<div class="au-c" style="--i:${i}">${who(p).av}<p>${esc(p.text.slice(0, 64))}…</p></div>`).join('')}</div>
    <section class="au-card">
      <span class="sp-logo sm">${icon('mask')}</span>
      <h1>Đăng nhập Pulse</h1>
      <button class="acct" data-go="home">${av('me')}<span><b>${esc(D.me.name)}</b><em>quocvan@ltt.edu.vn</em></span>${icon('next')}</button>
      <div class="or"><span>hoặc tài khoản khác</span></div>
      <label class="in"><input placeholder=" " value=""><span>Email trường</span></label>
      <label class="in"><input type="password" placeholder=" "><span>Mật khẩu</span></label>
      <button class="pill big wide" data-go="home">Đăng nhập</button>
      <button class="pill big wide ghost" data-go="home">${icon('shield')} Dùng passkey</button>
      <p class="fine">Chưa có tài khoản? <a href="#" data-toast="Nhập mã lớp">Đăng ký bằng mã lớp</a></p>
    </section>
  </div>`,

  home: () => shell('home', `
    <div class="stories">
      <button class="st add" data-toast="Tạo tin">${av('me')}<span class="plus">${icon('plus')}</span><em>Tạo tin</em></button>
      ${D.stories.slice(1).map((s) => `<button class="st ${s.seen ? 'seen' : ''}" style="--h:${s.tone}" data-toast="Tin của ${esc(s.label)}">${av(s.user)}<p>${esc(s.text)}</p><em>${esc(s.label)}</em></button>`).join('')}
    </div>
    <button class="new" data-toggle="open" data-target="#cmp">${av('me')}<span>Có gì mới không, ${esc(D.me.name.split(' ').pop())}?</span><span class="pill sm">Đăng</span></button>
    <div class="feed">${D.posts.slice(0, 9).map((p, i) => thread(p, { i })).join('')}</div>
    ${composer()}`, { head: `<div class="h-tabs" role="tablist" style="--at:${feed}">${['Dành cho bạn', 'Đang theo dõi'].map((x, i) => `<button role="tab" data-feed="${i}" aria-selected="${i === feed}">${x}</button>`).join('')}<i></i></div>` }),

  explore: () => shell('explore', `
    <label class="srch big">${icon('search')}<input placeholder="Tìm người, bài, quán, thầy cô" aria-label="Tìm"></label>
    <div class="x-chips">${['Cho bạn', 'Thịnh hành', 'Tiện ích', 'Nhóm', 'Sự kiện'].map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
    <section class="x-sec"><h2>Tiện ích trường</h2>
      ${list('Học tập', [['calendar', 'Thời khoá biểu', 'Tiết 4 · Hoá · còn 20 phút'], ['star', 'Đánh giá thầy cô', '1.240 đánh giá ẩn danh'], ['clock', 'Lịch thi', 'HK1 từ 16/12']])}
      ${list('Quanh trường', [['food', 'Bản đồ ăn vặt', '12 quán đang mở'], ['pin', 'Gửi xe', 'Dãy C còn 40 chỗ']])}
      ${list('Cộng đồng', [['users', 'Nhóm & CLB', '24 nhóm'], ['radio', 'LTT Radio', 'Đang phát · 312 người nghe'], ['book', 'Lưu bút', 'Mở vào ngày bế giảng']])}
    </section>
    <section class="x-sec"><h2>Thịnh hành</h2>${D.trending.map((t, i) => `<button class="tr row"><span class="no">${i + 1}</span><span><em>Thịnh hành tại LTT</em><b>${t}</b><em>${[3.1, 2.4, 1.8, 1.2, .9][i].toString().replace('.', ',')}k bài</em></span>${icon('more')}</button>`).join('')}</section>`),

  confession: () => shell('confession', `
    <div class="reel" id="reel" tabindex="0">${D.cfsOnly().map((p, i) => {
      const [a, b] = GRAD[p.mood ?? 'peach'];
      return `<section class="clip" style="--a:${a};--b:${b}">
        <div class="clip-bg"></div>
        <div class="clip-txt"><span class="q">“</span><p>${esc(p.text)}</p></div>
        <div class="rail">
          <span class="r-av"><span class="av anon">${icon('mask')}</span><i>${icon('plus')}</i></span>
          ${reactBtn(p.likes, { cls: 'r' })}
          <button class="r" data-toggle="open" data-target="#cs" aria-label="Bình luận">${icon('comment')}<b>${p.comments}</b></button>
          <button class="r" data-like aria-label="Lưu">${icon('bookmark')}<b>${n(p.likes / 3 | 0)}</b></button>
          <button class="r" data-toast="Đã sao chép liên kết" aria-label="Chia sẻ">${icon('share')}<b>${p.shares}</b></button>
        </div>
        <div class="cap"><b>Ẩn danh · #${p.id}</b><p>#${p.topic.toLowerCase().replace(/[^a-zà-ỹ0-9]/g, '')} #lttconfession · ${p.time} trước</p><div class="snd">${icon('music')}<span><i>Lo-fi sân trường · âm thanh gốc · Lo-fi sân trường · âm thanh gốc ·</i></span></div></div>
        <div class="prog"><i style="--d:${8 + i}s"></i></div>
      </section>`;
    }).join('')}</div>
    <div class="reel-top"><button class="on">Dành cho bạn</button><button>Mới nhất</button><button class="ib" data-go="explore" aria-label="Tìm">${icon('search')}</button></div>
    <div class="csheet" id="cs"><div class="scrim" data-toggle="open" data-target="#cs"></div><section role="dialog" aria-label="Bình luận"><header><b>47 bình luận</b><button class="ib" data-toggle="open" data-target="#cs" aria-label="Đóng">${icon('close')}</button></header>
      <ul>${D.comments[1286].map((c) => `<li>${c.author ? av(c.author, 'xs') : `<span class="av anon xs">${icon('mask')}</span>`}<div><b>${esc(c.author ? D.user(c.author).name : c.anon)}${c.op ? ' <span class="opb">Tác giả</span>' : ''}</b><p>${esc(c.text)}</p><em>${c.time} · Trả lời</em></div><button class="lk" data-like>${icon('heart')}<b>${c.likes}</b></button></li>`).join('')}</ul>
      <div class="cin">${av('me', 'xs')}<input placeholder="Thêm bình luận…" aria-label="Bình luận"><button data-toggle="on" class="mk" aria-label="Ẩn danh">${icon('mask')}</button></div></section></div>
    <button class="rfab" data-toggle="open" data-target="#cmp" aria-label="Viết confession">${icon('plus')}</button>
    ${composer(true)}`, { aside: false, dark: true }),

  post: (ctx) => {
    const p = D.findPost(ctx.state.params.id ?? 1286);
    const c = D.comments[1286];
    return shell('post', `
      ${thread(p, { big: true })}
      <div class="stat-line">${rxSummary(p.likes)}<span>${p.comments} trả lời · ${p.shares} lượt đăng lại</span></div>
      <div class="replies-h"><b>Trả lời</b><button data-toast="Sắp xếp">Hay nhất ${icon('filter')}</button></div>
      ${reply(c[0], false)}
      ${reply(c[1], true)}${reply(c[2], true, true)}${reply(c[3], false, true)}
      <div class="rbox">${av('me', 'xs')}<input placeholder="Trả lời Ẩn danh…" aria-label="Trả lời"><button class="mk" data-toggle="on" aria-label="Trả lời ẩn danh">${icon('mask')}</button><button class="pill sm" data-toast="Đã đăng">Đăng</button></div>`,
      { head: `<button class="ib" data-go="home" aria-label="Quay lại">${icon('back')}</button><b class="h-t">Luồng</b><span class="h-sp"></span>` });
  },

  chat: () => shell('chat', `
    <div class="ch">
      <section class="ch-list">
        <label class="srch">${icon('search')}<input placeholder="Tìm kiếm" aria-label="Tìm"></label>
        <div class="notes">${[['me', 'Thi xong rồi đi trà sữa?'], ['u2', 'Ôn Văn tới khuya'], ['u1', 'Ai rảnh đá bóng'], ['u6', 'Tập văn nghệ 19h'], ['u5', '']].map(([u, t]) => `<button class="nt">${t ? `<span class="bub">${esc(t)}</span>` : ''}${av(u)}<em>${u === 'me' ? 'Ghi chú của bạn' : esc(D.user(u).name.split(' ').pop())}</em></button>`).join('')}</div>
        <ul>${D.chats.map((c, i) => `<li><button class="ci ${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av grp" style="--h:${c.hue}">${c.initials}</span>`}${c.online ? '<i class="on-dot"></i>' : ''}<span class="cm"><b class="${c.unread ? 'un' : ''}">${esc(c.user ? D.user(c.user).name : c.group)}</b><em>${esc(c.last)} · ${c.time}</em></span>${c.unread ? '<i class="ud"></i>' : ''}</button></li>`).join('')}</ul>
      </section>
      <section class="ch-conv">
        <header>${av('u2')}<span><b>Ngọc Anh</b><em>Đang hoạt động</em></span><button class="ib" aria-label="Gọi">${icon('phone')}</button><button class="ib" aria-label="Thông tin">${icon('more')}</button></header>
        <div class="ms">${D.thread.map((m, i, a) => `<div class="m ${m.from === 'me' ? 'me' : ''} ${a[i + 1]?.from === m.from ? 'cont' : ''}"><span>${esc(m.text)}</span></div>`).join('')}<div class="m rx"><span>Mai học nhóm 7h ở thư viện nha</span><i>${icon('heart')}</i></div></div>
        <div class="cin">${icon('camera')}<input placeholder="Nhắn tin…" aria-label="Tin nhắn">${icon('image')}${icon('send')}</div>
      </section>
    </div>`, { head: `<b class="h-t">Tin nhắn</b><span class="h-sp"></span><button class="ib" aria-label="Tin nhắn mới">${icon('pen')}</button>`, aside: false }),

  me: () => shell('me', `
    <section class="pf">
      <div class="pf-top"><div><h1>${esc(D.me.name)}</h1><p>@${D.me.handle} <span class="chipx">Lớp ${D.me.cls}</span></p></div>${av('me', 'xl')}</div>
      <p class="pf-bio">${esc(D.me.bio)}</p>
      <p class="pf-f"><span class="faces">${['u2', 'u1', 'u6'].map((u) => av(u, 'xs')).join('')}</span>${D.me.followers} người theo dõi · ${D.me.following} đang theo dõi</p>
      <div class="pf-b"><button class="pill ghost" data-toast="Sửa hồ sơ">Sửa hồ sơ</button><button class="pill ghost" data-toast="Đã sao chép liên kết hồ sơ">Chia sẻ hồ sơ</button></div>
      <div class="pf-hl">${[['fire', `${D.me.streak} ngày`, 'Chuỗi'], ['trophy', `Lv ${D.me.level}`, 'Cấp độ'], ['star', '12', 'Đánh giá'], ['book', '14', 'Lưu bút']].map(([ic, v, l]) => `<div>${icon(ic)}<b>${v}</b><em>${l}</em></div>`).join('')}</div>
    </section>
    <div class="h-tabs four" role="tablist" style="--at:${meTab}">${['Luồng', 'Trả lời', 'Confession', 'Đã lưu'].map((x, i) => `<button role="tab" data-mt="${i}" aria-selected="${i === meTab}">${x}</button>`).join('')}<i></i></div>
    <div class="feed">${meTab === 2 ? `<p class="priv">${icon('lock')} Chỉ bạn thấy danh sách này. Người khác không biết confession nào là của bạn.</p>${D.cfsOnly().slice(1, 4).map((p) => thread(p)).join('')}` : D.posts.filter((p) => !p.cfs).slice(meTab, meTab + 3).map((p) => thread({ ...p, author: 'me' })).join('')}</div>`,
    { head: `<button class="ib" data-dark aria-label="Sáng tối">${icon('moon')}</button><span class="h-sp"></span><button class="ib" data-go="mod" aria-label="Cài đặt">${icon('settings')}</button>` }),

  mod: () => shell('mod', `
    <p class="priv">${icon('shield')} Mod và admin không thấy danh tính người đăng ẩn danh.</p>
    <div class="kp">${D.admin.kpis.map((k) => `<div><em>${k.label}</em><b>${k.value}</b><span class="${k.warn ? 'w' : ''}">${k.delta}</span></div>`).join('')}</div>
    <ul class="qq">${D.admin.queue.map((q) => `<li class="${q.risk ? 'risk' : ''}"><div><em>${q.kind} #${q.id} · ${q.age}${q.risk ? ` · ${q.flags} báo cáo` : ''}</em><p>${esc(q.text)}</p></div><button class="pill sm" data-toast="Đã duyệt">Duyệt</button><button class="pill sm ghost" data-toast="Đã gỡ">Gỡ</button></li>`).join('')}</ul>`,
    { head: `<button class="ib" data-go="me" aria-label="Quay lại">${icon('back')}</button><b class="h-t">Kiểm duyệt</b><span class="h-sp"></span>` }),
};

function list(title, rows) {
  return `<div class="lg"><p>${title}</p>${rows.map(([ic, t, s]) => `<button class="lr" data-toast="Mở ${t}"><span class="lr-ic">${icon(ic)}</span><span><b>${t}</b><em>${s}</em></span>${icon('next')}</button>`).join('')}</div>`;
}

function reply(c, line, nested = false) {
  const name = c.author ? esc(D.user(c.author).name) : esc(c.anon);
  return `<article class="th rp ${line ? 'line' : ''} ${nested ? 'nest' : ''}"><div class="th-l">${c.author ? av(c.author) : `<span class="av anon ${c.op ? 'op' : ''}">${icon('mask')}</span>`}${line ? '<span class="tl"></span>' : ''}</div>
    <div class="th-r"><header><b>${name}</b>${c.op ? '<span class="opb">Tác giả</span>' : ''}<em>${c.time}</em></header><p class="body">${esc(c.text)}</p>
    <div class="bar">${reactBtn(c.likes, { cls: 'b' })}<button class="b" aria-label="Trả lời">${icon('comment')}</button><button class="b" data-like aria-label="Đăng lại">${icon('repost')}</button></div></div></article>`;
}

function composer(cfs = false) {
  return `<div class="cmp" id="cmp"><div class="scrim" data-toggle="open" data-target="#cmp"></div><section role="dialog" aria-label="Bài mới">
    <header><button class="tb" data-toggle="open" data-target="#cmp">Huỷ</button><b>${cfs ? 'Confession mới' : 'Luồng mới'}</b><span></span></header>
    <div class="cm-row"><div class="th-l">${cfs ? `<span class="av anon">${icon('mask')}</span>` : av('me')}<span class="tl"></span>${av('me', 'xs')}</div>
      <div><b>${cfs ? 'Ẩn danh' : esc(D.me.name)}</b><textarea placeholder="${cfs ? 'Điều bạn chưa dám nói…' : 'Có gì mới?'}" aria-label="Nội dung"></textarea>
      <div class="tools">${['image', 'camera', 'poll', 'pin'].map((i) => `<button class="ib sm" aria-label="${i}">${icon(i)}</button>`).join('')}</div>
      <p class="add">Thêm vào luồng</p></div></div>
    <footer><label class="tg"><input type="checkbox" ${cfs ? 'checked' : ''}><i></i>${icon('mask')} Ẩn danh</label><button class="tg2" data-toast="Tự xoá sau 24 giờ">${icon('hourglass')} 24 giờ</button><button class="pill" data-toggle="open" data-target="#cmp" data-toast="Đã gửi · chờ duyệt">Đăng</button></footer>
  </section></div>`;
}

function mount(screen, ctx) {
  installReactions();
  document.querySelectorAll('[data-feed]').forEach((b) => b.addEventListener('click', () => { feed = Number(b.dataset.feed); document.querySelector('.h-tabs').style.setProperty('--at', feed); document.querySelectorAll('[data-feed]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); }));
  document.querySelectorAll('[data-mt]').forEach((b) => b.addEventListener('click', () => { meTab = Number(b.dataset.mt); ctx.render(false); }));
  if (screen === 'confession') {
    const reel = document.querySelector('#reel');
    reel.focus({ preventScroll: true });
    reel.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, j: 1, PageDown: 1, ArrowUp: -1, k: -1, PageUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      reel.scrollBy({ top: d * reel.clientHeight, behavior: reduced() ? 'auto' : 'smooth' });
    });
  }
}

boot({ screens: S, mount });
