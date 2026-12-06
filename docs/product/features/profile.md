# F04 · Trang cá nhân tuỳ biến, lượt ghé, thích trang

> Trạng thái: đề xuất · Giai đoạn: P1 phần cơ bản (ảnh, bio, bài); tuỳ biến sâu, lượt ghé, thích trang cần RFC · Service chủ: community (hồ sơ, lượt ghé, lượt thích), media (ảnh, banner) · Bản mẫu: `?s=profile` (nút "Bạn xem / Người khác xem"), `?s=customize` · Plan liên quan: Plan 2 §8.8

## 1. Mục tiêu

Trang cá nhân là "phòng riêng": tuỳ biến nhiều như Discord, nhưng cài đặt vẫn gọn như Facebook.

## 2. Thành phần

- **R1** Đầu trang: banner (ảnh hoặc màu), avatar có khung, tên hiển thị, `@handle`, nhãn khối và khoá (F01.R3), bio, đại từ (tuỳ chọn), trạng thái ngắn kèm emoji.
- **R2** Hàng số liệu: bài viết, người theo dõi, đang theo dõi, **lượt thích trang**.
- **R3** Nút khi người khác xem: Theo dõi, Nhắn tin, Thích trang (trái tim), "Viết lưu bút cho …" (F06), menu (chặn, báo cáo).
- **R4** Widget sắp xếp được (kéo thả trong `/settings/profile`): Đang nghe (F05), Thành tựu (F08), TKB hôm nay, Bài ghim, Lưu bút công khai, Ảnh. Mỗi widget là một mục registry widget hồ sơ; ẩn hiện từng widget.

## 3. Tuỳ biến

- **R5** Theme hồ sơ: màu nhấn, nền (màu phẳng, ảnh, hoặc gradient do người dùng chọn), font tên hiển thị trong bộ đã duyệt. Gradient và bóng chỉ trong vùng nội dung của hồ sơ, khung app giữ phẳng (Q06).
- **R6** Theme hồ sơ chỉ áp lên trang hồ sơ và thẻ hồ sơ thu nhỏ, không áp lên bài trong bảng tin.
- **R7** Kiểm tra độ tương phản khi lưu (WCAG AA cho chữ trên nền); không đạt thì cảnh báo và gợi ý màu.

## 4. Lượt khách ghé

- **R8** Mặc định **tắt** (`privacy.profileVisits`). Bật thì chủ trang thấy số lượt trong `profile.visits.windowDays` ngày và danh sách người ghé gần đây.
- **R9** Chỉ ghi lượt ghé khi **cả hai** bật tính năng. Người xem bật "Duyệt kín" thì không bị ghi (Q11).
- **R10** Không ghi lượt khi xem qua confession, tìm kiếm ẩn, hay khi người xem bị chặn. Mỗi người một lượt mỗi `profile.visits.dedupeHours` giờ.
- **R11** Dữ liệu lượt ghé xoá sau `profile.visits.retentionDays` (mặc định 30). Người khác không bao giờ thấy số lượt ghé trừ khi chủ trang chọn "Hiện công khai".

## 5. Thích trang

- **R12** Mỗi acc thích một trang một lần, bỏ thích được. Chủ trang nhận thông báo gộp (`profile.liked`, gộp theo giờ).
- **R13** Lượt thích trang là một hạng mục của bảng xếp hạng (F08), có chống buff (acc mới tạo dưới `community.antiAbuse.minAccountAgeDays` không tính).

## 6. Dữ liệu

| Dữ liệu | Service |
|---|---|
| `profile_theme` (JSON đã kiểm schema), thứ tự widget | community |
| `profile_visits(owner_id, visitor_id, last_at)` | community, TTL theo config |
| `profile_likes(owner_id, liker_id, created_at)` | community |

## 7. Khoá config

`profile.visits.windowDays`, `profile.visits.dedupeHours`, `profile.visits.retentionDays`, `community.antiAbuse.minAccountAgeDays`. Tính năng: `profile.customTheme`, `profile.visits`, `profile.likes`.

## 8. Câu hỏi mở

Q06, Q11.
