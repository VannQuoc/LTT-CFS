// Dữ liệu giả lập như một web app đã đủ tính năng. Bài ẩn danh không có author.

export const me = { id: 'u0', name: 'Quốc Văn', handle: 'quocvan', cls: '11A3', initials: 'QV', hue: 218, bio: 'Thích code, bóng rổ và trà tắc căn tin.', followers: 312, following: 188, posts: 41, streak: 12, xp: 1840, level: 7 };

export const users = {
  u1: { name: 'Minh Khang', handle: 'khang.mk', cls: '12A1', initials: 'MK', hue: 200, verified: false },
  u2: { name: 'Ngọc Anh', handle: 'ngocanh', cls: '12A1', initials: 'NA', hue: 340, verified: false },
  u3: { name: 'Khánh Linh', handle: 'linhkhanh', cls: '10A2', initials: 'KL', hue: 150, verified: false },
  u4: { name: 'Đoàn trường', handle: 'doantruong', cls: 'Tổ chức', initials: 'ĐT', hue: 4, verified: true },
  u5: { name: 'Gia Huy', handle: 'huygia', cls: '11A5', initials: 'GH', hue: 30, verified: false },
  u6: { name: 'Bảo Ngọc', handle: 'baongoc', cls: '11A3', initials: 'BN', hue: 280, verified: false },
  u7: { name: 'CLB Âm nhạc', handle: 'clbamnhac', cls: 'CLB', initials: 'ÂN', hue: 260, verified: true },
  u8: { name: 'Thảo Vy', handle: 'thaovy', cls: '10A1', initials: 'TV', hue: 100, verified: false },
};

export const stories = [
  { id: 's0', user: 'me', label: 'Tin của bạn', seen: false, own: true },
  { id: 's1', user: 'u2', label: 'Ngọc Anh', seen: false, text: 'Hoàng hôn sân sau dãy C hôm nay đẹp xỉu', tone: 28 },
  { id: 's2', user: 'u1', label: 'Khang', seen: false, text: 'Còn 15 ngày thi HK1. Ai học nhóm Lý không?', tone: 210 },
  { id: 's3', user: 'u7', label: 'CLB Âm nhạc', seen: false, text: 'Tuyển guitar cho đêm văn nghệ 20/11', tone: 265 },
  { id: 's4', user: 'u8', label: 'Thảo Vy', seen: true, text: 'Trà tắc căn tin tăng giá 2k rồi mọi người ơi', tone: 95 },
  { id: 's5', user: 'u3', label: 'Khánh Linh', seen: true, text: 'Mất bình nước xanh ở phòng Hoá, ai thấy ib mình', tone: 160 },
];

export const tabs = ['Dành cho bạn', 'Đang theo dõi', 'Confession', 'Trường'];
export const topics = ['Tâm sự', 'Crush', 'Học tập', 'Góc vui', 'Lost & found', 'Ẩm thực'];

export const posts = [
  { id: 1286, cfs: true, topic: 'Crush', time: '5 phút', mood: 'peach', text: 'Gửi bạn nam áo khoác xám hay ngồi bàn cuối thư viện tầng 2: hôm mưa cảm ơn bạn đã cho mình đứng chung ô tới cổng. Mình quên hỏi tên. Nếu đọc được thì thứ Sáu mình mời bạn trà tắc nha.', likes: 312, comments: 47, shares: 12, hot: true },
  { id: 'p1', author: 'u1', topic: 'Học tập', time: '12 phút', text: 'Ai còn đề cương Hoá cuối kỳ cho mình xin với. Mình đổi được tập ghi Lý chép tay sạch đẹp.', likes: 24, comments: 8, shares: 2 },
  { id: 1285, cfs: true, topic: 'Tâm sự', time: '28 phút', mood: 'sky', text: 'Mong thầy dạy Lý đọc được: tụi em hiểu bài hơn hẳn từ khi thầy cho làm thí nghiệm trên lớp. Năm sau thầy vẫn dạy 12A3 nha thầy.', likes: 204, comments: 33, shares: 5 },
  { id: 'p2', author: 'u4', topic: 'Trường', time: '1 giờ', text: 'Lịch thi học kỳ I đã có trên bảng tin. Khối 10, 11, 12 thi từ 16/12. Các em xem kỹ phòng thi và mang thẻ học sinh.', likes: 512, comments: 21, shares: 140, pinned: true, poll: { q: 'Em đã xem lịch thi chưa?', options: [['Rồi', 68], ['Chưa', 22], ['Đang xem', 10]] } },
  { id: 1284, cfs: true, topic: 'Góc vui', time: '1 giờ', mood: 'mint', text: 'Bạn nào để quên hộp cơm có hình con vịt ở phòng Tin học thì xuống lấy nhé, con vịt đang nhìn mình rất tội.', likes: 189, comments: 26, shares: 9 },
  { id: 'p3', author: 'u7', topic: 'Góc vui', time: '2 giờ', text: 'Đêm nhạc 20/11 còn 3 suất biểu diễn. Đăng ký ở phòng Đoàn trước thứ Tư.', likes: 98, comments: 14, shares: 31, image: 'stage' },
  { id: 1283, cfs: true, topic: 'Tâm sự', time: '3 giờ', mood: 'lilac', text: 'Năm cuối rồi mà mình vẫn chưa biết sau này muốn làm gì. Thấy mọi người ai cũng chắc chắn, chỉ mình là chưa.', likes: 421, comments: 88, shares: 4 },
  { id: 'p4', author: 'u5', topic: 'Ẩm thực', time: '4 giờ', text: 'Review nhanh bánh mì chảo cô Ba trước cổng sau: 25k, pate nhà làm, ăn xong chạy kịp tiết 1. 9/10.', likes: 76, comments: 19, shares: 6 },
  { id: 1282, cfs: true, topic: 'Lost & found', time: '5 giờ', mood: 'lemon', text: 'Ai nhặt được cái móc khoá hình mèo đen ở sân bóng rổ chiều qua cho mình xin lại với, quà của bà mình.', likes: 57, comments: 6, shares: 18 },
  { id: 'p5', author: 'u6', topic: 'Học tập', time: 'Hôm qua', text: 'Nhóm học Toán tối thứ Ba, thứ Năm ở thư viện tầng 3 còn 2 chỗ. Ưu tiên bạn nào học chung tổ hợp A00.', likes: 41, comments: 12, shares: 3 },
];

export const comments = {
  1286: [
    { author: 'u2', text: 'Trời ơi dễ thương quá, mong hai bạn gặp lại nhau.', time: '4 phút', likes: 18 },
    { anon: 'Ẩn danh 1', text: 'Hình như là bạn lớp 12A2, hay ngồi cạnh cửa sổ đúng không?', time: '3 phút', likes: 9, op: false },
    { anon: 'Tác giả', text: 'Đúng rồi! Nhưng mình không dám chắc nữa.', time: '2 phút', likes: 25, op: true },
    { author: 'u5', text: 'Để mình tag hộ, ông bạn mình đây chứ ai.', time: '1 phút', likes: 31 },
  ],
};

export const reactions = [['heart', 'Thương'], ['laugh', 'Haha'], ['hug', 'Ôm'], ['wow', 'Wow'], ['sad', 'Buồn']];

export const chats = [
  { id: 'c1', user: 'u2', last: 'Mai học nhóm 7h ở thư viện nha', time: '2 phút', unread: 2, online: true },
  { id: 'c2', group: '12A1 · Lớp mình', initials: '12', hue: 45, last: 'Khang: ai chụp bài Văn chưa', time: '10 phút', unread: 14, members: 38 },
  { id: 'c3', user: 'u1', last: 'Ok cảm ơn nhiều nha', time: '1 giờ', unread: 0, online: true },
  { id: 'c4', group: 'CLB Âm nhạc', initials: 'ÂN', hue: 265, last: 'Bảo Ngọc: tối nay tập 19h', time: '3 giờ', unread: 0, members: 54 },
  { id: 'c5', user: 'u8', last: 'Đã gửi một nhãn dán', time: 'Hôm qua', unread: 0, online: false },
];

export const thread = [
  { from: 'u2', text: 'Ê mai có kiểm tra 15 phút Văn không bà?', time: '20:14' },
  { from: 'me', text: 'Có đó, cô dặn ôn bài Vợ chồng A Phủ' },
  { from: 'me', text: 'Để tui gửi dàn ý cho', time: '20:15' },
  { from: 'u2', text: 'Cứu tinh luôn' },
  { from: 'u2', text: 'Mai học nhóm 7h ở thư viện nha', time: '20:16' },
];

export const notifications = [
  { kind: 'like', who: 'u2', text: 'và 23 người khác đã thả tim confession #1286 của bạn', time: '2 phút', unread: true },
  { kind: 'comment', who: 'u5', text: 'đã bình luận: "Để mình tag hộ..."', time: '5 phút', unread: true },
  { kind: 'follow', who: 'u3', text: 'đã bắt đầu theo dõi bạn', time: '1 giờ', unread: false },
  { kind: 'school', who: 'u4', text: 'đăng thông báo mới: Lịch thi học kỳ I', time: '1 giờ', unread: false },
  { kind: 'mention', who: 'u6', text: 'đã nhắc đến bạn trong Nhóm học Toán', time: 'Hôm qua', unread: false },
];

export const days = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const timetable = {
  today: 'T4', now: '09:20',
  periods: [
    { p: 1, at: '07:00', T2: 'Chào cờ', T3: 'Toán', T4: 'Văn', T5: 'Lý', T6: 'Anh', T7: 'Sinh' },
    { p: 2, at: '07:50', T2: 'Toán', T3: 'Toán', T4: 'Văn', T5: 'Lý', T6: 'Anh', T7: 'Sinh' },
    { p: 3, at: '08:50', T2: 'Lý', T3: 'Hoá', T4: 'Anh', T5: 'Tin', T6: 'Toán', T7: 'GDTC' },
    { p: 4, at: '09:40', T2: 'Anh', T3: 'Sử', T4: 'Hoá', T5: 'Văn', T6: 'Địa', T7: 'GDTC' },
    { p: 5, at: '10:30', T2: 'Sinh', T3: 'GDQP', T4: 'Toán', T5: 'Văn', T6: 'Sinh hoạt', T7: '' },
  ],
  next: { subject: 'Hoá học', room: 'P.304 · Dãy B', teacher: 'Cô Trần Thu Hà', at: '09:40', inMin: 20 },
};

export const teachers = [
  { name: 'Thầy Lê Minh Tuấn', subject: 'Vật lý', rating: 4.8, reviews: 126, tags: ['Dễ hiểu', 'Nhiều thí nghiệm', 'Chấm công bằng'], quote: 'Giảng chậm mà chắc, hỏi gì cũng giải thích lại.' },
  { name: 'Cô Trần Thu Hà', subject: 'Hoá học', rating: 4.6, reviews: 98, tags: ['Tận tâm', 'Bài tập nhiều'], quote: 'Hơi khó tính lúc đầu nhưng học xong thấy chắc kiến thức.' },
  { name: 'Cô Nguyễn Hồng Nhung', subject: 'Ngữ văn', rating: 4.9, reviews: 143, tags: ['Truyền cảm hứng', 'Vui tính'], quote: 'Tiết Văn của cô không ai ngủ được luôn.' },
  { name: 'Thầy Phạm Quang Vinh', subject: 'Toán', rating: 4.3, reviews: 87, tags: ['Giỏi chuyên môn', 'Giảng nhanh'], quote: 'Muốn theo kịp thì phải đọc trước bài.' },
];

export const food = [
  { name: 'Bánh mì chảo Cô Ba', kind: 'Ăn sáng', price: '25–35k', rating: 4.7, reviews: 214, dist: '80 m', open: true, x: 32, y: 40, tags: ['Gần cổng sau', 'Nhanh'] },
  { name: 'Trà tắc Dì Năm', kind: 'Đồ uống', price: '10–15k', rating: 4.9, reviews: 532, dist: '40 m', open: true, x: 55, y: 28, tags: ['Huyền thoại', 'Giá học sinh'] },
  { name: 'Cơm tấm Sườn Cây', kind: 'Ăn trưa', price: '35–45k', rating: 4.5, reviews: 176, dist: '250 m', open: true, x: 70, y: 62, tags: ['No lâu', 'Có chỗ ngồi'] },
  { name: 'Bánh tráng trộn Út', kind: 'Ăn vặt', price: '15–20k', rating: 4.6, reviews: 301, dist: '120 m', open: false, x: 22, y: 70, tags: ['Mở 15h', 'Cay'] },
  { name: 'Bún bò Huế O Lan', kind: 'Ăn trưa', price: '40k', rating: 4.4, reviews: 92, dist: '400 m', open: true, x: 84, y: 34, tags: ['Đậm vị'] },
];

export const groups = [
  { name: 'Hội ôn thi Đại học 2026', members: 1240, initials: 'ĐH', hue: 210 },
  { name: 'Lost & Found LTT', members: 2860, initials: 'LF', hue: 30 },
  { name: 'Bóng rổ Lý Tự Trọng', members: 412, initials: 'BR', hue: 12 },
];

export const trending = ['#thihocky1', '#dem2011', '#tratac', '#cfs1286', '#hoinhomtoan'];

export const admin = {
  kpis: [
    { label: 'Người dùng hoạt động', value: '2.184', delta: '+8,2%', spark: [12, 14, 13, 17, 19, 18, 22] },
    { label: 'Bài mới hôm nay', value: '146', delta: '+12', spark: [8, 9, 11, 10, 13, 12, 15] },
    { label: 'Báo cáo chờ xử lý', value: '7', delta: '−3', spark: [11, 9, 10, 8, 9, 7, 7], warn: true },
    { label: 'Confession chờ duyệt', value: '23', delta: '+5', spark: [10, 12, 14, 13, 15, 18, 23] },
  ],
  queue: [
    { id: 1290, kind: 'Confession', text: 'Gửi bạn lớp 11A2 hay đi xe đạp màu bạc...', flags: 0, age: '3 phút' },
    { id: 1289, kind: 'Confession', text: 'Nhắc tên đầy đủ một bạn và lớp, kèm lời lẽ xúc phạm', flags: 4, age: '12 phút', risk: true },
    { id: 'p9', kind: 'Bài viết', text: 'Bán lại sách tham khảo khối A giá rẻ', flags: 1, age: '40 phút' },
    { id: 1288, kind: 'Confession', text: 'Cảm ơn bác bảo vệ hôm qua đã giúp mình dắt xe', flags: 0, age: '1 giờ' },
  ],
  week: [['T2', 120], ['T3', 138], ['T4', 151], ['T5', 129], ['T6', 166], ['T7', 98], ['CN', 74]],
};

export const user = (id) => (id === 'me' ? me : users[id]);
export const cfsOnly = () => posts.filter((p) => p.cfs);
export const findPost = (id) => posts.find((p) => String(p.id) === String(id)) ?? posts[0];
