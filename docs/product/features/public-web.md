# F11 · Trang giới thiệu, xem không cần đăng nhập, lời mời đăng ký

> Trạng thái: đề xuất (chủ dự án yêu cầu 07/12/2026) · Giai đoạn: P1 (hồ sơ, bài), confession công khai theo cài đặt trường · Service chủ: gateway (phiên khách, giới hạn), content, community · Bản mẫu: `?s=landing`, `?s=public` · Plan liên quan: Plan 2 §5 (trang công khai, ISR), §6 (SEO), Plan 4 §3 (phạm vi `public`)

## 1. Mục tiêu

Người nhận link (hồ sơ, bài, confession) mở ra xem được ngay, không phải đăng nhập. Thấy app thú vị trước, rồi mới được mời đăng ký hoặc đăng nhập, giống cách Facebook cho xem một phần.

## 1a. Trang giới thiệu (landing)

Route `/` khi chưa đăng nhập (đã đăng nhập thì chuyển tới `/feed`). Đây là trang duy nhất được **index** cùng tin trường công khai và quán ăn (Plan 2 §6), dựng tĩnh, preload font hiển thị.

| Khối | Nội dung |
|---|---|
| Header | Logo, liên kết neo (Tính năng, Confession, Radio) từ 900 px, Đăng nhập, Đăng ký |
| Hero | Dòng "chỉ dành cho học sinh và cựu học sinh Lý Tự Trọng", tiêu đề Fraunces, mô tả ngắn về tính năng (không quảng cáo ẩn danh), nút Google và Tạo tài khoản, link "Xem thử confession, không cần đăng nhập"; hình là các giấy note confession thật đang hot |
| Con số | Số confession, số thành viên, số lớp và CLB, số radio: lấy từ read model, cache theo `web.landing.statsTtlSec` |
| Đang hot | 3 confession công khai hot nhất (chỉ khi trường bật `confession.publicWeb`; tắt thì thay bằng tin trường công khai). Bấm vào mở trang khách |
| Tính năng | 6 thẻ: Confession, TKB và thầy cô, quán ăn, lưu bút, radio, thành tựu. Lấy từ registry tính năng đang bật, tính năng tắt thì không hiện |
| Radio | Skin tối riêng, đếm ngược tới số kế, nút gửi lời nhắn (mời đăng nhập) |
| An toàn | Duyệt trước khi đăng, giấu tên thật sự, báo cáo, quyền riêng tư; đặt dưới cùng, không phải thông điệp chính |
| Kết | Nút đăng ký lần hai, footer: quy tắc cộng đồng, quyền riêng tư, điều khoản, liên hệ |

- **R12** Mọi chữ trên landing là nội dung quản trị được (khoá `web.landing.*` hoặc trang nội dung), không viết cứng trong component.
- **R13** Không nhúng script theo dõi bên thứ ba; số liệu truy cập dùng thống kê nội bộ không định danh.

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

`web.guest.freeViews`, `web.guest.toastDelaySec`, `web.guest.toastMaxPerSession`, `web.guest.rateLimitPerMin`, `web.landing.statsTtlSec`, `web.landing.*` (chữ); theo trường: `confession.publicWeb` (tính năng, mặc định tắt). Quyền riêng tư: `privacy.profileVisibility` (public / school / followers).

## 6. Câu hỏi mở

Q18.
