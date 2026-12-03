import { boot, icon, esc, av, n, spark, D } from '../../shared/kit.js';

const SECTIONS = [['feed', 'Trang nhất'], ['post', 'Tâm sự'], ['campus', 'Học đường'], ['chat', 'Hộp thư'], ['profile', 'Phóng viên'], ['admin', 'Ban biên tập']];
const headline = (t) => { const s = t.split(/[.:!?]/)[0]; return s.length > 70 ? `${s.slice(0, 66)}…` : s; };
const ranked = [...D.cfsOnly()].sort((a, b) => b.likes - a.likes);

function masthead(active, compact = false) {
  return `<header class="mast ${compact ? 'compact' : ''}">
    <div class="mast-top"><span>Thứ Tư, 3 tháng 12, 2026</span><span class="hide-m">Số 1286 · Năm thứ nhất</span><span><button data-go="compose" class="link">Gửi bài</button> · <button data-go="auth" class="link">Đăng nhập</button></span></div>
    <h1 class="title" data-go="feed"><span>Báo Tường</span><small>Lý Tự Trọng</small></h1>
    <div class="mast-sub"><em>“Những điều chưa nói, in thành chữ.”</em></div>
    <nav class="sections" aria-label="Chuyên mục">${SECTIONS.map(([id, l]) => `<button data-go="${id}" aria-current="${id === active ? 'page' : 'false'}">${l}</button>`).join('')}</nav>
  </header>`;
}

function story(p, cls = '') {
  if (p.cfs) return `<article class="story ${cls}" data-go="post" data-id="${p.id}"><span class="kick">${p.topic} · Ẩn danh</span><h3>${esc(headline(p.text))}</h3><p>${esc(p.text)}</p><span class="by">#CFS ${p.id} · ${p.time} trước · ${p.likes} bạn đọc đồng cảm</span></article>`;
  const u = D.user(p.author);
  return `<article class="story ${cls}" data-go="post" data-id="${p.id}"><span class="kick">${p.topic}</span><h3>${esc(headline(p.text))}</h3><p>${esc(p.text)}</p><span class="by">Bài: ${esc(u.name)}, ${esc(u.cls)} · ${p.time} trước</span></article>`;
}

const S = {
  splash: () => `<div class="splash" data-go="landing"><div class="press"><span class="type">${'Báo Tường'.split('').map((c, i) => `<i style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</i>`).join('')}</span><span class="roller"></span></div><p>Đang lên khuôn số báo hôm nay…</p></div>`,

  landing: () => `<div class="paper">
      ${masthead('feed')}
      <section class="front-launch">
        <div class="fl-main">
          <span class="kick red">Số đặc biệt · Ra mắt</span>
          <h2 class="mega">Trường mình có tờ báo của riêng mình</h2>
          <p class="deck">Nơi học sinh Lý Tự Trọng kể chuyện, gửi confession ẩn danh, xem lịch học và chấm điểm quán ăn quanh cổng. Mỗi ngày một số báo mới, do chính các bạn viết.</p>
          <div class="cta"><button class="btn" data-go="auth">Đặt báo miễn phí</button><button class="btn ghost" data-go="feed">Đọc số hôm nay ${icon('arrow')}</button></div>
        </div>
        <aside class="fl-side">
          <div class="boxed"><h4>Trong số này</h4><ol>${['Confession được đồng cảm nhất tuần', 'Lịch thi học kỳ I chính thức', 'Bình chọn: quán trà tắc ngon nhất', 'Phỏng vấn CLB Âm nhạc trước đêm 20/11'].map((x, i) => `<li><b>${i + 2}</b>${x}</li>`).join('')}</ol></div>
          <div class="boxed inv"><h4>Cam kết của toà soạn</h4><p>Bút danh ẩn danh được giữ kín tuyệt đối. Ban biên tập cũng không biết bạn là ai.</p></div>
        </aside>
      </section>
      <div class="rule3"></div>
      <section class="cols3">${ranked.slice(0, 3).map((p) => story(p)).join('')}</section>
    </div>`,

  auth: () => `<div class="paper narrow">
      ${masthead('', true)}
      <section class="press-card">
        <span class="kick red">Thẻ phóng viên</span>
        <h2>Mời bạn vào toà soạn</h2>
        <p class="deck">Đăng nhập bằng email trường để đọc trọn số báo và gửi bài.</p>
        <label>Email<input value="quocvan@ltt.edu.vn"></label>
        <label>Mật khẩu<input type="password" value="••••••••"></label>
        <button class="btn wide" data-go="feed">Vào toà soạn</button>
        <p class="fine">Chưa có thẻ? <button class="link" data-go="feed">Đăng ký bằng mã lớp</button></p>
      </section>
    </div>`,

  feed: () => {
    const lead = ranked[0];
    return `<div class="paper">
      ${masthead('feed')}
      <section class="portraits" aria-label="Tin mới">${D.stories.map((s) => `<button class="cameo ${s.seen ? 'seen' : ''}" data-toast="Tin của ${esc(s.label)}">${s.own ? `<span class="av add">${icon('plus')}</span>` : av(s.user)}<span>${esc(s.label)}</span></button>`).join('')}</section>
      <section class="front">
        <article class="lead" data-go="post" data-id="${lead.id}">
          <span class="kick red">Đồng cảm nhất · ${lead.likes} bạn đọc</span>
          <h2 class="mega">${esc(headline(lead.text))}</h2>
          <p class="deck">Một lá thư không ký tên gửi tới toà soạn tuần này, và hàng trăm bạn đọc đã trả lời.</p>
          <div class="leadcols"><p class="dropcap">${esc(lead.text)}</p><p>Lá thư được gửi vào lúc ${lead.time} trước và nhanh chóng trở thành bài được đọc nhiều nhất trong ngày. Phần bình luận có ${lead.comments} thư bạn đọc, phần lớn đoán người được nhắc tới là một bạn lớp 12A2. Toà soạn giữ kín danh tính người viết theo nguyên tắc ẩn danh.</p></div>
          <span class="by">Bút danh: Ẩn danh · Chuyên mục ${lead.topic} · <button data-like class="like">${icon('heart')} <b>${lead.likes}</b></button></span>
        </article>
        <aside class="sidecol">
          ${(() => { const p = D.posts.find((x) => x.poll); return `<div class="boxed"><h4>Thông báo của Đoàn trường</h4><p>${esc(p.text)}</p><h5>Thăm dò: ${p.poll.q}</h5>${p.poll.options.map(([o, v]) => `<div class="tally"><span>${o}</span><i style="--v:${v}%"></i><b>${v}%</b></div>`).join('')}</div>`; })()}
          <div class="boxed"><h4>Tiết sau</h4><p class="big">${D.timetable.next.subject}</p><p>${D.timetable.next.room}, ${D.timetable.next.at}. ${D.timetable.next.teacher}.</p></div>
        </aside>
      </section>
      <div class="rule3"></div>
      <div class="sechead"><h3>Tin trong ngày</h3><div class="tabs">${D.tabs.map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div></div>
      <section class="cols3">${D.posts.filter((p) => p !== lead).map((p, i) => story(p, i === 0 ? 'wide' : '')).join('')}</section>
      <footer class="foot">Báo Tường Lý Tự Trọng · Toà soạn: chính các bạn · <button class="link" data-go="compose">Gửi bài cho số sau</button></footer>
    </div>`;
  },

  compose: () => `<div class="paper narrow">
      ${masthead('', true)}
      <section class="letter" id="letter">
        <span class="kick red">Gửi bài cho toà soạn</span>
        <h2>Bạn muốn kể điều gì?</h2>
        <div class="field"><label>Chuyên mục</label><div class="chips">${D.topics.map((t, i) => `<button class="${i === 1 ? 'on' : ''}" data-toggle="on">${t}</button>`).join('')}</div></div>
        <div class="field"><label>Tiêu đề</label><input class="hl" value="Gửi người ngồi bàn đầu dãy cửa sổ"></div>
        <div class="field"><label>Nội dung</label><textarea aria-label="Nội dung">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2, mình là người hay mượn bút của bạn mỗi tiết Hoá…</textarea></div>
        <div class="byline-row"><span>Ký tên:</span><span class="sig"><span class="real">Quốc Văn, 11A3</span><span class="bar"></span></span></div>
        <label class="anon-row"><input type="checkbox" onchange="document.getElementById('letter').classList.toggle('redact', this.checked)"><span class="box"></span><span><b>Đăng dưới bút danh “Ẩn danh”</b><br><em>Tên thật được bôi đen trước khi tới toà soạn. Không ai, kể cả ban biên tập, đọc được.</em></span></label>
        <div class="cta"><button class="btn" data-go="feed" data-toast="Đã gửi bài, chờ ban biên tập duyệt">Gửi bài ${icon('send')}</button><button class="btn ghost" data-go="feed">Lưu nháp</button></div>
      </section>
    </div>`,

  post: (c) => {
    const p = D.findPost(c.state.params.id ?? 1286);
    return `<div class="paper narrow">
      ${masthead('post', true)}
      <article class="article">
        <span class="kick red">${p.topic} · ${p.cfs ? 'Thư không ký tên' : 'Bài cộng tác viên'}</span>
        <h2 class="mega">${esc(headline(p.text))}</h2>
        <p class="byl">${p.cfs ? 'Bút danh: Ẩn danh' : `Bài: ${esc(D.user(p.author).name)}`} · ${p.time} trước · ${p.comments} thư bạn đọc</p>
        <p class="dropcap body">${esc(p.text)}</p>
        <blockquote>“${esc(p.text.split(/[,.]/)[1]?.trim() || p.text.slice(0, 60))}”</blockquote>
        <div class="tallies"><h4>Bạn đọc nghĩ gì</h4>${D.reactions.map(([ic, l], i) => `<button data-like>${icon(ic)}<span>${l}</span><b>${[312, 41, 88, 12, 5][i]}</b></button>`).join('')}</div>
        <h3 class="sec">Thư bạn đọc</h3>
        ${D.comments[1286].map((m) => `<div class="lettr ${m.op ? 'op' : ''}"><p>${esc(m.text)}</p><span>— ${esc(m.author ? `${D.user(m.author).name}, ${D.user(m.author).cls}` : m.anon)}${m.op ? ' (người viết)' : ''} · ${m.time} trước · <button data-like class="like">${icon('heart')} <b>${m.likes}</b></button></span></div>`).join('')}
        <div class="reply"><textarea placeholder="Viết thư cho toà soạn (ẩn danh)…" aria-label="Bình luận"></textarea><button class="btn">Gửi thư</button></div>
      </article>
    </div>`;
  },

  chat: () => `<div class="paper">
      ${masthead('chat', true)}
      <section class="mailroom">
        <aside class="pigeon"><h4>Hộp thư</h4>${D.chats.map((c, i) => `<button class="slot ${i === 0 ? 'on' : ''}"><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><span>${esc(c.last)}</span><em>${c.time}${c.unread ? ` · ${c.unread} thư mới` : ''}</em></button>`).join('')}</aside>
        <div class="correspondence">
          <h3 class="sec">Thư từ với Ngọc Anh, 12A1</h3>
          ${D.thread.map((m, i) => `<div class="mail ${m.from === 'me' ? 'me' : ''}" style="--i:${i}"><p>${esc(m.text)}</p><span>${m.from === 'me' ? 'Bạn' : 'Ngọc Anh'}${m.time ? ` · ${m.time}` : ''}</span></div>`).join('')}
          <p class="typing"><em>Ngọc Anh đang viết thư</em><span>…</span></p>
          <div class="reply"><textarea placeholder="Viết thư trả lời…" aria-label="Tin nhắn"></textarea><button class="btn">Gửi</button></div>
        </div>
      </section>
    </div>`,

  campus: () => {
    const tt = D.timetable;
    return `<div class="paper">
      ${masthead('campus', true)}
      <section class="campus">
        <div class="c-main">
          <span class="kick red">Học đường · Lịch học lớp 11A3</span>
          <h2 class="mega sm">Hôm nay thứ Tư, tiết sau là ${tt.next.subject}</h2>
          <table class="sched"><thead><tr><th>Tiết</th>${D.days.map((d) => `<th class="${d === tt.today ? 'today' : ''}">${d}</th>`).join('')}</tr></thead><tbody>${tt.periods.map((r) => `<tr><td>${r.p}<small>${r.at}</small></td>${D.days.map((d) => `<td class="${d === tt.today ? 'today' : ''} ${d === tt.today && r.p === 4 ? 'now' : ''}">${esc(r[d])}</td>`).join('')}</tr>`).join('')}</tbody></table>
          <h3 class="sec">Bình chọn giáo viên tháng 12</h3>
          <div class="ratings">${D.teachers.map((t) => `<div class="rating"><div><b>${esc(t.name)}</b><span>${t.subject} · ${t.reviews} phiếu</span><p>“${esc(t.quote)}”</p></div><span class="score">${t.rating.toFixed(1)}</span></div>`).join('')}</div>
        </div>
        <aside class="c-side">
          <span class="kick red">Chuyên mục Ẩm thực</span>
          <div class="engr"><svg viewBox="0 0 200 140" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".8">${Array.from({ length: 14 }, (_, i) => `<path d="M0 ${10 * i} Q 100 ${10 * i + (i % 2 ? 6 : -6)} 200 ${10 * i}"/>`).join('')}</g><rect x="80" y="55" width="40" height="30" fill="#f3efe6" stroke="currentColor"/><text x="100" y="74" font-size="9" text-anchor="middle" font-family="Playfair Display">TRƯỜNG</text></svg>${D.food.map((f, i) => `<button class="num" style="left:${f.x}%;top:${f.y}%" data-toast="${esc(f.name)}">${i + 1}</button>`).join('')}</div>
          ${D.food.map((f, i) => `<div class="review"><b>${i + 1}. ${esc(f.name)}</b><span>${'★'.repeat(Math.round(f.rating))}${'☆'.repeat(5 - Math.round(f.rating))} · ${f.price} · ${f.dist}</span><p>${f.tags.join(', ')}. ${f.open ? 'Đang mở cửa.' : 'Đã đóng cửa.'}</p></div>`).join('')}
        </aside>
      </section>
    </div>`;
  },

  profile: () => `<div class="paper narrow">
      ${masthead('profile', true)}
      <section class="reporter">
        ${av('me', 'xl')}
        <div><span class="kick red">Phóng viên nhí</span><h2>${esc(D.me.name)}</h2><p class="byl">Lớp ${D.me.cls} · @${D.me.handle} · Cộng tác từ tháng 9</p><p>${esc(D.me.bio)}</p>
          <div class="figs"><span><b>${D.me.posts}</b> bài đã đăng</span><span><b>${D.me.followers}</b> độc giả</span><span><b>${D.me.following}</b> đang đọc</span></div></div>
      </section>
      <h3 class="sec">Tin nhắn từ toà soạn</h3>
      <ul class="dispatch">${D.notifications.map((x) => `<li class="${x.unread ? 'un' : ''}"><time>${x.time}</time><p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}</p></li>`).join('')}</ul>
      <h3 class="sec">Câu lạc bộ đang theo</h3>
      <ul class="dispatch">${D.groups.map((g) => `<li><time>${n(g.members)}</time><p><b>${esc(g.name)}</b></p></li>`).join('')}</ul>
    </div>`,

  admin: () => `<div class="paper">
      ${masthead('admin', true)}
      <section class="desk">
        <div class="desk-figs">${D.admin.kpis.map((k) => `<div><span>${k.label}</span><b>${k.value}</b><em>${k.delta}</em>${spark(k.spark)}</div>`).join('')}</div>
        <h3 class="sec">Bản in thử chờ duyệt</h3>
        <div class="galleys">${D.admin.queue.map((q, i) => `<article class="galley ${q.risk ? 'risk' : ''}" style="--i:${i}"><header><b>#${q.id}</b><span>${q.kind} · ${q.age} trước${q.flags ? ` · ${q.flags} báo cáo` : ''}</span></header><p>${esc(q.text)}</p><div class="stampbar"><button data-toast="Đã duyệt #${q.id}" class="ok">Duyệt in</button><button data-toast="Đã gỡ #${q.id}" class="no">Gỡ bài</button></div></article>`).join('')}</div>
        <p class="fine">Ban biên tập không xem được danh tính người viết bút danh ẩn danh.</p>
      </section>
    </div>`,
};

boot({ screens: S });
