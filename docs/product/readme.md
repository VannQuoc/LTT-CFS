# Đặc tả sản phẩm LTT CFS

> Bộ đặc tả chức năng cho cả dự án: sản phẩm làm gì, quy tắc nghiệp vụ, service nào sở hữu dữ liệu, khoá config nào cần có.
> Phần riêng cho giao diện nằm ở [`docs/frontend/`](../frontend/readme.md). Bản mẫu chạy được ở `prototypes/design-lab` (concept `cfs`).

## Cách đọc cho agent (tiết kiệm token)

1. Đọc file này, rồi chỉ mở **đúng file tính năng** của task. Đừng đọc cả thư mục.
2. Mỗi file tính năng mở đầu bằng một khối tóm tắt (trạng thái, giai đoạn, service chủ, màn bản mẫu). Khối này đủ để biết file có liên quan hay không.
3. Định danh ổn định: tính năng `F01`…`F12`, câu hỏi mở `Q01`…, quy tắc trong tính năng `F06.R3`. Trích dẫn bằng định danh, không chép lại nội dung.
4. Cần biết hiện trạng code thì đọc `docs/api/*.md` và `docs/tasks/readme.md`; đặc tả không mô tả code đã có.

## Thứ bậc nguồn sự thật

1. Bộ plan đã duyệt `docs/plan/` (kiến trúc, quy tắc bất biến, Plan 2 cho UI).
2. Đặc tả này, **sau khi chủ dự án duyệt PR**. Chỗ nào khác plan được ghi rõ ở [open-questions.md](open-questions.md). Khi chưa có quyết định thì plan thắng.
3. Bản mẫu design lab: minh hoạ bố cục và luồng, không phải hợp đồng. Số liệu trong bản mẫu là dữ liệu giả.

## Danh mục

| File | Nội dung |
|---|---|
| [overview.md](overview.md) | Định vị LTT CFS, nguyên tắc, thuật ngữ, bản đồ tính năng (giai đoạn, service chủ) |
| [open-questions.md](open-questions.md) | Câu hỏi cần chủ dự án chốt, kèm đề xuất |
| [features/accounts.md](features/accounts.md) | F01 Đăng ký (khối, khoá), đăng nhập, acc quản lý và chuyển acc |
| [features/feed-posts.md](features/feed-posts.md) | F02 Bảng tin, bài viết, hashtag, gắn thẻ, cảm xúc, bình luận |
| [features/confession.md](features/confession.md) | F03 Confession giấy note, chống lộ danh tính |
| [features/profile.md](features/profile.md) | F04 Trang cá nhân tuỳ biến, lượt khách ghé, thích trang, liên kết mạng xã hội |
| [features/expression.md](features/expression.md) | F05 GIF (GIPHY), emoji riêng, sticker, nhạc (Spotify) |
| [features/guestbook.md](features/guestbook.md) | F06 Lưu bút |
| [features/radio.md](features/radio.md) | F07 LTT Radio Chủ nhật 20:00 |
| [features/achievements.md](features/achievements.md) | F08 Sự kiện, thành tựu, bảng xếp hạng độ hot |
| [features/settings-privacy.md](features/settings-privacy.md) | F09 Cài đặt và quyền riêng tư |
| [features/management.md](features/management.md) | F10 Mục Quản lý (mod, admin, acc lớp) |
| [features/public-web.md](features/public-web.md) | F11 Trang giới thiệu (landing), link công khai xem không cần đăng nhập, lời mời đăng ký |
| [features/levels.md](features/levels.md) | F12 XP, cấp độ, khoá tính năng theo cấp |

Tiện ích học đường (TKB, thầy cô, quán ăn), Khoảnh khắc, tin nhắn, story đã có trong Plan 2 §8.5–§8.7 và Plan 5; đặc tả này chỉ ghi phần thay đổi khi có.

## Quy ước viết

- Tiếng Việt cho nội dung; định danh kỹ thuật (khoá config, sự kiện, route, tên bảng) tiếng Anh theo D-025.
- Mỗi file dưới 200 dòng. Không chép lại plan: trỏ tới `Plan N §x`.
- Tính năng mới chưa có trong Plan 5 phải qua Feature RFC (skill `write-feature-rfc`) trước khi chia task; file đặc tả là đầu vào của RFC.
- Đổi đặc tả qua PR, cập nhật dòng "Cập nhật" ở đầu file.
