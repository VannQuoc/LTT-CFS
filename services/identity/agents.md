# AGENTS.md — Identity

Giữ quy tắc thông tin xác thực trong domain và application. Adapter PostgreSQL
chỉ dùng DB của Identity. Chuyển lỗi sang mã an toàn tại biên của use case.
Không đưa mật khẩu, token, email đầy đủ hoặc tham số truy vấn vào log.
