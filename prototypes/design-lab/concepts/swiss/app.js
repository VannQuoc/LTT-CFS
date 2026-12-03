import { boot, icon, esc, av, n, toast, D } from '../../shared/kit.js';

// Swiss: một confession một màn, chữ khổng lồ, lưới 12 cột, chỉ một màu đỏ.
const tt = D.timetable;
const words = (t) => esc(t).split(' ').map((w, i) => `<span class="w" style="--k:${i}">${w}</span>`).join(' ');
const pad = (v) => String(v).padStart(2, '0');

const menu = [['feed', 'Bảng tin'], ['compose', 'Viết'], ['chat', 'Tin nhắn'], ['campus', 'Trường'], ['profile', 'Hồ sơ'], ['admin', 'Quản trị']];

function bar(label, right = '') {
  return `<header class="bar"><button class="brand" data-go="feed">LTT<span>—</span>Confession</button><span class="crumb">${label}</span><span class="right">${right}</span>
    <button class="menu-btn" data-toggle="open" data-target=".overlay" aria-label="Mở menu"><i></i><i></i></button></header>
    <nav class="overlay" aria-label="Menu"><div class="ov-in">${menu.map(([s, l], i) => `<button data-go="${s}" style="--k:${i}"><em>${pad(i + 1)}</em>${l}</button>`).join('')}</div>
      <div class="ov-foot"><button data-dark>Sáng / Tối</button><button data-go="landing">Giới thiệu</button><button data-toggle="open" data-target=".overlay">Đóng</button></div></nav>`;
}

function slide(p, i, total) {
  const u = p.cfs ? null : D.user(p.author);
  const size = p.text.length > 150 ? 'l' : p.text.length > 100 ? 'm' : 's';
  return `<section class="slide ${p.cfs ? 'cfs' : 'pub'}" data-k="${i}">
    <div class="meta"><span class="no">${p.cfs ? `Nº ${p.id}` : `@${esc(u.handle)}`}</span><span>${p.topic}</span><span>${p.time}</span><span class="cnt">${pad(i + 1)} / ${pad(total)}</span></div>
    ${p.cfs ? '' : `<div class="who">${av(p.author)}<b>${esc(u.name)}</b><span>${esc(u.cls)}</span></div>`}
    <p class="txt ${size}" data-go="post" data-id="${p.id}">${words(p.text)}</p>
    ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v]) => `<button class="pl" data-toast="Đã chọn: ${o}"><b>${v}<sup>%</sup></b><span>${o}</span><i style="--v:${v}%"></i></button>`).join('')}</div>` : ''}
    <div class="acts"><button data-like>Thích <b>${p.likes}</b></button><button data-go="post" data-id="${p.id}">Trả lời <b>${p.comments}</b></button><button data-toast="Đã sao chép liên kết">Chia sẻ <b>${p.shares}</b></button><span class="hint">${i === 0 ? 'Cuộn hoặc bấm ↓' : ''}</span></div>
  </section>`;
}

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="sp-grid">${Array.from({ length: 12 }, () => '<i></i>').join('')}</div><h1>${'LTT'.split('').map((c, i) => `<span style="--k:${i}">${c}</span>`).join('')}</h1><div class="sp-sq"></div><p>Lý Tự Trọng · Confession · 2026</p></div>`,

  landing: () => `${bar('Giới thiệu', 'Số 01')}
    <main class="land grid">
      <h1 class="l-h"><span class="ln">Nói.</span><span class="ln">Không cần</span><span class="ln red">tên.</span></h1>
      <p class="l-lead">Một nơi cho học sinh Lý Tự Trọng nói điều chưa nói. Mỗi confession một trang, đọc chậm, không nhiễu.</p>
      <div class="l-cta"><button class="btn-red" data-go="auth">Bắt đầu <span>→</span></button><button class="btn-line" data-go="feed">Đọc bảng tin</button></div>
      <ol class="l-idx">${[['Ẩn danh thật', 'Không ai thấy tên người viết, kể cả ban quản trị.'], ['Có kiểm duyệt', 'Mỗi bài được đọc trước khi lên bảng, trung bình 2 phút.'], ['Tiện ích trường', 'Thời khoá biểu, chấm thầy cô, quán ăn quanh cổng.']].map(([t, d], i) => `<li style="--k:${i}"><em>${pad(i + 1)}</em><b>${t}</b><span>${d}</span></li>`).join('')}</ol>
      <div class="l-stats">${[['2.184', 'học sinh'], ['1.286', 'confession'], ['454', 'đánh giá thầy cô']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="l-dot" aria-hidden="true"></div>
    </main>`,

  auth: () => `${bar('Đăng nhập', '02 bước')}
    <main class="auth grid">
      <h1 class="a-h">Đăng<br>nhập<span class="red">.</span></h1>
      <form class="a-form" onsubmit="return false">
        <label><em>01</em><span>Email trường</span><input value="quocvan@ltt.edu.vn"></label>
        <label><em>02</em><span>Mật khẩu</span><input type="password" value="matkhau-demo"></label>
        <button class="btn-red wide" data-go="feed">Tiếp tục <span>→</span></button>
        <button class="btn-line wide" data-toast="Đã gửi mã đăng nhập vào email">Gửi mã qua email thay vì mật khẩu</button>
        <p class="fine">Lần đầu vào, bạn sẽ chọn lớp và đặt bút danh. Bút danh không gắn với tên thật.</p>
      </form>
    </main>`,

  feed: () => {
    const list = D.posts;
    return `${bar('Bảng tin', `<span class="live" id="pos">01 / ${pad(list.length)}</span>`)}
      <div class="tabs">${D.tabs.map((t, i) => `<button class="${i === 0 ? 'on' : ''}">${t}</button>`).join('')}</div>
      <main class="snap" id="snap">${list.map((p, i) => slide(p, i, list.length)).join('')}</main>
      <div class="rail" aria-hidden="true">${list.map((p, i) => `<i class="${p.cfs ? 'c' : ''} ${i === 0 ? 'on' : ''}"></i>`).join('')}</div>
      <div class="progress" aria-hidden="true"><i></i></div>
      <button class="write" data-go="compose">Viết <span>+</span></button>`;
  },

  compose: () => `${bar('Viết confession', '<span id="cc">90 / 500</span>')}
    <main class="compose grid">
      <div class="c-side">
        <div class="opt"><em>01</em><span>Chủ đề</span><div class="seg">${D.topics.slice(0, 4).map((t, i) => `<button class="${i === 1 ? 'on' : ''}" data-seg>${t}</button>`).join('')}</div></div>
        <div class="opt"><em>02</em><span>Danh tính</span><button class="sw on" data-toggle="on" id="anon">Ẩn danh <b>BẬT</b></button></div>
        <div class="opt"><em>03</em><span>Thời hạn</span><button class="sw" data-toggle="on">Tự xoá sau 24 giờ <b>TẮT</b></button></div>
        <p class="fine">Không ghi họ tên đầy đủ, số điện thoại hay lớp của người khác. Bài được kiểm duyệt trước khi đăng.</p>
      </div>
      <textarea class="c-text" id="ctext" aria-label="Nội dung">Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</textarea>
      <div class="c-foot"><span class="as" id="as">Đăng với tư cách: Ẩn danh</span><button class="btn-line" data-go="feed">Huỷ</button><button class="btn-red" data-toast="Đã gửi. Bài chờ duyệt khoảng 2 phút">Gửi <span>→</span></button></div>
    </main>`,

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return `${bar(p.cfs ? `Nº ${p.id}` : 'Bài viết', `<button class="lnk" data-go="feed">← Bảng tin</button>`)}
      <main class="post grid">
        <div class="p-meta"><span>${p.topic}</span><span>${p.time}</span><span>${p.cfs ? 'Ẩn danh' : esc(D.user(p.author).name)}</span></div>
        <p class="p-text">${words(p.text)}</p>
        <div class="p-num">${D.reactions.map(([, l], i) => `<button data-like><b>${[p.likes, 41, 66, 12, 8][i]}</b><span>${l}</span></button>`).join('')}</div>
        <section class="p-cm"><h2>${p.comments} trả lời</h2>
          <ol>${(D.comments[1286] ?? []).map((m, i) => `<li style="--k:${i}" class="${m.op ? 'op' : ''}"><em>${pad(i + 1)}</em><div><b>${esc(m.author ? D.user(m.author).name : m.anon)}${m.op ? ' <i>Tác giả</i>' : ''}</b><p>${esc(m.text)}</p><span>${m.time} · <button data-like>Thích <b>${m.likes}</b></button></span></div></li>`).join('')}</ol>
          <form class="reply" onsubmit="return false"><input placeholder="Viết trả lời" aria-label="Trả lời"><button class="btn-red" data-toast="Đã gửi trả lời">Gửi</button></form>
        </section>
      </main>`;
  },

  chat: () => `${bar('Tin nhắn', '16 chưa đọc')}
    <main class="chat grid">
      <ol class="c-list">${D.chats.map((c, i) => `<li class="${i === 0 ? 'on' : ''}" style="--k:${i}"><button data-toast="Mở cuộc trò chuyện"><em>${pad(i + 1)}</em><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span>${esc(c.last)}</span><i>${c.time}</i>${c.unread ? `<u>${c.unread}</u>` : ''}</button></li>`).join('')}</ol>
      <section class="c-thread">
        <header><b>Ngọc Anh</b><span>12A1 · đang hoạt động</span></header>
        <div class="tl">${D.thread.map((m, i) => `<div class="tm ${m.from === 'me' ? 'me' : ''}" style="--k:${i}"><span class="t">${m.time ?? ''}</span><span class="f">${m.from === 'me' ? 'Bạn' : 'Ngọc Anh'}</span><p>${esc(m.text)}</p></div>`).join('')}</div>
        <form class="reply" onsubmit="return false"><input placeholder="Nhắn Ngọc Anh" aria-label="Tin nhắn"><button class="btn-red" data-toast="Đã gửi">Gửi</button></form>
      </section>
    </main>`,

  campus: () => `${bar('Trường', `Thứ Tư · ${tt.now}`)}
    <main class="campus grid">
      <section class="next"><span class="k">Tiết sau</span><b class="huge">${tt.next.at}</b><b class="sub">${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span><div class="count"><i style="--p:60%"></i></div><span class="k red">Còn ${tt.next.inMin} phút</span></section>
      <section class="tkb"><h2><em>01</em>Thời khoá biểu · 11A3</h2><table><thead><tr><th></th>${D.days.map((d) => `<th class="${d === tt.today ? 'today' : ''}">${d}</th>`).join('')}</tr></thead><tbody>${tt.periods.map((r) => `<tr><th>${r.p}<small>${r.at}</small></th>${D.days.map((d) => `<td class="${d === tt.today ? (r.p === 4 ? 'now' : r.p < 4 ? 'past today' : 'today') : ''}">${esc(r[d])}</td>`).join('')}</tr>`).join('')}</tbody></table></section>
      <section class="teach"><h2><em>02</em>Thầy cô</h2>${D.teachers.map((t, i) => `<div class="tr" style="--k:${i}"><b class="score">${t.rating.toFixed(1)}</b><div><b>${esc(t.name)}</b><span>${t.subject} · ${t.reviews} đánh giá · ${t.tags.join(', ')}</span><div class="hb"><i style="--v:${(t.rating / 5) * 100}%"></i></div></div><button class="lnk" data-toast="Mở form đánh giá ẩn danh">Đánh giá →</button></div>`).join('')}</section>
      <section class="food"><h2><em>03</em>Quanh cổng trường</h2>
        <div class="dotmap">${Array.from({ length: 96 }, (_, i) => '<i></i>').join('')}${D.food.map((f, i) => `<button class="pin" style="left:${f.x}%;top:${f.y}%" data-toast="${esc(f.name)} · ${f.dist}"><span>${pad(i + 1)}</span></button>`).join('')}</div>
        <ol>${D.food.map((f, i) => `<li><em>${pad(i + 1)}</em><b>${esc(f.name)}</b><span>${f.kind}</span><span>${f.price}</span><span class="num">${f.dist}</span><span class="num">${f.rating}</span><span class="${f.open ? '' : 'red'}">${f.open ? 'Mở' : 'Đóng'}</span></li>`).join('')}</ol></section>
    </main>`,

  profile: () => `${bar('Hồ sơ', `@${D.me.handle}`)}
    <main class="profile grid">
      <h1 class="pr-name">${esc(D.me.name).replace(' ', '<br>')}<span class="red">.</span></h1>
      <div class="pr-meta"><span>${D.me.cls}</span><span>@${D.me.handle}</span><span>${esc(D.me.bio)}</span><button class="btn-line" data-toast="Sửa hồ sơ">Sửa hồ sơ</button><button class="btn-line" data-dark>Sáng / Tối</button></div>
      <div class="pr-stats">${[[D.me.posts, 'Bài viết'], [D.me.followers, 'Người theo dõi'], [D.me.following, 'Đang theo dõi'], [D.me.streak, 'Ngày liên tiếp']].map(([v, l], i) => `<div style="--k:${i}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <section class="pr-list"><h2><em>01</em>Bài gần đây</h2><ol>${D.posts.filter((p) => !p.cfs).slice(0, 4).map((p, i) => `<li><em>${pad(i + 1)}</em><p>${esc(p.text)}</p><span>${p.likes} thích</span></li>`).join('')}</ol></section>
      <section class="pr-list"><h2><em>02</em>Thông báo</h2><ol>${D.notifications.map((x, i) => `<li class="${x.unread ? 'un' : ''}"><em>${pad(i + 1)}</em><p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><span>${x.time}</span></li>`).join('')}</ol></section>
    </main>`,

  admin: () => `${bar('Quản trị', 'Báo cáo ngày 03.12')}
    <main class="admin grid">
      <div class="kpis">${D.admin.kpis.map((k, i) => `<div class="${k.warn ? 'warn' : ''}" style="--k:${i}"><b>${k.value}</b><span>${k.label}</span><em>${k.delta}</em></div>`).join('')}</div>
      <section class="chart"><h2><em>01</em>Bài mới theo ngày</h2><div class="cols">${D.admin.week.map(([d, v], i) => `<div style="--v:${v / 166};--k:${i}"><span class="v">${v}</span><i class="${v === 166 ? 'max' : ''}"></i><span>${d}</span></div>`).join('')}</div></section>
      <section class="queue"><h2><em>02</em>Hàng chờ duyệt</h2><table><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Báo cáo</th><th>Chờ</th><th></th></tr></thead><tbody>${D.admin.queue.map((q) => `<tr class="${q.risk ? 'risk' : ''}"><td>${q.id}</td><td>${q.kind}</td><td>${esc(q.text)}</td><td class="num">${q.flags}</td><td>${q.age}</td><td class="qa"><button data-toast="Đã duyệt ${q.id}">Duyệt</button><button class="red" data-toast="Đã gỡ ${q.id}">Gỡ</button></td></tr>`).join('')}</tbody></table></section>
    </main>`,
};

function mountFeed() {
  const snap = document.getElementById('snap');
  if (!snap) return;
  const slides = [...snap.querySelectorAll('.slide')];
  const pos = document.getElementById('pos');
  const rail = [...document.querySelectorAll('.rail i')];
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    const k = Number(e.target.dataset.k);
    pos.textContent = `${pad(k + 1)} / ${pad(slides.length)}`;
    rail.forEach((r, i) => r.classList.toggle('on', i === k));
  }), { root: snap, threshold: .55 });
  slides.forEach((s) => io.observe(s));
  snap.addEventListener('scroll', () => document.documentElement.style.setProperty('--sp', snap.scrollTop / (snap.scrollHeight - snap.clientHeight || 1)), { passive: true });
}

addEventListener('keydown', (e) => {
  const snap = document.getElementById('snap');
  if (!snap || e.target.closest('input,textarea')) return;
  if (['ArrowDown', 'j', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); snap.scrollBy({ top: snap.clientHeight }); }
  if (['ArrowUp', 'k', 'PageUp'].includes(e.key)) { e.preventDefault(); snap.scrollBy({ top: -snap.clientHeight }); }
});

function mountCompose() {
  const ta = document.getElementById('ctext');
  if (!ta) return;
  ta.addEventListener('input', () => { document.getElementById('cc').textContent = `${ta.value.length} / 500`; });
  document.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => document.querySelectorAll('[data-seg]').forEach((x) => x.classList.toggle('on', x === b))));
  document.querySelectorAll('.sw').forEach((b) => b.addEventListener('click', () => setTimeout(() => {
    b.querySelector('b').textContent = b.classList.contains('on') ? 'BẬT' : 'TẮT';
    if (b.id === 'anon') document.getElementById('as').textContent = `Đăng với tư cách: ${b.classList.contains('on') ? 'Ẩn danh' : D.me.name}`;
  })));
}

boot({ screens: S, mount: (s) => { document.querySelectorAll('.p-text, .l-h').forEach((el) => el.classList.add('in')); if (s === 'feed') mountFeed(); if (s === 'compose') mountCompose(); } });
