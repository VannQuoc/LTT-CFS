# F10 · Mục Quản lý

> Trạng thái: đề xuất · Giai đoạn: P1 (khung), chi tiết theo từng tính năng · Service chủ: moderation (hàng chờ, báo cáo), community (acc tổ chức, vai, quyền) · Bản mẫu: khối "Quản lý" ở `?s=menu`, `?s=mod` · Plan liên quan: Plan 2 §8.9, §8.11; `docs/api/community.md`

## 1. Mục tiêu

Một lối vào duy nhất, dễ thấy, cho mọi việc quản lý: mod, admin trường, người quản lý acc lớp, CLB. Chỉ hiện với người có ít nhất một vai.

## 2. Cấu trúc

- **R1** Đầu trang: danh sách acc tôi quản lý (giống F01.R7) với số việc chờ; chọn một acc để đóng vai ngay.
- **R2** Các thẻ việc, chỉ hiện khi có quyền tương ứng:
  - Hàng chờ confession (duyệt, từ chối, ghi chú).
  - Báo cáo nội dung và người dùng.
  - Thành viên và yêu cầu vào nhóm.
  - Vai và quyền (role, cờ quyền).
  - Bộ emoji và sticker (`MANAGE_EMOJI`, F05).
  - Sự kiện và thành tựu (`MANAGE_EVENTS`, F08).
  - Radio: lời nhắn, kịch bản (F07).
  - Cài đặt trường (admin trường), tình trạng hệ thống (admin hệ thống, Plan 2 §8.11).
- **R3** Mỗi thẻ là một mục registry "mục quản lý" khai báo cờ quyền cần có; menu tự lọc theo quyền. Server vẫn kiểm tra quyền ở từng endpoint.
- **R4** Thao tác nhạy cảm (xem danh tính người viết confession, thu hồi vai, xoá hàng loạt) cần xác nhận lại và ghi nhật ký kiểm toán.
- **R5** Bảng điều khiển chi tiết cho mod và admin làm kỹ ở vòng sau; vòng này chỉ chốt lối vào và cấu trúc.

## 3. Quyền mới (thêm bit, không đổi bit cũ)

`MANAGE_EMOJI`, `MANAGE_EVENTS`, `MANAGE_RADIO`. Khai báo trong registry quyền của community; contract chỉ thêm.
