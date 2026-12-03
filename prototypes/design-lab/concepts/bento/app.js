import { boot, icon, esc, av, n, spark, D } from '../../shared/kit.js';

const tt = D.timetable;
const hot = [...D.cfsOnly()].sort((a, b) => b.likes - a.likes)[0];

function top(title, back = true) {
  return `<header class="top">
    ${back ? `<button class="tb" data-go="feed" aria-label="Về bảng chính">${icon('grid')}</button>` : `<div class="mark">L<span>T</span>T</div>`}
    <h1>${title}</h1>
    <div class="top-r"><button class="tb" data-toast="Tìm kiếm" aria-label="Tìm">${icon('search')}</button><button class="tb" data-dark aria-label="Sáng tối">${icon('moon')}</button><button data-go="profile" class="me-av" aria-label="Hồ sơ">${av('me')}</button></div>
  </header>`;
}

const tile = (cls, inner, attrs = '') => `<section class="t ${cls}" ${attrs}>${inner}</section>`;

function postTile(p, i) {
  const big = p.cfs && p.text.length > 120;
  if (p.cfs) return tile(`post cfs ${big ? 'w2' : ''} m-${p.mood}`, `<div class="pt-h"><span class="tagc">${icon('mask')} CFS ${p.id}</span><span class="mut">${p.time}</span></div><p>${esc(p.text)}</p><div class="pt-f"><button data-like>${icon('heart')}<b>${p.likes}</b></button><span>${icon('comment')}${p.comments}</span></div>`, `data-go="post" data-id="${p.id}" style="--i:${i}"`);
  const u = D.user(p.author);
  return tile(`post ${p.poll ? 'w2' : ''}`, `<div class="pt-h">${av(p.author)}<div><b>${esc(u.name)}</b><span class="mut">${esc(u.cls)} · ${p.time}</span></div>${p.pinned ? `<span class="pin">${icon('pinned')}</span>` : ''}</div><p>${esc(p.text)}</p>${p.poll ? `<div class="poll">${p.poll.options.map(([o, v]) => `<div><span style="--v:${v}%"></span><b>${o}</b><em>${v}%</em></div>`).join('')}</div>` : ''}<div class="pt-f"><button data-like>${icon('heart')}<b>${p.likes}</b></button><span>${icon('comment')}${p.comments}</span><span>${icon('share')}${p.shares}</span></div>`, `data-go="post" data-id="${p.id}" style="--i:${i}"`);
}

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="sp-grid">${['a', 'b', 'c', 'd'].map((k, i) => `<i class="sp-${k}" style="--i:${i}"></i>`).join('')}</div><div class="sp-word">L<span>T</span>T</div></div>`,

  landing: () => `<div class="land">
      <header class="l-top"><div class="mark">L<span>T</span>T</div><button class="btn dark" data-go="auth">Đăng nhập</button></header>
      <h1 class="l-h">Cả ngày học ở trường,<br><span>gói gọn trong một màn.</span></h1>
      <p class="l-p">Tiết sau, confession hot, tin nhắn, quán ăn gần nhất. Mở app là thấy, không cần tìm.</p>
      <div class="l-cta"><button class="btn lime big" data-go="auth">Bắt đầu ${icon('arrow')}</button><button class="btn ghost big" data-go="feed">Xem bảng chính</button></div>
      <div class="bento show">
        ${tile('dark w2 h2 next', `<span class="lbl">Tiết sau · ${tt.next.inMin} phút</span><b class="xl">${tt.next.subject}</b><span>${tt.next.room}</span><div class="prog"><i style="--p:60%"></i></div>`)}
        ${tile('lime', `<span class="lbl">Confession hôm nay</span><b class="xl">146</b>`)}
        ${tile('', `${icon('mask', 'big-ic')}<b>Ẩn danh thật</b><span class="mut">Không ai thấy tên, kể cả admin</span>`)}
        ${tile('blue w2', `<span class="lbl">Đang hot</span><p class="q">“${esc(hot.text.slice(0, 96))}…”</p>`)}
        ${tile('orange', `${icon('food', 'big-ic')}<b>Trà tắc Dì Năm</b><span>40 m · 4.9★</span>`)}
        ${tile('', `${icon('star', 'big-ic')}<b>Chấm thầy cô</b><span class="mut">454 đánh giá</span>`)}
      </div>
    </div>`,

  auth: () => `<div class="authwrap">
      <div class="bento auth">
        ${tile('w2 h3 form', `<div class="mark">L<span>T</span>T</div><h1>Đăng nhập</h1><p class="mut">Dùng email trường để vào bảng chính của bạn.</p><label>Email<input value="quocvan@ltt.edu.vn"></label><label>Mật khẩu<input type="password" value="••••••••"></label><button class="btn dark wide big" data-go="feed">Tiếp tục ${icon('arrow')}</button><button class="btn ghost wide" data-go="feed">${icon('mail')} Gửi mã đăng nhập</button>`)}
        ${tile('lime', `<b class="xl">2.184</b><span>bạn đang online</span>`)}
        ${tile('dark', `${icon('shield', 'big-ic')}<b>Có kiểm duyệt</b><span class="mut">Bài được duyệt trong ~2 phút</span>`)}
        ${tile('blue w2', `<span class="lbl">Vừa đăng</span><p class="q">“Bạn nào để quên hộp cơm có hình con vịt…”</p>`)}
      </div>
    </div>`,

  feed: () => `${top('Hôm nay, thứ Tư', false)}
    <main class="wrap">
      <div class="bento hub">
        ${tile('dark w2 h2 next', `<span class="lbl">Tiết sau · còn ${tt.next.inMin} phút</span><b class="xl">${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span><div class="prog"><i style="--p:60%"></i></div><div class="mini-tt">${tt.periods.map((r) => `<span class="${r.p < 4 ? 'd' : r.p === 4 ? 'n' : ''}">${esc(r[tt.today])}</span>`).join('')}</div>`, 'data-go="campus" style="--i:0"')}
        ${tile(`w2 hot m-${hot.mood}`, `<span class="lbl">${icon('fire')} Confession hot nhất</span><p class="q">“${esc(hot.text.slice(0, 140))}…”</p><div class="pt-f"><span>${icon('heart')}${hot.likes}</span><span>${icon('comment')}${hot.comments}</span><span class="go">${icon('arrow')}</span></div>`, `data-go="post" data-id="${hot.id}" style="--i:1"`)}
        ${tile('lime write', `${icon('plus', 'big-ic')}<b>Viết confession</b><span>Ẩn danh nếu muốn</span>`, 'data-go="compose" style="--i:2"')}
        ${tile('msgs', `<span class="lbl">Tin nhắn</span><div class="stack">${['u2', 'u1', 'u8'].map((u) => av(u)).join('')}</div><b>16 chưa đọc</b>`, 'data-go="chat" style="--i:3"')}
        ${tile('w2 stories', `<span class="lbl">Tin mới</span><div class="srow">${D.stories.map((s) => `<button class="s ${s.seen ? 'seen' : ''}" data-toast="Tin của ${esc(s.label)}">${s.own ? `<span class="av add">${icon('plus')}</span>` : av(s.user)}<span>${esc(s.label.split(' ').pop())}</span></button>`).join('')}</div>`, 'style="--i:4"')}
        ${tile('orange food', `<span class="lbl">Gần bạn</span>${icon('food', 'big-ic')}<b>${D.food[1].name}</b><span>${D.food[1].dist} · ${D.food[1].rating}★ · ${D.food[1].price}</span>`, 'data-go="campus" style="--i:5"')}
        ${tile('streak', `<span class="lbl">Chuỗi ngày</span><b class="xl">${D.me.streak}</b><div class="dots">${Array.from({ length: 14 }, (_, i) => `<i class="${i < 12 ? 'on' : ''}"></i>`).join('')}</div>`, 'style="--i:6"')}
        ${tile('dark exam', `<span class="lbl">Thi học kỳ I</span><b class="xl">13</b><span>ngày nữa · từ 16/12</span>`, 'data-go="campus" style="--i:8"')}
        ${tile('teach', `<span class="lbl">Thầy cô được yêu thích</span><b class="xl">${D.teachers[2].rating}</b><span>${esc(D.teachers[2].name)} · ${D.teachers[2].subject}</span>`, 'data-go="campus" style="--i:9"')}
        ${tile('w2 grpt', `<span class="lbl">Nhóm của bạn</span>${D.groups.map((g) => `<div class="g"><span class="av" style="--h:${g.hue}">${g.initials}</span><b>${esc(g.name)}</b><span class="mut">${n(g.members)}</span></div>`).join('')}`, 'style="--i:10"')}
        ${tile('w2 blue notif', `<span class="lbl">Thông báo</span><b class="xl">5</b><span>Ngọc Anh và 23 người thả tim bài của bạn</span>`, 'data-go="profile" style="--i:7"')}
      </div>
      <div class="sechead"><h2>Dòng bài</h2><div class="seg">${D.tabs.map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div></div>
      <div class="bento posts">${D.posts.map(postTile).join('')}</div>
    </main>`,

  compose: () => `${top('Viết bài')}
    <main class="wrap">
      <div class="bento compose">
        <section class="t w3 h2 editor" id="ed"><div class="flip"><div class="face front"><div class="pt-h">${av('me')}<div><b>Quốc Văn</b><span class="mut">11A3 · Công khai</span></div></div><textarea aria-label="Nội dung">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2…</textarea></div>
          <div class="face back"><div class="pt-h"><span class="av anon">${icon('mask')}</span><div><b>Ẩn danh</b><span>Tên bạn đã được giấu</span></div></div><textarea aria-label="Nội dung ẩn danh">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2…</textarea></div></div></section>
        <button class="t toggle dark" aria-pressed="false" onclick="const on=this.getAttribute('aria-pressed')!=='true';this.setAttribute('aria-pressed',on);document.getElementById('ed').classList.toggle('anon',on)">${icon('mask', 'big-ic')}<b>Ẩn danh</b><span class="sw"><i></i></span></button>
        ${tile('opt', `${icon('image', 'big-ic')}<b>Ảnh</b><span class="mut">Tối đa 4</span>`)}
        ${tile('opt', `${icon('poll', 'big-ic')}<b>Bình chọn</b><span class="mut">2–4 lựa chọn</span>`)}
        ${tile('w2 topics', `<span class="lbl">Chủ đề</span><div class="chips">${D.topics.map((t, i) => `<button class="${i === 1 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div>`)}
        ${tile('opt', `${icon('clock', 'big-ic')}<b>Tự xoá</b><span class="mut">Sau 24 giờ</span>`)}
        <button class="t lime send" data-go="feed" data-toast="Đã gửi, chờ duyệt">${icon('send', 'big-ic')}<b>Đăng</b></button>
      </div>
    </main>`,

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return `${top(p.cfs ? `Confession #${p.id}` : 'Bài viết')}
    <main class="wrap"><div class="bento detail">
      ${tile(`w2 h2 main m-${p.mood ?? 'none'}`, `<div class="pt-h">${p.cfs ? `<span class="av anon">${icon('mask')}</span><div><b>Ẩn danh</b><span class="mut">${p.topic} · ${p.time} trước</span></div>` : `${av(p.author)}<div><b>${esc(D.user(p.author).name)}</b><span class="mut">${p.time} trước</span></div>`}</div><p class="big">${esc(p.text)}</p>`)}
      ${tile('reacts', `<span class="lbl">Cảm xúc</span><div class="rgrid">${D.reactions.map(([ic], i) => `<button data-like>${icon(ic)}<b>${[312, 41, 88, 12, 5][i]}</b></button>`).join('')}</div>`)}
      ${tile('dark stat', `<span class="lbl">Lượt xem</span><b class="xl">4,2k</b>${spark([4, 9, 14, 22, 30, 36, 42])}`)}
      ${tile('w2 cmts', `<span class="lbl">Bình luận · ${p.comments}</span><ul>${D.comments[1286].map((m) => `<li>${m.author ? av(m.author) : `<span class="av anon">${icon('mask')}</span>`}<div><b>${esc(m.author ? D.user(m.author).name : m.anon)}${m.op ? ' <em>tác giả</em>' : ''}</b><p>${esc(m.text)}</p></div><button data-like class="lk">${icon('heart')}<b>${m.likes}</b></button></li>`).join('')}</ul><div class="inp"><input placeholder="Viết bình luận…" aria-label="Bình luận"><button class="btn dark">${icon('send')}</button></div>`)}
      ${tile('lime share', `${icon('share', 'big-ic')}<b>Chia sẻ</b><span>${p.shares} lượt</span>`)}
      ${tile('report', `${icon('flag', 'big-ic')}<b>Báo cáo</b><span class="mut">Ẩn danh, xử lý trong 1 giờ</span>`)}
    </div></main>`;
  },

  chat: () => `${top('Tin nhắn')}
    <main class="wrap"><div class="bento chatb">
      ${tile('h3 list', `<span class="lbl">Cuộc trò chuyện</span>${D.chats.map((c, i) => `<div class="cv ${i === 0 ? 'on' : ''}">${c.user ? av(c.user) : `<span class="av" style="--h:${c.hue}">${c.initials}</span>`}<div><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span class="mut">${esc(c.last)}</span></div>${c.unread ? `<i>${c.unread}</i>` : ''}</div>`).join('')}`)}
      ${tile('w2 h3 room', `<div class="pt-h">${av('u2')}<div><b>Ngọc Anh</b><span class="ok">Đang hoạt động</span></div></div><div class="msgs">${D.thread.map((m, i) => `<p class="${m.from === 'me' ? 'me' : ''}" style="--i:${i}">${esc(m.text)}</p>`).join('')}<p class="typing"><i></i><i></i><i></i></p></div><div class="inp"><input placeholder="Nhắn tin…" aria-label="Tin nhắn"><button class="btn lime">${icon('send')}</button></div>`)}
    </div></main>`,

  campus: () => `${top('Ở trường')}
    <main class="wrap"><div class="bento campus">
      ${tile('dark w2 next', `<span class="lbl">Tiết sau · còn ${tt.next.inMin} phút</span><b class="xl">${tt.next.subject}</b><span>${tt.next.room} · ${tt.next.teacher}</span><div class="prog"><i style="--p:60%"></i></div>`)}
      ${tile('lime', `<span class="lbl">Thi HK1</span><b class="xl">13</b><span>ngày nữa</span>`)}
      ${tile('', `<span class="lbl">Hôm nay</span><b class="xl">5</b><span class="mut">tiết · tan 11:15</span>`)}
      ${tile('w4 tkb', `<span class="lbl">Thời khoá biểu tuần · 11A3</span><div class="week">${D.days.map((d) => `<div class="day ${d === tt.today ? 'today' : ''}"><b>${d}</b>${tt.periods.map((r) => `<span class="${d === tt.today && r.p === 4 ? 'now' : ''} ${r[d] ? '' : 'empty'}">${esc(r[d] || '·')}</span>`).join('')}</div>`).join('')}</div>`)}
      ${D.teachers.map((t, i) => tile(`teacher ${i === 0 ? 'blue' : ''}`, `<div class="pt-h"><b class="xl">${t.rating}</b>${icon('star')}</div><b>${esc(t.name)}</b><span class="${i === 0 ? '' : 'mut'}">${t.subject} · ${t.reviews} đánh giá</span><div class="chips sm">${t.tags.slice(0, 2).map((x) => `<span>${x}</span>`).join('')}</div>`)).join('')}
      ${tile('w2 h2 map', `<span class="lbl">Bản đồ quanh trường</span><div class="mapc">${D.food.map((f, i) => `<button class="mp ${f.open ? '' : 'off'}" style="left:${f.x}%;top:${f.y}%;--i:${i}" data-toast="${esc(f.name)}">${i + 1}</button>`).join('')}<span class="sch">Trường</span></div>`)}
      ${D.food.slice(0, 4).map((f, i) => tile(`foodt ${i === 0 ? 'orange' : ''}`, `<span class="lbl">${i + 1} · ${f.kind}</span><b>${esc(f.name)}</b><span class="${i === 0 ? '' : 'mut'}">${f.price} · ${f.dist}</span><b class="rt">${f.rating}★</b>`)).join('')}
    </div></main>`,

  profile: () => `${top('Hồ sơ')}
    <main class="wrap"><div class="bento prof">
      ${tile('w2 h2 idt', `${av('me', 'xl')}<h2>${esc(D.me.name)}</h2><span class="mut">@${D.me.handle} · ${D.me.cls}</span><p>${esc(D.me.bio)}</p><button class="btn dark">Sửa hồ sơ</button>`)}
      ${tile('lime', `<span class="lbl">Bài viết</span><b class="xl">${D.me.posts}</b>`)}
      ${tile('dark', `<span class="lbl">Theo dõi</span><b class="xl">${D.me.followers}</b>`)}
      ${tile('w2 heat', `<span class="lbl">Hoạt động 12 tuần</span><div class="hm">${Array.from({ length: 84 }, (_, i) => `<i style="--a:${((i * 37) % 11) / 10}"></i>`).join('')}</div>`)}
      ${tile('w2 h2 nlist', `<span class="lbl">Thông báo</span><ul>${D.notifications.map((x) => `<li class="${x.unread ? 'un' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p><em class="mut">${x.time}</em></li>`).join('')}</ul>`)}
      ${tile('w2 grp', `<span class="lbl">Nhóm</span>${D.groups.map((g) => `<div class="g"><span class="av" style="--h:${g.hue}">${g.initials}</span><b>${esc(g.name)}</b><span class="mut">${n(g.members)}</span></div>`).join('')}`)}
    </div></main>`,

  admin: () => `${top('Quản trị', true)}
    <main class="wrap"><div class="bento adm">
      ${D.admin.kpis.map((k, i) => tile(`${['dark', '', 'orange', 'lime'][i]}`, `<span class="lbl">${k.label}</span><b class="xl">${k.value}</b><span>${k.delta}</span>${spark(k.spark)}`)).join('')}
      ${tile('w3 h2 queue', `<span class="lbl">Hàng chờ duyệt</span><table><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Cờ</th><th></th></tr></thead><tbody>${D.admin.queue.map((q) => `<tr class="${q.risk ? 'risk' : ''}"><td>#${q.id}</td><td>${q.kind}</td><td>${esc(q.text)}</td><td>${q.flags || '–'}</td><td class="acts"><button data-toast="Đã duyệt">${icon('check')}</button><button class="x" data-toast="Đã ẩn">${icon('close')}</button></td></tr>`).join('')}</tbody></table>`)}
      ${tile('h2 week', `<span class="lbl">Bài / ngày</span><div class="bars">${D.admin.week.map(([d, v]) => `<div><span style="--h:${v / 1.66}%"></span><em>${d}</em></div>`).join('')}</div><span class="mut sm">Không hiển thị danh tính người đăng ẩn danh.</span>`)}
    </div></main>`,
};

boot({ screens: S });
