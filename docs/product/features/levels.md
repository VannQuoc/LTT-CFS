# F12 · XP và cấp độ

> Trạng thái: đề xuất, cần RFC (chủ dự án yêu cầu 07/12/2026) · Giai đoạn: P5+ (ghi XP có thể bật sớm hơn) · Service chủ: community (sổ XP, cấp độ), các service khác phát sự kiện · Bản mẫu: thẻ cấp độ ở `?s=profile`, `?s=menu`

## 1. Mục tiêu

Thưởng cho hoạt động tích cực bằng XP và cấp độ; một số tính năng cần đạt cấp nhất định mới mở, vừa tạo động lực vừa chống acc rác.

## 2. Kiếm XP

- **R1** XP ghi theo **sự kiện** của các service (đăng bài được duyệt, nhận cảm xúc, bình luận được thích, tham gia sự kiện, đạt thành tựu, đăng nhập theo chuỗi ngày, viết lưu bút). Mỗi nguồn XP là một mục registry `XpRule` (sự kiện, số XP, giới hạn ngày); không có `if` theo loại trong lõi.
- **R2** Số XP và giới hạn mỗi ngày là config (`xp.rules.<rule>.points`, `xp.rules.<rule>.dailyCap`), chỉnh được không cần deploy.
- **R3** Consumer idempotent theo id sự kiện (Plan 4 §6): phát lại không cộng hai lần.
- **R4** **Confession không cho XP trực tiếp cho người viết** ở thời điểm đăng hay khi được tương tác, vì XP tăng đột ngột ngay sau một confession hot sẽ lộ người viết. Đề xuất: không cho XP từ confession.
- **R5** Chống buff: tương tác từ acc dưới `community.antiAbuse.minAccountAgeDays`, từ cùng một người quá `xp.antiAbuse.maxFromSameActorPerDay` lần, hoặc bị gỡ vì vi phạm thì không tính; bài bị gỡ thì trừ lại XP của bài đó.

## 3. Cấp độ

- **R6** Cấp tính từ tổng XP theo công thức config `xp.levelCurve` (ví dụ `base × level^exponent`); client nhận sẵn `level`, `xpInLevel`, `xpForNext`, không tự tính.
- **R7** Hiện ở: hồ sơ (huy hiệu cấp nhỏ cạnh tên, thanh XP trên hồ sơ của mình), mục Tôi. Chủ trang ẩn được cấp với người khác (`privacy.showLevel`).
- **R8** Lên cấp: thông báo, hiệu ứng nhỏ (tắt khi giảm chuyển động), có thể trao thành tựu (F08 loại `activity`).
- **R9** Cấp độ khác thành tựu (F08) và huy hiệu xác minh (Plan 4): cấp đo mức hoạt động, không đo danh tính hay giải thưởng.

## 4. Khoá tính năng theo cấp

- **R10** Một khoá tính năng có thể khai báo điều kiện `minLevel` trong registry quyền theo cấp (`feature.<key>.minLevel`, config theo trường). Server kiểm tra ở endpoint; client chỉ hiện ổ khoá và "Đạt cấp N để mở".
- **R11** Không khoá theo cấp: báo cáo, chặn, cài đặt quyền riêng tư, gửi confession, nhắn tin cơ bản (Q19).
- **R12** Người có vai quản lý (mod, admin, người quản lý acc tổ chức) bỏ qua điều kiện cấp cho tính năng thuộc vai đó.

## 5. Dữ liệu và sự kiện

community: `xp_ledger(account_id, rule, source_event_id UNIQUE, points, created_at)`, `account_levels(account_id, total_xp, level, updated_at)` (read model). Sự kiện: `community.level.up.v1` (notification).

## 6. Khoá config

`xp.rules.*`, `xp.levelCurve`, `xp.antiAbuse.maxFromSameActorPerDay`, `feature.<key>.minLevel`. Tính năng: `xp`, `xp.levelGates`. Quyền riêng tư: `privacy.showLevel`.

## 7. Câu hỏi mở

Q19.
