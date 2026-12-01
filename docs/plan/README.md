# Bộ kế hoạch LTT-CFS

> Trạng thái: **BẢN NHÁP v0.3 — chờ duyệt vòng 3**. Plan chỉ được chốt khi cả chủ dự án và Claude cùng duyệt.

**LTT Confession** (repo LTT-CFS) là mạng xã hội kiểu confession dành cho học sinh THPT (bắt đầu với THPT Lý Tự Trọng, ~1.500 học sinh), sau này mở rộng thành nhiều trường trên cùng một hệ thống.

| # | File | Nội dung |
|---|------|----------|
| 1 | [01-tong-quan-kien-truc.md](01-tong-quan-kien-truc.md) | Mục tiêu, kiến trúc microservices, danh sách service, giao tiếp, chọn công nghệ, nguyên tắc mở rộng tính năng, an toàn |
| 2 | [02-frontend-ui-ux.md](02-frontend-ui-ux.md) | Định hướng thẩm mỹ, quy tắc chống "AI slop", design system, quy trình duyệt thiết kế, Next.js, SEO, màn hình |
| 3 | [03-backend-windows-server.md](03-backend-windows-server.md) | Cấu trúc service, API, auth, thiết kế tính năng lõi, kỹ thuật hiệu năng, hạ tầng Windows → VM Ubuntu → Docker Swarm, scale, deploy |
| 4 | [04-database-ha-tang.md](04-database-ha-tang.md) | Database theo service, phân quyền kiểu Discord, nhóm kiểu VNOJ, sự kiện, presence/đồng bộ, Valkey, media, ma trận trường hợp biên |
| 5 | [05-roadmap.md](05-roadmap.md) | Giai đoạn và tiêu chí, điều phối AI agent |
| 6 | [06-qa-test-review-ci.md](06-qa-test-review-ci.md) | Tự kiểm tra, review chéo Claude ↔ Codex, chống lách test, CI/CD, chiến lược test |
| 7 | [07-agent-kit.md](07-agent-kit.md) | Bộ rule/skill/docs cho AI agent, đóng gói sau khi plan được duyệt |

Bản xem nhanh màu và font: [../design/explorations/brand-explorer.html](../design/explorations/brand-explorer.html)

## Thay đổi v0.2 → v0.3 (theo góp ý vòng 2)

| Chủ đề | v0.2 | v0.3 |
|---|---|---|
| Cách chạy | Native Windows (WinSW), không Docker | **Docker Swarm 1 node trong máy ảo Ubuntu trên Hyper-V** của VPS; WSL2 và native Windows là phương án dự phòng (Plan 1 §4.4) |
| Cache | Garnet | **Valkey 9** |
| Hiệu năng dài hạn | Viết lại bằng Go nếu cần | **Đường lên Rust** theo cách Discord: viết lại service nóng hoặc module napi-rs, chỉ khi có số đo |
| Quan sát | Seq trên VPS | **Grafana Cloud gói miễn phí** (tiết kiệm ~300–500 MB RAM) |
| Sao lưu | pg_dump + WAL bằng rclone | **pgBackRest** (khôi phục về thời điểm bất kỳ) lên B2 |
| Frontend plan | Rút gọn chi tiết màn hình | **Khôi phục đầy đủ** điểm mạnh v0.1 + §4 tách bạch bài thường và confession; tên **LTT Confession**; bản HTML xem màu/font |
| Backend plan | — | Thêm thiết kế thông báo (gộp, giới hạn push), rate limit GCRA, tìm kiếm, tắt êm khi deploy; chi tiết VM, mạng, image, secret |
| Database plan | — | **Ma trận trường hợp biên** (~70 tình huống) ở Plan 4 §14 |
| Điều phối | Vai trò + mẫu task | Kênh giao tiếp, nhịp với người (tóm tắt hằng ngày, gom câu hỏi), giới hạn 3 PR chờ duyệt, cổng duyệt, bàn giao, xử lý bất đồng, đo chất lượng từng agent |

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

## Các điểm cần chủ dự án chốt ở vòng 3

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| R1 | Chạy thử bước kiểm tra ảo hoá lồng (Plan 1 §4.4: cài Hyper-V, tạo thử VM Ubuntu) và báo kết quả | Nếu VM chạy được → cách A (máy ảo Ubuntu + Docker) |
| R2 | Chọn màu, font, kiểu thẻ confession trong bản HTML | Gửi lại dòng "Sao chép lựa chọn" |
| R3 | Danh sách ~10 service ở Plan 1 §3.3 đã ổn chưa? | Giữ như đề xuất |
| R4 | Giữ quy tắc tự làm mờ ảnh khoả thân/tình dục chờ mod xem? | **Giữ** |
| R5 | Backup lên Backblaze B2, log/metrics lên Grafana Cloud (cả hai gói miễn phí)? | **Có** |
| R6 | Tên miền chính thức? | Cần để cấu hình Cloudflare và email |
| R7 | (Tuỳ chọn) Có cân nhắc VPS Linux thay vì Windows không? | Không bắt buộc; Linux rẻ hơn và dư ~2 GB RAM, thiết kế Docker giữ nguyên |
