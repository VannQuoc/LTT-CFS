import { boot, icon, esc, av, n, spark, D } from '../../shared/kit.js';

const tilt = (id) => ((String(id).split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 7) - 3) * 0.55;
const MOOD = { peach: 'var(--n-peach)', sky: 'var(--n-sky)', mint: 'var(--n-mint)', lilac: 'var(--n-lilac)', lemon: 'var(--n-lemon)' };

const TABS = [['feed', 'Bảng ghim', 'home'], ['campus', 'Ở trường', 'book'], ['chat', 'Thư tay', 'mail'], ['profile', 'Của tôi', 'user']];

function ribbons(active) {
  return `<nav class="ribbons" aria-label="Mục lục">${TABS.map(([id, label, ic], i) => `
    <button data-go="${id}" class="rib r${i}" aria-current="${id === active ? 'page' : 'false'}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>`;
}

function shell(active, title, body, extra = '') {
  return `
  <div class="book">
    <aside class="leftpage">
      <div class="brand"><span class="hand">Sổ tay</span> <b>LTT</b></div>
      <p class="hand muted">Mục lục</p>
      <ol class="toc">${TABS.map(([id, label], i) => `<li><button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}"><span class="hand">${label}</span><i></i><em>${i + 1}</em></button></li>`).join('')}
        <li><button data-go="compose"><span class="hand">Viết một mẩu</span><i></i><em>+</em></button></li>
        <li><button data-go="admin"><span class="hand">Sổ trực ban</span><i></i><em>★</em></button></li></ol>
      <div class="polas">${D.stories.slice(1, 4).map((s) => `<figure class="pola" style="--r:${tilt(s.id) * 2}deg;--tone:${s.tone}"><div></div><figcaption class="hand">${esc(s.label)}</figcaption></figure>`).join('')}</div>
    </aside>
    <section class="rightpage">
      <header class="top">
        <h1 class="hand">${title}</h1>
        <div class="top-act">
          <button class="iconbtn" data-go="profile" aria-label="Thông báo">${icon('bell')}<i class="dot"></i></button>
          <button class="iconbtn" data-dark aria-label="Đổi sáng tối">${icon('moon')}</button>
        </div>
      </header>
      ${body}
    </section>
    ${ribbons(active)}
    ${extra}
    <button class="fab" data-go="compose" aria-label="Viết bài">${icon('plus')}</button>
  </div>`;
}

function note(p, big = false) {
  if (p.cfs) {
    return `<article class="note ${big ? 'big' : ''}" style="--r:${tilt(p.id)}deg;--np:${MOOD[p.mood]}" data-go="post" data-id="${p.id}">
      <span class="tape"></span>
      <header><span class="hand tag">#CFS ${p.id}</span><span class="muted sm">${p.time}</span></header>
      <p>${esc(p.text)}</p>
      <footer><button data-like class="stamp">${icon('heart')}<b>${p.likes}</b></button><span class="sm muted">${icon('comment')} ${p.comments}</span>${p.hot ? '<span class="hand hot">đang hot!</span>' : ''}</footer>
    </article>`;
  }
  const u = D.user(p.author);
  return `<article class="card" data-go="post" data-id="${p.id}">
    <span class="clip"></span>
    <header>${av(p.author)}<div><span><b>${esc(u.name)}</b>${u.verified ? icon("verified", "ver") : ""}</span><span class="sm muted">${esc(u.cls)} · ${p.time}</span></div>${p.pinned ? `<span class="hand pinned">ghim</span>` : ''}</header>
    <p>${esc(p.text)}</p>
    ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v]) => `<div class="opt"><span style="width:${v}%"></span><b>${o}</b><em>${v}%</em></div>`).join('')}</div>` : ''}
    ${p.image ? '<div class="sketch-img" aria-hidden="true"><svg viewBox="0 0 300 120"><path d="M10 110 L60 50 L100 80 L150 30 L200 90 L240 60 L290 110" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="240" cy="30" r="12" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>' : ''}
    <footer><button data-like>${icon('heart')}<b>${p.likes}</b></button><span>${icon('comment')} ${p.comments}</span><span>${icon('share')} ${p.shares}</span></footer>
  </article>`;
}

const S = {
  splash: () => `
    <div class="splash" data-go="landing">
      <svg class="sig" viewBox="0 0 260 120" aria-label="LTT">
        <path d="M30 20 C 28 50, 26 80, 30 100 C 50 98, 70 97, 90 99" />
        <path d="M110 22 C 140 20, 170 20, 196 22 M152 22 C 150 50, 150 80, 152 102" />
        <path d="M180 40 C 200 38, 225 38, 248 40 M214 40 C 212 62, 212 84, 214 104" />
      </svg>
      <p class="hand">đang mở sổ…</p>
      <span class="pencil" aria-hidden="true"></span>
    </div>`,

  landing: () => `
    <div class="landing">
      <header class="l-top"><div class="brand"><span class="hand">Sổ tay</span> <b>LTT</b></div><button class="btn ghost" data-go="auth">Đăng nhập</button></header>
      <section class="l-hero">
        <p class="hand kicker">dành riêng cho học sinh Lý Tự Trọng</p>
        <h1>Những điều chưa nói,<br><span class="mark">viết vào đây.</span></h1>
        <p class="lede">Confession ẩn danh, bảng tin của trường, thời khoá biểu, review thầy cô và quán ăn quanh cổng. Tất cả trong một cuốn sổ chung.</p>
        <div class="l-cta"><button class="btn" data-go="auth">Mở sổ của bạn ${icon('arrow')}</button><span class="hand muted">2.184 bạn đang viết</span></div>
      </section>
      <section class="wall" aria-hidden="true">
        ${D.cfsOnly().slice(0, 5).map((p, i) => `<div class="note mini w${i}" style="--r:${tilt(p.id) * 3}deg;--np:${MOOD[p.mood]}"><span class="tape"></span><span class="hand tag">#CFS ${p.id}</span><p>${esc(p.text.slice(0, 82))}…</p></div>`).join('')}
      </section>
      <section class="l-feats">
        ${[['mask', 'Ẩn danh thật', 'Tên bạn được gấp kín trong phong thư. Không ai, kể cả admin, nhìn thấy.'], ['calendar', 'Thời khoá biểu', 'Biết ngay tiết sau học gì, phòng nào, ai dạy.'], ['food', 'Quán quanh trường', 'Bản đồ vẽ tay, review thật từ chính các bạn.']].map(([ic, t, d], i) => `<div class="feat f${i}">${icon(ic)}<h3 class="hand">${t}</h3><p>${d}</p></div>`).join('')}
      </section>
    </div>`,

  auth: () => `
    <div class="auth">
      <div class="libcard">
        <div class="lc-head"><span class="hand">Thẻ thư viện</span><b>LTT · 2026</b></div>
        <h1 class="hand">Chào bạn quay lại!</h1>
        <label>Email trường<input type="email" value="quocvan@ltt.edu.vn" autocomplete="off"></label>
        <label>Mật khẩu<input type="password" value="••••••••"></label>
        <button class="btn wide" data-go="feed">Đăng nhập</button>
        <div class="or hand">hoặc</div>
        <button class="btn ghost wide" data-go="feed">${icon('mail')} Gửi mã vào email</button>
        <p class="sm muted">Chưa có thẻ? <a href="#" data-go="feed">Đăng ký bằng mã lớp</a></p>
        <div class="lc-stamp hand">ĐÃ DUYỆT</div>
      </div>
    </div>`,

  feed: () => shell('feed', 'Bảng ghim hôm nay', `
    <div class="stories">${D.stories.map((s) => `<button class="st ${s.seen ? 'seen' : ''}" style="--r:${tilt(s.id) * 2}deg;--tone:${s.tone ?? 40}" data-toast="Mở tin của ${esc(s.label)}">${s.own ? `<span class="st-add">${icon('plus')}</span>` : av(s.user)}<span class="hand">${esc(s.label)}</span></button>`).join('')}</div>
    <div class="tabsline">${D.tabs.map((t, i) => `<button class="hand ${i === 0 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div>
    <div class="board">${D.posts.map((p) => note(p)).join('')}</div>`),

  compose: () => shell('feed', 'Viết một mẩu', `
    <div class="composer" id="cmp">
      <div class="envelope" aria-hidden="true"><div class="flap"></div><div class="seal">${icon('mask')}</div></div>
      <div class="indexcard">
        <div class="ic-head"><span class="hand who"><span class="named">${av('me')} Quốc Văn · 11A3</span><span class="anon">Một bạn giấu tên</span></span><span class="sm muted">0/2000</span></div>
        <textarea aria-label="Nội dung" placeholder="Hôm nay có chuyện gì muốn kể không…">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2…</textarea>
        <div class="chips">${D.topics.map((t, i) => `<button class="chip hand ${i === 1 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div>
      </div>
      <label class="fold">
        <input type="checkbox" onchange="document.getElementById('cmp').classList.toggle('sealed', this.checked)">
        <span class="sw"></span>
        <span><b class="hand">Gấp thành phong thư ẩn danh</b><br><span class="sm muted">Tên bạn được giấu với mọi người, kể cả quản trị viên.</span></span>
      </label>
      <div class="c-actions"><button class="iconbtn" aria-label="Thêm ảnh">${icon('image')}</button><button class="iconbtn" aria-label="Bình chọn">${icon('poll')}</button><span class="grow"></span><button class="btn" data-go="feed" data-toast="Đã ghim lên bảng">Ghim lên bảng ${icon('pinned')}</button></div>
    </div>`),

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return shell('feed', `<button class="back" data-go="feed" aria-label="Quay lại">${icon('back')}</button> Mẩu #${p.id}`, `
      <div class="detail">
        ${note(p, true)}
        <div class="reacts">${D.reactions.map(([ic, l]) => `<button data-like class="stamp-lg">${icon(ic)}<span class="hand">${l}</span></button>`).join('')}</div>
        <h2 class="hand">Lời nhắn bên dưới · ${p.comments}</h2>
        <ul class="replies">${(D.comments[1286]).map((m, i) => `<li class="reply ${m.op ? 'op' : ''}" style="--r:${(i % 2 ? 1 : -1) * 0.8}deg">
          ${m.author ? av(m.author) : `<span class="av anon">${icon('mask')}</span>`}
          <div><b>${esc(m.author ? D.user(m.author).name : m.anon)}</b>${m.op ? '<span class="hand op-tag">người viết</span>' : ''}<p>${esc(m.text)}</p><span class="sm muted">${m.time} · <button data-like class="txt">Thích <b>${m.likes}</b></button> · Trả lời</span></div></li>`).join('')}</ul>
        <div class="replybox"><span class="av anon">${icon('mask')}</span><input placeholder="Viết lời nhắn (ẩn danh)…" aria-label="Viết bình luận"><button class="iconbtn" aria-label="Gửi">${icon('send')}</button></div>
      </div>`);
  },

  chat: () => shell('chat', 'Thư tay', `
    <div class="chatwrap">
      <ul class="inbox">${D.chats.map((c, i) => `<li class="${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}<div><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span class="sm muted">${esc(c.last)}</span></div><em class="sm muted">${c.time}</em>${c.unread ? `<i class="badge">${c.unread}</i>` : ''}</li>`).join('')}</ul>
      <div class="convo">
        <header>${av('u2')}<div><b>Ngọc Anh</b><span class="sm muted">đang trong lớp</span></div></header>
        <div class="scraps">${D.thread.map((m, i) => `<p class="scrap ${m.from === 'me' ? 'me' : ''}" style="--r:${(i % 3 - 1) * 1.2}deg;--d:${i * 90}ms">${esc(m.text)}</p>`).join('')}
          <p class="scrap typing" aria-label="Đang viết"><i></i><i></i><i></i></p></div>
        <div class="replybox"><input placeholder="Viết một mảnh giấy…" aria-label="Tin nhắn"><button class="iconbtn" aria-label="Gửi">${icon('send')}</button></div>
      </div>
    </div>`),

  campus: () => {
    const tt = D.timetable;
    return shell('campus', 'Ở trường', `
      <div class="next hand-box"><span class="hand">tiết sau · còn ${tt.next.inMin} phút</span><b>${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span></div>
      <h2 class="hand">Thời khoá biểu 11A3</h2>
      <div class="tkb"><table><thead><tr><th></th>${D.days.map((d) => `<th class="${d === tt.today ? 'today' : ''}">${d}</th>`).join('')}</tr></thead>
        <tbody>${tt.periods.map((r) => `<tr><th>${r.p}<small>${r.at}</small></th>${D.days.map((d) => `<td class="${d === tt.today ? 'today' : ''} ${d === tt.today && r.p === 4 ? 'hl' : ''}">${esc(r[d])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <h2 class="hand">Học bạ thầy cô</h2>
      <div class="reports">${D.teachers.map((t, i) => `<article class="report" style="--r:${(i % 2 ? .6 : -.6)}deg"><header><b>${esc(t.name)}</b><span class="sm muted">${t.subject}</span></header><div class="grade hand">${t.rating}</div><p class="hand">“${esc(t.quote)}”</p><div class="chips">${t.tags.map((x) => `<span class="chip sm">${x}</span>`).join('')}</div><span class="sm muted">${t.reviews} lượt đánh giá</span></article>`).join('')}</div>
      <h2 class="hand">Bản đồ ăn vặt</h2>
      <div class="map">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 50 Q 30 46 50 52 T 100 48" /><path d="M45 0 Q 48 40 44 100" /><rect x="36" y="38" width="18" height="18" rx="2" class="school"/></svg>
        <span class="hand school-l" style="left:38%;top:58%">trường mình</span>
        ${D.food.map((f, i) => `<button class="mpin ${f.open ? '' : 'closed'}" style="left:${f.x}%;top:${f.y}%;--d:${i * 120}ms" data-toast="${esc(f.name)} · ${f.rating}★ · ${f.dist}">${icon('pin')}<span class="hand">${esc(f.name.split(' ').slice(0, 2).join(' '))}</span></button>`).join('')}
      </div>
      <ul class="foodlist">${D.food.map((f) => `<li><b>${esc(f.name)}</b><span class="sm muted">${f.kind} · ${f.price} · ${f.dist}</span><span class="stars">${icon('star')} ${f.rating}</span></li>`).join('')}</ul>`);
  },

  profile: () => shell('profile', 'Của tôi', `
    <div class="idcard">
      <div class="photo">${av('me', 'xl')}</div>
      <div><span class="hand muted">Thẻ học sinh</span><h2>${esc(D.me.name)}</h2><p class="sm">Lớp ${D.me.cls} · @${D.me.handle}</p><p>${esc(D.me.bio)}</p>
      <div class="stats"><span><b>${D.me.posts}</b> mẩu</span><span><b>${D.me.followers}</b> theo dõi</span><span><b>${D.me.following}</b> đang theo</span></div></div>
    </div>
    <h2 class="hand">Lời nhắn mới</h2>
    <ul class="notifs">${D.notifications.map((x) => `<li class="${x.unread ? 'unread' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}<span class="sm muted"> · ${x.time}</span></p></li>`).join('')}</ul>
    <h2 class="hand">Nhóm của bạn</h2>
    <div class="groups">${D.groups.map((g) => `<div class="grp"><span class="av" style="--h:${g.hue}">${g.initials}</span><b>${esc(g.name)}</b><span class="sm muted">${n(g.members)} thành viên</span></div>`).join('')}</div>`),

  admin: () => `
    <div class="ledger">
      <header class="lg-top"><div class="brand"><span class="hand">Sổ trực ban</span> <b>LTT</b></div><nav>${['Tổng quan', 'Duyệt bài', 'Báo cáo', 'Người dùng', 'Cấu hình'].map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</nav><button class="btn ghost" data-go="feed">Về bảng ghim</button></header>
      <div class="kpis">${D.admin.kpis.map((k) => `<div class="kpi ${k.warn ? 'warn' : ''}"><span class="sm muted">${k.label}</span><b>${k.value}</b><em>${k.delta}</em>${spark(k.spark)}</div>`).join('')}</div>
      <div class="lg-grid">
        <section class="lg-box"><h2 class="hand">Hàng chờ duyệt</h2>
          <table class="lg-table"><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Báo cáo</th><th></th></tr></thead><tbody>
          ${D.admin.queue.map((q) => `<tr class="${q.risk ? 'risk' : ''}"><td>#${q.id}</td><td>${q.kind}</td><td>${esc(q.text)}</td><td>${q.flags ? `<span class="flag">${q.flags}</span>` : '—'}</td><td class="acts"><button data-toast="Đã duyệt #${q.id}" class="ok">${icon('check')}</button><button data-toast="Đã ẩn #${q.id}" class="no">${icon('close')}</button></td></tr>`).join('')}</tbody></table></section>
        <section class="lg-box"><h2 class="hand">Bài mới trong tuần</h2>
          <div class="bars">${D.admin.week.map(([d, v]) => `<div><span style="height:${v / 1.8}px"></span><em>${d}</em></div>`).join('')}</div>
          <p class="sm muted">Danh tính người đăng ẩn danh không hiển thị ở đây, kể cả khi duyệt.</p></section>
      </div>
    </div>`,
};

boot({ screens: S });
