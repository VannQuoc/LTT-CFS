# F08 · Sự kiện, thành tựu, bảng xếp hạng độ hot

> Trạng thái: đề xuất, cần RFC · Giai đoạn: P5+ · Service chủ: community (sự kiện, thành tựu), content (điểm độ hot, read model bảng xếp hạng) · Bản mẫu: `?s=leaderboard` (tab Bảng xếp hạng / Thành tựu), widget Thành tựu ở `?s=profile`

## 1. Mục tiêu

Ghi nhận những gì học sinh làm ở trường (tham gia sự kiện, đạt giải, hoạt động tích cực) bằng thành tựu hiện trên hồ sơ. Bảng xếp hạng cho thấy cái gì đang hot.

## 2. Sự kiện và thành tựu

- **R1** Acc tổ chức có quyền mới `MANAGE_EVENTS` tạo sự kiện (tên, thời gian, địa điểm, mô tả, thành tựu trao kèm). Người dùng bấm Tham gia; check-in bằng mã QR tại chỗ hoặc người quản lý xác nhận danh sách.
- **R2** Loại thành tựu là registry: `event-participation`, `event-award` (người quản lý trao), `activity` (hệ thống trao theo quy tắc, ví dụ 30 ngày liên tiếp có hoạt động). Không có `if` theo loại trong lõi.
- **R3** Thành tựu có cấp (đồng, bạc, vàng) hoặc tiến độ (`3/5`). Hồ sơ hiện tối đa `achievements.profileSlots` thành tựu do chủ trang chọn.
- **R4** Không tự trao cho mình; người quản lý trao có nhật ký, thu hồi được (Q14).
- **R5** Thành tựu khác **huy hiệu xác minh** (Plan 4): huy hiệu nói "là ai", thành tựu nói "đã làm gì".

## 3. Độ hot và bảng xếp hạng

- **R6** Điểm độ hot của bài: tổng có trọng số của cảm xúc, bình luận, chia sẻ, lưu, giảm theo thời gian (half-life `hot.halfLifeHours`). Trọng số là config. Chống buff: bỏ tương tác của acc dưới `community.antiAbuse.minAccountAgeDays` ngày, giới hạn mỗi người một lượt tính trên một bài, bỏ tương tác từ cụm acc cùng thiết bị khi có tín hiệu.
- **R7** Hạng mục: Bài hot, Confession hot (theo số `#CFS`, không tên), Trang được thích (F04.R13), Lớp sôi nổi (theo nhóm lớp). Khoảng: tuần, tháng, năm học.
- **R8** Read model tính lại theo lịch `hot.recomputeCron`, lưu top `leaderboard.size` mỗi hạng mục; không tính khi người dùng mở trang.
- **R9** Người tắt `privacy.showOnLeaderboard` không xuất hiện; vị trí của họ được bỏ qua, không để trống.
- **R10** Có thể trao thành tựu theo bảng xếp hạng (ví dụ top 3 tuần) qua loại `activity`.

## 4. Dữ liệu và sự kiện

community: `events`, `event_participants`, `achievement_types`, `account_achievements`. content: `post_hot_scores`, `leaderboard_snapshots`. Sự kiện: `community.achievement.granted.v1` (notification báo, hồ sơ cập nhật), `community.event.created.v1`.

## 5. Khoá config

`hot.halfLifeHours`, `hot.weights.*`, `hot.recomputeCron`, `leaderboard.size`, `achievements.profileSlots`, `community.antiAbuse.minAccountAgeDays`. Tính năng: `events`, `achievements`, `leaderboard`.

## 6. Câu hỏi mở

Q12, Q14.
