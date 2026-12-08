# AGENTS.md — settings

Tuyến quản trị và cài đặt dùng JWT. Settings xác minh quyền qua Identity hoặc
Community. Định nghĩa khoá và sự kiện ở `packages/contracts`. Chỉ Settings ghi
`cfg`, `feat` và `uprefs`. Đọc cấu hình sản phẩm qua NATS KV.

Ghi giá trị, lịch sử và outbox trong cùng giao dịch. Quay lại tạo phiên bản mới,
giữ nguyên lịch sử cũ. Dùng tombstone có version khi xoá giá trị ghi đè.
