# AGENTS.md — settings

API nội bộ P0 dùng quyền vận hành tạm thời theo Plan 3 §7.10. Định nghĩa
khoá và sự kiện ở `packages/contracts`. Chỉ service này được ghi `cfg`, `feat`
và `uprefs`. Đọc cấu hình sản phẩm qua NATS KV.

Ghi giá trị, lịch sử và outbox trong cùng giao dịch. Quay lại tạo phiên bản mới,
giữ nguyên lịch sử cũ. Dùng tombstone có version khi xoá giá trị ghi đè.
