# Bộ kế hoạch LTT-CFS

> Trạng thái: **BẢN NHÁP v0.4, chờ duyệt vòng 4**. Plan chỉ được chốt khi cả chủ dự án và Claude cùng duyệt.

**LTT Confession** (repo LTT-CFS) là mạng xã hội kiểu confession dành cho học sinh THPT (bắt đầu với THPT Lý Tự Trọng, ~1.500 học sinh), sau này mở rộng thành nhiều trường trên cùng một hệ thống.

| # | File | Nội dung |
|---|------|----------|
| 1 | [01-tong-quan-kien-truc.md](01-tong-quan-kien-truc.md) | Mục tiêu, kiến trúc microservices, danh sách service, giao tiếp, chọn công nghệ, nguyên tắc mở rộng tính năng, an toàn |
| 2 | [02-frontend-ui-ux.md](02-frontend-ui-ux.md) | Định hướng thẩm mỹ, quy tắc chống "AI slop", design system, quy trình duyệt thiết kế, Next.js, SEO, màn hình |
| 3 | [03-backend-va-trien-khai.md](03-backend-va-trien-khai.md) | Cấu trúc service, API, auth, thiết kế tính năng lõi (kể cả nội dung nhạy cảm), kỹ thuật hiệu năng, hạ tầng VPS Linux + staging Windows, scale, deploy, chuyển máy |
| 4 | [04-database-ha-tang.md](04-database-ha-tang.md) | Database theo service, phân quyền kiểu Discord, nhóm kiểu VNOJ, sự kiện, presence/đồng bộ, Valkey, media, ma trận trường hợp biên |
| 5 | [05-roadmap.md](05-roadmap.md) | Giai đoạn và tiêu chí, điều phối AI agent |
| 6 | [06-qa-test-review-ci.md](06-qa-test-review-ci.md) | Tự kiểm tra, review chéo Claude ↔ Codex, chống lách test, CI/CD, chiến lược test |
| 7 | [07-agent-kit.md](07-agent-kit.md) | Bộ rule/skill/docs cho AI agent, đóng gói sau khi plan được duyệt |

Bản xem nhanh màu và font (mở sẵn lựa chọn đã chốt): [../design/explorations/brand-explorer.html](../design/explorations/brand-explorer.html)

## Quyết định vòng 4 (trả lời R1–R7, ngày 02/12/2026)

| Mã | Câu trả lời | Đưa vào plan |
|---|---|---|
| R1, R7 | Sẵn sàng thuê thêm VPS Linux nếu chuyển qua lại giữa hai hệ điều hành không gặp vấn đề | **Production trên VPS Linux** (Docker chạy thẳng, không cần ảo hoá lồng), VPS Windows làm staging và dự phòng nguội; yêu cầu VPS, công cụ, cloudflared, 7 quy tắc chạy được trên cả hai máy (Plan 1 §4.4, Plan 3 §7, §11) |
| R2 | Xanh đồng phục + Lexend + San Francisco, sáng/tối, thẻ confession nhiều màu | Token màu chốt; **Lexend cho tiêu đề, font hệ thống cho thân bài** (hiện SF trên máy Apple, vì Apple không cho nhúng SF làm web font) (Plan 2 §3.1, §3.2) |
| R3 | Danh sách service tạm ổn | Giữ nguyên, xem lại khi có số đo |
| R4 | Bật tắt được, người khác thấy cảnh báo ảnh nhạy cảm như Facebook | Ba mức `none` / `sensitive` (mờ + cảnh báo + "Xem ảnh") / `restricted` (ẩn chờ mod); công tắc cho trường và cho từng người (Plan 3 §5.16, Plan 2 §3.10, Plan 4 §5, §14.6) |
| R5 | Đồng ý B2 + Grafana Cloud | Giữ |
| R6 | Dự kiến `lttcfs.xyz` | Ghi vào plan; lưu ý email cho tên miền mới (Plan 3 §4.1) |

## Thay đổi v0.3 → v0.4

| Chủ đề | v0.3 | v0.4 |
|---|---|---|
| Máy chủ | Máy ảo Ubuntu trên Hyper-V của VPS Windows | **VPS Linux cho production**, VPS Windows cho staging + dự phòng nguội; RAM dư tăng từ ~1,2 GB lên ~2,7 GB |
| Chuyển máy | — | Quy tắc chạy được trên cả hai hệ điều hành, runbook chuyển máy không đổi DNS (nhiều connector Cloudflare Tunnel), diễn tập mỗi giai đoạn, job CI `portability` |
| Dựng máy | Script Hyper-V + VM | `ops/hosts/linux/bootstrap.sh` + `verify.sh` (11 bước), lưu ý cổng Docker đi vòng qua `ufw` |
| Thương hiệu | 7 hướng màu × 6 font để chọn | Chốt Xanh đồng phục, Lexend + font hệ thống, thẻ nhiều màu; huy hiệu xác minh dùng `accent-ink` |
| Ảnh nhạy cảm | Tự làm mờ và ẩn chờ mod | Cảnh báo kiểu Facebook, ba mức, các công tắc, không tải ảnh thật trước khi bấm, danh sách chặn theo hash |
| File | `03-backend-windows-server.md` | Đổi tên thành `03-backend-va-trien-khai.md` |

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

## Các điểm cần chủ dự án chốt ở vòng 4

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| S1 | VPS Windows giữ làm staging + máy dự phòng, hay ngừng thuê khi đã có VPS Linux? | **Giữ** nếu chi phí chấp nhận được: có chỗ thử trước khi lên production và có máy thay thế khi VPS Linux hỏng |
| S2 | Thân bài dùng font hệ thống (SF trên máy Apple, Roboto/Segoe UI trên máy khác) hay Inter để mọi máy giống nhau? | **Font hệ thống**: không tốn byte tải, cảm giác như app gốc trên từng máy |
| S3 | Ảnh khoả thân/tình dục rõ ràng bị ẩn chờ mod (không chỉ cảnh báo), đồng ý không? | **Đồng ý**: phần lớn người dùng dưới 18 tuổi, Facebook cũng gỡ loại ảnh này |
| S4 | Cho phép tạo nhánh `main` (một commit README) để mở PR cho bộ plan? | Có |
| S5 | Còn góp ý nào khác không, hay duyệt v0.4 để chuyển sang ghi ADR và đóng gói agent kit (Plan 7)? | Duyệt khi S1–S3 đã rõ |

