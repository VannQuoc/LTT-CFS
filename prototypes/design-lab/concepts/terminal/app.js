import { boot, icon, esc, n, spark, D, toast, reduced } from '../../shared/kit.js';

const WINS = [['feed', 'feed'], ['campus', 'tkb'], ['chat', 'chat'], ['profile', 'whoami'], ['admin', 'htop']];
const CMDS = { '/feed': 'feed', '/confess': 'compose', '/new': 'compose', '/tkb': 'campus', '/food': 'campus', '/rate': 'campus', '/chat': 'chat', '/me': 'profile', '/whoami': 'profile', '/admin': 'admin', '/login': 'auth', '/home': 'landing', '/cat': 'post' };
const handle = (id) => (id === 'me' ? D.me.handle : D.user(id).handle);
const ranked = [...D.cfsOnly()].sort((a, b) => b.likes - a.likes);
const bar = (v, max = 100, w = 20) => '█'.repeat(Math.round((v / max) * w)) + '░'.repeat(w - Math.round((v / max) * w));

function term(active, body, opts = {}) {
  return `<div class="term">
    <header class="titlebar"><span class="dots"><i></i><i></i><i></i></span><span>quocvan@lytutrong: ~/${active}</span><span class="tb-r">${D.timetable.now} · 11A3</span></header>
    <div class="panes ${opts.split ? 'split' : ''}">
      <section class="pane main" tabindex="-1">${body}</section>
      ${opts.split ? `<aside class="pane side">${opts.split}</aside>` : ''}
    </div>
    <div class="chips" aria-label="Lệnh nhanh">${['/feed', '/confess', '/tkb', '/food', '/chat', '/me', '/admin', '/help'].map((c) => `<button data-cmd="${c}">${c}</button>`).join('')}</div>
    <label class="prompt"><span class="ps1"><b>quocvan</b>@ltt<span>:~$</span></span><input id="cmd" autocomplete="off" spellcheck="false" aria-label="Gõ lệnh" placeholder="gõ /help hoặc bấm một lệnh ở trên"></label>
    <footer class="status"><span class="sess">[ltt]</span>${WINS.map(([id, l], i) => `<button data-go="${id}" class="${id === active ? 'on' : ''}">${i}:${l}${id === active ? '*' : ''}</button>`).join('')}<span class="st-r">♥ 5 mới · ✉ 16 · ${D.timetable.next.subject} ${D.timetable.next.at}</span></footer>
  </div>`;
}

function postLine(p, i) {
  const who = p.cfs ? '<span class="anon">anon</span>' : `<span class="usr">@${handle(p.author)}</span>`;
  return `<article class="ln ${i === 0 ? 'sel' : ''}" data-go="post" data-id="${p.id}" tabindex="0">
    <div class="meta"><span class="id">[${p.cfs ? `#${p.id}` : 'post'}]</span> ${who} <span class="dim">· ${p.topic.toLowerCase()} · ${p.time}</span> <span class="hot">${p.hot ? '🔥hot' : ''}</span><span class="stats">♥${p.likes} ✉${p.comments}</span></div>
    <p>${esc(p.text)}</p>
    ${p.poll ? `<pre class="poll">${p.poll.options.map(([o, v]) => `${o.padEnd(9)} ${bar(v, 100, 24)} ${v}%`).join('\n')}</pre>` : ''}
  </article>`;
}

const sideNow = `<div class="box"><div class="bt">┤ tiết sau ├</div><p class="big">${D.timetable.next.subject}</p><p class="dim">${D.timetable.next.room}<br>${D.timetable.next.teacher}<br>còn ${D.timetable.next.inMin} phút</p><pre class="g">${bar(60, 100, 22)}</pre></div>
  <div class="box"><div class="bt">┤ #trending ├</div>${D.trending.map((t, i) => `<p><span class="dim">${i + 1}.</span> <span class="usr">${t}</span></p>`).join('')}</div>
  <div class="box"><div class="bt">┤ online ├</div><p>${D.stories.slice(1).map((s) => `<span class="${s.seen ? 'dim' : 'usr'}">@${handle(s.user)}</span>`).join(' ')}</p></div>`;

const S = {
  splash: () => `<div class="boot" data-go="landing"><pre class="tw-lines">${['LTT-OS v2.6 (tty1)', '[  OK  ] Mounted /confessions', '[  OK  ] Started anonymity-daemon.service', '[  OK  ] Loaded timetable 11A3', '[  OK  ] Connected to #lytutrong', '[ WAIT ] Brewing trà tắc…', '[  OK  ] Ready.'].map((l, i) => `<span style="--i:${i}">${l.replace(/\[  OK  \]/, '<b class="ok">[  OK  ]</b>').replace('[ WAIT ]', '<b class="warn">[ WAIT ]</b>')}</span>`).join('\n')}</pre><p class="cursor">nhấn để tiếp tục_</p></div>`,

  landing: () => term('landing', `
    <pre class="ascii">
 ██╗  ████████╗████████╗
 ██║  ╚══██╔══╝╚══██╔══╝
 ██║     ██║      ██║
 ██║     ██║      ██║
 ███████╗██║      ██║
 ╚══════╝╚═╝      ╚═╝   confession</pre>
    <p class="tw">Mạng xã hội cho học sinh Lý Tự Trọng. Nói điều chưa nói, không cần lộ tên.</p>
    <pre class="help"><b>CÁCH DÙNG</b>
  ltt [lệnh]

<b>LỆNH</b>
  <span class="usr">/confess</span> --anon     gửi confession ẩn danh
  <span class="usr">/feed</span>              đọc bảng tin trường
  <span class="usr">/tkb</span>               xem thời khoá biểu, tiết sau
  <span class="usr">/rate</span>              chấm điểm thầy cô (ẩn danh)
  <span class="usr">/food</span> --near       quán ăn quanh trường
  <span class="usr">/chat</span>              nhắn tin, nhóm lớp

<b>CAM KẾT</b>
  Danh tính người đăng ẩn danh không lưu ở đâu admin đọc được.</pre>
    <p><button class="btn" data-go="auth">[ Enter ] đăng nhập</button> <button class="btn ghost" data-go="feed">[ g ] xem thử</button></p>`),

  auth: () => term('login', `
    <pre class="dim">Lý Tự Trọng Confession 2.6 · tty1</pre>
    <div class="login">
      <label><span>login:</span><input value="quocvan@ltt.edu.vn" aria-label="Email"></label>
      <label><span>password:</span><input type="password" value="••••••••" aria-label="Mật khẩu"></label>
      <p class="dim">Mẹo: dùng <span class="usr">--otp</span> để nhận mã qua email thay cho mật khẩu.</p>
      <p><button class="btn" data-go="feed">[ Enter ] đăng nhập</button> <button class="btn ghost" data-go="feed">[ o ] gửi mã OTP</button></p>
      <pre class="ok tw">Last login: Wed Dec  3 07:02:11 from phong-tin-hoc</pre>
    </div>`),

  feed: () => term('feed', `
    <pre class="cmdline"><span class="ps1s">$</span> ltt feed --sort=hot --limit=10</pre>
    <div class="tabs">${D.tabs.map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${i === 0 ? '▸ ' : ''}${t.toLowerCase()}</button>`).join('')}</div>
    <div class="list" id="list">${D.posts.map(postLine).join('')}</div>
    <pre class="dim keys">j/k di chuyển · enter mở · l thích · c bình luận · n bài mới</pre>`, { split: sideNow }),

  compose: () => term('confess', `
    <pre class="cmdline"><span class="ps1s">$</span> ltt confess <span class="flag" id="flag">--public</span></pre>
    <div class="nano" id="nano">
      <div class="nano-top"><span>GNU nano · confess.txt</span><span>Đã sửa</span></div>
      <div class="hdr"><span class="dim">author:</span> <span class="who"><span class="real">@quocvan (11A3)</span><span class="scr">████████ (ẩn danh)</span></span></div>
      <div class="hdr"><span class="dim">topic: </span> ${D.topics.map((t, i) => `<button class="tp ${i === 1 ? 'on' : ''}" data-toggle="on">${t.toLowerCase()}</button>`).join(' ')}</div>
      <textarea aria-label="Nội dung">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2,
mình là người hay mượn bút của bạn mỗi tiết Hoá.
Cho mình mượn thêm một lần nữa nhé.</textarea>
      <div class="nano-keys"><button data-go="feed" data-toast="đã gửi · đang chờ duyệt (~2 phút)"><b>^O</b> Đăng</button><button id="anonbtn" aria-pressed="false"><b>^A</b> Ẩn danh</button><button><b>^G</b> Ảnh</button><button><b>^P</b> Bình chọn</button><button data-go="feed"><b>^X</b> Huỷ</button></div>
    </div>
    <pre class="dim">ẩn danh: tên được băm một chiều trước khi lưu, admin không thể đảo ngược.</pre>`),

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return term('feed', `
      <pre class="cmdline"><span class="ps1s">$</span> cat ${p.cfs ? `cfs/${p.id}` : 'posts/' + p.id}.txt</pre>
      <div class="cat"><div class="meta"><span class="id">[${p.cfs ? `#${p.id}` : 'post'}]</span> ${p.cfs ? '<span class="anon">anon</span>' : `<span class="usr">@${handle(p.author)}</span>`} <span class="dim">· ${p.topic.toLowerCase()} · ${p.time} trước</span></div>
      <p class="tw big">${esc(p.text)}</p></div>
      <div class="reacts">${D.reactions.map(([, l], i) => `<button data-like>[${l.toLowerCase()} <b>${[312, 41, 88, 12, 5][i]}</b>]</button>`).join(' ')}</div>
      <pre class="cmdline"><span class="ps1s">$</span> ltt comments ${p.id} --tree</pre>
      <div class="tree">${D.comments[1286].map((m, i, a) => `<div class="node ${m.op ? 'op' : ''}"><span class="br">${i === a.length - 1 ? '└─' : '├─'}</span> ${m.author ? `<span class="usr">@${handle(m.author)}</span>` : `<span class="anon">${m.op ? 'anon(OP)' : 'anon'}</span>`} <span class="dim">${m.time}</span> <button data-like class="lk">♥<b>${m.likes}</b></button><p>${esc(m.text)}</p></div>`).join('')}</div>
      <label class="reply"><span class="ps1s">reply&gt;</span><input placeholder="viết bình luận (ẩn danh)…" aria-label="Bình luận"></label>`, { split: sideNow });
  },

  chat: () => term('chat', `
    <div class="irc">
      <nav class="chans">${D.chats.map((c, i) => `<button class="${i === 0 ? 'on' : ''}">${c.user ? `@${handle(c.user)}` : `#${c.group.toLowerCase().replace(/[^a-z0-9à-ỹ]+/gi, '-').replace(/^-|-$/g, '')}`}${c.unread ? ` <b>(${c.unread})</b>` : ''}</button>`).join('')}</nav>
      <div class="log">
        <pre class="dim">*** Bạn đang nhắn với @ngocanh (12A1) · mã hoá đầu cuối</pre>
        ${D.thread.map((m, i) => `<p style="--i:${i}"><span class="dim">[${m.time ?? '20:1' + (4 + i)}]</span> <span class="${m.from === 'me' ? 'me' : 'usr'}">&lt;${handle(m.from)}&gt;</span> ${esc(m.text)}</p>`).join('')}
        <p class="dim typing">*** @ngocanh đang gõ<span>...</span></p>
      </div>
    </div>`),

  campus: () => {
    const tt = D.timetable;
    const col = (s, w) => String(s || '-').padEnd(w).slice(0, w);
    const table = [`┌────┬${D.days.map(() => '──────────').join('┬')}┐`, `│ ## │${D.days.map((d) => ` ${col(d === tt.today ? `${d}*` : d, 9)}`).join('│')}│`, `├────┼${D.days.map(() => '──────────').join('┼')}┤`, ...tt.periods.map((r) => `│ ${String(r.p).padStart(2)} │${D.days.map((d) => (d === tt.today && r.p === 4 ? `<b class="hl"> ${col(r[d], 9)}</b>` : ` ${col(r[d], 9)}`)).join('│')}│`), `└────┴${D.days.map(() => '──────────').join('┴')}┘`].join('\n');
    return term('tkb', `
      <pre class="cmdline"><span class="ps1s">$</span> ltt tkb --week --class=11A3</pre>
      <pre class="table">${table}</pre>
      <pre class="ok">→ tiết sau: ${tt.next.subject} · ${tt.next.room} · ${tt.next.at} (còn ${tt.next.inMin} phút)</pre>
      <pre class="cmdline"><span class="ps1s">$</span> ltt rate --top</pre>
      <pre class="rates">${D.teachers.map((t) => `${t.name.padEnd(22)} ${t.subject.padEnd(8)} <span class="g">${bar(t.rating, 5, 20)}</span> ${t.rating}  (${t.reviews})`).join('\n')}</pre>
      <pre class="cmdline"><span class="ps1s">$</span> ltt food --near --open</pre>
      <pre class="rates">${D.food.map((f, i) => `${String(i + 1).padStart(2)}. ${f.name.padEnd(22)} ${f.kind.padEnd(9)} ${f.price.padEnd(8)} ${f.dist.padStart(6)}  ★${f.rating} ${f.open ? '<span class="ok">mở</span>' : '<span class="err">đóng</span>'}`).join('\n')}</pre>
      <div class="ascii-map">${Array.from({ length: 8 }, (_, y) => Array.from({ length: 34 }, (_, x) => { const f = D.food.findIndex((q) => Math.round(q.x / 3) === x && Math.round(q.y / 12.5) === y); if (f >= 0) return `<b class="pin" style="--i:${f}">${f + 1}</b>`; if (x >= 12 && x <= 17 && y >= 3 && y <= 4) return '<span class="sch">▓</span>'; return y === 4 || x === 15 ? '<span class="road">·</span>' : ' '; }).join('')).join('\n')}</div>`);
  },

  profile: () => term('whoami', `
    <pre class="cmdline"><span class="ps1s">$</span> whoami --fetch</pre>
    <div class="fetch"><pre class="logo">   ▄▄▄▄▄▄▄
  █ ▄▄▄▄▄ █
  █ █   █ █
  █ █▄▄▄█ █
  █▄▄▄▄▄▄▄█
   ▀▀ QV ▀▀</pre>
    <pre class="info"><b class="usr">quocvan</b>@<b class="usr">lytutrong</b>
──────────────────
<b>Tên</b>: ${esc(D.me.name)}
<b>Lớp</b>: ${D.me.cls}
<b>Bio</b>: ${esc(D.me.bio)}
<b>Bài viết</b>: ${D.me.posts}
<b>Theo dõi</b>: ${D.me.followers} · <b>Đang theo</b>: ${D.me.following}
<b>Streak</b>: ${D.me.streak} ngày ${'▮'.repeat(D.me.streak)}
<b>Nhóm</b>: ${D.groups.map((g) => g.name).join(', ')}

<span class="sw s1">███</span><span class="sw s2">███</span><span class="sw s3">███</span><span class="sw s4">███</span><span class="sw s5">███</span><span class="sw s6">███</span></pre></div>
    <pre class="cmdline"><span class="ps1s">$</span> tail -f ~/notifications</pre>
    <div class="notifs">${D.notifications.map((x) => `<p class="${x.unread ? 'new' : ''}"><span class="dim">${x.time.padEnd(8)}</span> <span class="usr">@${handle(x.who)}</span> ${esc(x.text)}</p>`).join('')}</div>`),

  admin: () => term('htop', `
    <div class="htop">
      ${D.admin.kpis.map((k, i) => `<div class="meter"><span>${String(i + 1)}</span><b>[</b><i class="${k.warn ? 'red' : ''}" style="--w:${[72, 54, 28, 63][i]}%"></i><b>]</b><em>${k.label} <strong>${k.value}</strong> ${k.delta}</em></div>`).join('')}
      <p class="dim">Tasks: 23 chờ duyệt, 7 báo cáo; Uptime: 41 ngày; Load: 0.42 0.38 0.31</p>
    </div>
    <div class="proc"><div class="ph"><span>ID</span><span>LOẠI</span><span>CỜ</span><span>TUỔI</span><span>NỘI DUNG</span></div>${D.admin.queue.map((q, i) => `<div class="pr ${i === 0 ? 'sel' : ''} ${q.risk ? 'risk' : ''}"><span>#${q.id}</span><span>${q.kind.toLowerCase()}</span><span>${q.flags}</span><span>${q.age}</span><span>${esc(q.text)}</span></div>`).join('')}</div>
    <div class="fkeys"><button data-toast="đã duyệt #1290"><b>F5</b>Duyệt</button><button data-toast="đã ẩn #1289"><b>F9</b>Ẩn</button><button><b>F3</b>Tìm</button><button><b>F6</b>Lọc</button><button data-go="feed"><b>F10</b>Thoát</button></div>
    <pre class="dim">Danh tính người đăng ẩn danh không có trong bảng này.</pre>`),
};

function typewrite() {
  if (reduced()) return;
  document.querySelectorAll('.tw').forEach((el) => {
    const text = el.textContent; el.textContent = ''; el.classList.add('typing-now');
    let i = 0; const step = () => { i += 2; el.textContent = text.slice(0, i); if (i < text.length) requestAnimationFrame(step); else el.classList.remove('typing-now'); }; step();
  });
}

function mount(screen, ctx) {
  typewrite();
  const input = document.getElementById('cmd');
  const run = (raw) => {
    const cmd = raw.trim().split(/\s+/)[0];
    if (cmd === '/help') { toast('lệnh: /feed /confess /tkb /food /chat /me /admin /login'); return; }
    if (CMDS[cmd]) ctx.go(CMDS[cmd]); else if (cmd) toast(`ltt: không có lệnh "${cmd}" · gõ /help`);
  };
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(input.value); });
  document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => { if (input) input.value = b.dataset.cmd; run(b.dataset.cmd); }));
  if (screen === 'compose') {
    const btn = document.getElementById('anonbtn');
    btn?.addEventListener('click', () => { const on = btn.getAttribute('aria-pressed') !== 'true'; btn.setAttribute('aria-pressed', on); document.getElementById('nano').classList.toggle('anon', on); document.getElementById('flag').textContent = on ? '--anon' : '--public'; });
  }
  if (screen === 'feed') {
    const items = [...document.querySelectorAll('#list .ln')]; let at = 0;
    const sel = (k) => { items[at]?.classList.remove('sel'); at = Math.max(0, Math.min(items.length - 1, k)); items[at].classList.add('sel'); items[at].scrollIntoView({ block: 'nearest' }); };
    onkeydown = (e) => { if (e.target.closest('input,textarea')) return; if (e.key === 'j') sel(at + 1); if (e.key === 'k') sel(at - 1); if (e.key === 'Enter') items[at]?.click(); if (e.key === 'n') ctx.go('compose'); };
  } else onkeydown = null;
}

boot({ screens: S, mount });
