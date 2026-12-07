# Phòng mẫu giao diện LTT Confession

Các concept giao diện để chủ dự án chọn hướng trước khi làm lại `apps/web`. Đây là bản mẫu, không phải code sản phẩm: không có package.json, không cài thư viện, chỉ HTML, CSS và ES module. Font tải từ Google Fonts nên máy cần có mạng.

## Chạy

```powershell
node prototypes/design-lab/server.mjs
```

Mở http://localhost:4600. Đổi cổng bằng biến `PORT`.

## Dùng

- Trang đầu chia hai nhóm: **Đề xuất** (LTT Hub, Pulse) và **Tham khảo từ vòng 1** (sáu concept cũ, chỉ giữ phần chủ dự án khen). Bấm một ô để mở trình xem.
- Mỗi concept có danh sách màn riêng ở thanh dưới trình xem. Concept cũ dùng 10 màn chung: Splash, Trang chủ, Đăng nhập, Bảng tin, Soạn bài, Chi tiết bài, Tin nhắn, Tiện ích trường, Hồ sơ, Quản trị.
- Phím tắt: `←` `→` đổi concept, `1` đến `0` đổi tới 10 màn đầu, `D` đổi điện thoại hoặc máy tính, `R` phát lại chuyển động, `Esc` về thư viện.
- Đường dẫn chia sẻ được: `?c=<concept>&s=<màn>&d=m|d&dark=1`.
- Mở thẳng một concept toàn màn hình: `/concepts/<concept>/?s=<màn>`.
- Thả cảm xúc (dùng chung ở `shared/rx.js`): chạm để thích, nhấn giữ hoặc rê chuột một nhịp để mở bảng 6 cảm xúc, kéo ngón tay qua rồi thả để chọn. Bàn phím: `Shift+Enter` trên nút để mở bảng, `Tab` để chuyển, `Esc` để đóng.

## Vòng 2 (05/12/2026)

| Số | Mã | Tên | Ý chính |
|---|---|---|---|
| 01 | `cfs` | LTT CFS | Hướng chính, app riêng của Lý Tự Trọng (nhấn mạnh tính năng của trường, không nhấn mạnh ẩn danh). Thanh 5 mục: Trang chủ, Khám phá, nút + để đăng, Tin nhắn, Tôi. Bảng tin có tab Dành cho bạn, Đang theo dõi, Confession, Tin trường; confession viết trên giấy note bằng chữ viết tay (chọn được nét chữ). Đăng ký bằng Google hoặc tên đăng nhập, email, mật khẩu, không gắn tài khoản trường. Mục Tôi xếp như menu Facebook: hồ sơ, acc quản lý (chuyển acc lớp/CLB nhanh), thẻ Quản lý, lối tắt, nhóm cài đặt gập được. Trang cá nhân tuỳ biến kiểu Discord (màu, khung avatar, phông tên, trạng thái, bài hát, bố cục, khối hiển thị), đếm lượt khách ghé bật tắt được. Cài đặt chia nhóm kiểu Facebook. |
| | `cfs` › Lưu bút | Skin báo tường | Viết lưu bút, niêm phong tới ngày bế giảng. |
| | `cfs` › Radio | Skin neon | Gửi tâm sự để DJ đọc lên sóng. |
| | `cfs` › Khoảnh khắc | Skin đất sét | Ảnh nhanh cho bạn thân kiểu Locket, tự xoá sau 24 giờ, chuỗi ngày, nhiệm vụ. |
| 02 | `pulse` | Pulse | Phương án so sánh theo X, Threads, TikTok, Facebook: luồng, tin dạng thẻ, Confession toàn màn, ghi chú trên ảnh đại diện. |

Tham khảo từ vòng 1: `notebook`, `glass`, `paper`, `clay`, `chat`, `neon`. Đã bỏ: Neo-brutal, Bento, Terminal, Swiss.

## Cấu trúc

```
server.mjs            máy chủ tĩnh, chặn đường dẫn ra ngoài thư mục và file ẩn
index.html lab.*      thư viện và trình xem
shared/kit.js         khung chung: icon, điều hướng giữa các màn, trao đổi với trình xem
shared/rx.js rx.css   nút thả cảm xúc nhấn giữ dùng chung
shared/data.js        dữ liệu giả như app đã đủ tính năng (bài ẩn danh không có author)
shared/concepts.js    danh sách concept, nhóm và danh sách màn riêng
concepts/<mã>/        index.html, style.css, app.js riêng của từng concept
```

Mỗi concept tôn trọng `prefers-reduced-motion`. Ảnh chụp kiểm tra để trong `.shots/` (đã bỏ qua trong git).
