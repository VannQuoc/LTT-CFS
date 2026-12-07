import { boot, icon, esc, av, n, toast, D } from '../../shared/kit.js';

// Chat-first: mọi thứ là một cuộc trò chuyện. Kênh confession là nhóm chat, tiện ích là bot.
const tt = D.timetable;
const cfs = D.cfsOnly();

const inbox = [
  { id: 'feed', kind: 'channel', name: '#confession', ic: 'mask', last: 'Ẩn danh: Gửi bạn nam áo khoác xám…', time: '5 ph', unread: 9, pin: true },
  { id: 'campus', kind: 'bot', name: 'LTT Bot', ic: 'sparkle', last: 'Tiết sau: Hoá học · P.304 · còn 20 phút', time: '09:20', unread: 1, pin: true },
  { id: 'chat', user: 'u2', name: 'Ngọc Anh', last: 'Mai học nhóm 7h ở thư viện nha', time: '2 ph', unread: 2, online: true },
  { id: 'g1', group: '12', hue: 45, name: '12A1 · Lớp mình', last: 'Khang: ai chụp bài Văn chưa', time: '10 ph', unread: 14 },
  { id: 'admin', kind: 'mod', name: 'Kiểm duyệt', ic: 'shield', last: 'Bot: 23 bài đang chờ duyệt', time: '12 ph', unread: 7 },
  { id: 'g2', user: 'u1', name: 'Minh Khang', last: 'Ok cảm ơn nhiều nha', time: '1 giờ', online: true },
  { id: 'g3', group: 'ÂN', hue: 265, name: 'CLB Âm nhạc', last: 'Bảo Ngọc: tối nay tập 19h', time: '3 giờ' },
  { id: 'profile', kind: 'bot', name: 'Thông báo', ic: 'bell', last: 'Ngọc Anh và 23 người đã thả tim', time: 'Hôm qua' },
];

const chatAv = (c, cls = '') => c.user ? av(c.user, cls) : c.group ? `<span class="av ${cls}" style="--h:${c.hue}">${c.group}</span>` : `<span class="av sys ${c.kind} ${cls}">${icon(c.ic)}</span>`;

function list(active) {
  return `<aside class="inbox" aria-label="Hộp thư">
    <header class="ib-h"><button data-go="profile" aria-label="Hồ sơ">${av('me')}</button><h1>Tin nhắn</h1><button class="ib-btn" data-dark aria-label="Sáng tối">${icon('moon')}</button><button class="ib-btn" data-go="compose" aria-label="Viết">${icon('plus')}</button></header>
    <label class="srch">${icon('search')}<input placeholder="Tìm người, nhóm, bot, confession" aria-label="Tìm"></label>
    <div class="folders">${['Tất cả', 'Chưa đọc', 'Nhóm', 'Bot'].map((f, i) => `<button class="${i === 0 ? 'on' : ''}">${f}</button>`).join('')}</div>
    <div class="ib-list">${inbox.map((c, i) => `<button class="row ${c.id === active ? 'on' : ''}" ${['feed', 'campus', 'chat', 'admin', 'profile'].includes(c.id) ? `data-go="${c.id}"` : `data-toast="Mở ${esc(c.name)}"`} style="--i:${i}">
      <span class="avw">${chatAv(c)}${c.online ? '<i class="online"></i>' : ''}</span>
      <span class="rb"><b>${esc(c.name)} ${c.kind === 'bot' ? '<em class="botb">BOT</em>' : ''}${c.pin ? icon('pinned', 'pin') : ''}</b><span>${esc(c.last)}</span></span>
      <span class="rm"><em>${c.time}</em>${c.unread ? `<i class="ub">${c.unread}</i>` : ''}</span></button>`).join('')}</div>
  </aside>`;
}

function head(c, sub, extra = '') {
  return `<header class="cv-h"><button class="ib-btn back" data-toggle="drawer" data-target=".shell" aria-label="Hộp thư">${icon('back')}<i class="ub">28</i></button>${chatAv(c)}<div class="cv-t"><b>${esc(c.name)}</b><span>${sub}</span></div>${extra}<button class="ib-btn" data-toast="Tìm trong cuộc trò chuyện" aria-label="Tìm">${icon('search')}</button><button class="ib-btn" data-toggle="info" data-target=".shell" aria-label="Thông tin">${icon('more')}</button></header>`;
}

function shell(active, main, info = '') {
  return `<div class="shell">${list(active)}<section class="conv">${main}</section>${info ? `<aside class="info">${info}</aside>` : ''}</div>`;
}

const day = (t) => `<div class="day"><span>${t}</span></div>`;

function cfsBubble(p, i) {
  return `<div class="m in cfs" style="--i:${i}"><span class="av mask">${icon('mask')}</span>
    <div class="mb"><span class="who">Ẩn danh · ${p.topic} <em>#${p.id}</em></span>
      <div class="bub" data-go="post" data-id="${p.id}"><p>${esc(p.text)}</p><span class="meta">${p.time}</span></div>
      <div class="tap"><button data-like>${icon('heart')}<b>${p.likes}</b></button><button data-toast="Haha">${icon('laugh')}<b>${Math.round(p.likes / 6)}</b></button><button class="thr" data-go="post" data-id="${p.id}">${icon('comment')} ${p.comments} trả lời ${icon('next')}</button></div>
    </div></div>`;
}

function composer(anon = true) {
  return `<form class="composer ${anon ? 'anon' : ''}" onsubmit="return false">
    <button type="button" class="maskbtn" data-toggle="anon" data-target=".composer" aria-label="Bật tắt ẩn danh">${icon('mask')}</button>
    <div class="cin"><span class="as">${anon ? 'Gửi ẩn danh' : 'Gửi bằng tên Quốc Văn'}</span><input placeholder="Nhắn vào #confession…" aria-label="Nội dung"></div>
    <button type="button" class="ib-btn" data-toast="Đính kèm ảnh" aria-label="Ảnh">${icon('image')}</button>
    <button type="button" class="send" data-go="compose" aria-label="Soạn">${icon('send')}</button>
  </form>`;
}

const channelInfo = `<div class="in-card"><span class="av sys channel xl">${icon('mask')}</span><h2>#confession</h2><p class="mut">2.184 thành viên · Kênh ẩn danh của trường</p>
  <div class="in-acts">${[['bell', 'Tắt tiếng'], ['search', 'Tìm'], ['pinned', 'Đã ghim']].map(([ic, l]) => `<button data-toast="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div></div>
  <div class="in-sec"><h3>Luật kênh</h3><ol><li>Không ghi họ tên đầy đủ, số điện thoại.</li><li>Không xúc phạm, không body shaming.</li><li>Bài được kiểm duyệt trước khi lên kênh.</li></ol></div>
  <div class="in-sec"><h3>Chủ đề</h3><div class="chips">${D.topics.map((t) => `<button data-toast="Lọc: ${t}">${t}</button>`).join('')}</div></div>
  <div class="in-sec"><h3>Đang nói nhiều</h3>${D.trending.map((t, i) => `<div class="trend"><b>${i + 1}</b>${t}</div>`).join('')}</div>`;

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="sp-bubbles"><div class="sb s1">Ê</div><div class="sb s2 me">Gì đó</div><div class="sb s3">Có app mới của trường nè</div><div class="sb s4 typing"><i></i><i></i><i></i></div></div><div class="sp-logo">${icon('chat')}<b>LTT</b></div></div>`,

  landing: () => `<div class="land">
      <header class="l-top"><div class="logo">${icon('chat')}<b>LTT</b></div><button class="btn line" data-go="auth">Đăng nhập</button></header>
      <div class="l-grid">
        <div class="l-copy"><h1>Cả trường,<br>trong một <span>hộp thư</span>.</h1><p>Confession là một nhóm chat. Thời khoá biểu là một con bot. Quán ăn, chấm thầy cô, thông báo: hỏi là có, không cần mở mười cái tab.</p>
          <div class="qr">${[['auth', 'Bắt đầu ngay'], ['feed', 'Vào #confession'], ['campus', 'Hỏi LTT Bot']].map(([g, l], i) => `<button class="${i === 0 ? 'pri' : ''}" data-go="${g}">${l}</button>`).join('')}</div></div>
        <div class="phone"><div class="ph-h">${icon('back')}<span class="av sys bot">${icon('sparkle')}</span><b>LTT Bot</b></div>
          <div class="ph-body">
            <div class="m out" style="--i:0"><div class="bub"><p>Tiết sau học gì?</p></div></div>
            <div class="m in" style="--i:1"><div class="bub card-b"><span class="lbl">Tiết 4 · 09:40</span><b class="big">Hoá học</b><span>P.304 · Dãy B · Cô Trần Thu Hà</span><div class="prog"><i></i></div><span class="mut">Còn 20 phút</span></div></div>
            <div class="m out" style="--i:2"><div class="bub"><p>Có gì ăn gần cổng không?</p></div></div>
            <div class="m in" style="--i:3"><div class="bub"><p>Trà tắc Dì Năm, 40 m, 4.9★. Đang mở cửa.</p></div></div>
            <div class="qr sm" style="--i:4"><button>Chỉ đường</button><button>Quán khác</button><button>Chấm điểm</button></div>
          </div></div>
      </div>
    </div>`,

  auth: () => `<div class="authw"><div class="phone tall">
      <div class="ph-h"><span class="av sys bot">${icon('sparkle')}</span><div class="cv-t"><b>LTT Bot</b><span>Đăng nhập</span></div></div>
      <div class="ph-body">
        ${day('Hôm nay')}
        <div class="m in" style="--i:0"><div class="bub"><p>Chào bạn! Mình là LTT Bot. Cho mình xin email trường để đăng nhập nhé.</p></div></div>
        <div class="m out" style="--i:1"><div class="bub"><p>quocvan@ltt.edu.vn</p><span class="meta">${icon('check')}${icon('check')}</span></div></div>
        <div class="m in" style="--i:2"><div class="bub"><p>Mình vừa gửi mã 6 số vào email đó. Nhập vào đây là xong:</p><div class="otp">${'482913'.split('').map((d, i) => `<span style="--i:${i}">${i < 4 ? d : ''}</span>`).join('')}</div><span class="meta">Mã hết hạn sau 4:58</span></div></div>
        <div class="m in" style="--i:3"><div class="bub"><p>Lần đầu vào? Bạn có thể bật mật khẩu sau trong phần cài đặt.</p></div></div>
        <div class="qr sm" style="--i:4"><button class="pri" data-go="feed">Xác nhận</button><button data-toast="Đã gửi lại mã">Gửi lại mã</button><button data-go="landing">Dùng email khác</button></div>
      </div></div></div>`,

  feed: () => shell('feed', `${head(inbox[0], '2.184 thành viên · 312 đang online')}
      <div class="pinbar" data-go="post" data-id="p2">${icon('pinned')}<div><b>Đoàn trường</b><span>Lịch thi học kỳ I đã có trên bảng tin…</span></div></div>
      <div class="msgs">
        ${day('Hôm nay')}
        ${cfsBubble(cfs[0], 0)}
        <div class="m in" style="--i:1">${av('u4')}<div class="mb"><span class="who">Đoàn trường ${icon('verified', 'vf')}</span>
          <div class="bub poll"><b>Em đã xem lịch thi chưa?</b>${D.posts[3].poll.options.map(([o, v], k) => `<button class="po ${k === 0 ? 'me' : ''}" data-toast="Đã chọn: ${o}"><i style="--v:${v}%"></i><span>${k === 0 ? icon('check') : ''}${o}</span><em>${v}%</em></button>`).join('')}<span class="meta">512 lượt bình chọn · 1 giờ</span></div></div></div>
        ${cfsBubble(cfs[1], 2)}
        <div class="sys-msg">${icon('shield')} 2 bài vừa được duyệt</div>
        ${cfsBubble(cfs[2], 3)}
        ${cfsBubble(cfs[3], 4)}
        <div class="m in typing-row"><span class="av mask">${icon('mask')}</span><div class="bub typing"><i></i><i></i><i></i></div><span class="mut sm">Ai đó đang viết ẩn danh…</span></div>
      </div>
      ${composer(true)}`, channelInfo),

  compose: () => shell('feed', `${head(inbox[0], 'Đang soạn confession')}
      <div class="msgs dim">${cfsBubble(cfs[0], 0)}</div>
      <div class="draft">
        <div class="dr-prev"><span class="lbl">Xem trước bài sẽ hiện thế nào</span>
          <div class="m in cfs"><span class="av mask">${icon('mask')}</span><div class="mb"><span class="who">Ẩn danh · Crush <em>#1287</em></span><div class="bub"><p>Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</p><span class="meta">Chờ duyệt</span></div></div></div></div>
        <div class="dr-opts">
          <div class="chips">${D.topics.map((t, i) => `<button class="${i === 1 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div>
          <label class="sw"><input type="checkbox" checked><span></span>${icon('mask')} Ẩn danh hoàn toàn</label>
          <label class="sw"><input type="checkbox"><span></span>${icon('clock')} Tự xoá sau 24 giờ</label>
          <label class="sw"><input type="checkbox" checked><span></span>${icon('comment')} Cho phép trả lời</label>
        </div>
        <form class="composer anon big" onsubmit="return false"><button type="button" class="maskbtn" data-toggle="anon" data-target=".composer" aria-label="Ẩn danh">${icon('mask')}</button>
          <div class="cin"><span class="as">Gửi ẩn danh · 90/500</span><textarea rows="3" aria-label="Nội dung">Gửi bạn ngồi bàn đầu dãy cửa sổ lớp 11A5: cảm ơn vì đã cho mình mượn bút hôm kiểm tra Lý.</textarea></div>
          <button type="button" class="send" data-toast="Đã gửi! Bài đang chờ duyệt khoảng 2 phút" aria-label="Gửi">${icon('send')}</button></form>
      </div>`, channelInfo),

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    const cms = D.comments[1286] ?? [];
    return shell('feed', `<header class="cv-h"><button class="ib-btn" data-go="feed" aria-label="Quay lại">${icon('back')}</button><div class="cv-t"><b>Luồng trả lời</b><span>#confession · ${p.comments} trả lời</span></div><button class="ib-btn" data-toast="Đã theo dõi luồng">${icon('bell')}</button></header>
      <div class="msgs">
        ${p.cfs ? cfsBubble(p, 0) : `<div class="m in">${av(p.author)}<div class="mb"><span class="who">${esc(D.user(p.author).name)}</span><div class="bub"><p>${esc(p.text)}</p></div></div></div>`}
        <div class="rx-bar">${D.reactions.map(([ic, l], i) => `<button data-like style="--i:${i}" aria-label="${l}">${icon(ic)}<b>${[312, 41, 66, 12, 8][i]}</b></button>`).join('')}</div>
        ${day(`${p.comments} trả lời`)}
        ${cms.map((m, i) => `<div class="m ${m.op ? 'in op' : 'in'}" style="--i:${i + 1}">${m.author ? av(m.author) : `<span class="av mask">${icon('mask')}</span>`}<div class="mb"><span class="who">${esc(m.author ? D.user(m.author).name : m.anon)}${m.op ? ' <em class="opb">Tác giả</em>' : ''}</span><div class="bub"><p>${esc(m.text)}</p><span class="meta">${m.time}</span></div><div class="tap"><button data-like>${icon('heart')}<b>${m.likes}</b></button></div></div></div>`).join('')}
        <div class="m out" style="--i:6"><div class="bub"><p>Mong là hai bạn gặp được nhau nha</p><span class="meta">vừa xong ${icon('check')}</span></div></div>
      </div>
      <form class="composer" onsubmit="return false"><button type="button" class="maskbtn" data-toggle="anon" data-target=".composer" aria-label="Ẩn danh">${icon('mask')}</button><div class="cin"><span class="as">Trả lời trong luồng</span><input placeholder="Viết trả lời…" aria-label="Trả lời"></div><button type="button" class="send" data-toast="Đã gửi trả lời">${icon('send')}</button></form>`, channelInfo);
  },

  chat: () => shell('chat', `${head(inbox[2], '<i class="dotg"></i> Đang hoạt động', `<button class="ib-btn" data-toast="Gọi thoại" aria-label="Gọi">${icon('phone')}</button>`)}
      <div class="msgs">
        ${day('Hôm qua')}
        <div class="m in" style="--i:0">${av('u2')}<div class="mb"><div class="bub"><p>Ê mai có kiểm tra 15 phút Văn không bà?</p></div></div></div>
        <div class="m out grp" style="--i:1"><div class="bub"><p>Có đó, cô dặn ôn bài Vợ chồng A Phủ</p></div></div>
        <div class="m out" style="--i:2"><div class="bub file"><span class="fic">${icon('book')}</span><div><b>dan-y-vo-chong-a-phu.pdf</b><span>2 trang · 184 KB</span></div></div></div>
        <div class="m in" style="--i:3">${av('u2')}<div class="mb"><div class="bub"><p>Cứu tinh luôn</p></div><div class="tap one"><span>${icon('heart')}</span></div></div></div>
        ${day('Hôm nay')}
        <div class="m in" style="--i:4">${av('u2')}<div class="mb"><div class="bub voice"><button class="play" data-toast="Đang phát tin nhắn thoại">${icon('play')}</button><div class="wave">${Array.from({ length: 28 }, (_, i) => `<i style="--h:${[3, 6, 9, 5, 8, 12, 7, 4, 10, 6][i % 10]}"></i>`).join('')}</div><span>0:12</span></div></div></div>
        <div class="m in" style="--i:5">${av('u2')}<div class="mb"><div class="bub"><p>Mai học nhóm 7h ở thư viện nha</p><span class="meta">20:16</span></div></div></div>
        <div class="m out" style="--i:6"><div class="bub"><p>Oke, tui mang đề cương Hoá</p><span class="meta">Đã xem ${icon('check')}</span></div></div>
      </div>
      <div class="sugg">${['Oke luôn', 'Mấy giờ về?', 'Tui tới trễ chút'].map((s) => `<button data-toast="Đã gửi: ${s}">${s}</button>`).join('')}</div>
      <form class="composer" onsubmit="return false"><button type="button" class="ib-btn" data-toast="Nhãn dán" aria-label="Nhãn dán">${icon('laugh')}</button><div class="cin"><input placeholder="Nhắn tin…" aria-label="Tin nhắn"></div><button type="button" class="ib-btn" data-toast="Ghi âm" aria-label="Ghi âm">${icon('music')}</button><button type="button" class="send" data-toast="Đã gửi">${icon('send')}</button></form>`,
    `<div class="in-card">${av('u2', 'xl')}<h2>Ngọc Anh</h2><p class="mut">@ngocanh · 12A1</p><div class="in-acts">${[['user', 'Hồ sơ'], ['bell', 'Tắt tiếng'], ['search', 'Tìm']].map(([ic, l]) => `<button data-toast="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div></div>
     <div class="in-sec"><h3>File đã chia sẻ</h3><div class="filel">${icon('book')} dan-y-vo-chong-a-phu.pdf</div><div class="filel">${icon('image')} so-do-hoa-11.png</div></div>
     <div class="in-sec"><h3>Nhóm chung</h3>${D.groups.slice(0, 2).map((g) => `<div class="trend"><span class="av" style="--h:${g.hue}">${g.initials}</span>${g.name}</div>`).join('')}</div>`),

  campus: () => shell('campus', `${head(inbox[1], 'Bot tiện ích · trả lời ngay')}
      <div class="msgs">
        ${day('Hôm nay')}
        <div class="m out" style="--i:0"><div class="bub"><p>Tiết sau</p></div></div>
        <div class="m in" style="--i:1"><span class="av sys bot">${icon('sparkle')}</span><div class="mb"><div class="bub card-b"><span class="lbl">Tiết 4 · ${tt.next.at}</span><b class="big">${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span><div class="prog"><i></i></div><span class="mut">Còn ${tt.next.inMin} phút. Nhớ mang bảng tuần hoàn.</span></div></div></div>
        <div class="m out" style="--i:2"><div class="bub"><p>TKB hôm nay</p></div></div>
        <div class="m in" style="--i:3"><span class="av sys bot">${icon('sparkle')}</span><div class="mb"><div class="bub tkb"><b>Thứ Tư · 11A3</b>${tt.periods.map((r) => `<div class="tr ${r.p < 4 ? 'past' : r.p === 4 ? 'now' : ''}"><span>${r.p}</span><b>${esc(r[tt.today])}</b><em>${r.at}</em></div>`).join('')}<button class="lnk" data-toast="Mở thời khoá biểu cả tuần">Xem cả tuần ${icon('next')}</button></div></div></div>
        <div class="m out" style="--i:4"><div class="bub"><p>Quán ăn gần trường</p></div></div>
        <div class="m in" style="--i:5"><span class="av sys bot">${icon('sparkle')}</span><div class="mb wide"><div class="carousel">${D.food.map((f) => `<div class="fc"><div class="fmap"><i style="left:${f.x}%;top:${f.y}%"></i></div><b>${esc(f.name)}</b><span>${f.kind} · ${f.dist} · ${f.price}</span><span class="rt">${icon('star')} ${f.rating} <em>(${f.reviews})</em> ${f.open ? '<i class="fo-op">Đang mở</i>' : '<i class="fo-cl">Đóng</i>'}</span><button data-toast="Chỉ đường tới ${esc(f.name)}">Chỉ đường</button></div>`).join('')}</div></div></div>
        <div class="m out" style="--i:6"><div class="bub"><p>Chấm thầy Tuấn</p></div></div>
        <div class="m in" style="--i:7"><span class="av sys bot">${icon('sparkle')}</span><div class="mb"><div class="bub rate"><b>${D.teachers[0].name} · ${D.teachers[0].subject}</b><span class="mut">${D.teachers[0].rating}★ từ ${D.teachers[0].reviews} lượt chấm</span><div class="stars">${[1, 2, 3, 4, 5].map((k) => `<button data-toggle="on" class="${k < 5 ? 'on' : ''}" aria-label="${k} sao">${icon('star')}</button>`).join('')}</div><div class="chips">${D.teachers[0].tags.map((t) => `<button data-toggle="on">${t}</button>`).join('')}</div><button class="pri-b" data-toast="Cảm ơn! Đánh giá được gửi ẩn danh">Gửi đánh giá ẩn danh</button></div></div></div>
      </div>
      <div class="sugg">${['Tiết sau', 'TKB tuần', 'Lịch thi', 'Quán đang mở', 'Chấm thầy cô', 'Điểm danh'].map((s) => `<button data-toast="Bot: ${s}">${s}</button>`).join('')}</div>
      <form class="composer" onsubmit="return false"><div class="cin"><input placeholder="Hỏi LTT Bot bất cứ gì…" aria-label="Hỏi bot"></div><button type="button" class="send" data-toast="Bot đang trả lời…">${icon('send')}</button></form>`),

  profile: () => shell('profile', `<header class="cv-h"><button class="ib-btn back" data-toggle="drawer" data-target=".shell" aria-label="Hộp thư">${icon('back')}</button><div class="cv-t"><b>Hồ sơ và thông báo</b><span>@${D.me.handle}</span></div><button class="ib-btn" data-dark aria-label="Sáng tối">${icon('moon')}</button></header>
      <div class="prof">
        <div class="pf-card">${av('me', 'xl')}<h2>${esc(D.me.name)}</h2><span class="mut">@${D.me.handle} · ${D.me.cls} · Đang hoạt động</span><p>${esc(D.me.bio)}</p>
          <div class="pf-stats">${[[D.me.posts, 'bài'], [D.me.followers, 'người theo dõi'], [D.me.following, 'đang theo dõi']].map(([v, l]) => `<span><b>${v}</b> ${l}</span>`).join('')}</div>
          <div class="in-acts">${[['settings', 'Cài đặt'], ['lock', 'Riêng tư'], ['share', 'Chia sẻ'], ['logout', 'Đăng xuất']].map(([ic, l]) => `<button data-toast="${l}">${icon(ic)}<span>${l}</span></button>`).join('')}</div></div>
        <div class="set-list">${[['mask', 'Confession của tôi', '7 bài · chỉ mình bạn thấy'], ['bookmark', 'Đã lưu', '23 mục'], ['bell', 'Thông báo', 'Bật cho tin nhắn, tắt cho kênh'], ['shield', 'Quyền riêng tư', 'Ai cũng có thể nhắn cho bạn']].map(([ic, t, d]) => `<button class="set" data-toast="${t}"><span class="si">${icon(ic)}</span><span><b>${t}</b><em>${d}</em></span>${icon('next')}</button>`).join('')}</div>
        ${day('Thông báo')}
        ${D.notifications.map((x, i) => `<div class="m in" style="--i:${i}">${av(x.who)}<div class="mb"><div class="bub ${x.unread ? 'unread' : ''}"><p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><span class="meta">${x.time}</span></div></div></div>`).join('')}
      </div>`),

  admin: () => shell('admin', `${head(inbox[4], 'Kênh riêng của ban quản trị · 4 người')}
      <div class="msgs">
        ${day('Hôm nay')}
        <div class="m in" style="--i:0"><span class="av sys mod">${icon('shield')}</span><div class="mb wide"><span class="who">Bot kiểm duyệt</span><div class="bub stats">${D.admin.kpis.map((k) => `<div class="${k.warn ? 'warn' : ''}"><span>${k.label}</span><b>${k.value}</b><em>${k.delta}</em></div>`).join('')}</div></div></div>
        ${D.admin.queue.map((q, i) => `<div class="m in" style="--i:${i + 1}"><span class="av sys mod">${icon('shield')}</span><div class="mb wide"><span class="who">Bot kiểm duyệt · ${q.age}</span><div class="bub mq ${q.risk ? 'risk' : ''}"><span class="lbl">${q.kind} #${q.id}${q.flags ? ` · ${icon('flag')} ${q.flags} báo cáo` : ''}${q.risk ? ' · Có thể lộ danh tính' : ''}</span><p>${esc(q.text)}</p><div class="acts"><button class="ok" data-toast="Đã duyệt #${q.id}">${icon('check')} Duyệt</button><button class="no" data-toast="Đã gỡ #${q.id}">${icon('close')} Gỡ</button><button data-toast="Đã nhờ tổ trưởng xem">Hỏi ý kiến</button></div></div></div></div>`).join('')}
        <div class="m in" style="--i:6">${av('u4')}<div class="mb"><span class="who">Cô Hà (Đoàn trường)</span><div class="bub"><p>Bài #1289 gỡ nhé, nhắc tên bạn kèm lớp là sai luật kênh.</p></div></div></div>
        <div class="m out" style="--i:7"><div class="bub"><p>Dạ em gỡ rồi ạ, đã gửi cảnh cáo tới tài khoản.</p><span class="meta">${icon('check')}${icon('check')}</span></div></div>
      </div>
      <div class="sugg">${['/thongke tuan', '/hangcho', '/khoa 15p', '/tukhoa them'].map((s) => `<button data-toast="Chạy lệnh ${s}">${s}</button>`).join('')}</div>
      <form class="composer" onsubmit="return false"><div class="cin"><input placeholder="Nhắn ban quản trị hoặc gõ / để dùng lệnh" aria-label="Tin nhắn"></div><button type="button" class="send" data-toast="Đã gửi">${icon('send')}</button></form>`,
    `<div class="in-card"><span class="av sys mod xl">${icon('shield')}</span><h2>Kiểm duyệt</h2><p class="mut">Bài mới theo ngày</p><div class="wk">${D.admin.week.map(([d, v]) => `<div style="--v:${v / 166}"><i></i><span>${d}</span></div>`).join('')}</div></div>
     <div class="in-sec"><h3>Ca trực</h3>${['u4', 'u6', 'u1'].map((u) => `<div class="trend">${av(u)}${esc(D.user(u).name)}</div>`).join('')}</div>`),
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('.maskbtn');
  if (!b) return;
  const f = b.closest('.composer'); const as = f.querySelector('.as');
  setTimeout(() => { if (as) as.textContent = f.classList.contains('anon') ? 'Gửi ẩn danh · không ai thấy tên bạn' : 'Gửi bằng tên Quốc Văn'; toast(f.classList.contains('anon') ? 'Đã đeo mặt nạ: gửi ẩn danh' : 'Đã tháo mặt nạ: hiện tên bạn'); });
});

boot({ screens: S, mount: (s) => { const m = document.querySelector('.msgs'); if (m && !['post', 'profile'].includes(s)) m.scrollTop = m.scrollHeight; } });
