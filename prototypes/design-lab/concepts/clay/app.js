import { boot, icon, esc, av, n, toast, D } from '../../shared/kit.js';

// Clay: trò chơi hoá. Chuỗi ngày, XP, nhiệm vụ, huy hiệu; soạn bài theo từng bước.
const tt = D.timetable;
const me = D.me;
const xpNext = 2400;

const quests = [
  { t: 'Đọc 5 confession', d: 5, of: 5, xp: 10, ic: 'eye' },
  { t: 'Bình luận tử tế 2 lần', d: 1, of: 2, xp: 15, ic: 'comment' },
  { t: 'Chấm điểm một quán ăn', d: 0, of: 1, xp: 20, ic: 'food' },
];
const badges = [
  ['fire', 'Chuỗi 7 ngày', true], ['mask', 'Ẩn danh đầu tiên', true], ['heart', 'Được 100 tim', true], ['star', 'Chấm 5 thầy cô', true],
  ['food', 'Thổ địa căn tin', true], ['trophy', 'Top 10 tuần', false], ['music', 'Fan đêm nhạc', false], ['book', 'Mọt thư viện', false],
];
const classes = [['11A3', 4820], ['12A1', 4510], ['10A2', 3990], ['11A5', 3420], ['12A3', 3105]];
const mascot = (cls = '', mask = false) => `<div class="mascot ${cls} ${mask ? 'masked' : ''}" aria-hidden="true"><i class="eye l"></i><i class="eye r"></i><i class="mouth"></i><i class="cheek l"></i><i class="cheek r"></i><i class="m-mask"></i></div>`;

function hud() {
  return `<header class="hud">
    <button class="logo" data-go="feed" aria-label="Bảng tin">${mascot('tiny')}<b>LTT</b></button>
    <div class="hud-stats">
      <button class="chip fire" data-toast="Chuỗi ${me.streak} ngày. Đăng nhập mai để giữ lửa!">${icon('fire')}<b>${me.streak}</b></button>
      <button class="chip gem" data-toast="1.840 XP · cấp ${me.level}">${icon('sparkle')}<b>${n(me.xp)}</b></button>
      <button class="chip bell" data-toast="2 thông báo mới">${icon('bell')}<i class="dot"></i></button>
      <button data-go="profile" class="hud-me" aria-label="Hồ sơ">${av('me')}<span class="lv">${me.level}</span></button>
    </div>
  </header>`;
}

function nav(active) {
  const items = [['feed', 'home', 'Bảng tin'], ['campus', 'map', 'Trường'], ['compose', 'plus', 'Viết'], ['chat', 'chat', 'Tin nhắn'], ['profile', 'user', 'Tôi']];
  return `<nav class="dock" aria-label="Điều hướng">${items.map(([s, ic, l]) => `<button data-go="${s}" class="${s === active ? 'on' : ''} ${s === 'compose' ? 'big' : ''}" aria-label="${l}">${icon(ic)}<span>${l}</span>${s === 'chat' ? '<i class="badge">16</i>' : ''}</button>`).join('')}</nav>`;
}

const xpbar = (cls = '') => `<div class="xp ${cls}"><div class="xp-top"><b>Cấp ${me.level}</b><span>${n(me.xp)} / ${n(xpNext)} XP</span></div><div class="bar"><i style="--p:${(me.xp / xpNext) * 100}%"></i></div></div>`;

function questCard() {
  return `<section class="card quests"><div class="ch"><h2>${icon('trophy')} Nhiệm vụ hôm nay</h2><span class="timer">còn 14 giờ</span></div>
    ${quests.map((q, i) => `<div class="quest ${q.d >= q.of ? 'done' : ''}" style="--i:${i}"><span class="qi">${icon(q.d >= q.of ? 'check' : q.ic)}</span><div class="qb"><b>${q.t}</b><div class="bar sm"><i style="--p:${(q.d / q.of) * 100}%"></i></div></div><span class="qx">+${q.xp}</span></div>`).join('')}
  </section>`;
}

function postCard(p, i) {
  const u = p.cfs ? null : D.user(p.author);
  const head = p.cfs
    ? `<span class="av anon">${icon('mask')}</span><div class="ph"><b>Confession #${p.id}</b><span>${p.topic} · ${p.time}</span></div>`
    : `${av(p.author)}<div class="ph"><b>${esc(u.name)} ${u.verified ? icon('verified', 'vf') : ''}</b><span>${esc(u.cls)} · ${p.time}</span></div>`;
  return `<article class="card post ${p.cfs ? `cfs m-${p.mood}` : ''}" style="--i:${i}" data-go="post" data-id="${p.id}">
    <div class="pt">${head}${p.hot ? `<span class="hot">${icon('fire')} Hot</span>` : ''}</div>
    <p>${esc(p.text)}</p>
    ${p.poll ? `<div class="poll">${p.poll.options.map(([o, v], k) => `<button class="opt ${k === 0 ? 'win' : ''}" data-toast="Đã bình chọn: ${o}. +5 XP"><i style="--v:${v}%"></i><b>${o}</b><em>${v}%</em></button>`).join('')}</div>` : ''}
    ${p.image ? `<div class="img stage"><span>${icon('music')}</span><b>Đêm nhạc 20/11</b></div>` : ''}
    <div class="pf"><button class="rx" data-like>${icon('heart')}<b>${p.likes}</b></button><span class="rx">${icon('comment')}<b>${p.comments}</b></span><span class="rx">${icon('share')}<b>${p.shares}</b></span></div>
  </article>`;
}

const steps = ['Chủ đề', 'Viết', 'Chế độ', 'Gửi'];
const moods = ['peach', 'sky', 'mint', 'lilac', 'lemon'];

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="sp-stage">${mascot('big bounce')}<div class="shadow"></div></div><h1 class="sp-word">${'LTT'.split('').map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</h1><p>Đang nhồi đất sét...</p></div>`,

  landing: () => `<div class="land">
      <header class="l-top"><div class="logo">${mascot('tiny')}<b>LTT</b></div><button class="btn white" data-go="auth">Đăng nhập</button></header>
      <section class="hero">
        <div class="h-copy">
          <span class="pill">${icon('sparkle')} Mùa giải học kỳ I đang mở</span>
          <h1>Đi học vui hơn khi <em>có điểm thưởng</em>.</h1>
          <p>Viết confession, chấm thầy cô, săn quán ngon quanh trường. Mỗi việc tử tế cộng XP cho bạn và cho cả lớp.</p>
          <div class="cta"><button class="btn primary big" data-go="auth">Chơi ngay ${icon('arrow')}</button><button class="btn white big" data-go="feed">Xem thử</button></div>
          <div class="proof">${['u2', 'u1', 'u8', 'u3'].map((u) => av(u)).join('')}<span><b>2.184</b> bạn đang giữ chuỗi</span></div>
        </div>
        <div class="h-art">
          <div class="blob b1"></div><div class="blob b2"></div>
          ${mascot('hero bounce')}
          <div class="float f1">${icon('fire')}<b>12</b><span>ngày</span></div>
          <div class="float f2">${icon('trophy')}<b>Hạng 1</b><span>11A3</span></div>
          <div class="float f3">+20 XP</div>
        </div>
      </section>
      <section class="feat">
        ${[['mask', 'Ẩn danh thật', 'Đeo mặt nạ là không ai biết, kể cả ban quản trị.', 'pink'], ['map', 'Bản đồ ngày học', 'Thời khoá biểu thành một chặng đường, tiết nào xong là qua màn.', 'blue'], ['trophy', 'Đua cùng lớp', 'Bảng xếp hạng lớp mỗi tuần, quà là một buổi liên hoan.', 'yellow']].map(([ic, t, d, c], i) => `<div class="card f ${c}" style="--i:${i}"><span class="fi">${icon(ic)}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}
      </section>
    </div>`,

  auth: () => `<div class="auth">
      <div class="card a-card">
        <div class="dots-step"><i class="on"></i><i class="on"></i><i></i></div>
        ${mascot('mid wave')}
        <h1>Chào bạn mới!</h1>
        <p class="mut">Bước 2/3 · Chọn lớp để vào đúng đội.</p>
        <div class="classes">${['10A1', '10A2', '11A3', '11A5', '12A1', '12A3'].map((c) => `<button class="cls ${c === '11A3' ? 'on' : ''}" data-toggle="on">${c}</button>`).join('')}</div>
        <label class="field">${icon('mail')}<input value="quocvan@ltt.edu.vn" aria-label="Email trường"></label>
        <button class="btn primary big wide" data-go="feed">Tiếp tục ${icon('arrow')}</button>
        <button class="btn ghost wide" data-go="landing">Để sau</button>
        <div class="reward">${icon('sparkle')} Hoàn tất để nhận huy hiệu <b>Tân binh</b> và 50 XP</div>
      </div>
    </div>`,

  feed: () => `${hud()}
    <div class="layout">
      <aside class="side-l">${xpbar('card')}${questCard()}</aside>
      <main class="mid">
        <div class="m-only">${xpbar('card')}</div>
        <section class="stories">${D.stories.map((s, i) => `<button class="st ${s.seen ? 'seen' : ''}" style="--i:${i}" data-toast="${esc(s.text ?? 'Đăng tin mới · +10 XP')}">${s.own ? `<span class="av add">${icon('plus')}</span>` : av(s.user)}<span>${esc(s.own ? 'Tin của bạn' : s.label)}</span></button>`).join('')}</section>
        <div class="m-only">${questCard()}</div>
        <div class="tabs" role="tablist">${D.tabs.map((t, i) => `<button class="${i === 0 ? 'on' : ''}" role="tab">${t}</button>`).join('')}</div>
        ${D.posts.map(postCard).join('')}
      </main>
      <aside class="side-r">
        <section class="card board"><div class="ch"><h2>${icon('trophy')} Đua lớp tuần này</h2></div>${classes.map(([c, x], i) => `<div class="row ${c === me.cls ? 'mine' : ''}"><span class="rk r${i + 1}">${i + 1}</span><b>${c}</b><div class="bar sm"><i style="--p:${(x / classes[0][1]) * 100}%"></i></div><em>${n(x)}</em></div>`).join('')}</section>
        <section class="card next" data-go="campus"><span class="lbl">Màn tiếp theo · ${tt.next.inMin} phút</span><b class="big">${tt.next.subject}</b><span>${tt.next.room}</span><span class="mut">${tt.next.teacher}</span></section>
      </aside>
    </div>
    <button class="fab" data-go="compose" aria-label="Viết confession">${icon('plus')}</button>
    ${nav('feed')}`,

  compose: () => `${hud()}
    <main class="wiz" data-at="0">
      <div class="wz-top"><button class="iconbtn" data-go="feed" aria-label="Đóng">${icon('close')}</button>
        <div class="wz-prog"><i></i></div><span class="wz-xp">+20 XP</span></div>
      <ol class="wz-steps">${steps.map((s, i) => `<li data-n="${i}"><span>${i + 1}</span>${s}</li>`).join('')}</ol>
      <div class="wz-view"><div class="wz-track">
        <section class="wz-pane">
          <h1>Hôm nay bạn muốn kể về gì?</h1>
          <div class="topics">${D.topics.map((t, i) => `<button class="topic m-${moods[i % 5]} ${i === 1 ? 'on' : ''}" data-pick="${t}" style="--i:${i}">${icon(['comment', 'heart', 'book', 'laugh', 'search', 'food'][i])}<b>${t}</b></button>`).join('')}</div>
        </section>
        <section class="wz-pane">
          <h1>Kể đi, không ai vội đâu.</h1>
          <div class="card paper"><textarea id="cfs-text" rows="6" maxlength="500" placeholder="Viết điều bạn muốn nói...">Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</textarea>
            <div class="meter"><div class="bar sm"><i id="cfs-meter" style="--p:18%"></i></div><span id="cfs-count">90/500</span></div></div>
          <div class="tips">${icon('shield')} Không ghi tên đầy đủ hay số điện thoại của người khác nhé.</div>
        </section>
        <section class="wz-pane">
          <h1>Bạn muốn xuất hiện thế nào?</h1>
          <div class="modes">
            <button class="mode on" data-mode="anon">${mascot('mid', true)}<b>Đeo mặt nạ</b><span>Ẩn danh hoàn toàn. Không ai thấy tên, kể cả ban quản trị.</span></button>
            <button class="mode" data-mode="pub">${mascot('mid')}<b>Lộ mặt</b><span>Hiện tên ${esc(me.name)} và lớp ${me.cls}.</span></button>
          </div>
        </section>
        <section class="wz-pane done-pane">
          <div class="confetti">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
          ${mascot('big bounce', true)}
          <h1>Sẵn sàng gửi!</h1>
          <p class="mut">Bài sẽ được duyệt trong khoảng 2 phút. Bạn nhận <b>+20 XP</b> khi bài lên bảng tin.</p>
          <div class="card preview m-peach"><span class="lbl">${icon('mask')} Crush · Ẩn danh</span><p>Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</p></div>
        </section>
      </div></div>
      <div class="wz-nav"><button class="btn ghost big" data-step="-1">${icon('back')} Quay lại</button><button class="btn primary big" data-step="1">Tiếp ${icon('arrow')}</button></div>
    </main>`,

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return `${hud()}
      <main class="detail">
        <button class="iconbtn back" data-go="feed" aria-label="Quay lại">${icon('back')}</button>
        ${postCard(p, 0)}
        <section class="card react"><span class="lbl">Thả cảm xúc · +2 XP</span><div class="rxs">${D.reactions.map(([ic, l], i) => `<button class="rb" data-like style="--i:${i}" aria-label="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div></section>
        <h2 class="sec">${p.comments} bình luận</h2>
        <div class="comments">${(D.comments[1286] ?? []).map((m, i) => `<div class="cm ${m.op ? 'op' : ''}" style="--i:${i}">${m.author ? av(m.author) : `<span class="av anon">${icon('mask')}</span>`}<div class="bub"><b>${esc(m.author ? D.user(m.author).name : m.anon)} ${m.op ? '<em>Tác giả</em>' : ''}${m.author ? `<span class="lvb">Lv ${3 + i * 2}</span>` : ''}</b><p>${esc(m.text)}</p><div class="cmf"><span>${m.time}</span><button data-like>${icon('heart')}<b>${m.likes}</b></button><button data-toast="Trả lời">Trả lời</button></div></div></div>`).join('')}</div>
        <form class="reply" onsubmit="return false"><span class="av anon">${icon('mask')}</span><input placeholder="Bình luận tử tế · +5 XP" aria-label="Bình luận"><button class="btn primary" data-toast="Đã gửi bình luận · +5 XP">${icon('send')}</button></form>
      </main>`;
  },

  chat: () => `${hud()}
    <div class="chatwrap">
      <aside class="clist">
        <div class="search">${icon('search')}<input placeholder="Tìm bạn, nhóm" aria-label="Tìm"></div>
        ${D.chats.map((c, i) => `<button class="ci ${i === 0 ? 'on' : ''}" style="--i:${i}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}${c.online ? '<i class="on-dot"></i>' : ''}<div><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span>${esc(c.last)}</span></div><em>${c.time}</em>${c.unread ? `<i class="badge">${c.unread}</i>` : ''}</button>`).join('')}
      </aside>
      <main class="thread">
        <header class="th-h">${av('u2')}<div><b>Ngọc Anh</b><span>Chuỗi nhắn tin ${icon('fire')} 23 ngày</span></div><button class="iconbtn" data-toast="Gọi video">${icon('phone')}</button></header>
        <div class="msgs">${D.thread.map((m, i) => `<div class="msg ${m.from === 'me' ? 'me' : ''}" style="--i:${i}"><p>${esc(m.text)}</p>${m.time ? `<span>${m.time}</span>` : ''}</div>`).join('')}
          <div class="msg sticker" style="--i:6">${mascot('mid wave')}</div>
          <div class="typing"><i></i><i></i><i></i></div></div>
        <form class="composer" onsubmit="return false"><button class="iconbtn" data-toast="Nhãn dán">${icon('laugh')}</button><input placeholder="Nhắn Ngọc Anh..." aria-label="Tin nhắn"><button class="btn primary" data-toast="Đã gửi">${icon('send')}</button></form>
      </main>
    </div>
    ${nav('chat')}`,

  campus: () => `${hud()}
    <main class="campus">
      <section class="card path-card">
        <div class="ch"><h2>${icon('map')} Chặng hôm nay · Thứ Tư</h2><span class="timer">${tt.now}</span></div>
        <div class="path">${tt.periods.map((r, i) => `<div class="node ${r.p < 4 ? 'done' : r.p === 4 ? 'now' : ''}" style="--i:${i}; --x:${[0, 60, 20, -50, 10][i]}px"><button class="nb" data-toast="Tiết ${r.p} · ${esc(r[tt.today])} · ${r.at}">${r.p < 4 ? icon('check') : r.p === 4 ? icon('play') : icon('lock')}</button><span><b>${esc(r[tt.today])}</b>${r.at}</span>${r.p === 4 ? `<em class="tag">Tiết sau · ${tt.next.room}</em>` : ''}</div>`).join('')}
          <div class="node chest" style="--i:5; --x:-10px"><button class="nb" data-toast="Học xong 5 tiết: +30 XP">${icon('trophy')}</button><span><b>Rương cuối ngày</b>+30 XP</span></div></div>
      </section>
      <section class="card week"><div class="ch"><h2>${icon('calendar')} Cả tuần</h2></div><div class="wk">${D.days.map((d) => `<div class="wd ${d === tt.today ? 'today' : ''}"><b>${d}</b>${tt.periods.map((r) => `<span>${esc(r[d]) || '·'}</span>`).join('')}</div>`).join('')}</div></section>
      <section class="teach"><div class="ch"><h2>${icon('teacher')} Thẻ thầy cô</h2><span class="mut">Sưu tầm 4/32</span></div>
        <div class="tcards">${D.teachers.map((t, i) => `<article class="card tc c${i}" style="--i:${i}"><div class="tc-top"><span class="tc-av">${esc(t.name.split(' ').pop()[0])}</span><span class="rate">${icon('star')}${t.rating}</span></div><b>${esc(t.name)}</b><span class="mut">${t.subject} · ${t.reviews} lượt chấm</span><p>“${esc(t.quote)}”</p><div class="tags">${t.tags.map((g) => `<i>${g}</i>`).join('')}</div><button class="btn white wide" data-toast="Mở form chấm điểm · +15 XP">Chấm điểm</button></article>`).join('')}</div></section>
      <section class="card foodmap"><div class="ch"><h2>${icon('food')} Săn quán quanh trường</h2></div>
        <div class="island">${D.food.map((f, i) => `<button class="fpin ${f.open ? '' : 'closed'}" style="left:${f.x}%;top:${f.y}%;--i:${i}" data-toast="${esc(f.name)} · ${f.rating}★">${icon('food')}</button>`).join('')}<span class="school">${icon('book')} LTT</span></div>
        <div class="flist">${D.food.slice(0, 4).map((f, i) => `<div class="fi-row"><b>${esc(f.name)}</b><span class="mut">${f.kind} · ${f.dist} · ${f.price}</span><div class="stamps">${Array.from({ length: 5 }, (_, k) => `<i class="${k < 4 - i ? 'on' : ''}">${icon('check')}</i>`).join('')}</div><span class="rate">${icon('star')}${f.rating}</span></div>`).join('')}</div></section>
    </main>
    ${nav('campus')}`,

  profile: () => `${hud()}
    <main class="profile">
      <section class="card p-head">
        <div class="ring" style="--p:${(me.xp / xpNext) * 100}">${av('me', 'xl')}<span class="lv big">${me.level}</span></div>
        <h1>${esc(me.name)}</h1><span class="mut">@${me.handle} · ${me.cls}</span><p>${esc(me.bio)}</p>
        <div class="stats">${[[me.posts, 'Bài'], [me.followers, 'Theo dõi'], [me.following, 'Đang theo'], [me.streak, 'Ngày lửa']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
        ${xpbar()}
        <div class="p-btns"><button class="btn primary" data-toast="Đã mở chỉnh sửa">Sửa hồ sơ</button><button class="btn white" data-dark>${icon('settings')}</button></div>
      </section>
      <section class="card"><div class="ch"><h2>${icon('trophy')} Huy hiệu</h2><span class="mut">5/8</span></div><div class="badges">${badges.map(([ic, l, on], i) => `<button class="bdg ${on ? '' : 'locked'}" style="--i:${i}" data-toast="${l}${on ? '' : ' · chưa mở'}"><span>${icon(on ? ic : 'lock')}</span><b>${l}</b></button>`).join('')}</div></section>
      <section class="card"><div class="ch"><h2>${icon('fire')} Lịch giữ lửa · tháng 12</h2></div><div class="cal">${Array.from({ length: 31 }, (_, i) => `<i class="${i < 3 ? 'on' : i < 12 && i > 0 ? '' : ''} ${i === 2 ? 'today' : ''}">${i + 1}</i>`).join('')}</div></section>
      <section class="card notif"><div class="ch"><h2>${icon('bell')} Thông báo</h2></div>${D.notifications.map((x) => `<div class="nt ${x.unread ? 'un' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><span>${x.time}</span></div>`).join('')}</section>
    </main>
    ${nav('profile')}`,

  admin: () => `${hud()}
    <main class="admin">
      <h1 class="ah">${icon('shield')} Phòng điều khiển</h1>
      <div class="kpis">${D.admin.kpis.map((k, i) => `<div class="card kpi ${k.warn ? 'warn' : ''} k${i}" style="--i:${i}"><span>${k.label}</span><b>${k.value}</b><em>${k.delta}</em><div class="minibars">${k.spark.map((v) => `<i style="--v:${v / Math.max(...k.spark)}"></i>`).join('')}</div></div>`).join('')}</div>
      <section class="card queue"><div class="ch"><h2>${icon('flag')} Hàng chờ duyệt</h2><span class="timer">${D.admin.queue.length} bài</span></div>
        ${D.admin.queue.map((q, i) => `<div class="q ${q.risk ? 'risk' : ''}" style="--i:${i}"><div class="qh"><span class="kind">${q.kind} #${q.id}</span>${q.flags ? `<span class="flags">${icon('flag')} ${q.flags} báo cáo</span>` : ''}<em>${q.age}</em></div><p>${esc(q.text)}</p><div class="qa"><button class="btn ok" data-toast="Đã duyệt #${q.id}">${icon('check')} Duyệt</button><button class="btn no" data-toast="Đã gỡ #${q.id}">${icon('close')} Gỡ</button><button class="btn white" data-toast="Đã chuyển cho tổ trưởng">Chuyển</button></div></div>`).join('')}</section>
      <section class="card wkc"><div class="ch"><h2>${icon('chart')} Bài mới theo ngày</h2></div><div class="cols">${D.admin.week.map(([d, v], i) => `<div style="--v:${v / 166};--i:${i}"><i></i><span>${d}</span></div>`).join('')}</div></section>
    </main>`,
};

function mountWizard(root) {
  const wiz = root.querySelector('.wiz');
  if (!wiz) return;
  const set = (k) => {
    const at = Math.max(0, Math.min(3, k));
    wiz.dataset.at = at;
    wiz.querySelector('[data-step="1"]').innerHTML = at === 3 ? `Gửi bài ${icon('send')}` : `Tiếp ${icon('arrow')}`;
  };
  wiz.addEventListener('click', (e) => {
    const s = e.target.closest('[data-step]');
    if (s) {
      const cur = Number(wiz.dataset.at);
      if (s.dataset.step === '1' && cur === 3) { toast('Đã gửi! Bài đang chờ duyệt · +20 XP'); return; }
      set(cur + Number(s.dataset.step));
    }
    const pick = e.target.closest('[data-pick]');
    if (pick) { wiz.querySelectorAll('[data-pick]').forEach((b) => b.classList.toggle('on', b === pick)); setTimeout(() => set(1), 280); }
    const mode = e.target.closest('[data-mode]');
    if (mode) wiz.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b === mode));
    const li = e.target.closest('.wz-steps li');
    if (li) set(Number(li.dataset.n));
  });
  const ta = wiz.querySelector('#cfs-text');
  ta?.addEventListener('input', () => {
    wiz.querySelector('#cfs-count').textContent = `${ta.value.length}/500`;
    wiz.querySelector('#cfs-meter').style.setProperty('--p', `${(ta.value.length / 500) * 100}%`);
  });
}

boot({ screens: S, mount: (s) => { if (s === 'compose') mountWizard(document); } });
