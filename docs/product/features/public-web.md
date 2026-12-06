# F11 · Xem không cần đăng nhập, lời mời đăng ký

> Trạng thái: đề xuất (chủ dự án yêu cầu 07/12/2026) · Giai đoạn: P1 (hồ sơ, bài), confession công khai theo cài đặt trường · Service chủ: gateway (phiên khách, giới hạn), content, community · Bản mẫu: `?s=public` · Plan liên quan: Plan 2 §5 (trang công khai, ISR), §6 (SEO), Plan 4 §3 (phạm vi `public`)

## 1. Mục tiêu

Người nhận link (hồ sơ, bài, confession) mở ra xem được ngay, không phải đăng nhập. Thấy app thú vị trước, rồi mới được mời đăng ký hoặc đăng nhập, giống cách Facebook cho xem một phần.

## 2. Link công khai

| Link | Xem được khi |
|---|---|
| `/u/[handle]` | Hồ sơ để công khai (`privacy.profileVisibility = public`). Khách thấy đầu trang, bio, liên kết mạng xã hội, cấp độ, thành tựu được chọn, và bài có phạm vi `public` toàn nền tảng |
| `/p/[id]` | Bài có phạm vi `public` toàn nền tảng; bài "trong trường", nhóm, bạn bè thì hiện màn mời đăng nhập |
| `/cfs/[school]/[number]` | Confession đã duyệt **và** trường bật `confession.publicWeb`; dùng số `#CFS` hoặc `public_id`, không bao giờ id nội bộ |
| `/tag/[tag]` | Chỉ bài công khai toàn nền tảng |

- **R1** Nút "Sao chép link" và chia sẻ hệ thống ở hồ sơ, bài, confession. Link mang ảnh xem trước Open Graph (`opengraph-image` đã có trong `apps/web`), ảnh xem trước confession không chứa gì ngoài nội dung, số và logo.
- **R2** Mọi trang khách vẫn `noindex` theo Plan 2 §6 (hồ sơ, bài, confession). Có thể xem nhưng không lên Google. Đổi điều này cần chủ dự án duyệt riêng.
- **R3** Trang khách dựng phía server (ISR hoặc SSR có cache ngắn), không cần phiên; dữ liệu chỉ gồm trường công khai. Nội dung bị gỡ hoặc đổi phạm vi thì xoá cache ngay (Plan 4 §15).

## 3. Lời mời đăng ký

- **R4** Khách xem tự do nội dung của link đã mở và cuộn thêm tối đa `web.guest.freeViews` mục (bài, confession, bình luận gốc).
- **R5** Toast mời nhẹ (không chặn) hiện sau `web.guest.toastDelaySec` giây hoặc khi cuộn qua nửa nội dung: "Vào LTT CFS để xem thêm confession của trường" + nút Đăng ký, Đăng nhập, đóng được. Hiện tối đa `web.guest.toastMaxPerSession` lần mỗi phiên.
- **R6** Sheet mời (chặn tạm thời) khi khách: bấm cảm xúc, bình luận, theo dõi, nhắn tin, thích trang, xem quá `web.guest.freeViews`. Sheet nói rõ lợi ích theo ngữ cảnh ("Đăng nhập để thả tim cho confession này") và nhớ hành động: đăng nhập xong quay lại đúng chỗ và thực hiện tiếp nếu còn hợp lệ.
- **R7** Không dùng mẹo ép buộc: không làm mờ nội dung đã cho xem, không chặn nút đóng, không đếm ngược giả.

## 4. An toàn và quyền riêng tư

- **R8** Khách không bao giờ thấy: lượt khách ghé, danh sách bạn bè, nhóm riêng, khối và khoá nếu `privacy.showCohort` không phải `everyone`, liên kết mạng xã hội để chế độ chỉ người đăng nhập.
- **R9** Gateway giới hạn tốc độ theo IP cho đường khách (`web.guest.rateLimitPerMin`) và chặn quét hàng loạt `/u/*`, `/cfs/*` (Turnstile khi nghi ngờ).
- **R10** Không ghi lượt khách ghé (F04) cho khách chưa đăng nhập; chỉ đếm tổng lượt xem ẩn danh nếu bật thống kê.
- **R11** Mặc định hồ sơ mới: `privacy.profileVisibility = school` (chỉ người đăng nhập trong trường). Người dùng tự chọn công khai; onboarding gợi ý bật kèm giải thích.

## 5. Khoá config

`web.guest.freeViews`, `web.guest.toastDelaySec`, `web.guest.toastMaxPerSession`, `web.guest.rateLimitPerMin`; theo trường: `confession.publicWeb` (tính năng, mặc định tắt). Quyền riêng tư: `privacy.profileVisibility` (public / school / followers).

## 6. Câu hỏi mở

Q18.
