# AGENTS.md — Service mẫu vàng

Các use case trong `src/modules/records/application` chỉ phụ thuộc quy tắc
domain và cổng do application khai báo. Adapters bao bọc giao dịch và không
đưa PostgreSQL, NATS hay HTTP vào domain. Test tích hợp chạy qua
`test:integration` bằng Testcontainers.
