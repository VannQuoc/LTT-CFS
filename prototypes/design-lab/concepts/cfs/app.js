// LTT CFS: concept chính, vòng 4.
// Mạng xã hội riêng của Lý Tự Trọng. Thanh 5 mục kiểu TikTok (Trang chủ, Khám phá, nút +, Tin nhắn, Tôi),
// bảng tin gộp Confession và Tin trường thành tab, confession viết trên giấy note bằng chữ viết tay.
// Mục Tôi xếp như menu Facebook, trang cá nhân tuỳ biến như Discord, cài đặt phân cấp, chuyển nhanh giữa các acc.
import { boot, D, icon, esc, av, n, toast, reduced } from '../../shared/kit.js';
import { reactBtn, rxSummary, installReactions } from '../../shared/rx.js';

const TABS = [
  ['home', 'Trang chủ', 'home'],
  ['explore', 'Khám phá', 'compass'],
  ['create', 'Đăng', 'plus'],
  ['chat', 'Tin nhắn', 'chat'],
  ['menu', 'Tôi', 'user'],
];
const TAB_OF = { tkb: 'explore', teachers: 'explore', food: 'explore', guestbook: 'explore', gbwrite: 'explore', leaderboard: 'explore', radio: 'explore', moments: 'explore', compose: 'create', post: 'home', dm: 'chat', profile: 'menu', customize: 'menu', settings: 'menu', privacy: 'menu', mod: 'menu' };
const MOODS = { peach: 'var(--n-peach)', sky: 'var(--n-sky)', mint: 'var(--n-mint)', lilac: 'var(--n-lilac)', lemon: 'var(--n-lemon)' };
const moodOf = (p) => noteOf(p.id);
// Confession: mọi người cùng một nét chữ viết tay; màu giấy do server chọn ngẫu nhiên khi đăng (đã chốt Q04),
// người viết không chọn, để kiểu chữ hay màu quen tay không thành dấu vết đoán ra người viết.
const HAND = "'Patrick Hand'";
const handOf = () => HAND;
const NOTE_ORDER = ['peach', 'sky', 'mint', 'lilac', 'lemon'];
// Bản mẫu giả lập "ngẫu nhiên" bằng băm số bài để ảnh chụp ổn định; bản thật lưu note_color trong bài.
const noteOf = (id) => { const k = typeof id === 'number' ? id : 0; return NOTE_ORDER[(k * 3 + (k >> 2)) % NOTE_ORDER.length]; };
const draftNote = NOTE_ORDER[Math.floor(Math.random() * NOTE_ORDER.length)];
// Bài thường được chỉnh nền màu (chỉ trên bảng tin, F02.R16); confession thì không.
const POST_BGS = [['', 'Không nền'], ['sky', 'Trời'], ['peach', 'Đào'], ['mint', 'Bạc hà'], ['lilac', 'Oải hương'], ['lemon', 'Chanh']];
let postBg = 'sky';
// Liên kết mạng xã hội trong bio (F04 §6): mỗi mạng là một mục registry, gắn gì hiện nút logo đó.
// Logo ở đây vẽ phác cho bản mẫu; bản thật dùng logo Phosphor hoặc SVG chính thức của hãng (Q17).
const SOCIALS = {
  facebook: ['Facebook', '#1877F2', '<path d="M14 8h2V5h-2.5C11 5 10 6.6 10 9v2H8v3h2v6h3v-6h2.3l.5-3H13V9.4c0-.9.3-1.4 1-1.4Z"/>'],
  instagram: ['Instagram', '#E1306C', '<rect x="4.5" y="4.5" width="15" height="15" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.6" cy="7.4" r="1.1"/>'],
  threads: ['Threads', '#111111', '<path d="M15.9 11.3c-.3-2.1-1.8-3.2-3.9-3.2-1.6 0-2.8.7-3.4 1.8l1.6 1c.4-.7 1-1 1.8-1 1 0 1.7.5 1.9 1.4-.6-.1-1.2-.2-1.8-.2-2.2 0-3.6 1.1-3.6 2.8 0 1.6 1.3 2.7 3.1 2.7 1.7 0 2.9-.9 3.4-2.5.5.3.8.8.8 1.4 0 1.3-1.6 2.6-4.1 2.6-3.1 0-5-2.2-5-6s1.9-6 5-6c2.6 0 4.2 1.3 4.8 3.5l1.8-.5C17.5 6.1 15.3 4.3 12 4.3 7.7 4.3 5 7.2 5 12s2.7 7.7 7 7.7c3.6 0 6-1.9 6-4.5 0-1.8-.9-3.1-2.1-3.9Zm-3.9 3.4c-.8 0-1.3-.4-1.3-.9 0-.6.6-1 1.7-1 .5 0 1 .1 1.5.2-.2 1.1-.9 1.7-1.9 1.7Z"/>'],
  tiktok: ['TikTok', '#111111', '<path d="M15.5 4h-2.7v10.6a2.3 2.3 0 1 1-2.3-2.3c.2 0 .5 0 .7.1v-2.8a5 5 0 1 0 4.3 5V9.3a6.3 6.3 0 0 0 3.5 1.1V7.7c-1.9 0-3.5-1.6-3.5-3.7Z"/>'],
  locket: ['Locket', '#E8A400', '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 16.2s-3.4-2-3.4-4.3c0-1.1.8-1.9 1.8-1.9.7 0 1.3.4 1.6.9.3-.5.9-.9 1.6-.9 1 0 1.8.8 1.8 1.9 0 2.3-3.4 4.3-3.4 4.3Z"/>'],
  zalo: ['Zalo', '#0068FF', '<path d="M12 4.5c-4.4 0-8 3-8 6.8 0 2.1 1.1 4 2.9 5.2l-.6 2.5 2.8-1.4c.9.3 1.9.4 2.9.4 4.4 0 8-3 8-6.7s-3.6-6.8-8-6.8Z" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="13.3" text-anchor="middle" font-size="5" font-weight="800" font-family="Lexend,system-ui">Zalo</text>'],
  telegram: ['Telegram', '#229ED9', '<path d="m19.6 5.3-15 5.8c-1 .4-1 1 0 1.3l3.8 1.2 1.4 4.4c.2.5.4.6.8.6.3 0 .5-.1.7-.3l2-1.9 3.9 2.9c.7.4 1.2.2 1.4-.7l2.6-12.1c.3-1.1-.4-1.6-1.1-1.3Zm-3 3.6-6.4 5.8-.3 2.6-1-3.4 7.2-4.6c.4-.2.7.1.5.3Z"/>'],
  spotify: ['Spotify', '#1DB954', '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10c2.8-.8 5.8-.5 8.2.8M8.6 12.8c2.2-.6 4.5-.4 6.4.7M9.2 15.4c1.6-.4 3.2-.3 4.6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
};
const MY_SOCIALS = ['facebook', 'instagram', 'threads', 'locket', 'zalo', 'telegram', 'spotify'];
const socIcon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SOCIALS[k][2]}</svg>`;
const socialRow = (editable) => `<div class="soc" aria-label="Mạng xã hội khác">${MY_SOCIALS.map((k) => `<a class="soc-b" href="#" data-toast="Mở ${SOCIALS[k][0]} ở tab mới" style="--brand:${SOCIALS[k][1]}" aria-label="${SOCIALS[k][0]}" title="${SOCIALS[k][0]}">${socIcon(k)}</a>`).join('')}${editable ? `<button class="soc-b add" data-toast="Thêm liên kết: Facebook, Instagram, Threads, TikTok, Locket, Zalo, Telegram…" aria-label="Thêm liên kết">${icon('plus')}</button>` : ''}</div>`;
// XP và cấp độ (F12): server trả sẵn cấp, XP trong cấp và XP cần cho cấp sau.
const XP = { level: 7, inLevel: 1840, next: 2400 };
const vn = (v) => v.toLocaleString('vi-VN');
const xpBar = () => `<div class="xp"><span class="lv-b">Lv ${XP.level}</span><div class="xp-m"><div class="xp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${XP.next}" aria-valuenow="${XP.inLevel}" aria-label="XP"><i style="width:${Math.round(XP.inLevel / XP.next * 100)}%"></i></div><em>${vn(XP.inLevel)} / ${vn(XP.next)} XP · còn ${vn(XP.next - XP.inLevel)} XP lên Lv ${XP.level + 1}</em></div><button class="txtbtn" data-toast="Lv 8 mở: tạo sticker riêng, tạo bình chọn trong trường">Mở khoá gì?</button></div>`;
let guestView = 'cfs';
// Khoá (K) tính theo năm tốt nghiệp: K = năm tốt nghiệp - mốc. Hai số này là khoá config, admin chỉnh được.
const SCHOOL_YEAR_END = 2027;
const COHORT_BASE = 1968;
const cohortOf = (grade) => SCHOOL_YEAR_END + (12 - grade) - COHORT_BASE;
const GRADES = [[10, 'Khối 10'], [11, 'Khối 11'], [12, 'Khối 12'], [0, 'Cựu HS']];

// Các acc một người có thể dùng: cá nhân, acc lớp, trang CLB, vai kiểm duyệt.
const ACCTS = [
  { id: 'me', name: D.me.name, sub: `@${D.me.handle} · Cá nhân`, initials: D.me.initials, hue: D.me.hue, role: 'Acc cá nhân' },
  { id: 'c11a3', name: '11A3 · Lớp mình', sub: 'Acc lớp · bạn là Quản trị viên', initials: '11', hue: 45, badge: 4, role: 'Quản trị viên' },
  { id: 'music', name: 'CLB Âm nhạc', sub: 'Trang CLB · bạn là Biên tập viên', initials: 'ÂN', hue: 265, badge: 2, role: 'Biên tập viên' },
  { id: 'doan', name: 'Đoàn trường', sub: 'Trang trường · bạn là Cộng tác viên', initials: 'ĐT', hue: 4, role: 'Cộng tác viên' },
];

// Dữ liệu riêng của concept (tính năng nâng cao chưa có trong data.js dùng chung).
const X = {
  guestbook: [
    { from: 'u2', text: 'Ba năm ngồi sau lưng bà, nghe bà kể chuyện trong giờ Sử nhiều hơn nghe cô giảng. Sau này đi đâu cũng nhớ gửi tin nhắn cho tui nha.', sealed: false, date: '12/11' },
    { from: 'u6', text: '', sealed: true, open: '31/05/2027', date: '02/12' },
    { from: 'u1', text: 'Cảm ơn ông đã chỉ tui code cái web lớp. Lần sau thi Tin nhớ chia đề cương.', sealed: false, date: '28/11' },
    { anon: true, text: '', sealed: true, open: '31/05/2027', date: '03/12' },
  ],
  radio: {
    channels: [['88.1', 'Tâm sự'], ['92.5', 'Crush'], ['96.3', 'Học tập'], ['101.7', 'Góc vui'], ['104.2', 'Đêm khuya']],
    onAir: { id: 1283, dj: 'DJ Mèo Mun', song: 'Ngày mai người ta lấy chồng (acoustic)', listeners: 312 },
    queue: ['Mình muốn cảm ơn bạn lớp 10A4 đã nhặt giùm ví…', 'Gửi crush 11A1: thứ Sáu này mình sẽ nói…', 'Có ai cũng sợ thi HK1 như mình không?'],
  },
  moments: [
    { user: 'u2', cap: 'Hoàng hôn dãy C', t: '5 phút', tone: 22 },
    { user: 'u1', cap: 'Đề Lý khó xỉu', t: '18 phút', tone: 210 },
    { user: 'u8', cap: 'Trà tắc +2k', t: '40 phút', tone: 95 },
    { user: 'u6', cap: 'Tập văn nghệ', t: '1 giờ', tone: 280 },
    { user: 'u5', cap: 'Sân bóng rổ', t: '2 giờ', tone: 12 },
    { user: 'u3', cap: 'Bình nước xanh?', t: '3 giờ', tone: 160 },
  ],
  quests: [['Chụp 1 khoảnh khắc', 1, 1, 20], ['Bình luận 3 bài', 2, 3, 15], ['Đọc 5 confession', 5, 5, 10]],
  badges: [['fire', 'Chuỗi 10 ngày'], ['pen', 'Cây bút'], ['heart', 'Được thương'], ['star', 'Người review'], ['radio', 'Thính giả'], ['trophy', 'Top lớp']],
  visitors: ['u2', 'u6', 'u1', 'u8', 'u3'],
  // Lưu bút: nhận và gửi. when = 'now' (gửi ngay) hoặc 'end' (mở vào cuối khoá).
  gbIn: [
    { from: 'u2', when: 'now', date: '12/11', text: 'Ba năm ngồi sau lưng bà, nghe bà kể chuyện trong giờ Sử nhiều hơn nghe cô giảng. Sau này đi đâu cũng nhớ nhắn tui nha.', sticker: 'Iu 11A3' },
    { from: 'u6', when: 'end', date: '02/12' },
    { from: 'u1', when: 'now', date: '28/11', text: 'Cảm ơn ông đã chỉ tui code web lớp. Thi Tin nhớ chia đề cương.' },
    { anon: true, when: 'end', date: '03/12' },
  ],
  gbOut: [
    { to: 'u2', when: 'now', date: '13/11', seen: true, text: 'Bà là người đầu tiên bắt chuyện với tui hôm khai giảng lớp 10. Cảm ơn vì ba năm.' },
    { to: 'u8', when: 'end', date: '01/12', text: 'Mở vào cuối khoá nha, giờ chưa nói được.' },
  ],
  radio: {
    episode: 13, next: 'Chủ nhật 08/12 · 20:00', left: [2, 4, 31], inbox: 38, songs: 21, deadline: '18:00 thứ Bảy',
    track: { title: 'Có hẹn với thanh xuân', artist: 'MONSTAR', hue: 285 },
    mine: [
      { text: 'Gửi lớp 11A3: cảm ơn mọi người đã ở lại dọn sân sau đêm 20/11.', song: 'Ngày mai em đi · Lê Hiếu', status: 'Đã phát', at: 'Số 12 · phút 14:20' },
      { text: 'Có ai cũng sợ thi HK1 như mình không?', song: 'Chạy ngay đi · Sơn Tùng M-TP', status: 'Đã nhận', at: 'Chờ chọn cho số 13' },
    ],
    past: [
      { no: 12, date: '01/12', mins: 42, msgs: 18, hue: 300 },
      { no: 11, date: '24/11', mins: 38, msgs: 15, hue: 200 },
      { no: 10, date: '17/11', mins: 45, msgs: 21, hue: 20 },
    ],
  },
  tracks: [['Có hẹn với thanh xuân', 'MONSTAR', 285], ['Ngày mai em đi', 'Lê Hiếu, Soobin', 20], ['Chạy ngay đi', 'Sơn Tùng M-TP', 200], ['Nàng thơ', 'Hoàng Dũng', 330], ['Bước qua mùa cô đơn', 'Vũ.', 160]],
  gifs: [['khi cô nói kiểm tra 15 phút', 20], ['trà tắc đến rồi', 95], ['ôn thi kiểu', 210], ['vui xỉu', 300], ['chờ ra chơi', 40], ['được 10 điểm', 150]],
  emoji: [['tratac', 'Trà tắc', 'food'], ['ltt', 'LTT', 'shield'], ['11a3', '11A3', 'users'], ['hoctiep', 'Học tiếp', 'book'], ['chill', 'Chill', 'music'], ['kiemtra', 'Kiểm tra', 'clock'], ['top1', 'Top 1', 'trophy'], ['iu', 'Iu', 'heart']],
  stickers: [['Học đi', 'lemon'], ['Iu 11A3', 'peach'], ['Chill thôi', 'mint'], ['Ra chơi!', 'sky'], ['Cố lên', 'lilac'], ['Hết pin', 'peach']],
  // Bài có hashtag, gắn thẻ, nhạc và GIF để xem cách hiển thị.
  extra: [
    { id: 'x1', author: 'u6', topic: 'Lớp', time: '12 phút', text: 'Tập văn nghệ xong mệt xỉu mà vui, cảm ơn @ngocanh với cả team #dem2011 #11A3', music: { title: 'Có hẹn với thanh xuân', artist: 'MONSTAR', hue: 285 }, likes: 204, comments: 18, shares: 3 },
    { id: 'x2', author: 'u5', topic: 'Học tập', time: '25 phút', text: 'Thứ Hai kiểm tra Lý 15 phút #thihocky1', gif: ['khi cô nói kiểm tra 15 phút', 20], likes: 96, comments: 30, shares: 2 },
  ],
  achievements: [
    { ic: 'music', name: 'Đêm nhạc 20/11', sub: 'Đã tham gia · 20/11/2026', got: true, hue: 285 },
    { ic: 'trophy', name: 'Hội trại 26/3', sub: 'Giải Nhì trại đẹp · lớp 11A3', got: true, hue: 40 },
    { ic: 'pen', name: 'Cây bút vàng', sub: '50 bài được thích trên 100', got: true, hue: 200 },
    { ic: 'radio', name: 'Lên sóng', sub: 'Lời nhắn được phát trên LTT Radio', got: true, hue: 320 },
    { ic: 'book', name: 'Người giữ kỷ niệm', sub: 'Viết 20 trang lưu bút · 9/20', got: false, p: 45, hue: 25 },
    { ic: 'fire', name: 'Chuỗi 30 ngày', sub: 'Khoảnh khắc · 12/30', got: false, p: 40, hue: 10 },
  ],
  events: [{ name: 'Hội trại 26/3/2027', sub: 'Đăng ký theo lớp · hạn 10/3', hue: 40 }, { name: 'Giải bóng rổ khối 11', sub: 'Vòng bảng từ 15/12', hue: 200 }],
};

// Tuỳ biến trang cá nhân (lưu trong phiên xem thử).
const THEMES = [['ink', '#2b2620', '#5f5446'], ['ocean', '#2f5fd0', '#5ac8fa'], ['sunset', '#ff7a59', '#ffcf5c'], ['grape', '#7b5cff', '#ff6bcb'], ['forest', '#1f7a55', '#a6e3a1'], ['rose', '#e0457b', '#ffb3c7']];
const FRAMES = [['none', 'Không'], ['glow', 'Phát sáng'], ['tape', 'Băng dính'], ['spark', 'Lấp lánh']];
const NAMEFONTS = [['lexend', 'Lexend', 'Lexend'], ['hand', 'Viết tay', "'Patrick Hand'"], ['serif', 'Báo', "'Playfair Display'"], ['round', 'Tròn', 'Nunito'], ['bold', 'Đậm', 'Unbounded']];
const pf = { theme: 'grape', frame: 'spark', font: 'hand', status: 'Đang ôn thi HK1, nhắn chậm nha', song: 'Có hẹn với thanh xuân · MONSTAR', layout: 'cards', visitors: 'me', widgets: { about: true, music: true, achievements: true, badges: true, friends: true, tkb: false } };

let acct = 'me';
let feedTab = 0;
let tkbDay = D.timetable.today;
let foodFilter = 'Tất cả';
let foodActive = 1;
let chatSeg = 'msg';
let profTab = 0;
let authMode = 'in';
let authGrade = 11;
let gbTab = 0;
let gbWhen = 'end';
let lbTab = 0;
let lbCat = 0;
let lbRange = 0;
let profView = 'me';
let profLiked = false;
let pickTab = 'gif';
let composeType = 'cfs';
let modSpace = 0;

const cur = () => ACCTS.find((a) => a.id === acct);
const acctAv = (a, cls = '') => `<span class="av ${a.id === 'me' ? '' : 'grp'} ${cls}" style="--h:${a.hue}">${esc(a.initials)}</span>`;

/* ---------- Khung ---------- */

function logo(small = false) {
  return `<a class="logo ${small ? 'sm' : ''}" data-go="home" href="#" aria-label="LTT CFS"><span class="mark">LTT</span><span class="hand">cfs</span></a>`;
}

function tabbar(active) {
  return `<nav class="tabbar" aria-label="Điều hướng chính">${TABS.map(([id, label, ic]) => {
    if (id === 'create') return `<button class="tb-plus" data-toggle="open" data-target="#create" aria-label="Đăng bài mới" aria-haspopup="dialog"><span class="plus-btn"><i></i><i></i><span>${icon('plus')}</span></span></button>`;
    const inner = id === 'menu' ? `<span class="tb-av">${acctAv(cur(), 'sm')}</span>` : icon(ic);
    return `<button class="tb ${active === id ? 'on' : ''}" data-go="${id}" ${active === id ? 'aria-current="page"' : ''}>${inner}<em>${label}</em>${id === 'chat' ? '<span class="badge">3</span>' : ''}${id === 'menu' ? '<span class="badge dot-b"></span>' : ''}</button>`;
  }).join('')}</nav>`;
}

function side(active) {
  const items = [['home', 'Trang chủ', 'home'], ['explore', 'Khám phá', 'compass'], ['chat', 'Tin nhắn', 'chat'], ['menu', 'Tôi', 'user'], ['mod', 'Quản lý', 'shield']];
  return `<aside class="side">
    ${logo()}
    <nav class="side-nav" aria-label="Điều hướng chính">${items.map(([id, label, ic]) => `<button class="sn ${active === id || (id === 'menu' && active === 'menu') ? 'on' : ''}" data-go="${id}">${icon(ic)}<span>${label}</span>${id === 'chat' ? '<span class="badge">3</span>' : id === 'mod' ? '<span class="badge">30</span>' : ''}</button>`).join('')}</nav>
    <button class="btn wide" data-toggle="open" data-target="#create">${icon('plus')} Đăng bài</button>
    <button class="side-me" data-toggle="open" data-target="#switch">${acctAv(cur())}<span><b>${esc(cur().name)}</b><em>${esc(cur().sub)}</em></span>${icon('repost', 'sw-ic')}</button>
  </aside>`;
}

function rail() {
  const t = D.timetable.next;
  return `<aside class="rail">
    <section class="r-card next" data-go="tkb"><p class="r-k">${icon('clock')} Tiết tiếp theo · còn ${t.inMin} phút</p><h3>${t.subject}</h3><p>${t.room} · ${t.teacher}</p></section>
    <section class="r-card"><h4>Xu hướng trong trường</h4>${D.trending.map((h, i) => `<button class="trend" data-toast="${h}"><span>${i + 1}</span><b>${h}</b><em>${[312, 208, 164, 120, 88][i]} bài</em></button>`).join('')}</section>
    <section class="r-card onair" data-go="radio"><span class="live">CN 20:00</span><div><b>LTT Radio · số ${X.radio.episode}</b><em>Còn ${X.radio.left[0]} ngày · ${X.radio.inbox} lời nhắn</em></div><span class="eq"><i></i><i></i><i></i><i></i></span></section>
    <section class="r-card"><h4>Đang hot tuần này</h4>${['#dem2011', '#thihocky1', '#tratac'].map((h, i) => `<button class="trend" data-go="leaderboard"><span>${i + 1}</span><b>${h}</b><em>${[208, 164, 120][i]} bài</em></button>`).join('')}</section>
    <section class="r-card"><h4>Quán đang mở gần trường</h4>${D.food.filter((f) => f.open).slice(0, 3).map((f) => `<button class="r-food" data-go="food">${icon('food')}<span><b>${esc(f.name)}</b><em>${f.dist} · ${f.price}</em></span><i>${f.rating}</i></button>`).join('')}</section>
  </aside>`;
}

function top({ title, back, crumb, actions }) {
  if (back) {
    return `<header class="top sub"><button class="iconbtn" data-go="${back}" aria-label="Quay lại">${icon('back')}</button><div class="t-title">${crumb ? `<em>${crumb}</em>` : ''}<h1>${title}</h1></div><div class="t-act">${actions ?? ''}</div></header>`;
  }
  if (title) return `<header class="top"><h1 class="t-big">${title}</h1><div class="t-act">${actions ?? ''}</div></header>`;
  return `<header class="top">${logo(true)}<div class="t-act">${actions ?? `<button class="iconbtn" data-go="explore" aria-label="Tìm kiếm">${icon('search')}</button><button class="iconbtn" data-go="chat" data-id="noti" aria-label="Thông báo">${icon('bell')}<span class="dot"></span></button>`}</div></header>`;
}

function acctBar() {
  if (acct === 'me') return '';
  return `<div class="acct-bar">${acctAv(cur(), 'sm')}<span>Đang dùng <b>${esc(cur().name)}</b> với vai ${esc(cur().role)}</span><button data-switch="me">Về acc của tôi</button></div>`;
}

function createSheet() {
  const opts = [
    ['cfs', 'pen', 'Confession', 'Viết lên giấy note, có thể giấu tên', 'peach'],
    ['post', 'image', 'Bài viết', 'Chữ, ảnh, bình chọn', 'sky'],
    ['moments', 'camera', 'Khoảnh khắc', 'Ảnh nhanh cho bạn thân, mất sau 24 giờ', 'lilac'],
    ['story', 'sparkle', 'Tin', 'Hiện trên đầu bảng tin 24 giờ', 'mint'],
    ['guestbook', 'book', 'Lưu bút', 'Viết cho một người bạn', 'lemon'],
    ['radio', 'radio', 'Gửi lên Radio', 'DJ đọc lúc 21 giờ', 'lilac'],
  ];
  return `<div class="sheet-wrap" id="create"><div class="scrim" data-toggle="open" data-target="#create"></div><section class="sheet create" role="dialog" aria-label="Đăng bài mới">
    <span class="grab"></span><div class="cs-head"><h3>Tạo mới</h3><span class="muted sm">Đăng với ${acctAv(cur(), 'xs')} <b>${esc(cur().name)}</b></span></div>
    <div class="cs-grid">${opts.map(([k, ic, t, d, tone]) => `<button class="cs-opt" style="--note:var(--n-${tone})" ${k === 'cfs' || k === 'post' ? `data-create="${k}"` : k === 'story' ? 'data-toast="Mở máy ảnh tạo tin"' : `data-go="${k}"`}><span class="cs-ic">${icon(ic)}</span><b>${t}</b><em>${d}</em></button>`).join('')}</div>
  </section></div>`;
}

function switchSheet() {
  return `<div class="sheet-wrap" id="switch"><div class="scrim" data-toggle="open" data-target="#switch"></div><section class="sheet" role="dialog" aria-label="Chuyển acc">
    <span class="grab"></span><h3>Chuyển acc</h3><p class="muted sm">Acc lớp và trang CLB nhiều người cùng quản lý. Chuyển ở đây, không cần đăng xuất.</p>
    <ul class="accts">${ACCTS.map((a) => `<li><button class="acc ${a.id === acct ? 'on' : ''}" data-switch="${a.id}">${acctAv(a)}<span><b>${esc(a.name)}</b><em>${esc(a.sub)}</em></span>${a.badge ? `<span class="badge">${a.badge}</span>` : ''}<i class="radio-dot"></i></button></li>`).join('')}</ul>
    <button class="btn ghost wide" data-toast="Thêm acc khác">${icon('plus')} Thêm acc</button>
  </section></div>`;
}

function shell(screen, body, opts = {}) {
  const tab = TAB_OF[screen] ?? screen;
  return `<div class="app ${opts.wide ? 'wide' : ''} ${opts.skin ? `skin-${opts.skin}` : ''}" data-tab="${tab}">
    ${side(tab)}
    <div class="col">
      ${opts.noTop ? '' : top(opts)}
      ${acctBar()}
      <main class="main" id="main">${body}</main>
    </div>
    ${opts.rail === false ? '' : rail()}
    ${tabbar(tab)}
    ${createSheet()}${switchSheet()}${pickerSheet()}${musicSheet()}${opts.sheets ?? ''}
  </div>`;
}

/* ---------- Thẻ bài ---------- */

function author(p) {
  if (p.cfs) return `<span class="av anon">${icon('pen')}</span><div class="who"><b class="hand-b">Confession <span class="cfs-no">#${p.id}</span></b><em>${p.topic} · ${p.time}</em></div>`;
  const u = D.user(p.author);
  return `${av(p.author)}<div class="who"><b>${esc(u.name)}${u.verified ? `<span class="vf">${icon('verified')}</span>` : ''}</b><em>${esc(u.cls)} · ${p.time}${p.pinned ? ' · Đã ghim' : ''}</em></div>`;
}

function actions(p) {
  return `<div class="acts">
    ${reactBtn(p.likes, { label: 'Thích' })}
    <button class="act" data-go="post" data-id="${p.id}">${icon('comment')}<b>${p.comments}</b></button>
    <button class="act" data-toast="Đã sao chép liên kết">${icon('share')}<b>${p.shares}</b></button>
    <button class="act save" data-like aria-label="Lưu">${icon('bookmark')}</button>
  </div>`;
}

function poll(p) {
  return `<div class="poll"><b>${esc(p.poll.q)}</b>${p.poll.options.map(([o, v], i) => `<button class="opt ${i === 0 ? 'mine' : ''}" style="--v:${v}%"><span>${o}</span><em>${v}%</em></button>`).join('')}<p class="muted sm">1.284 lượt bình chọn · còn 2 ngày</p></div>`;
}

// Hashtag và gắn thẻ hiện thành liên kết. Văn bản được esc trước rồi mới tô.
function hl(text) {
  return esc(text)
    .replace(/(^|\s)(#[\p{L}\p{N}_]+)/gu, '$1<a class="ht" href="#" data-toast="Bài có $2">$2</a>')
    .replace(/(^|\s)@([a-z0-9._]+)/g, '$1<a class="mt" href="#" data-go="profile">@$2</a>');
}

function track(t, cls = '') {
  return `<div class="track ${cls}"><span class="cover" style="--h:${t.hue}">${icon('music')}</span><span class="tk"><b>${esc(t.title)}</b><em>${esc(t.artist)} · Spotify</em></span><button class="iconbtn sm" data-toast="Phát thử 30 giây" aria-label="Phát thử">${icon('play')}</button></div>`;
}

function gifTile([label, hue], big = false) {
  return `<span class="gif ${big ? 'big' : ''}" style="--h:${hue}"><i></i><i></i><b>${esc(label)}</b></span>`;
}

// Bảng chọn GIF, sticker, emoji riêng của trường. GIF lấy từ GIPHY nên phải ghi nguồn.
function pickerSheet() {
  const tabs = [['gif', 'GIF'], ['sticker', 'Sticker'], ['emoji', 'Emoji LTT']];
  const body = pickTab === 'gif'
    ? `<label class="search sm">${icon('search')}<input placeholder="Tìm GIF trên GIPHY" aria-label="Tìm GIF"></label><div class="gif-grid">${X.gifs.map((g) => `<button data-toast="Đã chèn GIF" data-toggle="open" data-target="#picker">${gifTile(g)}</button>`).join('')}</div><p class="giphy">Powered by GIPHY</p>`
    : pickTab === 'sticker'
      ? `<div class="st-grid">${X.stickers.map(([t, tone], i) => `<button class="stk" style="--note:var(--n-${tone});--r:${(i % 3 - 1) * 4}deg" data-toast="Đã chèn sticker" data-toggle="open" data-target="#picker"><span class="hand">${t}</span></button>`).join('')}<button class="stk add" data-toast="Tạo sticker từ ảnh">${icon('plus')}<span>Tạo sticker</span></button></div><p class="muted sm">Bộ sticker của trường và của nhóm bạn tham gia. Sticker tự tạo cần ban quản lý duyệt.</p>`
      : `<div class="emo-grid">${X.emoji.map(([k, l, ic]) => `<button class="emo" data-toast=":${k}:" title=":${k}:"><span>${icon(ic)}</span><em>${l}</em></button>`).join('')}</div><p class="muted sm">Gõ <code>:tratac:</code> trong bài hay bình luận để chèn. Nhóm có thể thêm emoji riêng.</p>`;
  return `<div class="sheet-wrap" id="picker"><div class="scrim" data-toggle="open" data-target="#picker"></div><section class="sheet picker" role="dialog" aria-label="Chèn GIF, sticker, emoji">
    <span class="grab"></span><div class="seg3 pk-tabs">${tabs.map(([k, l]) => `<button class="${k === pickTab ? 'on' : ''}" data-pick="${k}">${l}</button>`).join('')}</div>${body}
  </section></div>`;
}

function musicSheet() {
  return `<div class="sheet-wrap" id="music"><div class="scrim" data-toggle="open" data-target="#music"></div><section class="sheet" role="dialog" aria-label="Chọn bài hát">
    <span class="grab"></span><h3>Thêm nhạc</h3><label class="search sm">${icon('search')}<input placeholder="Tìm bài hát trên Spotify" aria-label="Tìm bài hát"></label>
    <div class="tracks">${X.tracks.map(([t, a, h]) => `<div class="tk-row" role="button" tabindex="0" data-toast="Đã thêm ${esc(t)}" data-toggle="open" data-target="#music">${track({ title: t, artist: a, hue: h })}</div>`).join('')}</div>
    <p class="muted sm">${icon('music')} Người xem nghe đoạn 30 giây; mở Spotify để nghe cả bài.</p>
  </section></div>`;
}

function shareSheet(what) {
  return `<div class="sheet-wrap" id="share"><div class="scrim" data-toggle="open" data-target="#share"></div><section class="sheet" role="dialog" aria-label="Chia sẻ">
    <span class="grab"></span><h3>Chia sẻ ${what}</h3>
    <div class="share-grid">${[['camera', 'Lên tin', 'Hiện 24 giờ'], ['pen', 'Đăng bài', 'Trên trang của bạn'], ['send', 'Gửi tin nhắn', 'Cho một người bạn'], ['share', 'Sao chép liên kết', 'Chỉ người được xem mới mở được']].map(([ic, t, d]) => `<button class="sh-opt" data-toast="${t}" data-toggle="open" data-target="#share"><span>${icon(ic)}</span><b>${t}</b><em>${d}</em></button>`).join('')}</div>
    <p class="muted sm">${icon('lock')} Lưu bút giấu tên vẫn giấu tên khi chia sẻ. Người viết được báo khi bạn chia sẻ.</p>
  </section></div>`;
}

function tools(kind) {
  const list = [['hash', 'Hashtag', 'data-ins="#"'], ['at', 'Gắn thẻ', kind === 'cfs' ? 'data-toast="Confession không gắn thẻ người thật được"' : 'data-ins="@"'], ['gif', 'GIF', 'data-pick-open="gif"'], ['sticker', 'Sticker', 'data-pick-open="sticker"'], ['smile', 'Emoji', 'data-pick-open="emoji"'], ['music', 'Nhạc', 'data-toggle="open" data-target="#music"']];
  if (kind === 'post') list.unshift(['image', 'Ảnh', 'data-toast="Chọn ảnh"']);
  return `<div class="cp-tools">${list.map(([ic, l, attr]) => `<button class="tl ${kind === 'cfs' && ic === 'at' ? 'off' : ''}" ${attr} aria-label="${l}" title="${l}">${icon(ic)}</button>`).join('')}</div>`;
}

function card(p, i = 0) {
  if (p.cfs) {
    return `<article class="post cfs" style="--note:${MOODS[moodOf(p)]};--hf:${handOf(p)};--i:${i};--r:${i % 2 ? .7 : -.6}deg">
      <span class="tape" aria-hidden="true"></span>
      <header>${author(p)}<button class="iconbtn sm" aria-label="Tuỳ chọn">${icon('more')}</button></header>
      <p class="txt hand" data-go="post" data-id="${p.id}">${hl(p.text)}</p>
      ${p.hot ? `<p class="hot">${icon('fire')} Đang hot trong khối 11</p>` : ''}
      <div class="sumrow">${rxSummary(p.likes)}<span>${p.comments} bình luận</span></div>
      ${actions(p)}
    </article>`;
  }
  return `<article class="post" style="--i:${i}">
    <header>${author(p)}<button class="iconbtn sm" aria-label="Tuỳ chọn">${icon('more')}</button></header>
    <p class="txt" data-go="post" data-id="${p.id}">${hl(p.text)}</p>
    ${p.music ? track(p.music, 'in-post') : ''}
    ${p.gif ? `<div class="gif-post">${gifTile(p.gif, true)}<em>GIPHY</em></div>` : ''}
    ${p.image ? `<div class="media stage"><span>Đêm nhạc 20/11 · Sân trường</span></div>` : ''}
    ${p.poll ? poll(p) : ''}
    <div class="sumrow">${rxSummary(p.likes, ['heart', 'wow'])}<span>${p.comments} bình luận · ${p.shares} chia sẻ</span></div>
    ${actions(p)}
  </article>`;
}

function feedList() {
  const sets = [
    [D.posts[0], ...X.extra, ...D.posts.slice(1)],
    [...X.extra, ...D.posts.filter((p) => !p.cfs && p.author !== 'u4')],
    D.cfsOnly(),
    D.posts.filter((p) => p.author === 'u4' || p.author === 'u7'),
  ];
  return sets[feedTab].slice(0, 8).map(card).join('');
}

/* ---------- Màn ---------- */

const S = {
  // Trang giới thiệu cho người chưa đăng nhập (F11 §0): cho xem cái hay trước, mời đăng ký sau.
  landing: () => {
    const hot = D.cfsOnly().slice(0, 3);
    const feats = [
      ['pen', 'Confession giấy note', 'Viết điều khó nói, dán lên bảng tin của trường. Ban quản lý duyệt trước khi đăng.', 'peach', 'public'],
      ['calendar', 'TKB và thầy cô', 'Thời khoá biểu của lớp, nhắc giờ học, đánh giá môn học theo kiểu dễ thương.', 'sky', 'tkb'],
      ['food', 'Ăn gì quanh trường', 'Bản đồ quán quanh cổng trường, có giá, giờ mở cửa và review của bạn bè.', 'mint', 'food'],
      ['book', 'Lưu bút', 'Viết cho bạn ngay hôm nay, hoặc niêm phong tới ngày bế giảng.', 'lemon', 'guestbook'],
      ['radio', 'LTT Radio', 'Gửi lời nhắn kèm bài hát, nghe lên sóng lúc 20:00 mỗi Chủ nhật.', 'lilac', 'radio'],
      ['trophy', 'Thành tựu và xếp hạng', 'Tham gia sự kiện của trường để nhận thành tựu, lên cấp, góp mặt trên bảng hot.', 'peach', 'leaderboard'],
    ];
    return `<div class="landing">
      <header class="ld-head">${logo(true)}
        <nav class="ld-nav" aria-label="Mục trang"><a href="#ld-feat">Tính năng</a><a href="#ld-hot">Confession</a><a href="#ld-radio">Radio</a></nav>
        <div class="g-auth"><button class="btn sm ghost" data-go="auth">Đăng nhập</button><button class="btn sm" data-go="auth">Đăng ký</button></div>
      </header>
      <section class="ld-hero">
        <div class="ld-copy">
          <p class="ld-kick">${icon('pin')} Chỉ dành cho học sinh và cựu học sinh THPT Lý Tự Trọng</p>
          <h1>Góc nhỏ của <span class="hand">Lý Tự Trọng</span></h1>
          <p class="ld-sub">Bảng tin của trường, confession viết như giấy note, thời khoá biểu, lưu bút, radio Chủ nhật và cả quán ăn quanh cổng. Tất cả ở một chỗ.</p>
          <div class="ld-cta"><button class="btn big ghost google" data-go="auth">${gLogo()} Tiếp tục với Google</button><button class="btn big" data-go="auth">Tạo tài khoản</button></div>
          <button class="txtbtn" data-go="public">Xem thử confession, không cần đăng nhập ${icon('next')}</button>
        </div>
        <div class="ld-art" aria-hidden="true">
          ${hot.map((p, i) => `<div class="ld-note n${i}" style="--note:${MOODS[moodOf(p)]}"><span class="tape"></span><em>#CFS ${p.id}</em><p class="hand">${esc(p.text.slice(0, 92))}…</p></div>`).join('')}
          <div class="ld-chip c1">${icon('heart')} 312</div><div class="ld-chip c2">${icon('radio')} CN 20:00</div>
        </div>
      </section>
      <section class="ld-stats" aria-label="Con số">${[['1.287', 'confession đã đăng'], ['2.400+', 'học sinh và cựu học sinh'], ['36', 'lớp và CLB có trang riêng'], ['13', 'số LTT Radio']].map(([v, l]) => `<div><b>${v}</b><em>${l}</em></div>`).join('')}</section>
      <section class="ld-sec" id="ld-hot">
        <div class="ld-h"><h2>Đang hot trong trường</h2><button class="txtbtn" data-go="public">Xem tất cả ${icon('next')}</button></div>
        <div class="ld-hot">${hot.map((p, i) => card(p, i)).join('')}</div>
      </section>
      <section class="ld-sec" id="ld-feat">
        <div class="ld-h"><h2>Mọi thứ của trường, trong một app</h2></div>
        <div class="ld-feat">${feats.map(([ic, t, d, tone, go]) => `<button class="ld-f" data-go="${go === 'public' ? 'public' : 'auth'}" style="--note:var(--n-${tone})"><span class="ld-fi">${icon(ic)}</span><b>${t}</b><em>${d}</em></button>`).join('')}</div>
      </section>
      <section class="ld-radio skin-neon" id="ld-radio">
        <div><p class="ld-kick">${icon('radio')} LTT Radio · số ${X.radio.episode}</p><h2>Chủ nhật này, 20:00</h2><p>Gửi lời nhắn kèm một bài hát cho người bạn muốn. Cuối tuần, lời nhắn được đọc lên sóng cùng bài hát của bạn.</p>
          <div class="countdown">${X.radio.left.map((v, i) => `<span><b>${v}</b><em>${['ngày', 'giờ', 'phút'][i]}</em></span>`).join('')}</div>
          <button class="btn" data-go="auth">Gửi lời nhắn</button></div>
        <div class="ld-eq" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i};height:${25 + (i * 37) % 70}%"></i>`).join('')}</div>
      </section>
      <section class="ld-sec ld-safe">
        <div class="ld-h"><h2>Vui nhưng an toàn</h2></div>
        <ul>${[['shield', 'Duyệt trước khi đăng', 'Confession qua ban quản lý của khối và trường.'], ['mask', 'Giấu tên thật sự', 'Không ai, kể cả bạn bè, biết bạn là người viết.'], ['flag', 'Báo cáo một chạm', 'Nội dung xấu được gỡ nhanh, có người phụ trách từng khối.'], ['lock', 'Bạn quyết định ai thấy', 'Hồ sơ, lượt ghé, liên kết mạng xã hội đều có chế độ riêng tư.']].map(([ic, t, d]) => `<li>${icon(ic)}<span><b>${t}</b><em>${d}</em></span></li>`).join('')}</ul>
      </section>
      <section class="ld-end"><h2>Vào trường thôi</h2><p>Mất chưa tới một phút. Chọn khối, chọn lớp là xong.</p><div class="ld-cta"><button class="btn big ghost google" data-go="auth">${gLogo()} Tiếp tục với Google</button><button class="btn big" data-go="auth">Tạo tài khoản</button></div></section>
      <footer class="ld-foot">${logo(true)}<nav aria-label="Liên kết"><a href="#" data-toast="Quy tắc cộng đồng">Quy tắc cộng đồng</a><a href="#" data-toast="Quyền riêng tư">Quyền riêng tư</a><a href="#" data-toast="Điều khoản">Điều khoản</a><a href="#" data-toast="Liên hệ ban quản lý">Liên hệ</a></nav><p>© 2026 LTT CFS · Do học sinh làm cho học sinh</p></footer>
    </div>`;
  },

  // Tổng hợp trạng thái chờ, phản hồi khi bấm, lỗi (docs/frontend/states.md).
  states: () => {
    const skPost = `<div class="sk-post" aria-hidden="true"><div class="sk-row"><span class="sk c"></span><span class="sk-col"><span class="sk l w40"></span><span class="sk l w25"></span></span></div><span class="sk l"></span><span class="sk l"></span><span class="sk l w60"></span><div class="sk-row sk-acts"><span class="sk l w15"></span><span class="sk l w15"></span><span class="sk l w15"></span></div></div>`;
    const skNote = `<div class="sk-note" aria-hidden="true"><span class="sk l w30"></span><span class="sk l"></span><span class="sk l"></span><span class="sk l w50"></span></div>`;
    const btnStates = [
      ['default', 'Mặc định', `<button class="btn sm">${icon('send')} Gửi</button>`],
      ['pressed', 'Đang nhấn', `<button class="btn sm st-pressed">${icon('send')} Gửi</button>`],
      ['pending', 'Đang xử lý', `<button class="btn sm is-pending" aria-busy="true"><span class="spin" aria-hidden="true"></span><span>Đang gửi…</span></button>`],
      ['slow', 'Mạng chậm', `<button class="btn sm is-pending" aria-busy="true"><span class="spin" aria-hidden="true"></span><span>Vẫn đang gửi…</span></button>`],
      ['success', 'Thành công', `<button class="btn sm is-done">${icon('check')} Đã gửi</button>`],
      ['error', 'Lỗi', `<button class="btn sm is-error">${icon('replay')} Thử lại</button>`],
      ['disabled', 'Chưa đủ điều kiện', `<button class="btn sm" aria-disabled="true" disabled>${icon('lock')} Gửi</button>`],
    ];
    return shell('states', `
      <section class="st-sec">
        <h2>Nút có 7 trạng thái</h2>
        <p class="muted sm">Bấm là có phản hồi ngay. Chưa xong sau 0,3 giây thì hiện vòng quay và chữ đang làm gì. Trong lúc chờ, bấm thêm cũng không gửi lại.</p>
        <div class="st-btns">${btnStates.map(([k, l, b]) => `<div class="st-b"><div class="st-bw">${b}</div><em>${l}</em></div>`).join('')}</div>
      </section>
      <section class="st-sec">
        <h2>Bấm thử</h2>
        <p class="muted sm">Cứ bấm liên tục để xem nút chặn bấm lặp. Đã chặn <b id="dup">0</b> lần bấm thừa.</p>
        <div class="st-try">
          <button class="btn" data-pending="Đang đăng…" data-done="Đã đăng" data-toast="Đã đăng bài">${icon('send')} Đăng bài</button>
          <button class="btn ghost" data-pending="Đang gửi…" data-done="Đã gửi" data-slow="1" data-toast="Đã gửi, mạng chậm nhưng vẫn tới">${icon('send')} Gửi khi mạng chậm</button>
          <button class="btn ghost" data-pending="Đang lưu…" data-done="Đã lưu" data-fail="1" data-toast="Đã lưu cài đặt">${icon('check')} Lưu (lần đầu lỗi)</button>
        </div>
      </section>
      <section class="st-sec">
        <h2>Thả cảm xúc, lưu bài: đổi ngay, lỗi thì hoàn tác</h2>
        <div class="st-opt"><button class="act" data-optfail aria-pressed="false">${icon('heart')}<b>128</b></button><span class="muted sm">Bấm thử: số đổi ngay, 1 giây sau giả lập lỗi mạng nên quay về và báo.</span></div>
      </section>
      <section class="st-sec">
        <h2>Bình luận đang gửi và chưa gửi được</h2>
        <ul class="st-cm">
          <li>${av('me', 'sm')}<p><b>Quốc Văn</b> Cho mình xin lịch tập với!<em class="sending"><span class="dots"><i></i><i></i><i></i></span> Đang gửi</em></p></li>
          <li class="failed">${av('me', 'sm')}<p><b>Quốc Văn</b> Thứ 6 mình rảnh nha<em>${icon('flag')} Chưa gửi được · <button class="txtbtn" data-toast="Đang gửi lại">Thử lại</button></em></p></li>
        </ul>
      </section>
      <section class="st-sec">
        <h2>Đang tải: skeleton đúng hình nội dung</h2>
        <div class="st-sk">${skPost}${skNote}</div>
        <div class="sk-prof" aria-hidden="true"><span class="sk c xl"></span><span class="sk-col"><span class="sk l w50"></span><span class="sk l w30"></span><span class="sk l w70"></span></span></div>
      </section>
      <section class="st-sec">
        <h2>Mạng và danh sách</h2>
        <div class="nb slow">${icon('clock')} Mạng hơi chậm, vẫn đang tải…</div>
        <div class="nb off">${icon('bolt')} Bạn đang offline · nội dung đã tải vẫn xem được, bình luận sẽ gửi khi có mạng</div>
        <button class="new-pill" data-toast="Lên đầu bảng tin">${icon('up')} 3 bài mới</button>
        <div class="more-err">Không tải thêm được · <button class="txtbtn" data-toast="Đang tải lại">Thử lại</button></div>
        <div class="top-prog" aria-hidden="true"><i></i></div><p class="muted sm">Thanh mảnh ở mép trên khi chuyển trang, màn cũ giữ nguyên tới khi màn mới sẵn sàng.</p>
      </section>
      <section class="st-sec st-two">
        <div class="empty-st">${icon('book')}<b>Chưa có lưu bút nào</b><em>Viết cho một người bạn, họ sẽ nhận ngay hoặc vào cuối khoá.</em><button class="btn sm" data-go="gbwrite">Viết lưu bút</button></div>
        <div class="empty-st err">${icon('flag')}<b>Không tải được bảng tin</b><em>Kiểm tra mạng rồi thử lại. Bài bạn đang viết vẫn được giữ.</em><button class="btn sm ghost" data-toast="Đang tải lại">${icon('replay')} Thử lại</button></div>
      </section>`, { title: 'Trạng thái', back: 'menu', crumb: 'Tải, chờ, lỗi, rỗng', rail: false });
  },

  splash: () => `<div class="splash" data-go="landing">
    <div class="sp-chat" aria-hidden="true">
      <div class="sb s1">Ê</div><div class="sb s2 me">Gì đó</div><div class="sb s3">App riêng của trường mình nè</div><div class="sb s4 typing"><i></i><i></i><i></i></div>
    </div>
    <div class="sp-notes" aria-hidden="true"><span class="sn1"></span><span class="sn2"></span><span class="sn3"></span></div>
    <div class="sp-brand">
      <span class="sp-mark">LTT</span>
      <h1><b>LTT</b> <span class="hand">cfs</span></h1>
      <p class="hand">góc nhỏ của Lý Tự Trọng</p>
      <svg class="sp-line" viewBox="0 0 220 14" aria-hidden="true"><path d="M3 9c40-6 80-7 120-3s64 4 94-2"/></svg>
    </div>
    <p class="sp-tap">Chạm để bắt đầu</p>
  </div>`,

  auth: () => `<div class="auth">
    <section class="auth-art" aria-hidden="true">
      ${logo()}
      <div class="wall">${D.cfsOnly().slice(0, 4).map((p, i) => `<div class="note w${i}" style="--note:${MOODS[moodOf(p)]};--hf:${handOf(p)}"><span class="tape"></span><p class="hand">${esc(p.text.slice(0, 90))}…</p><em>#${p.id}</em></div>`).join('')}</div>
      <p class="big">Bảng tin, confession, thời khoá biểu, quán quanh trường, lưu bút. Tất cả của riêng Lý Tự Trọng.</p>
    </section>
    <section class="auth-card" data-mode="${authMode}">
      <div class="ac-head"><span class="mark lg">LTT</span><h1>${authMode === 'in' ? 'Chào mừng trở lại' : 'Tham gia LTT CFS'}</h1><p class="muted">${authMode === 'in' ? 'Đăng nhập để vào trường mình.' : 'Dành cho học sinh và cựu học sinh Lý Tự Trọng.'}</p></div>
      <div class="seg2" role="tablist"><button role="tab" data-auth="in" aria-selected="${authMode === 'in'}">Đăng nhập</button><button role="tab" data-auth="up" aria-selected="${authMode === 'up'}">Đăng ký</button><i></i></div>
      <button class="btn ghost wide big google" data-submit>${gLogo()} Tiếp tục với Google</button>
      <div class="or"><span>hoặc</span></div>
      ${authMode === 'in' ? `
      <label class="fl">${icon('user')}<input id="id" value="quocvan" placeholder=" " autocomplete="username"><span>Tên đăng nhập hoặc email</span></label>
      <label class="fl">${icon('lock')}<input id="pw" type="password" value="matkhau-thu" placeholder=" " autocomplete="current-password"><span>Mật khẩu</span><button type="button" class="eye" data-eye aria-label="Hiện mật khẩu">${icon('eye')}</button></label>
      <div class="row-sb"><label class="cb"><input type="checkbox" checked><i>${icon('check')}</i>Ghi nhớ đăng nhập</label><a href="#" data-toast="Đã gửi liên kết đặt lại mật khẩu tới email">Quên mật khẩu?</a></div>
      <button class="btn wide big" data-submit>Đăng nhập</button>`
    : `
      <label class="fl ok">${icon('user')}<input id="un" value="quocvan" placeholder=" " autocomplete="username"><span>Tên đăng nhập</span><i class="chk">${icon('check')}</i></label>
      <p class="hint" id="unHint">${icon('check')} @quocvan còn trống</p>
      <label class="fl">${icon('mail')}<input type="email" value="" placeholder=" " autocomplete="email"><span>Email</span></label>
      <p class="lbl grade-l">Bạn đang học khối nào?</p>
      <div class="grades" role="radiogroup" aria-label="Khối">${GRADES.map(([g, l]) => `<button type="button" role="radio" aria-checked="${g === authGrade}" data-grade="${g}"><b>${l}</b><em>${g ? `K${cohortOf(g)}` : 'Chọn khoá'}</em></button>`).join('')}</div>
      ${authGrade === 0 ? `<label class="fl sel">${icon('calendar')}<select aria-label="Khoá">${Array.from({ length: 12 }, (_, i) => cohortOf(12) - 1 - i).map((k) => `<option>K${k} · tốt nghiệp ${k + COHORT_BASE}</option>`).join('')}</select><span>Khoá của bạn</span></label>` : ''}
      <p class="hint info">${icon('users')} Khối và khoá dùng để gợi ý lớp, bạn bè. Vào nhóm lớp cần mã mời hoặc được duyệt.</p>
      <label class="fl">${icon('lock')}<input id="pw" type="password" value="" placeholder=" " autocomplete="new-password"><span>Mật khẩu</span><button type="button" class="eye" data-eye aria-label="Hiện mật khẩu">${icon('eye')}</button></label>
      <div class="strength" data-s="0"><i></i><i></i><i></i><i></i><em>Ít nhất 8 ký tự, có số</em></div>
      <label class="cb terms"><input type="checkbox"><i>${icon('check')}</i>Tôi đồng ý với quy tắc cộng đồng LTT</label>
      <button class="btn wide big" data-submit>Tạo tài khoản</button>`}
    </section>
  </div>`,

  home: () => {
    const t = D.timetable.next;
    return shell('home', `
      <div class="stories" role="list">
        <button class="story add" data-toast="Mở máy ảnh tạo tin" role="listitem"><span class="ring">${av('me')}<i>${icon('plus')}</i></span><em>Tin của bạn</em></button>
        ${D.stories.slice(1).map((s) => `<button class="story ${s.seen ? 'seen' : ''}" data-toast="Tin của ${esc(s.label)}" role="listitem"><span class="ring">${av(s.user)}</span><em>${esc(s.label)}</em></button>`).join('')}
      </div>
      <button class="nextbar" data-go="tkb"><span class="nb-ring" style="--p:${(45 - t.inMin) / 45}"><b>${t.inMin}'</b></span><span><b>Tiết 4 · ${t.subject}</b><em>${t.room} · ${t.teacher}</em></span>${icon('next')}</button>
      <div class="ftabs" role="tablist" style="--at:${feedTab}">${['Dành cho bạn', 'Đang theo dõi', 'Confession', 'Tin trường'].map((x, i) => `<button role="tab" data-ftab="${i}" aria-selected="${i === feedTab}">${x}</button>`).join('')}<i></i></div>
      ${feedTab === 2 ? `<button class="cfs-prompt" data-create="cfs" style="--hf:'Patrick Hand'"><span class="tape"></span><span class="hand">Có điều gì muốn nói mà chưa dám?</span>${icon('pen')}</button>` : ''}
      <div class="feed">${feedList()}</div>`);
  },

  explore: () => shell('explore', `
    <label class="search">${icon('search')}<input placeholder="Tìm bài, bạn bè, quán, thầy cô…" aria-label="Tìm kiếm"><kbd>/</kbd></label>
    <div class="recent"><span class="muted sm">Gần đây</span><button class="chip" data-go="food">${icon('food')} Bản đồ ăn vặt</button><button class="chip" data-go="tkb">${icon('calendar')} TKB 11A3</button><button class="chip" data-go="teachers">${icon('teacher')} Thầy Tuấn</button></div>
    ${group('Học tập', 'book', [
      ['tkb', 'calendar', 'Thời khoá biểu', 'Tiết 4 · Hoá · còn 20 phút', 'sky'],
      ['teachers', 'teacher', 'Đánh giá thầy cô', '58 thầy cô · 1.240 đánh giá', 'lilac'],
      ['', 'clock', 'Lịch thi', 'HK1 từ 16/12', 'lemon', 'Lịch thi HK1: 16/12 – 22/12'],
      ['', 'file', 'Tài liệu & đề cương', '312 tệp do bạn bè chia sẻ', 'mint', 'Thư viện tài liệu'],
    ])}
    ${group('Ăn uống & quanh trường', 'map', [
      ['food', 'food', 'Bản đồ ăn vặt', '12 quán đang mở', 'peach'],
      ['', 'pin', 'Gửi xe & lối đi', 'Bãi xe dãy C còn chỗ', 'sky', 'Bãi xe dãy C còn 40 chỗ'],
    ])}
    ${group('Cộng đồng', 'users', [
      ['', 'users', 'Nhóm & CLB', '24 nhóm đang hoạt động', 'mint', 'Nhóm & CLB'],
      ['', 'calendar', 'Sự kiện', 'Hội trại 26/3 đang mở đăng ký', 'lemon', 'Sự kiện sắp tới'],
      ['leaderboard', 'fire', 'Bảng xếp hạng', 'Bài hot, lớp sôi nổi, trang được thích', 'peach'],
      ['leaderboard', 'medal', 'Thành tựu', 'Bạn có 4/24 thành tựu', 'sky'],
    ])}
    <section class="xgroup special">
      <h2>${icon('sparkle')} Góc đặc biệt <em>mỗi góc một giao diện riêng</em></h2>
      <div class="sp-grid">
        <button class="sp-card moments" data-go="moments"><span class="spc-ic">${icon('camera')}</span><b>Khoảnh khắc</b><em>Ảnh nhanh cho bạn thân, tự xoá sau 24 giờ. Chuỗi ngày và nhiệm vụ.</em><span class="flame">${icon('fire')} ${D.me.streak} ngày</span></button>
        <button class="sp-card radio" data-go="radio"><span class="spc-ic">${icon('radio')}</span><b>LTT Radio</b><em>Mỗi Chủ nhật 20:00. Gửi lời nhắn kèm bài hát muốn nghe.</em><span class="live">CN · 20:00</span></button>
        <button class="sp-card guestbook" data-go="guestbook"><span class="spc-ic">${icon('book')}</span><b>Lưu bút</b><em>Viết cho bạn, gửi ngay hoặc để dành tới cuối khoá.</em><span class="seal-sm">14 trang</span></button>
      </div>
    </section>
    <section class="xgroup"><h2>${icon('fire')} Xu hướng</h2><div class="tags">${D.trending.map((h) => `<button class="chip" data-toast="${h}">${h}</button>`).join('')}</div></section>
  `),

  tkb: () => {
    const t = D.timetable;
    const nowP = 4;
    return shell('tkb', `
      <section class="now-card">
        <div><p class="k">${icon('clock')} Tiết tiếp theo · 09:40</p><h2>${t.next.subject}</h2><p>${t.next.room}</p><p class="muted">${t.next.teacher}</p>
          <div class="nc-act"><button class="chip" data-toast="Đã bật nhắc trước 5 phút">${icon('bell')} Nhắc tôi</button><button class="chip" data-go="teachers">${icon('star')} Đánh giá cô</button></div></div>
        <div class="count" style="--p:${(45 - t.next.inMin) / 45}"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="p" cx="60" cy="60" r="52"/></svg><b>${t.next.inMin}<small>phút</small></b></div>
      </section>
      <div class="days" role="tablist">${D.days.map((d) => `<button role="tab" data-day="${d}" aria-selected="${d === tkbDay}">${d}${d === t.today ? '<i></i>' : ''}</button>`).join('')}</div>
      <ol class="periods">${t.periods.map((p) => {
        const sub = p[tkbDay];
        const state = tkbDay === t.today ? (p.p < nowP - 1 ? 'done' : p.p === nowP - 1 ? 'now' : p.p === nowP ? 'next' : '') : '';
        return `<li class="pd ${state} ${sub ? '' : 'empty'}"><span class="pt"><b>Tiết ${p.p}</b><em>${p.at}</em></span><span class="pdot"></span><div class="pc"><b>${sub || 'Nghỉ'}</b>${sub ? `<em>${state === 'now' ? 'Đang học · ' : state === 'next' ? 'Tiếp theo · ' : ''}P.${300 + p.p}</em>` : ''}</div></li>`;
      }).join('')}</ol>
      <details class="week"><summary>${icon('grid')} Xem cả tuần</summary>
        <div class="wk"><table><thead><tr><th></th>${D.days.map((d) => `<th class="${d === t.today ? 'tod' : ''}">${d}</th>`).join('')}</tr></thead><tbody>${t.periods.map((p) => `<tr><th>${p.p}</th>${D.days.map((d) => `<td class="${d === t.today ? 'tod' : ''}">${p[d] || ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      </details>`, { title: 'Thời khoá biểu', back: 'explore', crumb: 'Khám phá · Học tập', actions: `<button class="chip sm" data-toast="Đổi lớp">11A3 ${icon('next')}</button>` });
  },

  teachers: () => shell('teachers', `
    <label class="search">${icon('search')}<input placeholder="Tìm thầy cô hoặc môn" aria-label="Tìm thầy cô"></label>
    <div class="chips">${['Tất cả', 'Toán', 'Lý', 'Hoá', 'Văn', 'Anh', 'Sinh'].map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
    <article class="t-hero">
      <div class="th-top"><span class="t-av">LT</span><div><h2>${D.teachers[0].name}</h2><p class="muted">${D.teachers[0].subject} · dạy khối 11, 12</p></div></div>
      <div class="th-score"><b>${D.teachers[0].rating}</b><div>${stars(D.teachers[0].rating)}<em>${D.teachers[0].reviews} đánh giá ẩn danh</em></div></div>
      <div class="bars">${[[5, 78], [4, 16], [3, 4], [2, 1], [1, 1]].map(([s, v]) => `<div class="bar"><span>${s}</span><i style="--v:${v}%"></i><em>${v}%</em></div>`).join('')}</div>
      <div class="tags">${D.teachers[0].tags.map((x) => `<span class="tag">${x}</span>`).join('')}</div>
      <blockquote class="hand">“${D.teachers[0].quote}”</blockquote>
      <button class="btn wide" data-toggle="open" data-target="#rate">${icon('star')} Viết đánh giá</button>
    </article>
    <ul class="t-list">${D.teachers.slice(1).map((t) => `<li><span class="t-av">${t.name.split(' ').slice(-2).map((w) => w[0]).join('')}</span><div><b>${t.name}</b><em>${t.subject} · ${t.reviews} đánh giá</em><div class="tags">${t.tags.map((x) => `<span class="tag sm">${x}</span>`).join('')}</div></div><span class="score">${icon('star')}${t.rating}</span></li>`).join('')}</ul>
    <div class="sheet-wrap" id="rate"><div class="scrim" data-toggle="open" data-target="#rate"></div><section class="sheet" role="dialog" aria-label="Viết đánh giá">
      <span class="grab"></span><h3>Đánh giá ${D.teachers[0].name}</h3><p class="muted sm">${icon('mask')} Đánh giá luôn ẩn danh và qua kiểm duyệt trước khi hiện.</p>
      <div class="pick-stars" role="radiogroup" aria-label="Số sao">${[1, 2, 3, 4, 5].map((s) => `<button role="radio" data-star="${s}" aria-label="${s} sao" class="${s <= 4 ? 'on' : ''}">${icon('star')}</button>`).join('')}</div>
      <div class="chips wrap">${['Dễ hiểu', 'Nhiều thí nghiệm', 'Chấm công bằng', 'Vui tính', 'Bài tập nhiều', 'Giảng nhanh'].map((x, i) => `<button class="chip ${i < 2 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
      <textarea placeholder="Điều bạn thích hoặc mong thầy cô thay đổi (không bắt buộc)"></textarea>
      <button class="btn wide" data-toggle="open" data-target="#rate" data-toast="Đã gửi đánh giá · chờ duyệt">Gửi đánh giá</button>
    </section></div>`, { title: 'Đánh giá thầy cô', back: 'explore', crumb: 'Khám phá · Học tập' }),

  food: () => {
    const kinds = ['Tất cả', 'Đang mở', 'Ăn sáng', 'Ăn trưa', 'Ăn vặt', 'Đồ uống'];
    const list = D.food.map((f, i) => ({ ...f, i })).filter((f) => foodFilter === 'Tất cả' || (foodFilter === 'Đang mở' ? f.open : f.kind === foodFilter));
    return shell('food', `
      <div class="food">
        <div class="map" role="img" aria-label="Bản đồ quanh trường">
          <svg class="streets" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 48 H100 M46 0 V100 M0 82 C30 78 60 90 100 76 M78 0 C74 30 82 60 76 100" />
            <path class="small" d="M0 20 H46 M46 66 H100 M18 48 V100 M62 0 V48" />
          </svg>
          <div class="school"><span>${icon('book')}</span>THPT Lý Tự Trọng</div>
          <span class="me-dot" style="left:44%;top:52%"></span>
          ${D.food.map((f, i) => `<button class="pin ${f.open ? '' : 'closed'} ${i === foodActive ? 'on' : ''} ${list.some((x) => x.i === i) ? '' : 'hide'}" style="left:${f.x}%;top:${f.y}%" data-food="${i}" aria-label="${esc(f.name)}"><span>${icon('food')}</span><em>${f.rating}</em></button>`).join('')}
          <div class="map-ctl"><button class="iconbtn" aria-label="Vị trí của tôi" data-toast="Vị trí chỉ dùng trên máy bạn, không lưu lại">${icon('pin')}</button></div>
        </div>
        <div class="f-panel">
          <div class="chips">${kinds.map((k) => `<button class="chip ${k === foodFilter ? 'on' : ''}" data-ffilter="${k}">${k}</button>`).join('')}</div>
          <ul class="f-list">${list.map((f) => `<li class="fcard ${f.i === foodActive ? 'on' : ''}" data-food="${f.i}" tabindex="0">
            <span class="f-thumb" style="--h:${[28, 95, 12, 330, 200][f.i]}">${icon('food')}</span>
            <div><b>${esc(f.name)}</b><em>${f.kind} · ${f.price} · ${f.dist}</em><div class="tags">${f.tags.map((t) => `<span class="tag sm">${t}</span>`).join('')}</div></div>
            <div class="f-r"><span class="score">${icon('star')}${f.rating}</span><em class="${f.open ? 'op' : 'cl'}">${f.open ? 'Đang mở' : 'Đã đóng'}</em><button class="mini" data-toast="Mở chỉ đường">${icon('arrow')}</button></div>
          </li>`).join('') || '<li class="muted">Không có quán phù hợp.</li>'}</ul>
        </div>
      </div>`, { title: 'Bản đồ ăn vặt', back: 'explore', crumb: 'Khám phá · Ăn uống', rail: false, wide: true, actions: `<button class="chip sm" data-toast="Đã mở form thêm quán">${icon('plus')} Thêm quán</button>` });
  },

  // Lưu bút: của tôi (nhận, gửi) và viết cho một người. Gửi ngay hoặc để tới cuối khoá. Chia sẻ lên tin, bài viết.
  guestbook: () => {
    const list = gbTab === 0 ? X.gbIn : X.gbOut;
    const entry = (g, i) => {
      const who = gbTab === 0 ? g.from : g.to;
      const locked = gbTab === 0 && g.when === 'end';
      const name = g.anon ? 'Một người bạn giấu tên' : esc(D.user(who).name);
      return `<article class="gbe ${locked ? 'locked' : ''}" style="--note:var(--n-${NOTE_ORDER[i % 5]});--r:${i % 2 ? .6 : -.5}deg">
        <header>${g.anon ? `<span class="av anon">${icon('mask')}</span>` : av(who)}<span class="who"><b>${gbTab === 0 ? '' : 'Gửi '}${name}</b><em>${g.date} · ${g.when === 'end' ? 'Mở vào cuối khoá 31/05/2027' : 'Gửi ngay'}${g.seen ? ' · đã xem' : ''}</em></span>${locked ? '' : `<button class="iconbtn sm" data-toggle="open" data-target="#share" aria-label="Chia sẻ">${icon('share')}</button>`}</header>
        ${locked ? `<div class="gb-lock">${icon('lock')}<b>Đang niêm phong</b><em>Còn 176 ngày. Bạn sẽ được báo khi mở được.</em></div>` : `<p class="hand">${esc(g.text)}</p>${g.sticker ? `<span class="stk mini" style="--note:var(--n-peach)"><span class="hand">${g.sticker}</span></span>` : ''}`}
        ${gbTab === 0 && !locked ? `<footer><button class="chip sm" data-go="gbwrite">${icon('reply')} Viết lại cho ${esc(D.user(who).name)}</button></footer>` : ''}
      </article>`;
    };
    return shell('guestbook', `
      <section class="gb-top">
        <div class="gb-h"><h2>Lưu bút</h2><p class="muted sm">Viết cho bạn bè, gửi ngay hoặc để dành tới cuối khoá.</p></div>
        <button class="btn" data-go="gbwrite">${icon('pen')} Viết lưu bút</button>
      </section>
      <div class="gb-stats">${[['14', 'Đã nhận'], ['9', 'Đã gửi'], ['6', 'Chờ cuối khoá']].map(([v, l]) => `<span><b>${v}</b><em>${l}</em></span>`).join('')}</div>
      <div class="ftabs" role="tablist">${['Đã nhận', 'Đã gửi'].map((x, k) => `<button role="tab" data-gbtab="${k}" aria-selected="${k === gbTab}">${x}</button>`).join('')}</div>
      <div class="gb-list">${list.map(entry).join('')}</div>
      <section class="gb-link"><span>${icon('book')}</span><div><b>Sổ lưu bút của bạn</b><em>lttcfs.xyz/@${D.me.handle}/guestbook · bạn bè mở link là viết được</em></div><button class="btn sm ghost" data-toggle="open" data-target="#share">${icon('share')} Chia sẻ</button></section>`,
    { title: 'Lưu bút', back: 'explore', crumb: 'Khám phá', rail: false, sheets: shareSheet('lưu bút') });
  },

  gbwrite: () => shell('gbwrite', `
    <section class="gw">
      <p class="lbl">Gửi cho</p>
      <label class="search sm">${icon('search')}<input placeholder="Tìm bạn theo tên hoặc @tên" aria-label="Tìm người nhận"></label>
      <div class="gw-to"><span class="to-chip on">${av('u2', 'xs')} Ngọc Anh <em>12A1</em></span>${['u6', 'u1', 'u8'].map((u) => `<button class="to-chip" data-toast="Chọn ${esc(D.user(u).name)}">${av(u, 'xs')} ${esc(D.user(u).name)}</button>`).join('')}</div>
      <article class="note-edit gw-note" style="--note:var(--n-lemon);--hf:${HAND}"><span class="tape"></span><p class="ne-k hand">Gửi Ngọc Anh,</p><textarea class="hand" aria-label="Nội dung lưu bút">Nhớ hồi lớp 10 tụi mình bị phạt trực nhật cả tuần vì nói chuyện trong giờ Sử…</textarea></article>
      ${tools('gb')}
      <p class="lbl">Khi nào Ngọc Anh đọc được?</p>
      <div class="when">${[['now', 'send', 'Gửi ngay', 'Ngọc Anh đọc được ngay bây giờ'], ['end', 'hourglass', 'Cuối khoá', 'Niêm phong tới 31/05/2027, ngày cả khoá cùng mở']].map(([k, ic, t, d]) => `<button role="radio" aria-checked="${k === gbWhen}" data-when="${k}"><span>${icon(ic)}</span><b>${t}</b><em>${d}</em></button>`).join('')}</div>
      <div class="opts"><label class="row-sw"><span>${icon('mask')} Giấu tên ${gbWhen === 'end' ? 'tới khi mở' : ''}</span><span class="sw"><input type="checkbox"><i></i></span></label>
        <label class="row-sw"><span>${icon('share')} Cho Ngọc Anh chia sẻ trang này</span><span class="sw"><input type="checkbox" checked><i></i></span></label></div>
      <button class="btn wide big" data-pending="${gbWhen === 'end' ? 'Đang niêm phong…' : 'Đang gửi…'}" data-done="Đã gửi" data-go="guestbook" data-toast="${gbWhen === 'end' ? 'Đã niêm phong · mở vào 31/05/2027' : 'Đã gửi cho Ngọc Anh'}">${gbWhen === 'end' ? `${icon('lock')} Niêm phong và gửi` : `${icon('send')} Gửi ngay`}</button>
    </section>`, { title: 'Viết lưu bút', back: 'guestbook', crumb: 'Lưu bút', rail: false }),

  // LTT Radio: một số mỗi Chủ nhật 20:00. Gửi lời nhắn kèm bài hát; ban biên tập (AI hỗ trợ) soạn kịch bản, giọng đọc, phát nhạc.
  radio: () => {
    const r = X.radio;
    return shell('radio', `
      <div class="rd">
        <section class="onair-card">
          <div class="oa-top"><span class="live">SỐ ${r.episode}</span><span>${icon('calendar')} ${r.next}</span></div>
          <p class="oa-freq"><b>LTT Radio</b> phát mỗi Chủ nhật lúc 20:00</p>
          <div class="countdown">${r.left.map((v, i2) => `<span><b>${String(v).padStart(2, '0')}</b><em>${['ngày', 'giờ', 'phút'][i2]}</em></span>`).join('')}</div>
          <p class="oa-dj">${icon('chat')} ${r.inbox} lời nhắn · ${icon('music')} ${r.songs} bài hát đã gửi cho số này</p>
          <div class="oa-ctl"><button class="neon-btn" data-toast="Sẽ nhắc bạn lúc 19:55 Chủ nhật">${icon('bell')} Nhắc tôi</button><button class="iconbtn" data-toggle="open" data-target="#share" aria-label="Chia sẻ">${icon('share')}</button></div>
        </section>
        <section class="rd-send">
          <h3>Gửi lời nhắn cho số ${r.episode}</h3>
          <textarea placeholder="Điều bạn muốn nói trên sóng…" aria-label="Lời nhắn">Gửi cả lớp 11A3: thi xong HK1 mình đi ăn chè nha.</textarea>
          <label class="fl solo">${icon('at')}<input placeholder=" " value="@11a3"><span>Gửi tặng (không bắt buộc)</span></label>
          <p class="lbl">Bài hát muốn phát</p>
          ${track(r.track, 'neon')}
          <button class="chip" data-toggle="open" data-target="#music">${icon('search')} Đổi bài trên Spotify</button>
          <div class="rd-row"><label class="sw"><input type="checkbox" checked><i></i>Đọc ẩn danh</label><button class="neon-btn" data-pending="Đang gửi…" data-done="Đã gửi" data-toast="Đã gửi · hạn chót ${r.deadline}">${icon('send')} Gửi</button></div>
          <p class="rd-note">${icon('sparkle')} Hạn gửi ${r.deadline}. Cuối tuần ban biên tập chọn lời nhắn, AI soạn kịch bản và giọng đọc, người duyệt lại trước khi phát.</p>
        </section>
        <section class="rd-queue"><h3>Lời nhắn của bạn</h3>${r.mine.map((m) => `<div class="rd-mine"><p>${esc(m.text)}</p><em>${icon('music')} ${esc(m.song)}</em><span class="st ${m.status === 'Đã phát' ? 'done' : ''}">${m.status} · ${m.at}</span></div>`).join('')}</section>
        <section class="rd-queue"><h3>Nghe lại</h3><div class="eps">${r.past.map((e) => `<button class="ep" style="--h:${e.hue}" data-toast="Phát lại số ${e.no}"><span class="ep-c">${icon('play')}</span><b>Số ${e.no}</b><em>${e.date} · ${e.mins} phút · ${e.msgs} lời nhắn</em></button>`).join('')}</div></section>
      </div>`, { title: 'LTT Radio', back: 'explore', crumb: 'Khám phá', skin: 'neon', rail: false, sheets: shareSheet('số radio') });
  },
  // Bảng xếp hạng độ hot và thành tựu (từ sự kiện, hoạt động).
  leaderboard: () => {
    const cats = ['Bài hot', 'Confession hot', 'Trang được thích', 'Lớp sôi nổi'];
    const rows = [
      [['p', 'u6', 'Tập văn nghệ xong mệt xỉu mà vui…', '2,4k điểm', 'up'], ['p', 'u4', 'Lịch thi học kỳ I đã có…', '2,1k điểm', 'up'], ['p', 'u7', 'Đêm nhạc 20/11: setlist…', '1,8k điểm', 'down'], ['p', 'u5', 'Thứ Hai kiểm tra Lý 15 phút', '1,2k điểm', 'up'], ['p', 'u2', 'Hoàng hôn dãy C', '980 điểm', 'same']],
      [['c', 1286, 'Gửi bạn nam áo khoác xám…', '3,1k điểm', 'up'], ['c', 1284, 'Mình là đứa hay ngồi một mình…', '2,2k điểm', 'up'], ['c', 1279, 'Cảm ơn cô chủ nhiệm…', '1,5k điểm', 'down'], ['c', 1281, 'Có ai nhặt được bình nước…', '900 điểm', 'same'], ['c', 1277, 'Thi HK1 xong đi đâu?', '850 điểm', 'up']],
      [['u', 'u2', 'Ngọc Anh · 12A1', '1.204 lượt thích', 'up'], ['u', 'u6', 'Bảo Ngọc · 11A3', '986 lượt thích', 'up'], ['u', 'u1', 'Minh Khang · 12A1', '870 lượt thích', 'down'], ['u', 'u8', 'Thảo Vy · 10A1', '640 lượt thích', 'up'], ['u', 'u5', 'Gia Huy · 11A5', '512 lượt thích', 'same']],
      [['g', '11A3', 'Lớp 11A3', '8,2k điểm', 'up'], ['g', '12A1', 'Lớp 12A1', '7,9k điểm', 'down'], ['g', '10A2', 'Lớp 10A2', '6,1k điểm', 'up'], ['g', '11A5', 'Lớp 11A5', '5,4k điểm', 'same'], ['g', '10A1', 'Lớp 10A1', '4,9k điểm', 'up']],
    ][lbCat];
    const who = ([k, id]) => k === 'c' ? `<span class="av anon">${icon('pen')}</span>` : k === 'g' ? `<span class="av grp" style="--h:${id.length * 40}">${id}</span>` : av(id);
    const title = ([k, id, t]) => k === 'c' ? `Confession #${id}` : k === 'u' || k === 'g' ? t : esc(D.user(id).name);
    const sub = ([k, , t]) => k === 'p' || k === 'c' ? esc(t) : k === 'u' ? 'được thích trang' : 'tổng điểm hoạt động của lớp';
    return shell('leaderboard', `
      <div class="seg2 lb-tab" role="tablist"><button role="tab" data-lbtab="0" aria-selected="${lbTab === 0}">${icon('fire')} Bảng xếp hạng</button><button role="tab" data-lbtab="1" aria-selected="${lbTab === 1}">${icon('medal')} Thành tựu</button><i></i></div>
      ${lbTab === 0 ? `
      <div class="chips">${['Tuần này', 'Tháng này', 'Năm học'].map((x, k) => `<button class="chip ${k === lbRange ? 'on' : ''}" data-lbrange="${k}">${x}</button>`).join('')}</div>
      <div class="ftabs" role="tablist">${cats.map((x, k) => `<button role="tab" data-lbcat="${k}" aria-selected="${k === lbCat}">${x}</button>`).join('')}</div>
      <div class="podium">${[1, 0, 2].map((k) => `<div class="pdm p${k + 1}">${who(rows[k])}<b>${title(rows[k])}</b><em>${rows[k][3]}</em><span>${k + 1}</span></div>`).join('')}</div>
      <ol class="lb-list">${rows.slice(3).map((r2, k) => `<li><span class="rk">${k + 4}</span>${who(r2)}<span class="who"><b>${title(r2)}</b><em>${sub(r2)}</em></span><span class="lb-sc">${r2[3]}</span><i class="tr ${r2[4]}">${icon(r2[4] === 'down' ? 'arrow' : 'up')}</i></li>`).join('')}
        <li class="me-rk"><span class="rk">27</span>${av('me')}<span class="who"><b>Bạn</b><em>${lbCat === 2 ? '248 lượt thích trang' : 'cần thêm 140 điểm để vào top 20'}</em></span></li></ol>
      <p class="muted sm lb-note">${icon('help')} Độ hot tính từ cảm xúc, bình luận, chia sẻ và lượt xem, giảm dần theo thời gian. Confession xếp theo số, không lộ người viết. Bạn tắt được việc hiện mình trên bảng trong Quyền riêng tư.</p>`
      : `
      <section class="ev-open"><h3>Sự kiện đang mở</h3>${X.events.map((e) => `<div class="ev" style="--h:${e.hue}"><span class="ev-ic">${icon('calendar')}</span><span class="who"><b>${e.name}</b><em>${e.sub}</em></span><button class="btn sm" data-pending="Đang đăng ký…" data-done="Đã tham gia" data-toast="Đã đăng ký · nhận thành tựu khi tham gia">Tham gia</button></div>`).join('')}</section>
      <section class="ach"><h3>Thành tựu của bạn <em>4/24</em></h3><div class="ach-grid">${X.achievements.map((a) => `<div class="ac ${a.got ? 'got' : ''}" style="--h:${a.hue}"><span class="ac-ic">${icon(a.ic)}</span><b>${a.name}</b><em>${a.sub}</em>${a.got ? '' : `<i style="--v:${a.p}%"></i>`}</div>`).join('')}</div></section>
      <p class="muted sm lb-note">${icon('shield')} Thành tựu sự kiện do ban tổ chức trao sau khi điểm danh, không tự nhận được.</p>`}`,
    { title: lbTab === 0 ? 'Bảng xếp hạng' : 'Thành tựu', back: 'explore', crumb: 'Khám phá', rail: false });
  },

  moments: () => shell('moments', `
    <div class="mo">
      <section class="cam">
        <div class="viewfinder"><span class="vf-c tl"></span><span class="vf-c tr"></span><span class="vf-c bl"></span><span class="vf-c br"></span><p>Chụp gì đó cho bạn thân</p></div>
        <div class="cam-row"><button class="clay-sm" aria-label="Thư viện ảnh">${icon('image')}</button><button class="shutter" data-toast="Đã gửi tới 12 bạn thân · tự xoá sau 24 giờ" aria-label="Chụp"></button><button class="clay-sm" aria-label="Đổi camera">${icon('replay')}</button></div>
        <p class="mo-note">${icon('hourglass')} Chỉ bạn thân thấy · tự xoá sau 24 giờ</p>
      </section>
      <section class="streak"><div class="flame-big">${icon('fire')}</div><div><b>${D.me.streak} ngày liên tiếp</b><em>Chụp hoặc đăng gì đó trước 23:59 để giữ chuỗi</em></div>
        <div class="week7">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d, i) => `<span class="${i < 3 ? 'ok' : i === 3 ? 'today' : ''}">${d}</span>`).join('')}</div></section>
      <section class="quests"><h3>Nhiệm vụ hôm nay <em>+45 XP</em></h3>${X.quests.map(([q, a, b, xp]) => `<div class="q ${a >= b ? 'done' : ''}"><span class="qi">${icon(a >= b ? 'check' : 'bolt')}</span><div><b>${q}</b><i style="--v:${(a / b) * 100}%"></i></div><em>${a}/${b} · +${xp}</em></div>`).join('')}</section>
      <section class="mo-grid"><h3>Bạn thân vừa chụp</h3><div class="mg">${X.moments.map((m, i) => `<button class="mshot" style="--h:${m.tone};--i:${i}" data-toast="${esc(m.cap)}">${av(m.user, 'sm')}<span>${esc(m.cap)}</span><em>${m.t}</em></button>`).join('')}</div></section>
    </div>`, { title: 'Khoảnh khắc', back: 'explore', crumb: 'Khám phá · Góc đặc biệt', skin: 'clay', rail: false }),


  // Link công khai mở không cần đăng nhập (F11): xem trước, mời đăng ký sau.
  public: () => {
    const c = D.findPost(1286);
    const body = guestView === 'cfs' ? `
      ${card(c)}
      <h2 class="g-sec">Confession khác của LTT</h2>
      ${D.cfsOnly().filter((p) => p.id !== 1286).slice(0, 2).map((p, i) => card(p, i + 1)).join('')}
      <div class="g-more">${icon('lock')}<div><b>Còn 1.284 confession của trường</b><em>Đăng nhập để đọc tiếp, thả cảm xúc và bình luận.</em></div><button class="btn sm" data-go="auth">Vào LTT CFS</button></div>`
      : `<section class="g-prof">
        <div class="gp-top">${av('me', 'xl')}<div><h1>${esc(D.me.name)} <span class="lvl">Lv ${XP.level}</span></h1><p>@${D.me.handle} · K60 · THPT Lý Tự Trọng</p></div></div>
        <p class="bio">${esc(D.me.bio)}</p>
        ${socialRow(false)}
        <div class="pf-stats"><button data-guest="xem người theo dõi"><b>${D.me.followers}</b><em>Người theo dõi</em></button><button data-guest="xem ai đang được theo dõi"><b>${D.me.following}</b><em>Đang theo dõi</em></button><button data-guest="thích trang này"><b>248${icon('heart')}</b><em>Lượt thích trang</em></button></div>
        <div class="pf-btns"><button class="btn sm" data-guest="theo dõi ${esc(D.me.name)}">${icon('plus')} Theo dõi</button><button class="btn sm ghost" data-guest="nhắn tin cho ${esc(D.me.name)}">${icon('chat')} Nhắn tin</button><button class="btn sm ghost" data-guest="viết lưu bút cho ${esc(D.me.name)}">${icon('book')} Lưu bút</button></div>
      </section>
      <h2 class="g-sec">Bài công khai</h2>
      ${D.posts.filter((p) => !p.cfs).slice(0, 2).map((p) => card({ ...p, author: 'me' })).join('')}`;
    return `<div class="guest">
      <header class="g-head">${logo(true)}<div class="g-auth"><button class="btn sm ghost" data-go="auth">Đăng nhập</button><button class="btn sm" data-go="auth">Đăng ký</button></div></header>
      <main class="g-main">
        <div class="seg2 small g-tog" role="tablist" aria-label="Loại link"><button role="tab" data-gview="cfs" aria-selected="${guestView === 'cfs'}">Link confession</button><button role="tab" data-gview="profile" aria-selected="${guestView === 'profile'}">Link hồ sơ</button><i></i></div>
        <p class="g-crumb">${icon('eye')} Bạn đang xem link được chia sẻ, không cần đăng nhập</p>
        ${body}
      </main>
      <div class="g-toast" role="status"><span class="mark">LTT</span><p><b>Đây là LTT CFS</b><em>Confession, lưu bút, radio của Lý Tự Trọng. Vào xem thêm nhé!</em></p><button class="btn sm" data-go="auth">Đăng ký</button><button class="iconbtn sm" data-gtoast-x aria-label="Đóng">${icon('close')}</button></div>
      <div class="sheet-wrap" id="guest"><div class="scrim" data-toggle="open" data-target="#guest"></div><section class="sheet g-sheet" role="dialog" aria-label="Mời đăng nhập">
        <span class="grab"></span><h3>Đăng nhập để <span id="gwhy">thả cảm xúc cho confession này</span></h3>
        <p class="muted">Xong là quay lại đúng chỗ này, không mất gì đang xem.</p>
        <button class="btn ghost wide big google" data-go="auth">${gLogo()} Tiếp tục với Google</button>
        <button class="btn wide" data-go="auth">Đăng ký bằng email</button>
        <button class="txtbtn" data-toggle="open" data-target="#guest">Để sau</button>
      </section></div>
    </div>`;
  },

  compose: () => `<div class="compose" data-type="${composeType}">
    <header class="cp-head"><button class="txtbtn" data-go="home">Huỷ</button><div class="seg2 small type" role="tablist"><button role="tab" data-ctype="cfs" aria-selected="${composeType === 'cfs'}">Confession</button><button role="tab" data-ctype="post" aria-selected="${composeType === 'post'}">Bài viết</button><i></i></div><button class="btn sm" data-send>Đăng</button></header>
    <div class="cp-body">
      ${composeType === 'cfs' ? `
      <div class="paper-wrap"><article class="note-edit" style="--note:${MOODS[draftNote]};--hf:${HAND}"><span class="tape"></span><p class="ne-k hand">#CFS 1287 · <span id="topicLbl">Tâm sự</span></p><textarea class="hand" aria-label="Nội dung" maxlength="800">Gửi bạn hay ngồi bàn đầu dãy cửa sổ lớp 11A2: mình thích cách bạn cười mỗi khi thầy gọi lên bảng… #crush</textarea><p class="ne-c"><span id="cnt">103</span>/800</p></article>
        <div class="envelope" aria-hidden="true"><span class="flap"></span></div></div>
      ${tools('cfs')}
      <p class="muted sm note-mod">${icon('mask')} Mọi confession dùng chung một nét chữ, màu giấy được chọn ngẫu nhiên khi đăng. Không ai đoán được bạn qua kiểu chữ hay màu quen tay.</p>
      <p class="lbl">Chủ đề</p>
      <div class="chips wrap">${D.topics.map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-topic="${x}">${x}</button>`).join('')}</div>
      <div class="opts">
        <label class="row-sw"><span>${icon('mask')} Giấu tên khi đăng</span><span class="sw"><input type="checkbox" checked><i></i></span></label>
        <label class="row-sw"><span>${icon('hourglass')} Tự xoá sau 7 ngày</span><span class="sw"><input type="checkbox"><i></i></span></label>
        <label class="row-sw"><span>${icon('comment')} Cho phép bình luận</span><span class="sw"><input type="checkbox" checked><i></i></span></label>
      </div>
      <p class="muted sm note-mod">${icon('shield')} Confession được ban quản lý duyệt trước khi lên bảng tin, thường dưới 15 phút.</p>`
    : `
      <div class="pc-who">${acctAv(cur())}<div><b>${esc(cur().name)}</b><button class="chip sm" data-toast="Chọn người xem">${icon('users')} Toàn trường</button></div></div>
      <textarea class="pc-ta ${postBg ? 'styled' : ''}" style="${postBg ? '--pbg:var(--n-' + postBg + ')' : ''}" aria-label="Nội dung" placeholder="Bạn đang nghĩ gì?">Ai có lịch tập văn nghệ 20/11 không, cho mình xin với @baongoc #dem2011</textarea>
      <div class="tag-sug"><span class="muted sm">Gợi ý</span>${['u6', 'u2', 'u1'].map((u) => `<button class="chip sm" data-toast="Đã gắn thẻ ${esc(D.user(u).name)}">${av(u, 'xs')} ${esc(D.user(u).name)}</button>`).join('')}<button class="chip sm ht-c" data-toast="#dem2011">#dem2011 · 208 bài</button></div>
      <div class="pbg-row" role="radiogroup" aria-label="Nền bài chữ"><span class="muted sm">Nền</span>${POST_BGS.map(([k, l]) => '<button class="pbg ' + (k || 'none') + '" role="radio" aria-checked="' + (postBg === k) + '" data-pbg="' + k + '" aria-label="' + l + '" style="' + (k ? '--sw:var(--n-' + k + ')' : '') + '"></button>').join('')}<em class="muted sm">Chỉ bài ngắn, confession không đổi được</em></div>
      ${track(X.radio.track, 'in-post')}
      ${tools('post')}
      <div class="pc-tools">${[['poll', 'Bình chọn'], ['pin', 'Địa điểm'], ['calendar', 'Sự kiện']].map(([i, l]) => `<button class="chip" data-toast="${l}">${icon(i)} ${l}</button>`).join('')}</div>`}
    </div>
    ${pickerSheet()}${musicSheet()}
  </div>`,

  post: (ctx) => {
    const p = D.findPost(ctx.state.params.id ?? 1286);
    const c = D.comments[1286];
    return shell('post', `
      ${card({ ...p, comments: 47 })}
      <div class="cm-head"><b>Bình luận</b><button class="chip sm" data-toast="Sắp xếp">Hay nhất ${icon('filter')}</button></div>
      <ul class="cmts">
        ${cmt(c[0])}
        <li class="cm"><div class="cm-main">${anonAv(c[1])}<div class="cm-b"><p><b>${c[1].anon}</b> ${esc(c[1].text)}</p><span class="cm-meta">${c[1].time} · <button data-like class="lk">Thích <b>${c[1].likes}</b></button> · <button>Trả lời</button></span></div></div>
          <ul class="replies">${cmt(c[2])}${cmt(c[3])}</ul></li>
      </ul>
      <div class="cbox"><button class="anon-t" data-toggle="on" aria-label="Bình luận ẩn danh">${icon('mask')}</button><input placeholder="Viết bình luận…" aria-label="Bình luận"><button class="iconbtn" data-pick-open="gif" aria-label="GIF">${icon('gif')}</button><button class="iconbtn" data-pick-open="sticker" aria-label="Sticker">${icon('sticker')}</button><button class="iconbtn" data-toast="Đã gửi bình luận" aria-label="Gửi">${icon('send')}</button></div>`,
      { title: p.cfs ? `Confession #${p.id}` : 'Bài viết', back: 'home' });
  },

  chat: (ctx) => {
    if (ctx.state.params.id === 'noti') chatSeg = 'noti';
    return shell('chat', `
      <div class="chat-wrap">
        <section class="inbox">
          <div class="seg2 small" role="tablist"><button role="tab" data-seg="msg" aria-selected="${chatSeg === 'msg'}">Tin nhắn <span class="badge">3</span></button><button role="tab" data-seg="noti" aria-selected="${chatSeg === 'noti'}">Thông báo</button><i></i></div>
          ${chatSeg === 'msg' ? `
          <label class="search sm">${icon('search')}<input placeholder="Tìm cuộc trò chuyện" aria-label="Tìm"></label>
          <div class="online">${['u2', 'u1', 'u6', 'u5', 'u3'].map((u) => `<button>${av(u)}<i></i><em>${esc(D.user(u).name.split(' ').pop())}</em></button>`).join('')}</div>
          <ul class="threads">${D.chats.map((c, i) => `<li><button class="th ${i === 0 ? 'on' : ''}" data-go="dm">${c.user ? av(c.user) : `<span class="av grp" style="--h:${c.hue}">${c.initials}</span>`}<span class="th-m"><b>${esc(c.user ? D.user(c.user).name : c.group)}</b><em>${esc(c.last)}</em></span><span class="th-r"><em>${c.time}</em>${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</span></button></li>`).join('')}</ul>`
          : `<ul class="notis">${D.notifications.map((x) => `<li class="${x.unread ? 'unread' : ''}">${av(x.who)}<p><b>${esc(D.user(x.who).name)}</b> ${esc(x.text)}<em>${x.time}</em></p></li>`).join('')}</ul>`}
        </section>
        <section class="convo">${convo()}</section>
      </div>`, { rail: false, wide: true, title: 'Tin nhắn', actions: `<button class="iconbtn" aria-label="Tin nhắn mới" data-toast="Tin nhắn mới">${icon('pen')}</button>` });
  },

  dm: () => shell('dm', `<section class="convo solo">${convo()}</section>`, { rail: false, title: 'Ngọc Anh', back: 'chat', crumb: 'Đang hoạt động' }),


  // Tôi: xếp như menu của Facebook. Hồ sơ ở đầu, acc quản lý, lối tắt dạng lưới, các nhóm gập lại được.
  menu: () => {
    const shortcuts = [['moments', 'camera', 'Khoảnh khắc', 'lilac'], ['guestbook', 'book', 'Lưu bút', 'lemon'], ['tkb', 'calendar', 'Thời khoá biểu', 'sky'], ['', 'bookmark', 'Đã lưu', 'peach', 'Đã lưu'], ['', 'users', 'Nhóm & CLB', 'mint', 'Nhóm & CLB'], ['radio', 'radio', 'LTT Radio', 'lilac'], ['teachers', 'star', 'Đánh giá thầy cô', 'lemon'], ['food', 'food', 'Bản đồ ăn vặt', 'peach'], ['', 'clock', 'Kỷ niệm', 'sky', 'Ngày này năm trước'], ['leaderboard', 'trophy', 'Thành tựu', 'mint'], ['leaderboard', 'fire', 'Bảng xếp hạng', 'peach']];
    return shell('menu', `
      <section class="me-card">
        <button class="me-main" data-go="profile">${acctAv(cur(), 'lg')}<span><b>${esc(cur().name)}</b><em>${acct === 'me' ? 'Lv ' + XP.level + ' · ' + vn(XP.inLevel) + ' XP · Xem trang cá nhân' : esc(cur().sub)}</em></span></button>
        <button class="me-sw" data-toggle="open" data-target="#switch" aria-label="Chuyển acc">${icon('repost')}<span class="badge">6</span></button>
      </section>
      <section class="managed"><p class="sec-t">Acc bạn quản lý <button class="txtbtn" data-toggle="open" data-target="#switch">Xem tất cả</button></p>
        <div class="mg-row">${ACCTS.filter((a) => a.id !== acct).map((a) => `<button class="mg-acc" data-switch="${a.id}">${acctAv(a)}${a.badge ? `<span class="badge">${a.badge}</span>` : ''}<b>${esc(a.name.split(' · ')[0])}</b><em>${esc(a.role)}</em></button>`).join('')}</div></section>
      <button class="admin-card" data-go="mod"><span class="ad-ic">${icon('shield')}</span><span><b>Quản lý</b><em>23 bài chờ duyệt · 7 báo cáo · 3 không gian</em></span><span class="badge">30</span>${icon('next', 'chev')}</button>
      <p class="sec-t">Lối tắt</p>
      <div class="sc-grid">${shortcuts.map(([go, ic, l, tone, tst]) => `<button class="sc" ${go ? `data-go="${go}"` : `data-toast="${tst}"`} style="--note:var(--n-${tone})"><span class="sc-ic">${icon(ic)}</span><b>${l}</b></button>`).join('')}</div>
      <div class="menu-groups">
        <details class="mgp" open><summary>${icon('settings')}<b>Cài đặt và quyền riêng tư</b>${icon('next', 'chev')}</summary>
          <button class="mrow" data-go="settings">${icon('settings')}<span>Cài đặt</span></button>
          <button class="mrow" data-go="privacy">${icon('lock')}<span>Quyền riêng tư</span></button>
          <button class="mrow" data-go="customize">${icon('sparkle')}<span>Tuỳ biến trang cá nhân</span></button>
          <label class="mrow">${icon('moon')}<span>Chế độ tối</span><span class="sw"><input type="checkbox" data-darksw ${document.documentElement.classList.contains('dark') ? 'checked' : ''}><i></i></span></label>
          <button class="mrow" data-toast="Nhật ký hoạt động">${icon('clock')}<span>Hoạt động của bạn</span></button>
        </details>
        <details class="mgp"><summary>${icon('help')}<b>Trợ giúp và hỗ trợ</b>${icon('next', 'chev')}</summary>
          <button class="mrow" data-toast="Trung tâm trợ giúp">${icon('help')}<span>Trung tâm trợ giúp</span></button>
          <button class="mrow" data-toast="Báo lỗi">${icon('flag')}<span>Báo lỗi</span></button>
        </details>
        <details class="mgp"><summary>${icon('book')}<b>Cộng đồng LTT</b>${icon('next', 'chev')}</summary>
          <button class="mrow" data-toast="Quy tắc cộng đồng">${icon('shield')}<span>Quy tắc cộng đồng</span></button>
          <button class="mrow" data-toast="Góp ý cho ban quản lý">${icon('chat')}<span>Góp ý</span></button>
        </details>
      </div>
      <button class="logout" data-go="auth">${icon('logout')} Đăng xuất</button>`,
    { title: 'Tôi', actions: `<button class="iconbtn" data-go="settings" aria-label="Cài đặt">${icon('settings')}</button><button class="iconbtn" data-go="explore" aria-label="Tìm kiếm">${icon('search')}</button>` });
  },

  // Trang cá nhân: tuỳ biến cao như Discord (màu chủ đề, khung avatar, phông tên, trạng thái, bài hát, widget).
  profile: () => {
    const th = THEMES.find((t) => t[0] === pf.theme);
    return shell('profile', `
      <div class="seg2 small pv-tog" role="tablist" aria-label="Xem trang như"><button role="tab" data-pview="me" aria-selected="${profView === 'me'}">Bạn xem</button><button role="tab" data-pview="other" aria-selected="${profView === 'other'}">Người khác xem</button><i></i></div>
      <section class="pf ${pf.layout}" style="--p1:${th[1]};--p2:${th[2]};--nf:${NAMEFONTS.find((f) => f[0] === pf.font)[2]}">
        <div class="pf-banner"><span class="bn-n n1"></span><span class="bn-n n2"></span><button class="iconbtn" data-go="customize" aria-label="Đổi ảnh bìa">${icon('camera')}</button></div>
        <div class="pf-head">
          <span class="pf-av frame-${pf.frame}">${av('me', 'xl')}<i class="online"></i></span>
          <div class="pf-status"><span>${esc(pf.status)}</span></div>
        </div>
        <div class="pf-id"><h1>${esc(D.me.name)}</h1><p>@${D.me.handle} · Lớp ${D.me.cls} · Khoá 2024–2027</p>
          <div class="pf-badges">${X.badges.slice(0, 5).map(([ic, l]) => `<span title="${l}" aria-label="${l}">${icon(ic)}</span>`).join('')}<span class="lvl">Lv ${XP.level}</span></div>
          <p class="bio">${esc(D.me.bio)}</p>
          ${socialRow(profView === 'me')}
          ${profView === 'me'
    ? `<div class="pf-btns"><button class="btn sm" data-go="customize">${icon('sparkle')} Tuỳ biến</button><button class="btn sm ghost" data-toast="Sửa thông tin">${icon('pen')} Sửa hồ sơ</button><button class="iconbtn" data-toast="Đã sao chép link hồ sơ · ai có link đều xem được, không cần đăng nhập" aria-label="Sao chép link hồ sơ">${icon('share')}</button></div>
       ${xpBar()}`
    : `<div class="pf-btns"><button class="btn sm" data-pending="Đang theo dõi…" data-done="Đã theo dõi">${icon('plus')} Theo dõi</button><button class="btn sm ghost" data-go="dm">${icon('chat')} Nhắn tin</button><button class="pf-like ${profLiked ? 'on' : ''}" data-plike aria-pressed="${profLiked}" aria-label="Thích trang">${icon('heart')}<b>${248 + (profLiked ? 1 : 0)}</b></button></div>
       <button class="gb-cta" data-go="gbwrite">${icon('book')} Viết lưu bút cho ${esc(D.me.name)}</button>`}
        </div>
        <div class="pf-stats"><button><b>${D.me.followers}</b><em>Người theo dõi</em></button><button><b>${D.me.following}</b><em>Đang theo dõi</em></button><button data-go="leaderboard"><b>${248 + (profLiked ? 1 : 0)}${icon('heart')}</b><em>Lượt thích trang</em></button><button data-go="moments"><b>${D.me.streak}${icon('fire')}</b><em>Chuỗi ngày</em></button></div>
        ${pf.visitors !== 'off' && (profView === 'me' || pf.visitors === 'all') ? `<div class="visits"><div class="vs-l">${icon('eye')}<span><b>1.284 lượt ghé</b><em>23 hôm nay · ${pf.visitors === 'me' ? 'chỉ bạn thấy số này' : 'mọi người thấy số này'}</em></span></div><span class="faces">${X.visitors.map((u) => av(u, 'sm')).join('')}</span>${profView === 'me' ? '<button class="txtbtn" data-go="privacy">Cài đặt</button>' : ''}</div>` : ''}
        <div class="widgets">
          ${pf.widgets.music ? `<div class="wg music"><span class="disc"></span><div><em>Đang nghe</em><b>${esc(pf.song)}</b></div><span class="eq"><i></i><i></i><i></i><i></i></span></div>` : ''}
          ${pf.widgets.about ? `<div class="wg about"><h3>Giới thiệu</h3><ul><li>${icon('book')} Học lớp 11A3, THPT Lý Tự Trọng</li><li>${icon('gift')} Sinh nhật 14/03</li><li>${icon('pin')} Cần Thơ</li></ul><div class="tags">${['Code', 'Bóng rổ', 'Trà tắc', 'Lo-fi'].map((t) => `<span class="tag">${t}</span>`).join('')}</div></div>` : ''}
          ${pf.widgets.achievements ? `<div class="wg ach-w"><h3>Thành tựu <em>4/24</em></h3><ul>${X.achievements.filter((a) => a.got).slice(0, 3).map((a) => `<li style="--h:${a.hue}"><span class="ac-ic">${icon(a.ic)}</span><span><b>${a.name}</b><em>${a.sub}</em></span></li>`).join('')}</ul><button class="txtbtn" data-go="leaderboard">Xem tất cả</button></div>` : ''}
          ${pf.widgets.badges ? `<div class="wg"><h3>Huy hiệu <em>6/24</em></h3><div class="bd-row">${X.badges.map(([ic, l], i) => `<span class="bd" style="--i:${i}"><i>${icon(ic)}</i><em>${l}</em></span>`).join('')}</div></div>` : ''}
          ${pf.widgets.friends ? `<div class="wg"><h3>Bạn bè <em>312</em></h3><div class="fr-grid">${['u2', 'u1', 'u6', 'u5', 'u3', 'u8'].map((u) => `<button>${av(u)}<span>${esc(D.user(u).name)}</span></button>`).join('')}</div></div>` : ''}
        </div>
      </section>
      <div class="ptabs" role="tablist" style="--at:${profTab}">${['Bài viết', 'Ảnh', 'Confession', 'Lưu bút'].map((x, i) => `<button role="tab" data-ptab="${i}" aria-selected="${i === profTab}">${x}</button>`).join('')}<i></i></div>
      <div class="ptab-body">${profTab === 2 ? `<p class="private">${icon('lock')} Chỉ mình bạn thấy những confession này là của bạn.</p>${D.cfsOnly().slice(1, 3).map((p) => card(p)).join('')}`
        : profTab === 1 ? `<div class="ph-grid">${X.moments.map((m) => `<span class="mshot" style="--h:${m.tone}"><span>${esc(m.cap)}</span></span>`).join('')}</div>`
        : profTab === 3 ? `<p class="private">${icon('book')} 14 trang lưu bút · 6 thư đang niêm phong tới ngày bế giảng.</p><button class="btn ghost wide" data-go="guestbook">Mở sổ lưu bút</button>`
        : D.posts.filter((p) => !p.cfs).slice(0, 2).map((p) => card({ ...p, author: 'me' })).join('')}</div>`,
    { title: D.me.name, back: 'menu', crumb: 'Trang cá nhân' });
  },

  customize: () => {
    const th = THEMES.find((t) => t[0] === pf.theme);
    return shell('customize', `
      <div class="cz">
        <section class="cz-prev pf" style="--p1:${th[1]};--p2:${th[2]};--nf:${NAMEFONTS.find((f) => f[0] === pf.font)[2]}" aria-label="Xem trước">
          <div class="pf-banner sm"></div>
          <div class="pf-head"><span class="pf-av frame-${pf.frame}">${av('me', 'xl')}<i class="online"></i></span><div class="pf-status"><span>${esc(pf.status)}</span></div></div>
          <div class="pf-id"><h1>${esc(D.me.name)}</h1><p>@${D.me.handle}</p></div>
          ${pf.widgets.music ? `<div class="wg music sm"><span class="disc"></span><div><em>Đang nghe</em><b>${esc(pf.song)}</b></div></div>` : ''}
        </section>
        <section class="cz-ctl">
          <div class="cz-g"><p class="lbl">Màu chủ đề</p><div class="sw-row">${THEMES.map(([k, a, b]) => `<button class="th-sw ${k === pf.theme ? 'on' : ''}" data-pf="theme" data-v="${k}" style="--a:${a};--b:${b}" aria-label="Màu ${k}"></button>`).join('')}<button class="th-sw custom" data-toast="Chọn màu bất kỳ" aria-label="Tự chọn màu">${icon('plus')}</button></div></div>
          <div class="cz-g"><p class="lbl">Khung ảnh đại diện</p><div class="chips wrap">${FRAMES.map(([k, l]) => `<button class="chip ${k === pf.frame ? 'on' : ''}" data-pf="frame" data-v="${k}">${l}</button>`).join('')}</div></div>
          <div class="cz-g"><p class="lbl">Phông chữ tên</p><div class="chips wrap">${NAMEFONTS.map(([k, l, f]) => `<button class="chip ${k === pf.font ? 'on' : ''}" data-pf="font" data-v="${k}" style="font-family:${f}">${l}</button>`).join('')}</div></div>
          <div class="cz-g"><p class="lbl">Trạng thái</p><label class="fl solo">${icon('chat')}<input data-pfin="status" value="${esc(pf.status)}" placeholder=" " maxlength="60"><span>Hiện cạnh ảnh đại diện</span></label></div>
          <div class="cz-g"><p class="lbl">Bài hát đang nghe</p><label class="fl solo">${icon('music')}<input data-pfin="song" value="${esc(pf.song)}" placeholder=" "><span>Tên bài · ca sĩ</span></label></div>
          <div class="cz-g"><p class="lbl">Bố cục</p><div class="seg3">${[['cards', 'Thẻ'], ['minimal', 'Tối giản'], ['note', 'Giấy note']].map(([k, l]) => `<button class="${k === pf.layout ? 'on' : ''}" data-pf="layout" data-v="${k}">${l}</button>`).join('')}</div></div>
          <div class="cz-g"><p class="lbl">Khối hiển thị trên trang <em>kéo để đổi thứ tự</em></p>
            ${[['music', 'Đang nghe'], ['about', 'Giới thiệu'], ['achievements', 'Thành tựu'], ['badges', 'Huy hiệu'], ['friends', 'Bạn bè'], ['tkb', 'Thời khoá biểu chung']].map(([k, l]) => `<label class="row-sw drag"><span><i class="grip" aria-hidden="true">⋮⋮</i>${l}</span><span class="sw"><input type="checkbox" data-wg="${k}" ${pf.widgets[k] ? 'checked' : ''}><i></i></span></label>`).join('')}</div>
          <div class="cz-g"><p class="lbl">Lượt khách ghé</p><div class="seg3">${[['all', 'Mọi người thấy'], ['me', 'Chỉ mình tôi'], ['off', 'Tắt']].map(([k, l]) => `<button class="${k === pf.visitors ? 'on' : ''}" data-pf="visitors" data-v="${k}">${l}</button>`).join('')}</div></div>
          <button class="btn wide big" data-pending="Đang lưu…" data-done="Đã lưu" data-go="profile" data-toast="Đã lưu trang cá nhân">Lưu thay đổi</button>
        </section>
      </div>`, { title: 'Tuỳ biến trang cá nhân', back: 'profile', crumb: 'Trang cá nhân', rail: false, wide: true });
  },

  // Cài đặt: chia nhóm như Facebook. Máy tính hiện hai cột (danh mục và chi tiết).
  settings: () => shell('settings', `
    <div class="st-wrap">
      <section class="st-nav">
        <label class="search sm">${icon('search')}<input placeholder="Tìm cài đặt" aria-label="Tìm cài đặt"></label>
        <button class="acc-center" data-toast="Trung tâm tài khoản"><span class="ac-ic">${icon('user')}</span><span><b>Trung tâm tài khoản</b><em>Mật khẩu, bảo mật, thông tin cá nhân, liên kết Google, acc quản lý</em></span>${icon('next', 'chev')}</button>
        ${setGroup('Tuỳ chọn', [['bell', 'Thông báo', ''], ['sparkle', 'Giao diện và cá nhân hoá', ''], ['layers', 'Ngôn ngữ và cỡ chữ', 'Tiếng Việt'], ['eye', 'Trợ năng', '']])}
        ${setGroup('Đối tượng và chế độ hiển thị', [['user', 'Trang cá nhân', 'Bạn bè', 'privacy'], ['eye', 'Lượt khách ghé', 'Chỉ mình tôi', 'privacy'], ['image', 'Bài viết và tin', 'Toàn trường', 'privacy'], ['users', 'Người theo dõi', '', 'privacy'], ['shield', 'Chặn', '2 người', 'privacy']])}
        ${setGroup('Quyền và hoạt động', [['clock', 'Nhật ký hoạt động', ''], ['device', 'Thiết bị đăng nhập', '3 thiết bị'], ['file', 'Tải thông tin của bạn', '']])}
        ${setGroup('Hỗ trợ', [['help', 'Trợ giúp', ''], ['flag', 'Báo lỗi', ''], ['book', 'Điều khoản và chính sách', '']])}
      </section>
      <section class="st-detail">${privacyBody()}</section>
    </div>`, { title: 'Cài đặt', back: 'menu', crumb: 'Tôi', rail: false, wide: true }),

  privacy: () => shell('privacy', `<div class="pv-solo">${privacyBody()}</div>`, { title: 'Quyền riêng tư', back: 'settings', crumb: 'Cài đặt · Đối tượng và chế độ hiển thị', rail: false }),

  // Quản lý: một chỗ cho mọi vai (admin trang trường, mod khối, quản trị acc lớp).
  mod: () => {
    const spaces = [['Mod khối 11', 'shield', '23 chờ duyệt'], ['Acc 11A3', 'users', '4 thành viên quản trị'], ['Đoàn trường', 'flag', 'Cộng tác viên']];
    return shell('mod', `
      <div class="spaces" role="tablist">${spaces.map(([l, ic, s], i) => `<button role="tab" aria-selected="${i === modSpace}" data-space="${i}">${icon(ic)}<span><b>${l}</b><em>${s}</em></span></button>`).join('')}</div>
      ${modSpace === 1 ? `
        <section class="roles"><h3>Người quản trị acc 11A3</h3>${[['me', 'Quản trị viên'], ['u6', 'Quản trị viên'], ['u1', 'Biên tập viên'], ['u3', 'Kiểm duyệt bình luận']].map(([u, r]) => `<div class="role">${av(u)}<span><b>${esc(D.user(u).name)}</b><em>${r}</em></span><button class="chip sm" data-toast="Đổi vai">Đổi vai</button></div>`).join('')}<button class="btn ghost wide" data-toast="Mời bằng tên đăng nhập">${icon('plus')} Thêm người quản trị</button></section>
        <p class="mod-note">${icon('repost')} Mọi người có vai đều chuyển sang acc lớp bằng nút chuyển acc ở mục Tôi, không dùng chung mật khẩu.</p>`
      : `
        <p class="mod-note">${icon('shield')} Người kiểm duyệt không thấy tên người đăng confession giấu tên. Mọi thao tác được ghi nhật ký.</p>
        <div class="kpis">${D.admin.kpis.map((k) => `<div class="kpi ${k.warn ? 'warn' : ''}"><em>${k.label}</em><b>${k.value}</b><span>${k.delta}</span></div>`).join('')}</div>
        <div class="chips">${['Chờ duyệt 23', 'Bị báo cáo 7', 'Đã xử lý'].map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-toggle="on">${x}</button>`).join('')}</div>
        <ul class="queue">${D.admin.queue.map((q) => `<li class="${q.risk ? 'risk' : ''}"><div class="q-top"><span class="tag sm">${q.kind} #${q.id}</span>${q.risk ? `<span class="tag sm red">${icon('flag')} ${q.flags} báo cáo · nêu tên người thật</span>` : ''}<em>${q.age}</em></div><p>${esc(q.text)}</p><div class="q-act"><button class="btn sm" data-toast="Đã duyệt">${icon('check')} Duyệt</button><button class="btn sm ghost" data-toast="Đã gỡ và báo người đăng">${icon('close')} Gỡ</button><button class="txtbtn" data-toast="Chuyển admin tổng">Chuyển lên</button></div></li>`).join('')}</ul>`}`,
    { title: 'Quản lý', back: 'menu', crumb: 'Tôi', rail: false });
  },
};

function privacyBody() {
  const radio = (name, opts, at) => `<div class="radios" role="radiogroup">${opts.map((o, i) => `<label class="rd-opt"><input type="radio" name="${name}" ${i === at ? 'checked' : ''}><i></i>${o}</label>`).join('')}</div>`;
  return `<h2 class="pv-h">Quyền riêng tư</h2>
    <div class="sg"><p class="sg-t">Ai xem được trang cá nhân của bạn</p>${radio('pv1', ['Mọi người trong trường', 'Bạn bè', 'Chỉ mình tôi'], 1)}</div>
    <div class="sg"><p class="sg-t">Lượt khách ghé</p>
      <label class="srow">${icon('eye')}<span>Đếm lượt khách ghé trang của tôi</span><span class="sw"><input type="checkbox" ${pf.visitors !== 'off' ? 'checked' : ''} data-vis><i></i></span></label>
      <label class="srow">${icon('users')}<span>Cho người khác thấy số lượt ghé</span><span class="sw"><input type="checkbox" ${pf.visitors === 'all' ? 'checked' : ''}><i></i></span></label>
      <label class="srow">${icon('user')}<span>Hiện tôi trong danh sách khi ghé trang người khác</span><span class="sw"><input type="checkbox" checked><i></i></span></label></div>
    <div class="sg"><p class="sg-t">Ai nhắn tin cho bạn</p>${radio('pv2', ['Mọi người trong trường', 'Bạn bè và bạn cùng lớp', 'Chỉ bạn bè'], 1)}</div>
    <div class="sg"><p class="sg-t">Khác</p>
      <label class="srow">${icon('bolt')}<span>Hiện trạng thái hoạt động</span><span class="sw"><input type="checkbox" checked><i></i></span></label>
      <label class="srow">${icon('users')}<span>Cho phép gắn thẻ tôi</span><span class="sw"><input type="checkbox" checked><i></i></span></label>
      <label class="srow">${icon('pen')}<span>Giấu tên mặc định khi viết confession</span><span class="sw"><input type="checkbox" checked><i></i></span></label></div>`;
}

function gLogo() {
  return '<svg class="g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.5Z"/><path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.4 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5Z"/><path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4l3.8-3Z"/><path fill="#EA4335" d="M12 4.6c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3C6.5 6.6 9 4.6 12 4.6Z"/></svg>';
}

function group(title, ic, items) {
  return `<section class="xgroup"><h2>${icon(ic)} ${title}</h2><div class="xg">${items.map(([go, i2, t, s, tone, tst]) => `<button class="xt" ${go ? `data-go="${go}"` : `data-toast="${tst}"`} style="--note:var(--n-${tone})"><span class="xt-ic">${icon(i2)}</span><span><b>${t}</b><em>${s}</em></span>${icon('next', 'chev')}</button>`).join('')}</div></section>`;
}

function stars(v) {
  return `<span class="stars" style="--v:${(v / 5) * 100}%" aria-label="${v} trên 5 sao">${icon('star').repeat(5)}<span class="fill">${icon('star').repeat(5)}</span></span>`;
}

function anonAv(c) { return c.op ? `<span class="av anon op">${icon('mask')}</span>` : `<span class="av anon">${icon('mask')}</span>`; }

function cmt(c) {
  const name = c.author ? esc(D.user(c.author).name) : esc(c.anon);
  return `<li class="cm"><div class="cm-main">${c.author ? av(c.author) : anonAv(c)}<div class="cm-b"><p><b>${name}</b>${c.op ? ' <span class="opb">Tác giả</span>' : ''} ${esc(c.text)}</p><span class="cm-meta">${c.time} · <button data-like class="lk">Thích <b>${c.likes}</b></button> · <button>Trả lời</button></span></div></div></li>`;
}

function convo() {
  return `<header class="cv-h">${av('u2')}<div><b>Ngọc Anh</b><em>Đang hoạt động</em></div><button class="iconbtn" aria-label="Thông tin" data-toast="Thông tin cuộc trò chuyện">${icon('more')}</button></header>
    <div class="msgs">${D.thread.map((m, i, a) => `${m.time ? `<p class="mt">${m.time}</p>` : ''}<div class="msg ${m.from === 'me' ? 'me' : ''} ${a[i + 1]?.from === m.from ? 'grp' : ''}"><span>${esc(m.text)}</span></div>`).join('')}
      <div class="msg"><span class="note-msg hand">Gửi lại tờ note ôn Văn nè, nhớ đọc trước nha</span></div>
      <div class="msg typing"><span><i></i><i></i><i></i></span></div></div>
    <div class="cbox"><button class="iconbtn" aria-label="Ảnh">${icon('image')}</button><input placeholder="Nhắn tin…" aria-label="Tin nhắn"><button class="iconbtn send" data-toast="Đã gửi" aria-label="Gửi">${icon('send')}</button></div>`;
}

function setGroup(title, rows) {
  return `<div class="sg"><p class="sg-t">${title}</p>${rows.map(([ic, l, v, kind]) => {
    if (kind === 'sw' || kind === 'sw-on') return `<label class="srow">${icon(ic)}<span>${l}</span><span class="sw"><input type="checkbox" ${kind === 'sw-on' ? 'checked' : ''}><i></i></span></label>`;
    if (kind === 'dark') return `<label class="srow">${icon(ic)}<span>${l}</span><span class="sw"><input type="checkbox" data-darksw ${document.documentElement.classList.contains('dark') ? 'checked' : ''}><i></i></span></label>`;
    return `<button class="srow" ${kind ? `data-go="${kind}"` : `data-toast="${l}"`}>${icon(ic)}<span>${l}</span><em>${v}</em>${icon('next', 'chev')}</button>`;
  }).join('')}</div>`;
}

/* ---------- Tương tác riêng từng màn ---------- */

function mount(screen, ctx) {
  installReactions();
  const $ = (s) => document.querySelector(s);
  const on = (sel, ev, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
  const rerender = () => ctx.render(false);

  on('[data-ftab]', 'click', (e) => { feedTab = Number(e.currentTarget.dataset.ftab); rerender(); });
  on('[data-ptab]', 'click', (e) => { profTab = Number(e.currentTarget.dataset.ptab); rerender(); });
  on('[data-day]', 'click', (e) => { tkbDay = e.currentTarget.dataset.day; rerender(); });
  on('[data-ffilter]', 'click', (e) => { foodFilter = e.currentTarget.dataset.ffilter; rerender(); });
  on('[data-space]', 'click', (e) => { modSpace = Number(e.currentTarget.dataset.space); rerender(); });
  on('[data-food]', 'click', (e) => {
    foodActive = Number(e.currentTarget.dataset.food);
    document.querySelectorAll('[data-food]').forEach((el) => el.classList.toggle('on', Number(el.dataset.food) === foodActive));
    document.querySelector(`.fcard[data-food="${foodActive}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  });
  on('[data-seg]', 'click', (e) => { chatSeg = e.currentTarget.dataset.seg; ctx.state.params = {}; rerender(); });
  on('[data-darksw]', 'change', () => { ctx.state.dark = !ctx.state.dark; document.documentElement.classList.toggle('dark', ctx.state.dark); parent?.postMessage({ lab: 'dark', on: ctx.state.dark }, '*'); });
  on('[data-pick]', 'click', (e) => { pickTab = e.currentTarget.dataset.pick; const w = document.getElementById('picker'); const open = w?.classList.contains('open'); rerender(); if (open) document.getElementById('picker')?.classList.add('open'); });
  on('[data-pick-open]', 'click', (e) => { pickTab = e.currentTarget.dataset.pickOpen; rerender(); requestAnimationFrame(() => document.getElementById('picker')?.classList.add('open')); });
  on('[data-gbtab]', 'click', (e) => { gbTab = Number(e.currentTarget.dataset.gbtab); rerender(); });
  on('[data-when]', 'click', (e) => { gbWhen = e.currentTarget.dataset.when; rerender(); });
  on('[data-lbtab]', 'click', (e) => { lbTab = Number(e.currentTarget.dataset.lbtab); rerender(); });
  on('[data-lbcat]', 'click', (e) => { lbCat = Number(e.currentTarget.dataset.lbcat); rerender(); });
  on('[data-lbrange]', 'click', (e) => { lbRange = Number(e.currentTarget.dataset.lbrange); rerender(); });
  // Nút gửi: phản hồi ngay, spinner sau 300 ms, chặn bấm lặp, báo mạng chậm, thành công hoặc lỗi (states.md §2).
  const slowNet = new URLSearchParams(location.search).get('net') === 'slow';
  on('[data-pending]', 'click', (e) => {
    const b = e.currentTarget;
    e.preventDefault(); e.stopPropagation();
    if (b.getAttribute('aria-busy') === 'true' || b.classList.contains('is-done')) { const d = document.getElementById('dup'); if (d) d.textContent = Number(d.textContent) + 1; return; }
    const html = b.dataset.html ?? b.innerHTML; b.dataset.html = html;
    b.style.minWidth = `${b.offsetWidth}px`;
    b.classList.remove('is-error');
    b.setAttribute('aria-busy', 'true'); b.classList.add('is-pending');
    const slow = slowNet || b.dataset.slow;
    const t1 = setTimeout(() => { b.innerHTML = `<span class="spin" aria-hidden="true"></span><span class="pl">${b.dataset.pending}</span>`; }, 300);
    const t2 = slow ? setTimeout(() => { const pl = b.querySelector('.pl'); if (pl) pl.textContent = 'Mạng chậm, vẫn đang gửi…'; }, 4000) : 0;
    setTimeout(() => {
      clearTimeout(t1); clearTimeout(t2);
      b.classList.remove('is-pending'); b.removeAttribute('aria-busy');
      if (b.dataset.fail === '1') { b.dataset.fail = '0'; b.classList.add('is-error'); b.innerHTML = `${icon('replay')}<span>Thử lại</span>`; toast('Chưa lưu được vì mất kết nối. Dữ liệu vẫn còn, bấm Thử lại.'); return; }
      b.classList.add('is-done'); b.innerHTML = `${icon('check')}<span>${b.dataset.done ?? 'Xong'}</span>`;
      setTimeout(() => {
        if (b.dataset.toast) toast(b.dataset.toast);
        if (b.dataset.go) { ctx.go(b.dataset.go); return; }
        b.classList.remove('is-done'); b.innerHTML = html; b.style.minWidth = '';
      }, 800);
    }, slow ? 5200 : 1300);
  });
  on('[data-optfail]', 'click', (e) => {
    const b = e.currentTarget; const on = b.getAttribute('aria-pressed') !== 'true'; const c = b.querySelector('b');
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); c.textContent = Number(c.textContent) + (on ? 1 : -1);
    setTimeout(() => { b.setAttribute('aria-pressed', String(!on)); b.classList.toggle('on', !on); c.textContent = Number(c.textContent) + (on ? -1 : 1); toast('Chưa lưu được cảm xúc, đã hoàn tác'); }, 1000);
  });
  on('[data-pbg]', 'click', (e) => { postBg = e.currentTarget.dataset.pbg; rerender(); });
  on('[data-gview]', 'click', (e) => { guestView = e.currentTarget.dataset.gview; rerender(); });
  if (screen === 'public') {
    const g = document.querySelector('.guest');
    const ask = (why) => { const w = document.getElementById('gwhy'); if (w) w.textContent = why; document.getElementById('guest')?.classList.add('open'); };
    // Khách bấm tương tác thì mở sheet mời, nói rõ lợi ích theo ngữ cảnh (F11.R6).
    const pick = (e) => e.target.closest('[data-guest], .post .acts button, .post [data-go="post"]');
    g?.addEventListener('click', (e) => {
      const t = pick(e);
      if (!t) return;
      e.preventDefault(); e.stopImmediatePropagation();
      ask(t.dataset.guest ?? (t.closest('.cfs') ? 'thả cảm xúc và bình luận confession này' : 'tương tác với bài này'));
    }, true);
    g?.addEventListener('pointerdown', (e) => { if (e.target.closest('.post .acts')) e.stopImmediatePropagation(); }, true);
    const tt = document.querySelector('.g-toast');
    clearTimeout(window.__gt); window.__gt = setTimeout(() => tt?.classList.add('show'), reduced() ? 0 : 1800);
    on('[data-gtoast-x]', 'click', () => tt?.classList.remove('show'));
  }
  on('[data-pview]', 'click', (e) => { profView = e.currentTarget.dataset.pview; rerender(); });
  on('[data-plike]', 'click', () => { profLiked = !profLiked; rerender(); });
  on('[data-create]', 'click', (e) => { composeType = e.currentTarget.dataset.create; ctx.go('compose'); });
  on('[data-switch]', 'click', (e) => {
    acct = e.currentTarget.dataset.switch;
    toast(`Đã chuyển sang ${cur().name}`);
    rerender();
  });

  // Tuỳ biến trang cá nhân: đổi là thấy ngay ở bản xem trước.
  on('[data-pf]', 'click', (e) => { pf[e.currentTarget.dataset.pf] = e.currentTarget.dataset.v; rerender(); });
  on('[data-pfin]', 'change', (e) => { pf[e.currentTarget.dataset.pfin] = e.currentTarget.value; rerender(); });
  on('[data-wg]', 'change', (e) => { pf.widgets[e.currentTarget.dataset.wg] = e.currentTarget.checked; rerender(); });
  on('[data-vis]', 'change', (e) => { pf.visitors = e.currentTarget.checked ? 'me' : 'off'; toast(e.currentTarget.checked ? 'Đã bật đếm lượt ghé' : 'Đã tắt đếm lượt ghé'); });

  if (screen === 'auth') {
    on('[data-auth]', 'click', (e) => { authMode = e.currentTarget.dataset.auth; rerender(); });
    on('[data-grade]', 'click', (e) => { authGrade = Number(e.currentTarget.dataset.grade); rerender(); });
    on('[data-eye]', 'click', (e) => { e.preventDefault(); const pw = $('#pw'); pw.type = pw.type === 'password' ? 'text' : 'password'; e.currentTarget.classList.toggle('on'); });
    on('#un', 'input', (e) => {
      const v = e.currentTarget.value.trim();
      const ok = /^[a-z0-9._]{3,20}$/.test(v) && v !== 'admin';
      e.currentTarget.closest('.fl').classList.toggle('ok', ok);
      $('#unHint').className = `hint ${ok ? '' : 'bad'}`;
      $('#unHint').innerHTML = ok ? `${icon('check')} @${esc(v)} còn trống` : `${icon('close')} Chỉ dùng chữ thường, số, dấu chấm, gạch dưới (3–20 ký tự)`;
    });
    on('#pw', 'input', (e) => {
      const v = e.currentTarget.value;
      const s = [v.length >= 8, /\d/.test(v), /[A-Z]/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length;
      const el = $('.strength');
      if (el) { el.dataset.s = s; el.querySelector('em').textContent = ['Ít nhất 8 ký tự, có số', 'Yếu', 'Tạm được', 'Khá', 'Mạnh'][s]; }
    });
    on('[data-submit]', 'click', (e) => { const b = e.currentTarget; b.classList.add('loading'); b.style.minWidth = `${b.offsetWidth}px`; b.setAttribute('aria-busy', 'true'); b.innerHTML = '<span class="spin" aria-hidden="true"></span><span>Đang vào…</span>'; setTimeout(() => ctx.go('home'), slowNet ? 4500 : 900); });
  }

  if (screen === 'teachers') {
    on('[data-star]', 'click', (e) => { const s = Number(e.currentTarget.dataset.star); document.querySelectorAll('[data-star]').forEach((b) => b.classList.toggle('on', Number(b.dataset.star) <= s)); });
  }

  if (screen === 'compose') {
    on('[data-ctype]', 'click', (e) => { composeType = e.currentTarget.dataset.ctype; rerender(); });
    const ta = $('.note-edit textarea');
    ta?.addEventListener('input', () => { $('#cnt').textContent = ta.value.length; });
    on('[data-ins]', 'click', (e) => {
      const t = $('.note-edit textarea') ?? $('.pc-ta');
      t.focus(); t.setRangeText(` ${e.currentTarget.dataset.ins}`, t.selectionEnd, t.selectionEnd, 'end');
    });
    on('[data-topic]', 'click', (e) => { document.querySelectorAll('[data-topic]').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); const l = $('#topicLbl'); if (l) l.textContent = e.currentTarget.dataset.topic; });
    on('[data-send]', 'click', (e) => {
      const sb = e.currentTarget;
      if (sb.getAttribute('aria-busy') === 'true') return;
      sb.style.minWidth = `${sb.offsetWidth}px`; sb.setAttribute('aria-busy', 'true'); sb.classList.add('is-pending');
      setTimeout(() => { if (sb.isConnected) sb.innerHTML = '<span class="spin" aria-hidden="true"></span>'; }, 300);
      const c = $('.compose');
      const done = () => { toast(composeType === 'cfs' ? 'Đã gửi · thường được duyệt trong 15 phút' : 'Đã đăng'); feedTab = composeType === 'cfs' ? 2 : 0; ctx.go('home'); };
      if (reduced() || composeType !== 'cfs') { setTimeout(done, slowNet ? 4500 : 1000); return; }
      c.classList.add('sending');
      setTimeout(done, 1500);
    });
  }

  if (screen === 'chat' || screen === 'dm') {
    const m = $('.convo .msgs');
    if (m) m.scrollTop = m.scrollHeight;
  }
}

// Phím "/" mở tìm kiếm.
addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input,textarea')) {
    const s = document.querySelector('.search input');
    if (s) { e.preventDefault(); s.focus(); }
  }
});

boot({ screens: S, mount });
