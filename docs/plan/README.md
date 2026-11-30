# Bộ kế hoạch LTT-CFS

> Trạng thái: **BẢN NHÁP v0.1 — chờ duyệt**. Plan chỉ được chốt khi cả chủ dự án và Claude cùng duyệt.
> Mọi quyết định còn mở được đánh dấu `❓ CẦN CHỐT` trong từng file.

LTT-CFS là mạng xã hội kiểu confession dành cho học sinh THPT (bắt đầu với THPT Lý Tự Trọng, ~1.500 học sinh), sau này mở rộng thành nhiều trường trên cùng một hệ thống.

| # | File | Nội dung |
|---|------|----------|
| 1 | [01-tong-quan-kien-truc.md](01-tong-quan-kien-truc.md) | Mục tiêu, phạm vi, giả định, phân tích kiến trúc (monolith module hoá vs microservices), chọn công nghệ, an toàn và pháp lý |
| 2 | [02-frontend-ui-ux.md](02-frontend-ui-ux.md) | Danh sách màn hình, design system, mobile-first, PWA, realtime phía client, đường lên app native |
| 3 | [03-backend-windows-server.md](03-backend-windows-server.md) | Kiến trúc backend, cấu trúc module, vận hành trên Windows Server, chịu tải, băng thông, triển khai, giám sát, bảo trì |
| 4 | [04-database-ha-tang.md](04-database-ha-tang.md) | Mô hình dữ liệu, đa trường (multi-tenant), user/loại tài khoản/phân quyền, PostgreSQL, Redis-compatible cache, hàng đợi, lưu media, realtime, sao lưu |
| 5 | [05-roadmap.md](05-roadmap.md) | Các giai đoạn, tiêu chí hoàn thành từng giai đoạn, cách chia task cho AI agent |
| 6 | [06-qa-test-review-ci.md](06-qa-test-review-ci.md) | Chiến lược test, quy trình tự kiểm tra của agent, code review, CI/CD, tiêu chuẩn "Definition of Done" |

## Cách đọc

1. Đọc file 1 trước: nó chứa các quyết định nền tảng mà các file khác dựa vào.
2. File 5 (roadmap) là nơi biến các plan thành việc cụ thể theo thứ tự.
3. File 6 áp dụng cho mọi task, kể cả task do AI agent làm.

## Các quyết định cần chủ dự án chốt (tổng hợp)

| Mã | Câu hỏi | Đề xuất của Claude |
|----|---------|---------------------|
| Q1 | Stack backend: .NET 10 hay Node.js (NestJS)? | **.NET 10 (ASP.NET Core)** — chạy native tốt nhất trên Windows Server, ít RAM, SignalR cho realtime |
| Q2 | Cấu hình VPS "4-6" là 4 vCPU / 6 GB RAM? | Plan đang giả định 4 vCPU, 6 GB RAM, SSD ≥ 80 GB. 8 GB RAM sẽ thoải mái hơn |
| Q3 | Xác thực tài khoản theo số điện thoại (Nghị định 147/2024) — làm từ đầu hay sau? | Thiết kế sẵn, bật khi mở rộng ngoài nhóm thử nghiệm; cần anh kiểm tra nghĩa vụ pháp lý |
| Q4 | Chat ẩn danh ghép đôi: chỉ cho học sinh đã xác minh của trường? | **Có** — người lạ "ai cũng đăng ký được" không được ghép với học sinh |
| Q5 | Lưu ảnh/video trên Cloudflare R2 (gần như 0đ) hay ổ đĩa VPS? | **R2 + Cloudflare CDN**, có lớp trừu tượng để quay về ổ đĩa nếu cần |
| Q6 | Tên miền chính thức? | Chưa có — cần để cấu hình Cloudflare, email, PWA |
