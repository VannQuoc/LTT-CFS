import { boot, icon, esc, av, n, spark, D, toast, reduced } from '../../shared/kit.js';

const TABS = [['feed', 'Khám phá', 'sparkle'], ['campus', 'Trường', 'calendar'], ['chat', 'Tin nhắn', 'chat'], ['profile', 'Bạn', 'user']];
const GRAD = { peach: '24 95% 70%', sky: '210 95% 70%', mint: '160 70% 60%', lilac: '270 90% 75%', lemon: '48 95% 65%' };
const deck = D.cfsOnly();

const aurora = `<div class="aurora" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`;

function shell(active, title, body, opts = {}) {
  return `${aurora}
  <div class="app">
    <aside class="sidebar glass">
      <div class="logo"><span class="glyph">${icon('mask')}</span><b>LTT</b></div>
      ${TABS.map(([id, l, ic]) => `<button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}">${icon(ic)}<span>${l}</span></button>`).join('')}
      <button data-go="compose" class="side-new">${icon('plus')}<span>Viết bài</span></button>
      <button data-go="admin" class="side-adm">${icon('shield')}<span>Quản trị</span></button>
    </aside>
    <main class="main">
      <header class="large">
        ${opts.back ? `<button class="round glass" data-go="${opts.back}" aria-label="Quay lại">${icon('back')}</button>` : ''}
        <h1>${title}</h1>
        <div class="tools"><button class="round glass" data-dark aria-label="Sáng tối">${icon('moon')}</button><button class="round glass" data-go="profile" aria-label="Thông báo">${icon('bell')}<i></i></button></div>
      </header>
      ${body}
    </main>
    ${opts.rail ?? ''}
    <nav class="capsule glass" aria-label="Điều hướng">
      ${TABS.map(([id, l, ic], i) => `<button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}" style="--i:${i}">${icon(ic)}<span>${l}</span></button>`).join('')}
      <span class="indicator" style="--at:${Math.max(0, TABS.findIndex(([id]) => id === active))}"></span>
    </nav>
    <button class="compose-fab" data-go="compose" aria-label="Viết bài">${icon('plus')}</button>
  </div>`;
}

const card = (p, i) => `<article class="dcard" style="--g:${GRAD[p.mood]};--i:${i}" data-id="${p.id}">
  <div class="dc-top"><span class="chip glass">${icon('mask')} Ẩn danh</span><span class="chip glass">${p.topic}</span></div>
  <p>${esc(p.text)}</p>
  <div class="dc-foot"><span>#CFS ${p.id}</span><span>${p.time} trước · ${n(p.likes)} thương</span></div>
  <span class="stamp like">THƯƠNG</span><span class="stamp skip">LƯỚT</span>
</article>`;

const rail = `<aside class="rail glass">
  <h3>Đang được nhắc tới</h3>
  ${D.trending.map((t, i) => `<div class="trend"><span>${i + 1}</span><b>${t}</b><em>${[1240, 860, 512, 330, 210][i]} bài</em></div>`).join('')}
  <h3>Tiết sau</h3>
  <div class="ring-mini"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" class="p" style="--p:60"/></svg><div><b>${D.timetable.next.subject}</b><span>${D.timetable.next.room} · ${D.timetable.next.inMin} phút nữa</span></div></div>
</aside>`;

const S = {
  splash: () => `${aurora}<div class="splash" data-go="landing"><div class="sp-glyph glass">${icon('mask')}</div><h1>LTT Confession</h1><p>Nói điều chưa nói</p></div>`,

  landing: () => `${aurora}
    <div class="land">
      <header class="l-nav glass"><div class="logo"><span class="glyph">${icon('mask')}</span><b>LTT</b></div><nav><a href="#">Tính năng</a><a href="#">An toàn</a><a href="#">Cộng đồng</a></nav><button class="pill-btn" data-go="auth">Đăng nhập</button></header>
      <section class="l-hero">
        <span class="badge glass">${icon('sparkle')} Mới · Lướt confession như lướt ảnh</span>
        <h1>Mọi bí mật của<br><span class="grad">Lý Tự Trọng</span></h1>
        <p>Một nơi ấm áp để kể chuyện, ẩn danh khi cần, và biết hôm nay trường mình có gì.</p>
        <div class="l-cta"><button class="pill-btn big" data-go="auth">Bắt đầu miễn phí</button><button class="pill-btn big ghost" data-go="feed">${icon('play')} Xem thử</button></div>
      </section>
      <div class="phone" id="phone"><div class="phone-in">${deck.slice(0, 3).map(card).join('')}</div></div>
      <section class="l-feats">${[['mask', 'Ẩn danh đúng nghĩa', 'Không ai thấy tên bạn, kể cả người quản trị.'], ['calendar', 'Thời khoá biểu sống', 'Đếm ngược tới tiết sau, nhắc đổi phòng.'], ['star', 'Đánh giá thầy cô', 'Ẩn danh, có kiểm duyệt, công bằng.'], ['map', 'Bản đồ ăn uống', 'Quán quanh trường, giá và giờ mở.']].map(([ic, t, d]) => `<div class="feat glass">${icon(ic)}<h3>${t}</h3><p>${d}</p></div>`).join('')}</section>
    </div>`,

  auth: () => `${aurora}
    <div class="auth"><div class="auth-card glass">
      <div class="sp-glyph glass small">${icon('mask')}</div>
      <h1>Chào mừng trở lại</h1><p class="sub">Đăng nhập bằng email trường để tiếp tục.</p>
      <label class="field glass">${icon('mail')}<input value="quocvan@ltt.edu.vn" aria-label="Email"></label>
      <label class="field glass">${icon('lock')}<input type="password" value="••••••••" aria-label="Mật khẩu"></label>
      <button class="pill-btn big wide" data-go="feed">Tiếp tục</button>
      <div class="sep"><span>hoặc</span></div>
      <button class="pill-btn big wide ghost" data-go="feed">${icon('shield')} Dùng passkey</button>
      <p class="sub sm">Chưa có tài khoản? <a href="#" data-go="feed">Tạo bằng mã lớp</a></p>
    </div></div>`,

  feed: () => shell('feed', 'Khám phá', `
    <div class="stories">${D.stories.map((s) => `<button class="ring ${s.seen ? 'seen' : ''}" data-toast="Tin của ${esc(s.label)}">${s.own ? `<span class="av me-add">${icon('plus')}</span>` : av(s.user)}<span>${esc(s.label.split(' ').pop())}</span></button>`).join('')}</div>
    <div class="segmented glass" role="tablist"><button class="on" data-toggle="on">Lướt thẻ</button><button data-go="post" data-id="p2">Dòng thời gian</button><button data-toast="Đang theo dõi">Theo dõi</button></div>
    <div class="deck" id="deck">${deck.slice(0, 4).reverse().map((p, i, a) => card(p, a.length - 1 - i)).join('')}</div>
    <div class="deck-actions">
      <button class="act glass" data-swipe="-1" aria-label="Lướt qua">${icon('close')}</button>
      <button class="act glass sm" data-go="post" data-id="1286" aria-label="Bình luận">${icon('comment')}</button>
      <button class="act glass big" data-swipe="1" aria-label="Thương">${icon('heart')}</button>
      <button class="act glass sm" data-toast="Đã lưu" aria-label="Lưu">${icon('bookmark')}</button>
      <button class="act glass" data-toast="Đã chia sẻ" aria-label="Chia sẻ">${icon('share')}</button>
    </div>
    <p class="hint">Kéo thẻ sang phải để thương, sang trái để lướt</p>`, { rail }),

  compose: () => shell('feed', 'Khám phá', `
    <div class="deck dim">${deck.slice(0, 2).map(card).join('')}</div>
    <div class="scrim" data-go="feed"></div>
    <section class="sheet glass" id="sheet" role="dialog" aria-label="Viết bài">
      <span class="grabber"></span>
      <header><button class="txtbtn" data-go="feed">Huỷ</button><b>Bài mới</b><button class="pill-btn sm" data-go="feed" data-toast="Đã gửi · chờ duyệt">Đăng</button></header>
      <div class="who"><span class="named">${av('me')}<b>Quốc Văn</b></span><span class="masked"><span class="av mask">${icon('mask')}</span><b>Một người bạn</b></span><span class="aud glass">${icon('users')} Toàn trường</span></div>
      <textarea aria-label="Nội dung" placeholder="Bạn đang nghĩ gì?">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2…</textarea>
      <div class="tools-row"><button class="round glass">${icon('image')}</button><button class="round glass">${icon('poll')}</button><button class="round glass">${icon('pin')}</button><span class="count"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15"/><circle cx="18" cy="18" r="15" class="p" style="--p:12"/></svg></span></div>
      <label class="switchrow glass"><span class="sw-ic">${icon('mask')}</span><span><b>Đăng ẩn danh</b><em>Tên và ảnh của bạn sẽ được giấu với mọi người</em></span>
        <input type="checkbox" role="switch" onchange="document.getElementById('sheet').classList.toggle('anon', this.checked)"><i class="ios"></i></label>
    </section>`),

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    const anon = p.cfs;
    return shell('feed', anon ? `#CFS ${p.id}` : 'Bài viết', `
      <article class="detail glass" style="--g:${GRAD[p.mood] ?? '220 80% 70%'}">
        <header>${anon ? `<span class="av mask">${icon('mask')}</span><div><b>Ẩn danh</b><span>${p.topic} · ${p.time} trước</span></div>` : `${av(p.author)}<div><b>${esc(D.user(p.author).name)}</b><span>${p.time} trước</span></div>`}</header>
        <p>${esc(p.text)}</p>
        ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v]) => `<div class="opt glass"><span style="--v:${v}%"></span><b>${o}</b><em>${v}%</em></div>`).join('')}</div>` : ''}
        <div class="react-bar glass">${D.reactions.map(([ic, l]) => `<button data-like aria-label="${l}">${icon(ic)}</button>`).join('')}<span>${n(p.likes)}</span></div>
      </article>
      <h2 class="sec">Bình luận <span>${p.comments}</span></h2>
      <ul class="comments">${D.comments[1286].map((m, i) => `<li class="glass" style="--i:${i}">${m.author ? av(m.author) : `<span class="av mask">${icon('mask')}</span>`}<div><b>${esc(m.author ? D.user(m.author).name : m.anon)}${m.op ? ' <em class="op">Tác giả</em>' : ''}</b><p>${esc(m.text)}</p><span>${m.time} · <button data-like class="lk">${icon('heart')}<b>${m.likes}</b></button></span></div></li>`).join('')}</ul>
      <div class="composer-bar glass"><span class="av mask">${icon('mask')}</span><input placeholder="Bình luận ẩn danh…" aria-label="Bình luận"><button class="round send">${icon('up')}</button></div>`, { back: 'feed', rail });
  },

  chat: () => shell('chat', 'Tin nhắn', `
    <div class="chatlay">
      <div class="convlist">
        <label class="search glass">${icon('search')}<input placeholder="Tìm" aria-label="Tìm"></label>
        ${D.chats.map((c, i) => `<div class="conv ${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}${c.online ? '<i class="online"></i>' : ''}<div><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span>${esc(c.last)}</span></div><em>${c.time}</em>${c.unread ? `<i class="un">${c.unread}</i>` : ''}</div>`).join('')}
      </div>
      <div class="room glass">
        <header>${av('u2')}<div><b>Ngọc Anh</b><span>Đang hoạt động</span></div><button class="round glass">${icon('phone')}</button></header>
        <div class="bubbles">${D.thread.map((m, i) => `<p class="${m.from === 'me' ? 'me' : ''}" style="--i:${i}">${esc(m.text)}</p>`).join('')}<p class="typing"><i></i><i></i><i></i></p></div>
        <div class="composer-bar glass"><button class="round">${icon('plus')}</button><input placeholder="iMessage của LTT" aria-label="Tin nhắn"><button class="round send">${icon('up')}</button></div>
      </div>
    </div>`),

  campus: () => {
    const tt = D.timetable;
    return shell('campus', 'Hôm nay', `
      <div class="widgets">
        <section class="w-next glass"><div class="pring"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" class="p" style="--p:60"/></svg><b>${tt.next.inMin}<small>phút</small></b></div><div><span>Tiết sau</span><h2>${tt.next.subject}</h2><p>${tt.next.room}<br>${tt.next.teacher}</p></div></section>
        <section class="w-day glass"><div class="daychips">${D.days.map((d) => `<button class="${d === tt.today ? 'on' : ''}" data-toggle="on">${d}</button>`).join('')}</div>
          <ol class="timeline">${tt.periods.map((r) => `<li class="${r.p < 4 ? 'done' : r.p === 4 ? 'now' : ''}"><time>${r.at}</time><i></i><b>${esc(r[tt.today])}</b>${r.p === 4 ? '<span class="live">Sắp học</span>' : ''}</li>`).join('')}</ol></section>
      </div>
      <h2 class="sec">Thầy cô được yêu thích</h2>
      <div class="carousel">${D.teachers.map((t, i) => `<article class="tcard glass" style="--h:${[210, 160, 330, 30][i]}"><div class="t-top"><span class="av" style="--h:${[210, 160, 330, 30][i]}">${t.name.split(' ').pop()[0]}</span><b class="score">${t.rating}</b></div><h3>${esc(t.name)}</h3><span>${t.subject} · ${t.reviews} đánh giá</span><p>“${esc(t.quote)}”</p></article>`).join('')}</div>
      <h2 class="sec">Quanh trường</h2>
      <div class="mapbox glass"><div class="grid-map"></div><span class="you"></span>${D.food.map((f, i) => `<button class="gpin ${f.open ? '' : 'off'}" style="left:${f.x}%;top:${f.y}%;--i:${i}" data-toast="${esc(f.name)} · ${f.rating}★">${icon('food')}</button>`).join('')}
        <div class="placecard glass"><div><b>${D.food[1].name}</b><span>${D.food[1].kind} · ${D.food[1].price} · ${D.food[1].dist}</span></div><b class="rt">${icon('star')} ${D.food[1].rating}</b></div></div>`, { rail });
  },

  profile: () => shell('profile', 'Bạn', `
    <section class="me glass"><span class="bigring">${av('me')}</span><h2>${esc(D.me.name)}</h2><p>@${D.me.handle} · ${D.me.cls}</p><p class="bio">${esc(D.me.bio)}</p>
      <div class="mstats">${[['Bài viết', D.me.posts], ['Người theo dõi', D.me.followers], ['Đang theo dõi', D.me.following]].map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div></section>
    <h2 class="sec">Thông báo</h2>
    <ul class="group glass">${D.notifications.map((x) => `<li class="${x.unread ? 'un' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><em>${x.time}</em></li>`).join('')}</ul>
    <h2 class="sec">Cài đặt</h2>
    <ul class="group glass settings">${[['bell', 'Thông báo đẩy', 'Bật'], ['mask', 'Ẩn danh mặc định', 'Tắt'], ['eye', 'Ai xem được hồ sơ', 'Bạn bè'], ['moon', 'Giao diện', 'Tự động']].map(([ic, l, v]) => `<li><span class="sic">${icon(ic)}</span><p>${l}</p><em>${v} ${icon('next')}</em></li>`).join('')}</ul>`),

  admin: () => `${aurora}
    <div class="adm">
      <div class="window glass">
        <div class="traffic"><i></i><i></i><i></i><span>Bảng quản trị · LTT Confession</span></div>
        <div class="win-body">
          <nav class="adm-side">${[['grid', 'Tổng quan'], ['check', 'Hàng chờ duyệt'], ['flag', 'Báo cáo'], ['users', 'Người dùng'], ['settings', 'Cấu hình']].map(([ic, l], i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${icon(ic)}${l}</button>`).join('')}<button data-go="feed">${icon('back')}Về ứng dụng</button></nav>
          <div class="adm-main">
            <div class="kpis">${D.admin.kpis.map((k) => `<div class="kpi glass ${k.warn ? 'warn' : ''}"><span>${k.label}</span><b>${k.value}</b><em>${k.delta}</em>${spark(k.spark)}</div>`).join('')}</div>
            <section class="glass panel"><h3>Hàng chờ duyệt</h3><table><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Báo cáo</th><th></th></tr></thead><tbody>${D.admin.queue.map((q) => `<tr class="${q.risk ? 'risk' : ''}"><td>#${q.id}</td><td>${q.kind}</td><td>${esc(q.text)}</td><td>${q.flags || '–'}</td><td class="acts"><button class="ok" data-toast="Đã duyệt">${icon('check')}</button><button class="no" data-toast="Đã ẩn">${icon('close')}</button></td></tr>`).join('')}</tbody></table>
            <p class="note">${icon('lock')} Danh tính người đăng ẩn danh được mã hoá, không hiển thị trong bảng quản trị.</p></section>
          </div>
        </div>
      </div>
    </div>`,
};

function mountDeck() {
  const deckEl = document.getElementById('deck');
  if (!deckEl) return;
  const top = () => deckEl.querySelector('.dcard:last-child');
  const fling = (dir) => {
    const c = top(); if (!c) return;
    c.style.transition = 'transform .5s cubic-bezier(.2,.8,.2,1), opacity .5s';
    c.style.transform = `translate(${dir * 140}%, -10%) rotate(${dir * 24}deg)`;
    c.style.opacity = '0';
    if (dir > 0) toast('Đã thả thương');
    setTimeout(() => { c.remove(); deckEl.querySelectorAll('.dcard').forEach((x, i, a) => x.style.setProperty('--i', a.length - 1 - i)); if (!top()) deckEl.innerHTML = '<div class="empty glass">Bạn đã xem hết confession mới.<button class="pill-btn" data-go="feed">Tải lại</button></div>'; }, 420);
  };
  document.querySelectorAll('[data-swipe]').forEach((b) => b.addEventListener('click', () => fling(Number(b.dataset.swipe))));
  let sx = 0, dx = 0, drag = null;
  deckEl.addEventListener('pointerdown', (e) => { const c = e.target.closest('.dcard'); if (!c || c !== top()) return; drag = c; sx = e.clientX; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
  deckEl.addEventListener('pointermove', (e) => { if (!drag) return; dx = e.clientX - sx; drag.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`; drag.style.setProperty('--like', Math.max(0, dx / 120)); drag.style.setProperty('--skip', Math.max(0, -dx / 120)); });
  deckEl.addEventListener('pointerup', () => { if (!drag) return; const c = drag; drag = null; if (Math.abs(dx) > 100) fling(Math.sign(dx)); else { c.style.transition = 'transform .5s cubic-bezier(.3,1.6,.5,1)'; c.style.transform = ''; c.style.setProperty('--like', 0); c.style.setProperty('--skip', 0); } dx = 0; });
}

function mountParallax() {
  const ph = document.getElementById('phone');
  if (!ph || reduced()) return;
  addEventListener('pointermove', (e) => { const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; ph.style.transform = `perspective(1200px) rotateY(${x * -16}deg) rotateX(${y * 10}deg)`; });
}

boot({ screens: S, mount: (s) => { if (s === 'feed') mountDeck(); if (s === 'landing') mountParallax(); } });
