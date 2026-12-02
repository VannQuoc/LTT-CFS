# Checklist review (Plan 6 §4.3, §5)

## Đúng đắn
- Trường hợp biên: rỗng, quá dài, trùng, đồng thời, bị chặn, đã xoá, hết hạn (Plan 4 §14).
- Giao dịch đúng phạm vi; thao tác lặp lại an toàn (idempotent); múi giờ.

## Phân quyền
- Endpoint nào cũng kiểm tra cờ quyền đúng không gian; kiểm tra quyền sở hữu tài nguyên.
- Lọc dữ liệu theo trường người xem được thấy; người bị chặn không tương tác được.

## Ẩn danh và riêng tư
- Không trường nào lộ người đăng ẩn danh: API, sự kiện realtime, payload thông báo đẩy, log, lỗi trả về.
- Vị trí không vào DB hay log; nội dung hết hạn biến mất thật; không log dữ liệu nhạy cảm.

## Microservices
- Không đọc DB của service khác; sự kiện qua outbox; consumer idempotent và bỏ qua sự kiện cũ hơn trạng thái.
- Hợp đồng trong `packages/contracts` chỉ thêm, không phá.

## Hiệu năng
- Không N+1; có index cho truy vấn mới; phân trang con trỏ; không chặn event loop; payload gọn.
- Tăng RAM hay kết nối DB thì cập nhật ngân sách trong `ops/budgets/` kèm số đo (Plan 1 §4.4).

## Bảo mật
- Validate bằng Zod ở biên; không ghép chuỗi SQL; upload kiểm tra loại file thật; rate limit cho hành động dễ lạm dụng.
- Không bí mật trong code, log, cấu hình commit; biến môi trường chỉ đọc qua `env.ts`.

## Kiến trúc
- Đúng lớp domain / application / infrastructure / http; `domain` không import hạ tầng.
- Tính năng mới dùng điểm mở rộng thay vì thêm `if` theo loại vào lõi.
- Không hardcode tham số vận hành (config, tính năng, env theo Plan 3 §13).
- Không có khác biệt cách cài đặt theo hồ sơ máy (D-004).

## UI
- Theo design token, đúng font, một bộ icon, checklist chống "AI slop" (Plan 2 §2).
- Đủ 4 trạng thái; câu chữ theo bảng thuật ngữ; ảnh chụp 390/1280 sáng/tối có trong PR.

## Chống lách test (Plan 6 §5): gặp là gắn cờ để chủ dự án duyệt riêng
- Thêm `.skip`, `.only`, `xit`, `test.todo`, xoá file test, nới assertion.
- Hạ ngưỡng coverage, ngân sách hiệu năng, sửa cấu hình lint để bỏ qua lỗi.
- Thêm `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `any` không có lý do.
- Cập nhật snapshot hàng loạt; sửa tay file sinh tự động; thêm thư viện không có dòng lý do.

## Bằng chứng
- PR có issue, SHA base/head, lệnh và kết quả, bước bỏ qua và lý do, ảnh hoặc p95 nếu áp dụng, thư viện và phiên bản đã tra Context7.
