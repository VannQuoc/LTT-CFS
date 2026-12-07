# F03 · Confession giấy note

> Trạng thái: đề xuất (đổi trình bày, thêm cột `note_color`) · Giai đoạn: P1 · Service chủ: content · Bản mẫu: `?s=compose` chế độ Confession, thẻ note trong `?s=home` · Plan liên quan: Plan 2 §3.2, §4.1, §8.3; Plan 4 (ẩn danh)

## 1. Mục tiêu

Confession trông như mẩu giấy note dán lên bảng tin: chữ viết tay, màu giấy, số `#CFS`. Dễ thương nhưng không để lộ ai viết.

## 2. Quy tắc trình bày

- **R1** Font thân note: **một** font viết tay duy nhất (Patrick Hand) cho mọi confession. Người viết **không chọn** font (đã chốt Q04).
- **R2** Màu giấy **ngẫu nhiên**: server chọn một màu trong bảng `color.note.*` khi đăng và lưu vào bài (`note_color`), người viết **không chọn** (đã chốt Q04; thay cho "màu theo số `#CFS`" ở Plan 2 §4.1). Hai confession liền nhau trên bảng tin không trùng màu là việc của client khi hiển thị, không đổi dữ liệu. Lý do: mọi lựa chọn trình bày người viết tự chọn và lặp lại đều là dấu vết nhận ra người viết.
- **R3** Không có ảnh đại diện, không tên; tiêu đề note là "#CFS 1287" và trang confession của trường.
- **R4** Đính kèm cho phép: GIF, sticker **của bộ chung** (không sticker tự tạo), emoji riêng của trường, hashtag. Không: gắn thẻ (F02.R13), nhạc (gợi ý thói quen nghe), địa điểm.
- **R5** Độ dài tối đa `content.confession.maxChars`; dài hơn ngưỡng hiển thị thì cắt với "Xem thêm".

## 3. Quy tắc ẩn danh

- **R6** Danh tính người viết chỉ lưu trong bảng riêng của content, chỉ mod có quyền đặc biệt xem được khi xử lý vi phạm, mọi lần xem có nhật ký (Plan 4).
- **R7** Không trả `authorId`, không trả thời điểm gửi chính xác (chỉ thời điểm duyệt), không phát sự kiện realtime có định danh người viết.
- **R8** Người viết thấy confession của mình trong "Confession đã gửi" qua truy vấn theo phiên, không qua hồ sơ công khai.
- **R9** Bình luận của người viết dưới confession của chính họ: hiện nhãn "Tác giả", không hiện tên.

## 4. Duyệt

Giữ luồng Plan 2 §8.3: gửi → chờ duyệt → mod khối hoặc trường duyệt → đăng với số `#CFS` tăng dần. Hàng chờ ở mục Quản lý (F10).

## 5. Khoá config

`content.confession.maxChars`, `content.confession.previewLines`, `content.confession.requireReview` (tính năng theo trường).

## 6. Câu hỏi mở

Q04, Q09.
