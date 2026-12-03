# Phòng mẫu giao diện LTT Confession

Mười concept giao diện khác nhau về cách điều hướng, cách đọc và chuyển động, dựng để chủ dự án chọn hướng trước khi làm lại `apps/web`. Đây là bản mẫu, không phải code sản phẩm: không có package.json, không cài thư viện, chỉ HTML, CSS và ES module. Font tải từ Google Fonts nên máy cần có mạng.

## Chạy

```powershell
node prototypes/design-lab/server.mjs
```

Mở http://localhost:4600. Đổi cổng bằng biến `PORT`.

## Dùng

- Trang đầu là thư viện 10 concept, mỗi ô là bản chạy thật thu nhỏ. Bấm một ô để mở trình xem.
- Trình xem có 10 màn cho mỗi concept: Splash, Trang chủ, Đăng nhập, Bảng tin, Soạn bài, Chi tiết bài, Tin nhắn, Tiện ích trường, Hồ sơ, Quản trị.
- Phím tắt: `←` `→` đổi concept, `1` đến `0` đổi màn, `D` đổi điện thoại hoặc máy tính, `R` phát lại chuyển động, `Esc` về thư viện.
- Đường dẫn chia sẻ được: `?c=<concept>&s=<màn>&d=m|d&dark=1`.
- Mở thẳng một concept toàn màn hình: `/concepts/<concept>/?s=<màn>`.

## Mười concept

| Số | Mã | Tên | Điểm khác biệt về trải nghiệm |
|---|---|---|---|
| 01 | `notebook` | Sổ tay học trò | Mở như cuốn sổ, bảng ghim giấy note, viết trên thẻ rồi gấp thành phong thư khi ẩn danh |
| 02 | `brutal` | Neo-brutal | Băng chữ chạy, bảng tin xếp hạng, soạn bài như in poster |
| 03 | `glass` | Aurora kính | Lướt chồng thẻ confession, thanh tab nổi, mọi thứ mở bằng sheet |
| 04 | `bento` | Bento | Màn chính là bảng điều khiển ô, bấm ô nào ô đó nở thành màn |
| 05 | `paper` | Báo tường | Đọc như tờ báo, bài chi tiết là bài báo, bình luận là thư bạn đọc |
| 06 | `terminal` | Terminal | Điều khiển bằng lệnh và phím, chia khung như tmux |
| 07 | `clay` | Clay | Trò chơi hoá: chuỗi ngày, XP, nhiệm vụ, huy hiệu, soạn bài theo từng bước |
| 08 | `chat` | Chat-first | Mọi thứ là hộp thư: kênh confession là nhóm chat, tiện ích là bot |
| 09 | `swiss` | Swiss | Mỗi confession một màn, cuộn dọc từng bài, chữ khổng lồ, một màu đỏ |
| 10 | `neon` | Neon Y2K | Đài phát thanh: vặn núm đổi kênh, confession lên sóng, sticker và neon |

## Cấu trúc

```
server.mjs            máy chủ tĩnh, chặn đường dẫn ra ngoài thư mục và file ẩn
index.html lab.*      thư viện và trình xem
shared/kit.js         khung chung: icon, điều hướng giữa các màn, trao đổi với trình xem
shared/data.js        dữ liệu giả như app đã đủ tính năng (bài ẩn danh không có author)
shared/concepts.js    danh sách concept
concepts/<mã>/        index.html, style.css, app.js riêng của từng concept
```

Mỗi concept tôn trọng `prefers-reduced-motion`. Ảnh chụp kiểm tra để trong `.shots/` (đã bỏ qua trong git).
