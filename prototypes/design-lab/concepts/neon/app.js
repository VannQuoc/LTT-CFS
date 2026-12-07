import { boot, icon, esc, av, n, toast, reduced, D } from '../../shared/kit.js';

// Neon Y2K: một đài phát thanh sau giờ học. Vặn núm để đổi kênh, confession "lên sóng".
const tt = D.timetable;
const channels = [['88.1', 'Tâm sự'], ['92.5', 'Crush'], ['96.3', 'Học tập'], ['101.7', 'Góc vui'], ['104.2', 'Lost & found'], ['106.9', 'Ẩm thực']];
const byTopic = (t) => D.posts.filter((p) => p.topic === t);
let ch = 1;

const stickers = (list) => list.map(([t, c, x, y, r]) => `<span class="stk ${c}" style="left:${x};top:${y};--r:${r}deg">${t}</span>`).join('');
const marquee = (t) => `<div class="marq" aria-hidden="true"><div>${Array.from({ length: 4 }, () => `<span>${t}</span>`).join('')}</div></div>`;
const eq = (k = 18) => `<div class="eq" aria-hidden="true">${Array.from({ length: k }, (_, i) => `<i style="--d:${(i * 37) % 9 / 10}s"></i>`).join('')}</div>`;

function top(label) {
  return `<header class="top"><button class="logo" data-go="feed"><b>LTT</b><span>FM</span></button>
    <span class="onair"><i></i>${label}</span>
    <nav class="tnav">${[['feed', 'Sóng'], ['campus', 'Lịch phát'], ['chat', 'Bộ đàm'], ['profile', 'Thẻ DJ'], ['admin', 'Phòng máy']].map(([s, l]) => `<button data-go="${s}">${l}</button>`).join('')}</nav>
    <button class="call" data-go="compose">${icon('volume')}<span>Gọi vào đài</span></button></header>`;
}

function bottom(active) {
  return `<nav class="bnav" aria-label="Điều hướng">${[['feed', 'volume', 'Sóng'], ['campus', 'calendar', 'Lịch'], ['compose', 'plus', 'Gọi'], ['chat', 'chat', 'Bộ đàm'], ['profile', 'user', 'Thẻ']].map(([s, ic, l]) => `<button data-go="${s}" class="${s === active ? 'on' : ''} ${s === 'compose' ? 'mid' : ''}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>`;
}

function onAir(p) {
  const u = p.cfs ? null : D.user(p.author);
  return `<div class="air-h"><span class="tag">${p.cfs ? `CFS #${p.id}` : `@${esc(u.handle)}`}</span><span class="live"><i></i> ON AIR</span><span>${p.time}</span></div>
    <p class="air-t" data-go="post" data-id="${p.id}">${esc(p.text)}</p>
    <div class="air-f"><button class="pill" data-like>${icon('heart')}<b>${p.likes}</b></button><button class="pill" data-go="post" data-id="${p.id}">${icon('comment')}<b>${p.comments}</b></button><button class="pill" data-toast="Đã chia sẻ lên sóng khác">${icon('share')}<b>${p.shares}</b></button></div>`;
}

const radio = () => `<section class="radio">
    <div class="display"><div class="freq"><b id="freq">${channels[ch][0]}</b><span>MHz</span></div><div class="chn" id="chn">${channels[ch][1]}</div>${eq(24)}</div>
    <div class="ctrl">
      <button class="seek" data-seek="-1" aria-label="Kênh trước">${icon('back')}</button>
      <div class="dial-w"><div class="ticks">${channels.map((c, i) => `<button class="tick" data-ch="${i}" style="--a:${-135 + i * 54}deg" aria-label="${c[1]}"><span>${c[0]}</span></button>`).join('')}</div>
        <div class="dial" id="dial" role="slider" tabindex="0" aria-label="Núm vặn kênh" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${ch}" style="--a:${-135 + ch * 54}deg"><i></i></div></div>
      <button class="seek" data-seek="1" aria-label="Kênh sau">${icon('next')}</button>
    </div>
    <p class="hint">Kéo núm, lăn chuột hoặc bấm mũi tên lên xuống để đổi kênh</p>
  </section>`;

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="static" aria-hidden="true"></div><div class="sp-freq"><b class="sweep">106.9</b><span>MHz</span></div><h1 class="chrome glitch" data-t="LTT FM">LTT FM</h1><p>đang dò sóng...</p></div>`,

  landing: () => `<div class="land">
      ${marquee('✦ ĐÀI PHÁT THANH SAU GIỜ HỌC ✦ 100% ẨN DANH ✦ LÊN SÓNG MỖI NGÀY ✦ CHỈ DÀNH CHO HỌC SINH LÝ TỰ TRỌNG ')}
      <header class="l-top"><div class="logo"><b>LTT</b><span>FM</span></div><button class="btn aqua" data-go="auth">Đăng nhập</button></header>
      <section class="hero">
        <div class="h-copy">
          <h1 class="chrome big glitch" data-t="Lên sóng đi.">Lên sóng đi.</h1>
          <p>Mỗi confession là một lời nhắn gửi lên đài. Vặn núm để đổi kênh: Tâm sự, Crush, Học tập, Góc vui. Không ai biết giọng ai.</p>
          <div class="cta"><button class="btn hot big" data-go="auth">Bắt sóng ngay ${icon('arrow')}</button><button class="btn aqua big" data-go="feed">Nghe thử</button></div>
        </div>
        <div class="h-art">
          <div class="boombox"><div class="spk"></div><div class="mid-b"><div class="display sm"><div class="freq"><b>92.5</b><span>MHz</span></div><div class="chn">Crush</div>${eq(14)}</div><div class="btns"><i></i><i></i><i></i><i></i></div></div><div class="spk"></div></div>
          ${stickers([['MỚI!', 'lime', '4%', '6%', -12], ['100% ẨN DANH', 'pink', '58%', '-4%', 8], ['★ HOT ★', 'cyan', '70%', '78%', -6], ['học sinh only', 'yellow', '-2%', '74%', 10]])}
        </div>
      </section>
      <section class="feats">${[['mask', 'Đổi giọng', 'Bật ẩn danh là giọng bạn được đổi hoàn toàn, kể cả ban quản trị không biết.'], ['calendar', 'Lịch phát sóng', 'Thời khoá biểu hiện như lịch chương trình: biết ngay tiết nào đang phát.'], ['food', 'Nhà tài trợ', 'Quán ngon quanh cổng, chấm điểm bởi chính học sinh.']].map(([ic, t, d], i) => `<div class="feat" style="--i:${i}"><span class="fi">${icon(ic)}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}</section>
    </div>`,

  auth: () => `<div class="auth">
      ${marquee('✦ ĐĂNG KÝ THẺ THÀNH VIÊN ĐÀI ✦ MIỄN PHÍ ✦ DÙNG EMAIL TRƯỜNG ')}
      <div class="a-wrap">
        <div class="card-m" tabindex="0"><div class="holo"></div><span class="cm-l">LTT FM · THẺ THÀNH VIÊN</span><b class="cm-n">QUỐC VĂN</b><span class="cm-c">11A3 · DJ cấp 7</span><span class="cm-id">No. 0042-1286</span>${av('me')}</div>
        <form class="a-form" onsubmit="return false">
          <h1 class="chrome">Bắt sóng</h1>
          <label>Email trường<input value="quocvan@ltt.edu.vn"></label>
          <label>Mật khẩu<input type="password" value="matkhau-demo"></label>
          <button class="btn hot wide big" data-go="feed">Vào đài ${icon('arrow')}</button>
          <button class="btn aqua wide" data-toast="Đã gửi mã đăng nhập vào email">Gửi mã qua email</button>
        </form>
      </div>
    </div>`,

  feed: () => `${top('Đang phát sóng')}
    ${marquee(`✦ TIẾT SAU: ${tt.next.subject.toUpperCase()} ${tt.next.room} ✦ #thihocky1 ĐANG HOT ✦ ĐÊM NHẠC 20/11 CÒN 3 SUẤT ✦ TRÀ TẮC DÌ NĂM TĂNG GIÁ 2K `)}
    <main class="studio">
      <div class="st-l">
        ${radio()}
        <section class="air" id="air">${onAir(byTopic(channels[ch][1])[0])}</section>
        <section class="queue"><h2 class="neon-h">Danh sách phát · <span id="qn">${channels[ch][1]}</span></h2><div id="queue">${queueHtml()}</div></section>
      </div>
      <aside class="st-r">
        <section class="box"><h2 class="neon-h">Top hit tuần</h2>${[...D.cfsOnly()].sort((a, b) => b.likes - a.likes).slice(0, 4).map((p, i) => `<button class="hit" data-go="post" data-id="${p.id}"><b>${i + 1}</b><span>${esc(p.text.slice(0, 54))}…</span><em>${icon('heart')}${p.likes}</em></button>`).join('')}</section>
        <section class="box"><h2 class="neon-h">Lời chào trên sóng</h2><div class="shout">${D.stories.slice(1).map((s) => `<div class="sh">${av(s.user)}<p><b>${esc(s.label)}:</b> ${esc(s.text)}</p></div>`).join('')}</div></section>
        <section class="box next" data-go="campus"><span class="k">Chương trình kế tiếp · ${tt.next.at}</span><b>${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span></section>
      </aside>
    </main>
    ${bottom('feed')}`,

  compose: () => `${top('Phòng thu')}
    <main class="rec">
      <h1 class="chrome">Gửi lời nhắn lên sóng</h1>
      <div class="cassette" id="cas">
        <div class="cs-label"><span class="cs-side">A</span><textarea id="rtext" rows="4" aria-label="Lời nhắn">Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</textarea><span class="cs-c" id="rcount">90/500</span></div>
        <div class="cs-win"><i class="reel"></i><div class="tape"></div><i class="reel"></i></div>
      </div>
      <div class="rec-opts">
        <div class="ro"><span class="k">Kênh</span><div class="freqs">${channels.map(([f, l], i) => `<button class="${i === 1 ? 'on' : ''}" data-fq>${f}<small>${l}</small></button>`).join('')}</div></div>
        <div class="ro"><span class="k">Đổi giọng (ẩn danh)</span><button class="voice on" id="voice" data-toggle="on">${icon('mask')}<span>Đang bật · không ai nhận ra bạn</span></button></div>
        <div class="ro"><span class="k">Phát lại</span><button class="voice" data-toggle="on">${icon('clock')}<span>Tự xoá sau 24 giờ</span></button></div>
      </div>
      <div class="rec-bar"><button class="recbtn" id="recbtn" aria-label="Thu">${icon('volume')}</button><span class="rec-t" id="rect">Bấm để thu · bài được kiểm duyệt ~2 phút</span><button class="btn hot big" data-toast="Đã gửi! Chờ duyệt rồi lên sóng">Phát sóng ${icon('send')}</button></div>
    </main>
    ${bottom('compose')}`,

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return `${top('Đang phát')}
      <main class="now">
        <button class="btn aqua" data-go="feed">${icon('back')} Về sóng</button>
        <section class="now-card">
          <div class="vinyl"><i></i></div>
          <div class="now-b">${onAir(p)}<div class="prog"><i></i></div><div class="pt"><span>1.2k lượt nghe</span><span>${p.topic}</span></div></div>
        </section>
        <section class="stk-bar"><span class="k">Ném sticker lên sóng</span><div>${D.reactions.map(([ic, l], i) => `<button class="sbtn s${i}" data-fly="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div><div class="fly" id="fly"></div></section>
        <section class="calls"><h2 class="neon-h">Khán giả gọi vào · ${p.comments}</h2>
          ${(D.comments[1286] ?? []).map((m, i) => `<div class="cl ${m.op ? 'op' : ''}" style="--i:${i}"><span class="line">LINE ${i + 1}</span>${m.author ? av(m.author) : `<span class="av anon">${icon('mask')}</span>`}<div><b>${esc(m.author ? D.user(m.author).name : m.anon)}${m.op ? ' <em>Tác giả</em>' : ''}</b><p>${esc(m.text)}</p></div><button class="pill" data-like>${icon('heart')}<b>${m.likes}</b></button></div>`).join('')}
          <form class="cin" onsubmit="return false"><input placeholder="Gọi vào đài: viết bình luận" aria-label="Bình luận"><button class="btn hot" data-toast="Đã lên sóng">${icon('send')}</button></form>
        </section>
      </main>
      ${bottom('feed')}`;
  },

  chat: () => `${top('Bộ đàm')}
    <main class="talk">
      <section class="win buddy"><div class="wt"><span>Danh bạ đài</span><i></i><i></i><i></i></div>
        <div class="me-row">${av('me')}<div><b>${esc(D.me.name)}</b><select aria-label="Trạng thái"><option>Đang trực tuyến</option><option>Đang học</option><option>Vắng mặt</option></select></div></div>
        <div class="grp">Đang trực tuyến (3)</div>
        ${D.chats.map((c, i) => `<button class="bd ${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}<i class="st ${c.online || c.group ? 'g' : 'a'}"></i><div><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span>${esc(c.last)}</span></div>${c.unread ? `<em>${c.unread}</em>` : ''}</button>`).join('')}
      </section>
      <section class="win conv" id="conv"><div class="wt"><span>Ngọc Anh · Bộ đàm</span><i></i><i></i><i></i></div>
        <div class="msgs">${D.thread.map((m, i) => `<div class="mg ${m.from === 'me' ? 'me' : ''}" style="--i:${i}"><b>${m.from === 'me' ? 'Quốc Văn' : 'Ngọc Anh'} nói:</b><p>${esc(m.text)}</p></div>`).join('')}<div class="mg sys">Ngọc Anh đang nhập...</div></div>
        <div class="tools"><button data-nudge>${icon('volume')} Rung</button><button data-toast="Chọn biểu tượng">${icon('laugh')} Biểu tượng</button><button data-toast="Gửi ảnh">${icon('image')} Ảnh</button></div>
        <form class="cin" onsubmit="return false"><input placeholder="Nhắn Ngọc Anh..." aria-label="Tin nhắn"><button class="btn hot" data-toast="Đã gửi">Gửi</button></form>
      </section>
    </main>
    ${bottom('chat')}`,

  campus: () => `${top('Lịch phát sóng')}
    <main class="guide">
      <section class="box now-on"><span class="live"><i></i> ĐANG PHÁT</span><b class="chrome">${esc(tt.periods[2][tt.today])}</b><span>Tiết 3 · tới 09:35</span><span class="k">Kế tiếp</span><b class="nx">${tt.next.subject} · ${tt.next.at}</b><span>${tt.next.room} · ${tt.next.teacher}</span></section>
      <section class="box sched"><h2 class="neon-h">Lịch chương trình · tuần này</h2><div class="sg">${['', ...D.days].map((d) => `<b class="${d === tt.today ? 'today' : ''}">${d}</b>`).join('')}${tt.periods.map((r) => `<span class="pt">${r.at}</span>${D.days.map((d) => `<span class="${d === tt.today ? (r.p === 3 ? 'live-c' : r.p < 3 ? 'done' : 'today') : ''}">${esc(r[d])}</span>`).join('')}`).join('')}</div></section>
      <section class="box chart"><h2 class="neon-h">Bảng xếp hạng thầy cô</h2>${[...D.teachers].sort((a, b) => b.rating - a.rating).map((t, i) => `<div class="ch-r"><b class="no">${i + 1}</b><div><b>${esc(t.name)}</b><span>${t.subject} · ${t.reviews} phiếu · ${t.tags[0]}</span></div><span class="stars">${'★'.repeat(Math.round(t.rating))}</span><b class="rt">${t.rating}</b><button class="pill" data-toast="Bình chọn ẩn danh cho ${esc(t.name)}">Bầu</button></div>`).join('')}</section>
      <section class="box spons"><h2 class="neon-h">Nhà tài trợ quanh trường</h2>
        <div class="radar"><i class="sweep"></i>${D.food.map((f) => `<button class="blip ${f.open ? '' : 'off'}" style="left:${f.x}%;top:${f.y}%" data-toast="${esc(f.name)} · ${f.dist}"></button>`).join('')}<span class="you">LTT</span></div>
        <div class="ads">${D.food.slice(0, 4).map((f, i) => `<div class="ad a${i}"><b>${esc(f.name)}</b><span>${f.kind} · ${f.price}</span><span>${f.dist} · ${f.rating}★ ${f.open ? '' : '· đóng'}</span></div>`).join('')}</div></section>
    </main>
    ${bottom('campus')}`,

  profile: () => `${top('Thẻ DJ')}
    <main class="dj">
      <section class="card-m big" tabindex="0"><div class="holo"></div><span class="cm-l">LTT FM · DJ CẤP ${D.me.level}</span><b class="cm-n">${esc(D.me.name).toUpperCase()}</b><span class="cm-c">@${D.me.handle} · ${D.me.cls}</span><span class="cm-id">${esc(D.me.bio)}</span>${av('me', 'xl')}</section>
      <section class="lcds">${[[D.me.posts, 'LỜI NHẮN'], [D.me.followers, 'THÍNH GIẢ'], [D.me.following, 'ĐANG NGHE'], [D.me.streak, 'NGÀY LIÊN TIẾP']].map(([v, l]) => `<div class="lcd"><b>${String(v).padStart(3, '0')}</b><span>${l}</span></div>`).join('')}</section>
      <section class="box"><h2 class="neon-h">Bộ sưu tập sticker</h2><div class="stk-grid">${['MỚI!', '★ HOT ★', '100% ẨN DANH', 'TRÀ TẮC', 'ĐÊM NHẠC', 'THI XONG RỒI', 'LÝ TỰ TRỌNG', 'CRUSH'].map((t, i) => `<span class="stk ${['lime', 'pink', 'cyan', 'yellow'][i % 4]}" style="--r:${(i % 3 - 1) * 7}deg">${t}</span>`).join('')}</div></section>
      <section class="box"><h2 class="neon-h">Tin báo</h2>${D.notifications.map((x) => `<div class="sh ${x.unread ? 'un' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)} <em>· ${x.time}</em></p></div>`).join('')}</section>
      <div class="p-btns"><button class="btn aqua" data-toast="Sửa thẻ DJ">Sửa thẻ</button><button class="btn hot" data-toast="Đã đăng xuất">${icon('logout')} Rời đài</button></div>
    </main>
    ${bottom('profile')}`,

  admin: () => `${top('Phòng máy')}
    <main class="desk">
      <h1 class="chrome">Bàn điều khiển sóng</h1>
      <section class="mixer">${D.admin.kpis.map((k, i) => `<div class="fader ${k.warn ? 'warn' : ''}"><span class="lcd-s">${k.value}</span><div class="vu">${Array.from({ length: 12 }, (_, j) => `<i class="${j < 4 + i * 2 ? 'on' : ''}"></i>`).join('')}</div><div class="slot"><input type="range" min="0" max="100" value="${40 + i * 15}" aria-label="${k.label}"></div><b>${k.label}</b><em>${k.delta}</em></div>`).join('')}</section>
      <section class="box"><h2 class="neon-h">Chờ lên sóng</h2>${D.admin.queue.map((q) => `<div class="qq ${q.risk ? 'risk' : ''}"><span class="tag">${q.kind} #${q.id}</span>${q.flags ? `<span class="fl">${icon('flag')} ${q.flags}</span>` : ''}<p>${esc(q.text)}</p><span class="age">${q.age}</span><div class="qa"><button class="btn lime" data-toast="#${q.id} đã lên sóng">Lên sóng</button><button class="btn hot" data-toast="Đã cắt sóng #${q.id}">Cắt sóng</button></div></div>`).join('')}</section>
      <section class="box"><h2 class="neon-h">Lưu lượng tuần</h2><div class="eqc">${D.admin.week.map(([d, v]) => `<div><div class="bars">${Array.from({ length: 10 }, (_, j) => `<i class="${j < Math.round((v / 166) * 10) ? 'on' : ''}"></i>`).join('')}</div><span>${d}</span><b>${v}</b></div>`).join('')}</div></section>
    </main>`,
};

function queueHtml() {
  const list = byTopic(channels[ch][1]);
  const rest = list.slice(1).concat(D.cfsOnly().filter((p) => p.topic !== channels[ch][1]).slice(0, 3 - Math.min(2, list.length - 1)));
  return rest.map((p, i) => `<button class="qi" data-go="post" data-id="${p.id}" style="--i:${i}"><span class="qn">${String(i + 2).padStart(2, '0')}</span><span class="qt">${esc(p.text)}</span><em>${p.topic}</em></button>`).join('');
}

function tune(k) {
  ch = (k + channels.length) % channels.length;
  const dial = document.getElementById('dial');
  if (!dial) return;
  dial.style.setProperty('--a', `${-135 + ch * 54}deg`);
  dial.setAttribute('aria-valuenow', ch);
  document.getElementById('freq').textContent = channels[ch][0];
  document.getElementById('chn').textContent = channels[ch][1];
  document.getElementById('qn').textContent = channels[ch][1];
  const air = document.getElementById('air');
  air.classList.remove('tuning'); void air.offsetWidth; air.classList.add('tuning');
  setTimeout(() => { air.innerHTML = onAir(byTopic(channels[ch][1])[0]); document.getElementById('queue').innerHTML = queueHtml(); }, 220);
}

function mountRadio() {
  const dial = document.getElementById('dial');
  if (!dial) return;
  const wrap = dial.parentElement;
  let drag = false;
  const angleTo = (e) => {
    const r = wrap.getBoundingClientRect();
    const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI + 90;
    const norm = ((a + 540) % 360) - 180;
    return Math.max(0, Math.min(5, Math.round((norm + 135) / 54)));
  };
  dial.addEventListener('pointerdown', (e) => { drag = true; dial.setPointerCapture(e.pointerId); dial.classList.add('grab'); });
  dial.addEventListener('pointermove', (e) => { if (drag) { const k = angleTo(e); if (k !== ch) tune(k); } });
  dial.addEventListener('pointerup', () => { drag = false; dial.classList.remove('grab'); });
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); tune(ch + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
  dial.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); tune(ch + 1); } if (e.key === 'ArrowDown') { e.preventDefault(); tune(ch - 1); } });
}

document.addEventListener('click', (e) => {
  const s = e.target.closest('[data-seek]'); if (s) tune(ch + Number(s.dataset.seek));
  const t = e.target.closest('[data-ch]'); if (t) tune(Number(t.dataset.ch));
  const f = e.target.closest('[data-fq]'); if (f) document.querySelectorAll('[data-fq]').forEach((b) => b.classList.toggle('on', b === f));
  const nudge = e.target.closest('[data-nudge]');
  if (nudge) { const w = document.getElementById('conv'); w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake'); toast('Bạn đã rung Ngọc Anh!'); }
  const fly = e.target.closest('[data-fly]');
  if (fly) {
    const box = document.getElementById('fly');
    const el = document.createElement('span');
    el.className = `flying ${fly.classList[1]}`; el.innerHTML = fly.querySelector('svg').outerHTML;
    el.style.left = `${10 + Math.random() * 80}%`;
    box.append(el); setTimeout(() => el.remove(), 1600);
  }
  const rec = e.target.closest('#recbtn');
  if (rec) { const c = document.getElementById('cas'); c.classList.toggle('play'); rec.classList.toggle('on'); document.getElementById('rect').textContent = c.classList.contains('play') ? 'Đang thu... bấm lần nữa để dừng' : 'Đã dừng · sẵn sàng phát sóng'; }
  const v = e.target.closest('#voice');
  if (v) setTimeout(() => { v.querySelector('span').textContent = v.classList.contains('on') ? 'Đang bật · không ai nhận ra bạn' : 'Đang tắt · hiện tên Quốc Văn'; });
});

// Vệt sao theo con trỏ: chỉ trên máy có chuột và không bật giảm chuyển động.
let last = 0;
addEventListener('pointermove', (e) => {
  if (reduced() || e.pointerType !== 'mouse' || performance.now() - last < 40) return;
  last = performance.now();
  const s = document.createElement('i');
  s.className = 'trail'; s.textContent = '✦';
  s.style.left = `${e.clientX}px`; s.style.top = `${e.clientY}px`;
  s.style.color = ['#ff4fd8', '#3ef2ff', '#c6ff3a'][Math.floor(Math.random() * 3)];
  document.body.append(s); setTimeout(() => s.remove(), 700);
});

boot({ screens: S, mount: (s) => {
  if (s === 'feed') mountRadio();
  if (s === 'compose') { const ta = document.getElementById('rtext'); ta?.addEventListener('input', () => { document.getElementById('rcount').textContent = `${ta.value.length}/500`; }); }
} });
