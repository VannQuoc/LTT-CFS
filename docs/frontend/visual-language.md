# Ngôn ngữ hình ảnh

> Nguồn gốc: Plan 2 §2–§4 và `docs/design/explorations/brand-explorer.html`. File này chỉ ghi cách áp vào hướng `cfs` và chỗ lệch cần chủ dự án chốt.

## 1. Thương hiệu

- Tên **LTT CFS** (Q01). Wordmark: "LTT" trong ô đặc màu nhấn + "cfs" viết tay.
- Giọng: thân thiện, nói về trường và tính năng, không quảng cáo ẩn danh.

## 2. Token

- Chỉ dùng token của `@ltt/design-tokens` (màu, khoảng cách, bo góc, chữ). Không mã màu trực tiếp trong component.
- Token mới cần cho hướng `cfs` (thêm vào package token, không viết thẳng vào app):
  - `color.note.{1..6}` nền giấy note và `color.note.ink` chữ trên note, mỗi màu có bản sáng và tối đạt AA.
  - `color.paper` nền "giấy sổ" cho lưu bút; `color.radio.*` cho skin radio (nền tối, điểm neon).
  - `color.medal.{bronze,silver,gold}` cho thành tựu.
- Bảng màu và bề mặt theo bản mẫu `cfs` (chủ dự án chốt ngày 15/12/2026): nền giấy sổ `bg`, thẻ trắng ngà `bg-elevated` có bóng mềm `shadow-card`, không viền; nút chính nền mực `fg` có bóng lệch màu nhấn (lớp `.btn-ink`). Chỗ này thay quy tắc "khung phẳng, không bóng card" của Plan 2 §2. Ảnh bìa mặc định của hồ sơ được dùng gradient nhẹ từ màu note.

## 3. Font

| Vai | Font | Dùng ở |
|---|---|---|
| Giao diện | Lexend + font hệ thống dự phòng | Mọi chữ UI |
| Viết tay | Patrick Hand | Thân confession (một font duy nhất, đã chốt Q04), lưu bút, chữ "cfs" của wordmark |
| Hiển thị | Theo Plan 2 §3.2 (Nunito, Fraunces) | Tiêu đề lớn, tên hiển thị trên hồ sơ (người dùng chọn trong bộ này) |

Không thêm font ngoài bảng; font tên hồ sơ khác bộ đã duyệt là câu hỏi Q06.

## 4. Giấy note confession

- Hình chữ nhật bo nhẹ, xoay ±0,6° xen kẽ theo số (giảm chuyển động thì không xoay), băng dính nhỏ ở đỉnh bằng màu bán trong suốt.
- Màu nền **ngẫu nhiên** do server gán khi đăng (`note_color`, F03.R2), chữ `color.note.ink`. Người viết không chọn. Client tránh hai note liền nhau cùng màu khi hiển thị.
- Tiêu đề "#CFS 1287" font UI cỡ nhỏ; thân font viết tay cỡ ≥ 17 px để dễ đọc.

## 5. Theme hồ sơ

- Áp vào vùng hồ sơ bằng biến CSS cục bộ (`--profile-accent`, `--profile-bg`), không đè token toàn cục.
- Kiểm tra tương phản khi lưu (F04.R7). Ở chế độ tối, nền ảnh được phủ lớp tối để chữ đạt AA.

## 6. Icon

Một bộ Phosphor (đã có trong `apps/web`). Ngoại lệ duy nhất: logo mạng xã hội trong `SocialLinks` (F04.R15) dùng logo đơn sắc của từng hãng; Phosphor (kiểm lại ở bản 2.1.10 đang dùng) có Facebook, Instagram, Threads, TikTok, Telegram, X, YouTube, Discord, GitHub, Spotify; Zalo và Locket cần SVG riêng theo hướng dẫn thương hiệu (Q17). Nút logo tròn 32 px, nền `surface`, logo màu chữ, rê chuột hiện màu hãng. Bản mẫu vẽ icon riêng trong `kit.js` chỉ để minh hoạ; khi làm thật lấy icon Phosphor tương ứng: `Hash`, `At`, `Smiley`, `Sticker`, `Gif`, `Medal`, `MusicNotes`, `Radio`, `BookOpen`, `Trophy`.

## 7. Chế độ tối và chuyển động

- Mọi màn có bản sáng và tối; theo máy là mặc định.
- `prefers-reduced-motion`: tắt xoay note, tắt hiệu ứng thả cảm xúc bay, giữ phản hồi màu.
