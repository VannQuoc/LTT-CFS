# Bộ kế hoạch LTT-CFS

> Trạng thái: **BẢN NHÁP v0.2 — chờ duyệt vòng 2**. Plan chỉ được chốt khi cả chủ dự án và Claude cùng duyệt.

LTT-CFS là mạng xã hội kiểu confession dành cho học sinh THPT (bắt đầu với THPT Lý Tự Trọng, ~1.500 học sinh), sau này mở rộng thành nhiều trường trên cùng một hệ thống.

| # | File | Nội dung |
|---|------|----------|
| 1 | [01-tong-quan-kien-truc.md](01-tong-quan-kien-truc.md) | Mục tiêu, kiến trúc microservices, danh sách service, giao tiếp, chọn công nghệ, nguyên tắc mở rộng tính năng, an toàn |
| 2 | [02-frontend-ui-ux.md](02-frontend-ui-ux.md) | Định hướng thẩm mỹ, quy tắc chống "AI slop", design system, quy trình duyệt thiết kế, Next.js, SEO, màn hình |
| 3 | [03-backend-windows-server.md](03-backend-windows-server.md) | Cấu trúc service, API, auth, thiết kế tính năng lõi, kỹ thuật hiệu năng, vận hành Windows, scale, deploy |
| 4 | [04-database-ha-tang.md](04-database-ha-tang.md) | Database theo service, phân quyền kiểu Discord, nhóm kiểu VNOJ, sự kiện, presence/đồng bộ, Garnet, media |
| 5 | [05-roadmap.md](05-roadmap.md) | Giai đoạn và tiêu chí, điều phối AI agent |
| 6 | [06-qa-test-review-ci.md](06-qa-test-review-ci.md) | Tự kiểm tra, review chéo Claude ↔ Codex, chống lách test, CI/CD, chiến lược test |
| 7 | [07-agent-kit.md](07-agent-kit.md) | **Mới**: bộ rule/skill/docs cho AI agent, đóng gói sau khi plan được duyệt |

## Thay đổi v0.1 → v0.2 (theo góp ý vòng 1)

| Chủ đề | v0.1 | v0.2 |
|---|---|---|
| Kiến trúc | Monolith module hoá | **Microservices thô (~10 service)**, NATS JetStream, mỗi service một DB |
| Backend | .NET 10 | **Node.js 26 LTS + NestJS 12**; realtime bằng **uWebSockets.js** |
| Frontend | React + Vite | **Next.js 16**, SEO cơ bản cho trang công khai |
| UI/UX | Design system sơ lược | Định hướng thẩm mỹ, **quy tắc chống "AI slop"**, token chi tiết, quy trình duyệt thiết kế |
| Pháp lý | Có phần Nghị định 13/147 | **Bỏ**, chỉ giữ nguyên tắc riêng tư/an toàn cơ bản |
| Kiểm duyệt | Duyệt confession trước | **Đăng ngay, xử lý khi có báo cáo** (có công tắc duyệt trước theo trường) |
| Auth | Email, (SĐT OTP) | Email + Google, **OTP email bật/tắt**, SĐT chỉ là thông tin, SMTP tên miền hoặc dịch vụ rẻ |
| Phân quyền | RBAC có phạm vi | **Kiểu Discord**: role / tag / huy hiệu / ghi đè theo không gian; **nhóm kiểu VNOJ** (feed công khai + feed chỉ thành viên) |
| Presence/đồng bộ | Sơ lược | Nghiên cứu Slack, Discord, WhatsApp, Telegram → đăng ký presence theo màn hình, đồng bộ `pts` |
| Media | R2 | R2 + kho phụ hợp lệ (B2…), **không gom nhiều tài khoản Cloudflare** (vi phạm điều khoản) |
| Mã hoá, phụ huynh, ảnh thẻ | Có | **Bỏ** / để sau |
| AI agent | Mẫu task | Vai trò, review chéo Claude ↔ Codex, chống lách test, **Plan 7 agent kit** |

## Các điểm cần chủ dự án chốt ở vòng 2

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| R1 | Danh sách ~10 service ở Plan 1 §3.3 đã hợp lý chưa (có muốn tách/gộp gì)? | Giữ như đề xuất |
| R2 | Reverse proxy: Caddy hay IIS? | **Caddy** (cấu hình nằm trong repo, đơn giản cho agent); IIS nếu anh muốn dùng thứ đã quen |
| R3 | Quy tắc duy nhất bật mặc định: tự làm mờ ảnh khoả thân/tình dục chờ mod xem — giữ không? | **Giữ** (Plan 1 §6) |
| R4 | Font: Be Vietnam Pro (tự host) hay font hệ thống? | Dựng mẫu cả hai rồi chọn; nghiêng về **Be Vietnam Pro** |
| R5 | Backup lên Backblaze B2 (10 GB miễn phí, khác nhà cung cấp với media)? | **Có** |
| R6 | Tên miền chính thức? | Cần để cấu hình Cloudflare/email |
