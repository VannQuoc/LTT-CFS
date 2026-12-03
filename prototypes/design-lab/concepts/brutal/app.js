import { boot, icon, esc, av, n, spark, D } from '../../shared/kit.js';

const COLORS = ['#ff5ca8', '#3d5afe', '#22c55e', '#ff8a00', '#a855f7', '#00c2d1'];
const col = (i) => COLORS[i % COLORS.length];
const NAV = [['feed', 'Tin', 'home'], ['campus', 'Trường', 'calendar'], ['compose', 'Viết', 'plus'], ['chat', 'Chat', 'chat'], ['profile', 'Tôi', 'user']];
const ranked = [...D.cfsOnly()].sort((a, b) => b.likes - a.likes);
const subjColor = { Toán: '#3d5afe', Văn: '#ff5ca8', Anh: '#00c2d1', Lý: '#ff8a00', Hoá: '#22c55e', Sinh: '#a855f7', Sử: '#ffd400', Địa: '#ffd400', Tin: '#111', GDTC: '#fff', GDQP: '#fff', 'Chào cờ': '#fff', 'Sinh hoạt': '#fff' };

const marquee = (items) => `<div class="marq" aria-hidden="true"><div>${[...items, ...items, ...items].map((t) => `<span>${esc(t)}</span><b>✶</b>`).join('')}</div></div>`;

function shell(active, body, side = true) {
  return `
  <div class="app">
    <header class="bar">
      <button class="logo" data-go="landing">LTT<span>/</span>CFS</button>
      <div class="bar-act">
        <button class="sq" data-toast="Tìm kiếm" aria-label="Tìm">${icon('search')}</button>
        <button class="sq" data-go="profile" aria-label="Thông báo">${icon('bell')}<i>3</i></button>
      </div>
    </header>
    ${marquee(D.trending.concat(['THI HK1 TỪ 16/12', 'ĐÊM NHẠC 20/11']))}
    <div class="cols">
      <nav class="side" aria-label="Điều hướng">${NAV.map(([id, l]) => `<button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}">${l}.</button>`).join('')}<button data-go="admin">Admin.</button></nav>
      <main class="main">${body}</main>
      ${side ? `<aside class="rail">
        <section class="box yellow"><h3>TOP TUẦN</h3><ol class="toplist">${ranked.slice(0, 4).map((p, i) => `<li data-go="post" data-id="${p.id}"><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(p.text.slice(0, 54))}…</span><em>${icon('heart')}${p.likes}</em></li>`).join('')}</ol></section>
        <section class="box"><h3>ĐANG NÓNG</h3><div class="tags">${D.trending.map((t, i) => `<span style="--c:${col(i)}">${t}</span>`).join('')}</div></section>
        <section class="box pink"><h3>TIẾT SAU</h3><p class="big">${D.timetable.next.subject.toUpperCase()}</p><p>${D.timetable.next.room} · ${D.timetable.next.at}</p></section>
      </aside>` : ''}
    </div>
    <nav class="tabbar" aria-label="Điều hướng chính">${NAV.map(([id, l, ic]) => `<button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}" class="${id === 'compose' ? 'write' : ''}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
  </div>`;
}

function block(p, i) {
  if (p.cfs) {
    const rank = ranked.findIndex((x) => x.id === p.id) + 1;
    return `<article class="blk cfs" style="--c:${col(i)};--i:${i}" data-go="post" data-id="${p.id}">
      <div class="rank"><b>#${rank}</b><span>${rank <= 2 ? '▲' : '▼'}${rank}</span></div>
      <div class="blk-body">
        <header><span class="pill">CFS ${p.id}</span><span class="pill w">${p.topic.toUpperCase()}</span><span class="t">${p.time}</span></header>
        <p>${esc(p.text)}</p>
        <footer><button data-like class="ctr">${icon('heart')}<b>${p.likes}</b></button><span class="ctr">${icon('comment')}<b>${p.comments}</b></span><span class="ctr">${icon('share')}<b>${p.shares}</b></span></footer>
      </div>
    </article>`;
  }
  const u = D.user(p.author);
  return `<article class="blk post" style="--i:${i}" data-go="post" data-id="${p.id}">
    <header>${av(p.author)}<div><b>${esc(u.name)} ${u.verified ? icon('verified', 'ver') : ''}</b><span>${esc(u.cls)} · ${p.time}</span></div>${p.pinned ? '<span class="pill y">GHIM</span>' : ''}</header>
    <p>${esc(p.text)}</p>
    ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v], k) => `<button class="opt" style="--v:${v}%;--c:${col(k)}"><span></span><b>${o}</b><em>${v}%</em></button>`).join('')}</div>` : ''}
    ${p.image ? '<div class="imgblk"><b>ĐÊM NHẠC</b><b>20.11</b></div>' : ''}
    <footer><button data-like class="ctr">${icon('heart')}<b>${p.likes}</b></button><span class="ctr">${icon('comment')}<b>${p.comments}</b></span><span class="ctr">${icon('share')}<b>${p.shares}</b></span></footer>
  </article>`;
}

const S = {
  splash: () => `<div class="splash" data-go="landing">
      <div class="letters">${'LTT'.split('').map((l, i) => `<span style="--i:${i};--c:${col(i)}">${l}</span>`).join('')}</div>
      <p class="sp-sub">CONFESSION<span>.</span></p>
      <div class="loader"><span></span></div>
    </div>`,

  landing: () => `<div class="land">
      <header class="bar"><span class="logo">LTT<span>/</span>CFS</span><button class="btn sm" data-go="auth">ĐĂNG NHẬP</button></header>
      ${marquee(['NÓI ĐIỀU CHƯA NÓI', 'ẨN DANH 100%', 'CHỈ HỌC SINH LTT', '2.184 NGƯỜI ĐANG ONLINE'])}
      <section class="l-hero">
        <h1><span>NÓI</span><span>ĐI.</span><span class="out">KHÔNG AI</span><span>BIẾT ĐÂU.</span></h1>
        <div class="stk s1">ẨN DANH<br>THẬT SỰ</div>
        <div class="stk s2">${icon('fire')} 312 TIM<br>/ 5 PHÚT</div>
        <p class="lede">Confession, bảng tin trường, thời khoá biểu, chấm điểm thầy cô, quán ăn quanh cổng. Một app, không vòng vo.</p>
        <div class="row"><button class="btn big" data-go="auth">VÀO NGAY ${icon('arrow')}</button><button class="btn big w" data-go="feed">XEM THỬ</button></div>
      </section>
      <section class="l-grid">
        ${[['01', 'CONFESSION', 'Bảng xếp hạng mỗi ngày. Hay thì lên top.'], ['02', 'TKB', 'Mở app là thấy tiết sau.'], ['03', 'CHẤM THẦY CÔ', 'Đánh giá thật, có kiểm duyệt.'], ['04', 'ĂN GÌ', 'Quán quanh trường, giá học sinh.']].map(([no, t, d], i) => `<div class="cell" style="--c:${col(i)}"><b>${no}</b><h3>${t}</h3><p>${d}</p></div>`).join('')}
      </section>
    </div>`,

  auth: () => `<div class="auth">
      <div class="auth-card">
        <div class="seg" role="tablist"><button class="on" data-toggle="on">ĐĂNG NHẬP</button><button data-toggle="on">ĐĂNG KÝ</button></div>
        <h1>LẠI LÀ<br>BẠN À?</h1>
        <label>EMAIL TRƯỜNG<input value="quocvan@ltt.edu.vn"></label>
        <label>MẬT KHẨU<input type="password" value="••••••••"></label>
        <button class="btn big full" data-go="feed">VÀO ${icon('arrow')}</button>
        <p class="fine">Quên mật khẩu? <a href="#" data-go="feed">Nhận mã qua email</a></p>
      </div>
      <div class="auth-side" aria-hidden="true">${ranked.slice(0, 3).map((p, i) => `<div class="mini" style="--c:${col(i)};--r:${[-4, 3, -2][i]}deg"><b>#${i + 1}</b>${esc(p.text.slice(0, 70))}…</div>`).join('')}</div>
    </div>`,

  feed: () => shell('feed', `
    <div class="stories">${D.stories.map((s, i) => `<button class="story ${s.seen ? 'seen' : ''}" style="--c:${col(i)}" data-toast="Tin của ${esc(s.label)}">${s.own ? `<span class="add">${icon('plus')}</span>` : av(s.user)}<span>${esc(s.label.split(' ').pop())}</span></button>`).join('')}</div>
    <div class="seg wide">${['HOT', 'MỚI', 'THEO DÕI', 'TRƯỜNG'].map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div>
    <div class="feed">${D.posts.map(block).join('')}</div>`),

  compose: () => shell('compose', `
    <div class="poster" id="poster">
      <div class="poster-top"><span class="pill">BÀI MỚI</span><div class="swatches">${COLORS.map((c, i) => `<button style="--c:${c}" aria-label="Màu nền ${i + 1}" onclick="document.getElementById('poster').style.setProperty('--bg','${c}')"></button>`).join('')}</div></div>
      <textarea aria-label="Nội dung">GỬI BẠN NGỒI BÀN ĐẦU DÃY CỬA SỔ 11A2: CHO MÌNH MƯỢN VỞ HOÁ ĐƯỢC KHÔNG</textarea>
      <div class="anon-stamp" aria-hidden="true">ẨN DANH</div>
      <div class="poster-foot"><span>${av('me')} <b class="who">QUỐC VĂN · 11A3</b><b class="who-anon">AI ĐÓ · ???</b></span><span>58/2000</span></div>
    </div>
    <div class="compose-ctl">
      <button class="bigtoggle" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed')!=='true');document.getElementById('poster').classList.toggle('anon')">${icon('mask')}<span><b>CHẾ ĐỘ ẨN DANH</b><em>Không ai thấy tên bạn, kể cả admin.</em></span><i></i></button>
      <div class="chips">${D.topics.map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${t.toUpperCase()}</button>`).join('')}</div>
      <div class="row"><button class="sq">${icon('image')}</button><button class="sq">${icon('poll')}</button><button class="btn big grow" data-go="feed" data-toast="ĐÃ ĐĂNG. CHỜ DUYỆT ~2 PHÚT">ĐĂNG ${icon('send')}</button></div>
    </div>`, false),

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return shell('feed', `
      <button class="back" data-go="feed">${icon('back')} QUAY LẠI</button>
      <article class="hero-post" style="--c:${col(0)}"><span class="pill">CFS ${p.id ?? ''}</span><p>${esc(p.text)}</p><div class="hp-meta"><span>${p.topic?.toUpperCase()}</span><span>${p.time} TRƯỚC</span></div></article>
      <div class="reactgrid">${D.reactions.map(([ic, l], i) => `<button data-like style="--c:${col(i)}">${icon(ic)}<b>${[312, 41, 88, 12, 5][i]}</b><span>${l.toUpperCase()}</span></button>`).join('')}</div>
      <h2 class="h">BÌNH LUẬN <span>${p.comments}</span></h2>
      <ul class="cmts">${D.comments[1286].map((m, i) => `<li class="${m.op ? 'op' : ''}" style="--i:${i}">${m.author ? av(m.author) : `<span class="av anon">${icon('mask')}</span>`}<div><b>${esc(m.author ? D.user(m.author).name : m.anon).toUpperCase()}</b>${m.op ? '<span class="pill y">TÁC GIẢ</span>' : ''}<p>${esc(m.text)}</p><span class="meta">${m.time} · <button data-like>${icon('heart')}<b>${m.likes}</b></button> · TRẢ LỜI</span></div></li>`).join('')}</ul>
      <div class="inputrow"><input placeholder="VIẾT BÌNH LUẬN…" aria-label="Bình luận"><button class="btn">GỬI</button></div>`);
  },

  chat: () => shell('chat', `
    <div class="chatgrid">
      <ul class="threads">${D.chats.map((c, i) => `<li class="${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}<div><b>${esc(c.user ? D.user(c.user).name : c.group).toUpperCase()}</b><span>${esc(c.last)}</span></div>${c.unread ? `<i>${c.unread}</i>` : `<em>${c.time}</em>`}</li>`).join('')}</ul>
      <div class="room">
        <header>${av('u2')}<b>NGỌC ANH</b><span class="on">● ONLINE</span></header>
        <div class="msgs">${D.thread.map((m, i) => `<p class="${m.from === 'me' ? 'me' : ''}" style="--i:${i}">${esc(m.text)}</p>`).join('')}<p class="typing"><span>ĐANG GÕ</span><i></i><i></i><i></i></p></div>
        <div class="inputrow"><input placeholder="NHẮN GÌ ĐÓ…" aria-label="Tin nhắn"><button class="btn">${icon('send')}</button></div>
      </div>
    </div>`, false),

  campus: () => {
    const tt = D.timetable;
    return shell('campus', `
      <section class="nextup"><span>TIẾT SAU · ${tt.next.inMin} PHÚT NỮA</span><b>${tt.next.subject.toUpperCase()}</b><em>${tt.next.room} · ${tt.next.teacher}</em><div class="count"><i style="--p:${100 - tt.next.inMin * 2}%"></i></div></section>
      <h2 class="h">THỜI KHOÁ BIỂU <span>11A3</span></h2>
      <div class="tt">${['', ...D.days].map((d) => `<div class="th ${d === tt.today ? 'today' : ''}">${d}</div>`).join('')}
        ${tt.periods.map((r) => `<div class="th">${r.p}</div>${D.days.map((d) => `<div class="cellb ${d === tt.today && r.p === 4 ? 'now' : ''}" style="--c:${subjColor[r[d]] ?? '#fff'}">${esc(r[d])}</div>`).join('')}`).join('')}</div>
      <h2 class="h">BXH THẦY CÔ</h2>
      <ol class="tlist">${[...D.teachers].sort((a, b) => b.rating - a.rating).map((t, i) => `<li style="--c:${col(i)}"><b class="no">${i + 1}</b><div><b>${esc(t.name).toUpperCase()}</b><span>${t.subject} · ${t.reviews} đánh giá</span><div class="meter"><i style="--w:${t.rating * 20}%"></i></div></div><b class="score">${t.rating}</b></li>`).join('')}</ol>
      <h2 class="h">ĂN GÌ <span>${D.food.length} QUÁN</span></h2>
      <div class="foodgrid">${D.food.map((f, i) => `<article class="food" style="--c:${col(i)}"><span class="price">${f.price}</span><h3>${esc(f.name).toUpperCase()}</h3><p>${f.kind} · ${f.dist}</p><div class="row"><span class="pill ${f.open ? 'g' : ''}">${f.open ? 'ĐANG MỞ' : 'ĐÃ ĐÓNG'}</span><b>${icon('star')} ${f.rating}</b></div></article>`).join('')}</div>`);
  },

  profile: () => shell('profile', `
    <section class="me">
      ${av('me', 'xl')}
      <h1>${esc(D.me.name).toUpperCase()}</h1>
      <p>@${D.me.handle} · ${D.me.cls}</p>
      <div class="nums">${[['BÀI', D.me.posts], ['THEO DÕI', D.me.followers], ['ĐANG THEO', D.me.following], ['STREAK', `${D.me.streak}🔥`.replace('🔥', '')]].map(([l, v], i) => `<div style="--c:${col(i)}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="row"><button class="btn grow">SỬA HỒ SƠ</button><button class="sq" data-toast="Cài đặt">${icon('settings')}</button></div>
    </section>
    <h2 class="h">THÔNG BÁO <span>${D.notifications.filter((x) => x.unread).length} MỚI</span></h2>
    <ul class="notis">${D.notifications.map((x, i) => `<li class="${x.unread ? 'new' : ''}" style="--c:${col(i)}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><em>${x.time}</em></li>`).join('')}</ul>`),

  admin: () => `<div class="adm">
      <header class="bar"><span class="logo">LTT<span>/</span>ADMIN</span><nav class="adm-nav">${['TỔNG QUAN', 'DUYỆT', 'BÁO CÁO', 'NGƯỜI DÙNG', 'CẤU HÌNH'].map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</nav><button class="btn sm w" data-go="feed">VỀ APP</button></header>
      <div class="kgrid">${D.admin.kpis.map((k, i) => `<div class="k" style="--c:${k.warn ? '#ff3b30' : col(i + 1)}"><span>${k.label.toUpperCase()}</span><b>${k.value}</b><em>${k.delta}</em>${spark(k.spark)}</div>`).join('')}</div>
      <div class="agrid">
        <section class="box"><h3>HÀNG CHỜ DUYỆT</h3><table><thead><tr><th>MÃ</th><th>LOẠI</th><th>NỘI DUNG</th><th>CỜ</th><th>TUỔI</th><th></th></tr></thead><tbody>${D.admin.queue.map((q) => `<tr class="${q.risk ? 'risk' : ''}"><td>#${q.id}</td><td>${q.kind.toUpperCase()}</td><td>${esc(q.text)}</td><td>${q.flags || '—'}</td><td>${q.age}</td><td class="acts"><button data-toast="ĐÃ DUYỆT #${q.id}">DUYỆT</button><button class="x" data-toast="ĐÃ ẨN #${q.id}">ẨN</button></td></tr>`).join('')}</tbody></table></section>
        <section class="box yellow"><h3>BÀI / NGÀY</h3><div class="bars">${D.admin.week.map(([d, v], i) => `<div><span style="height:${v / 1.4}px;--c:${col(i)}"></span><em>${d}</em></div>`).join('')}</div><p class="fine">Danh tính người đăng ẩn danh không bao giờ hiển thị cho quản trị viên.</p></section>
      </div>
    </div>`,
};

boot({ screens: S });
