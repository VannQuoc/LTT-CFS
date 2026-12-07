# F06 · Lưu bút

> Trạng thái: đề xuất, cần RFC · Giai đoạn: P5+ nhưng cần trước cuối năm học 2026–2027 cho khối 12 (K59) · Service chủ: content (module lưu bút) · Bản mẫu: `?s=guestbook`, `?s=gbwrite`

## 1. Mục tiêu

Lưu bút đơn giản: **của tôi** (nhận và gửi) hoặc **viết cho ai đó**. Chọn gửi ngay hoặc niêm phong tới cuối khoá. Chia sẻ một trang lưu bút lên story hoặc bài viết.

## 2. Màn

- **Lưu bút của tôi** (`/guestbook`): tab Đã nhận / Đã gửi, số liệu (đã nhận, đang niêm phong, đã gửi), danh sách trang lưu bút dạng giấy note, nút "Viết lưu bút", link chia sẻ sổ lưu bút của tôi.
- **Viết lưu bút** (`/guestbook/write?to=`): tìm người nhận, ô viết, thanh công cụ (sticker, emoji, GIF), chọn **Gửi ngay** hoặc **Cuối khoá**, công tắc "Ẩn tên", công tắc "Cho phép người nhận chia sẻ", nút gửi.

## 3. Quy tắc

- **R1** Người nhận là acc cá nhân. Mỗi người viết cho một người nhận tối đa `guestbook.maxPerRecipient` trang (mặc định 1, sửa được tới khi mở).
- **R2** **Gửi ngay**: người nhận đọc được ngay, có thông báo. **Cuối khoá**: niêm phong tới `guestbook.sealOpenDate` của khoá người nhận (Q10); trước ngày đó người nhận chỉ thấy "có 1 lưu bút đang niêm phong" và không thấy người viết.
- **R3** **Ẩn tên**: người nhận không thấy người viết, kể cả sau khi mở. Trang ẩn tên đi qua cùng quy tắc chống lộ danh tính như confession (F03.R6–R7) và có thể bị báo cáo.
- **R4** Người viết xem lại, sửa, xoá trang mình gửi khi chưa mở; sau khi mở chỉ xoá được.
- **R5** Người nhận chọn hiện công khai từng trang trên hồ sơ (widget Lưu bút) hoặc giữ riêng. Mặc định riêng.
- **R6** **Chia sẻ**: chỉ người nhận, chỉ khi người viết bật "Cho phép chia sẻ". Chia sẻ tạo story hoặc bài có đính kèm loại `guestbook-entry` (ảnh thẻ dựng ở server, không lộ người viết nếu ẩn tên). Người viết thu hồi quyền chia sẻ thì đính kèm đã đăng chuyển thành "Lưu bút không còn được chia sẻ".
- **R7** Ai được viết cho tôi: `privacy.guestbookFrom` (mọi người trong trường / người theo dõi nhau / bạn bè / tắt).

## 4. Dữ liệu và sự kiện

| Dữ liệu | Ghi chú |
|---|---|
| `guestbook_entries(id, recipient_id, author_id, body, deliver_mode, open_at, anonymous, shareable, visibility, created_at)` | content; `author_id` không bao giờ trả ra nếu `anonymous` |

Sự kiện: `content.guestbook.delivered.v1` (gửi ngay hoặc khi tới `open_at`) để notification báo; job mở niêm phong chạy theo lịch, idempotent.

## 5. Khoá config

`guestbook.maxPerRecipient`, `guestbook.maxChars`, `guestbook.sealOpenDate` (theo trường và khoá). Tính năng: `guestbook`, `guestbook.anonymous`.

## 6. Câu hỏi mở

Q10, Q16.
