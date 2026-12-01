# Plan 1 — Tổng quan và kiến trúc hệ thống

> Trạng thái: BẢN NHÁP **v0.3** · Ngày: 2026-12-01
> v0.2: chuyển sang **microservices + Node.js**, frontend **Next.js**, bỏ phần pháp lý, kiểm duyệt theo hướng **xử lý khi có báo cáo**, thêm nguyên tắc mở rộng tính năng.
> v0.3: **chạy toàn bộ bằng Docker** trong một máy ảo Linux trên VPS Windows (§4.4); Garnet đổi thành **Valkey**; thêm **đường lên Rust** cho phần nóng (§4.1).

## 1. Mục tiêu

Mạng xã hội riêng cho học sinh THPT, lấy confession làm hạt nhân, kèm tiện ích học đường. Hệ thống phải:

- **Lõi thật vững**: tài khoản, nhóm/phân quyền, bài viết, feed, nhắn tin, realtime phải đúng và nhanh ngay từ đầu, vì mọi tính năng sau xây trên đó.
- **Tối ưu đến mức "cực đoan"** để chạy tốt trên VPS Windows 4 vCPU / 6 GB, không giải quyết vấn đề bằng cách nâng phần cứng.
- **Mở rộng tính năng không chồng chéo**: thêm tính năng mới là thêm module/service theo khuôn có sẵn, không sửa lung tung phần lõi.
- **Chuẩn production**: kiến trúc microservices, quan sát được (log/metrics/trace), deploy không downtime, sao lưu và khôi phục đã diễn tập.
- **Dễ giao việc cho AI agent** (Claude, Codex): ranh giới service rõ, hợp đồng (contract) có kiểu, quy ước chặt, CI bắt lỗi trước khi người duyệt.

### Không phải mục tiêu giai đoạn đầu
- Gọi thoại/video, livestream.
- Thuật toán gợi ý phức tạp.
- Chống chụp màn hình tuyệt đối trên web (không thể về mặt kỹ thuật).

## 2. Giả định đã chốt

| Hạng mục | Giá trị |
|---|---|
| Người dùng | 1 trường (~1.500 học sinh), ra mắt 5–10 người quen; sau này nhiều trường trên 1 hệ thống |
| Tải để thiết kế | ~900 hoạt động/ngày, đỉnh 300–500 online, ~100 request/giây, 500 kết nối WebSocket |
| Server | 1 VPS Windows Server (KVM, AMD EPYC 7V12), **4 vCPU / 6 GB RAM**, CPU báo hỗ trợ ảo hoá → **chạy Docker trong máy ảo Linux** (cần kiểm tra ảo hoá lồng, §4.4) |
| Ngân sách | Gần 0đ ngoài tiền VPS; đã có Cloudflare R2 (gói free 10 GB) |
| Đội ngũ | Chủ dự án (senior, quen production Windows) + AI agent (Claude, Codex) |
| Nền tảng | Web (Next.js, có SEO cơ bản) trước; app native iOS/Android (React Native) sau |
| Pháp lý | Tạm thời không làm phần tuân thủ pháp lý; vẫn giữ các nguyên tắc riêng tư và an toàn cơ bản (§6) |

## 3. Kiến trúc: microservices

### 3.1. Nhận định thẳng thắn (ghi một lần)

Microservices là lựa chọn của anh và là chuẩn của các hệ thống lớn, nên plan đi theo hướng này. Em ghi lại ba cái giá phải trả để thiết kế bù cho chúng:

1. **RAM**: mỗi service là một process Node (~70–120 MB). → Bù bằng cách chia service **thô (coarse-grained)**, khoảng 10 service theo miền nghiệp vụ, không chia vụn thành vài chục service.
2. **Độ phức tạp phân tán**: gọi qua mạng, dữ liệu nhất quán dần (eventual consistency), lỗi từng phần. → Bù bằng **outbox + message broker có đảm bảo giao nhận**, hợp đồng có kiểu, idempotency bắt buộc, trace xuyên service.
3. **Vận hành nhiều process**. → Bù bằng **Docker**: mỗi service một image, khai báo toàn bộ hệ thống trong một file stack, Docker Swarm lo khởi động lại, health check, cập nhật lần lượt không downtime và quay lui.

Dù vậy, microservices mang lại đúng thứ anh muốn: **mỗi service độc lập, deploy riêng, scale riêng, tách sang máy khác khi đông**, và ranh giới cứng giúp AI agent không làm rối code của nhau.

### 3.2. Sơ đồ tổng thể

```
                          Người dùng (web / app native sau này)
                                        │
                              ┌─────────▼─────────┐
                              │    Cloudflare     │ DNS, TLS, chống DDoS, cache (gói Free)
                              └──┬─────────────┬──┘
                ảnh/video (CDN)  │             │  HTML + API + WebSocket (qua Cloudflare Tunnel, không mở cổng vào)
   ┌─────────────────────────────▼─┐   ┌───────▼──────────── VPS Windows Server (host) ─────────────────────────┐
   │ Cloudflare R2                  │   │  Chỉ chạy Hyper-V + công cụ quản trị (Tailscale)                      │
   │ (media, vòng đời tự xoá)       │   │  ┌──────────────── Máy ảo Ubuntu Server LTS (tự khởi động) ─────────┐ │
   └────────────────────────────────┘   │  │  Docker Engine, chế độ Swarm 1 node                               │ │
                ▲ upload trực tiếp      │  │                                                                    │ │
                │ bằng URL đã ký        │  │  cloudflared ─► Caddy ─┬─► web (Next.js)                           │ │
                                        │  │                        ├─► gateway ──HTTP nội bộ──┐                │ │
                                        │  │                        └─► realtime (uWS)         │                │ │
                                        │  │        ┌──────────┬──────────┬─────────┬─────────┴─┬──────────┐    │ │
                                        │  │     identity  community  content  messaging   media  notification │ │
                                        │  │               moderation  campus                                   │ │
                                        │  │        └──────────┴─────┬────┴─────────┴───────────┴──────────┘    │ │
                                        │  │   PostgreSQL 18 ◄───────┼──────► NATS JetStream     Valkey         │ │
                                        │  │   (mỗi service 1 DB)    │        (sự kiện, job)     (cache,        │ │
                                        │  │                         │                           presence)      │ │
                                        │  └────────────────────────────────────────────────────────────────────┘ │
                                        └─────────────────────────────────────────────────────────────────────────┘
```

### 3.3. Danh sách service

| Service | Trách nhiệm | Giai đoạn |
|---|---|---|
| `web` | Next.js: trang công khai có SEO (giới thiệu, tin trường, quán ăn) + giao diện app | P1 |
| `gateway` | Điểm vào duy nhất của API: xác thực token, rate limit, định tuyến, gộp dữ liệu (BFF) cho client | P1 |
| `identity` | Đăng ký, đăng nhập, Google, OTP email, refresh token, phiên, thiết bị | P1 |
| `community` | Hồ sơ, loại tài khoản, **nhóm** (trường/khối/lớp/CLB), thành viên, **role, tag, huy hiệu xác minh, quyền**, theo dõi/bạn bè/chặn | P1 |
| `content` | Bài viết, bình luận, reaction, confession, feed, story, bài tự xoá | P1 (story: P3) |
| `media` | Phiếu upload, xử lý ảnh/video, phân phối, xoá, nhiều kho lưu trữ | P1 |
| `notification` | Thông báo trong app, Web Push, email (SMTP) | P1 |
| `moderation` | Báo cáo, hàng đợi xử lý, xử phạt, bộ lọc, nhật ký kiểm toán | P1 |
| `messaging` | Hội thoại 1-1/nhóm, tin nhắn, trạng thái đã xem, ảnh xem một lần, streak | P2 |
| `realtime` | Giữ kết nối WebSocket, online/presence, đang gõ, đẩy sự kiện tới client | P2 |
| `campus` | Tin trường (gồm crawler), thời khoá biểu, đánh giá giáo viên, quán ăn/bản đồ | P4 |
| `match` | Ghép đôi ẩn danh, đồng ý hiện danh tính | Sau P4 |
| `location` | Vị trí bạn bè | Sau P4 |

Quy tắc chia service: **một service sở hữu một nhóm dữ liệu và các quy tắc nghiệp vụ trên dữ liệu đó**. Service khác muốn dữ liệu thì gọi API hoặc giữ bản sao chỉ-đọc cập nhật qua sự kiện, **không bao giờ đọc thẳng DB của service khác**.

### 3.4. Giao tiếp giữa các service

| Kiểu | Dùng khi | Công nghệ |
|---|---|---|
| **Đồng bộ (request/response)** | Cần câu trả lời ngay: gateway gọi service, kiểm tra quyền | HTTP nội bộ qua `undici` (keep-alive, pool), client có kiểu sinh từ `packages/contracts` |
| **Bất đồng bộ (sự kiện)** | Hiệu ứng phụ: bài bị xoá → xoá media, gửi thông báo, cập nhật feed | **NATS JetStream** (lưu bền, phát lại, consumer group), qua **transactional outbox** |
| **Đẩy tới client** | Tin nhắn mới, thông báo, online | Service phát sự kiện → `realtime` nhận → đẩy qua WebSocket |

Vì sao **NATS JetStream** mà không phải Kafka hay RabbitMQ:
- Image Docker chính thức, một tiến trình, RAM vài chục MB.
- Có cả pub/sub nhanh (cho realtime) lẫn stream lưu bền (cho sự kiện nghiệp vụ, hàng đợi job), request/reply.
- Kafka cần JVM, tối thiểu 1–2 GB RAM, vận hành nặng — quá mức cho hệ thống này. Nếu sau này cần phân tích luồng sự kiện cực lớn mới cân nhắc.

### 3.5. Dữ liệu
- Một cụm PostgreSQL, **mỗi service một database riêng** (đúng nguyên tắc microservices, không thể join chéo service). Khi cần tách service sang máy khác, chỉ cần chuyển database của nó.
- **Valkey** (bản fork mã nguồn mở của Redis do Linux Foundation quản lý, giấy phép BSD) cho cache, presence, rate limit, hàng chờ ghép đôi. v0.2 chọn Garnet chỉ vì Redis không có bản Windows; nay chạy Linux trong Docker thì Valkey là lựa chọn chuẩn, dùng được ngay các thư viện Redis phổ biến cho Node (ioredis, node-redis).
- Chi tiết ở Plan 4.

## 4. Chọn công nghệ

### 4.1. Backend: Node.js — và câu hỏi "có cái nào mạnh hơn không?"

Các hệ thống lớn thực tế **dùng nhiều ngôn ngữ**, mỗi phần chọn công cụ hợp nhất:

| Công ty | Công nghệ chính ở phần realtime/backend | Ghi chú |
|---|---|---|
| WhatsApp | Erlang/BEAM | Hàng triệu kết nối mỗi máy nhờ tối ưu cực đoan |
| Discord | Elixir (gateway), Rust (phần nóng), Python (API) | Chuyển sang Rust ở những chỗ cần hiệu năng cao |
| Uber, Twitch | Go | Service mạng hiệu năng cao |
| Netflix, PayPal, LinkedIn (một phần) | Node.js | Tầng API/BFF, nặng I/O |
| Telegram | C++ | Server tự viết |

So sánh cho dự án này:

| Tiêu chí | **Node.js (TypeScript)** | Go | Rust | Bun |
|---|---|---|---|---|
| Hiệu năng I/O (API, WebSocket) | Tốt; rất tốt khi dùng uWebSockets.js cho realtime | Rất tốt | Xuất sắc | Tốt |
| RAM mỗi process | ~70–120 MB | ~15–40 MB | ~5–20 MB | ~50–90 MB |
| Tốc độ phát triển, thư viện, tài liệu | **Nhiều nhất** | Tốt | Chậm hơn | Đang lớn |
| AI agent viết đúng | **Rất tốt** | Tốt | Trung bình | Tốt (nhưng ít dữ liệu hơn) |
| Chạy production trên Windows | Ổn định | Ổn định | Ổn định | Còn mới, ít người chạy production trên Windows |
| Dùng chung code với Next.js / React Native | **Có** (một ngôn ngữ cho toàn bộ) | Không | Không | Có |

**Đề xuất**: **Node.js + TypeScript cho toàn bộ hệ thống ở giai đoạn đầu**, vì đúng như anh nói: hệ sinh thái lớn nhất, AI agent viết tốt nhất, một ngôn ngữ cho backend + web + app. Chỗ duy nhất cần hiệu năng mạng cao là `realtime`, dùng **uWebSockets.js** (lõi C++, nhanh và ít RAM hơn nhiều so với Socket.IO/ws). Nếu đo thực tế thấy một service nóng nào đó vượt khả năng Node, kiến trúc microservices cho phép **viết lại riêng service đó bằng Go** mà không ảnh hưởng phần còn lại.

#### Đường lên Rust (theo cách Discord làm)

Discord không viết lại cả hệ thống bằng Rust. Họ làm hai việc cụ thể:
- Viết lại **một service** bị giật độ trễ do bộ dọn rác (Read States, từ Go sang Rust, năm 2020): độ trễ ổn định hơn và dùng ít tài nguyên hơn.
- Viết **phần tính toán nóng** bằng Rust rồi gọi từ ngôn ngữ chính (Elixir gọi Rust qua NIF để sắp xếp danh sách thành viên cho server hàng triệu người, năm 2019).

Áp dụng cho LTT-CFS:

| Cách | Khi nào | Công cụ |
|---|---|---|
| **Viết lại cả một service bằng Rust** | Service nóng, độ trễ p99 bị giật do GC hoặc RAM/kết nối vượt ngân sách sau khi đã tối ưu Node | axum + tokio, async-nats, sqlx; image Docker riêng |
| **Module Rust gọi từ Node** | Một hàm tính toán nặng trong service Node (ví dụ xếp hạng feed, xử lý văn bản lớn) | napi-rs (thư viện native cho Node) |

Ứng viên theo thứ tự: `realtime` (giữ kết nối, presence), bộ gộp số đếm/đã xem, bộ dựng timeline feed. Điều kiện để làm được ngay từ bây giờ: hợp đồng (`packages/contracts`) xuất ra **JSON Schema** để sinh kiểu dữ liệu cho Rust; giao tiếp chỉ qua HTTP/NATS; Docker cho phép mỗi service dùng ngôn ngữ riêng. **Chỉ viết lại khi có số đo chứng minh**, vì Rust tốn thời gian phát triển hơn và AI agent viết Rust chậm hơn TypeScript.

### 4.2. Frontend: Next.js — và câu hỏi "Vite + TypeScript có lỗi thời không?"

- **TypeScript không lỗi thời**: nó là tiêu chuẩn hiện nay, Next.js cũng dùng TypeScript.
- **Vite cũng không lỗi thời** (vẫn là công cụ build phổ biến nhất cho SPA). Lý do v0.1 chọn Vite là để không tốn RAM server cho SSR.
- Vì anh cần **SEO cơ bản** và giao diện hiện đại, **Next.js (App Router, React Server Components)** là lựa chọn đúng: trang công khai được render sẵn cho Google, phần app vẫn mượt như SPA. Chi phí: thêm một process Node ~200–300 MB RAM, chấp nhận được.
- Nguyên tắc quan trọng: **mọi logic nghiệp vụ nằm ở backend API**; Next.js chỉ là tầng hiển thị. Như vậy app React Native sau này dùng lại 100% API.

### 4.3. Bảng công nghệ

| Thành phần | Chọn | Ghi chú |
|---|---|---|
| Runtime | **Node.js 26 LTS** | Ghim phiên bản; nâng theo lịch LTS |
| Framework service | **NestJS 12** (adapter Fastify) | Cấu trúc OOP rõ ràng (module, provider, DI) — đúng yêu cầu dễ bảo trì, dễ thêm tính năng; AI agent quen thuộc |
| Realtime | **uWebSockets.js** | Kết nối nhẹ, nhanh; giao thức tự định nghĩa có phiên bản |
| Ngôn ngữ | TypeScript `strict` | Không `any` |
| Validate & hợp đồng | **Zod** (Standard Schema) trong `packages/contracts` | Một schema dùng cho validate, sinh OpenAPI, sinh client, kiểm tra sự kiện |
| Truy cập DB | **Drizzle ORM** + SQL thuần ở chỗ nóng | Kiểm soát SQL tốt, migration bằng drizzle-kit |
| CSDL | PostgreSQL 18 (+ PostGIS cho bản đồ) | Có `uuidv7()` sẵn |
| Broker | NATS JetStream | §3.4 |
| Cache | **Valkey 9** | Tương thích Redis, giấy phép BSD |
| Web | **Next.js 16** (App Router) + React 19 | Bản stable mới nhất khi bắt đầu P0, ghim phiên bản |
| App native (sau) | React Native + Expo | Dùng chung `contracts`, `api-client`, design token |
| Reverse proxy | **Caddy** (container) | Cấu hình bằng `Caddyfile` trong repo, hỗ trợ WebSocket tốt |
| Lớp chạy | **Máy ảo Ubuntu Server LTS trên Hyper-V** của VPS Windows | §4.4 |
| Container | **Docker Engine + Docker Swarm (1 node)**; Docker Compose cho máy dev và CI | Swarm cho cập nhật lần lượt, health check, secret, giới hạn RAM; Mirantis đã gia hạn hỗ trợ Swarm thêm 5 năm từ 2025 |
| Monorepo | pnpm workspaces + Turborepo | Build/test có cache, chỉ chạy phần bị ảnh hưởng |
| Media | Cloudflare R2 (+ kho phụ khi cần, Plan 4) | Upload trực tiếp, CDN miễn phí băng thông |
| Quan sát | Pino (log) + OpenTelemetry; gửi lên **Grafana Cloud gói miễn phí** để không tốn RAM VPS | Plan 3 §10 |

### 4.4. Docker trên VPS Windows: chạy thế nào cho ổn định

Kết quả anh gửi (KVM, `VirtualizationFirmwareEnabled = True`) cho thấy nhà cung cấp **có thể** đã bật ảo hoá lồng (nested virtualization). Đây là điều kiện để chạy Linux container trên Windows. Có ba cách:

| Cách | Mô tả | Ổn định cho production | Ghi chú |
|---|---|---|---|
| **A. Máy ảo Ubuntu trên Hyper-V** (đề xuất) | Bật Hyper-V trên VPS, tạo một VM Ubuntu Server, cài Docker Engine trong VM | **Tốt nhất**: VM tự khởi động cùng máy (Automatic Start Action), không phụ thuộc ai đăng nhập, IP/mạng ổn định, đúng cách chạy server Linux thông thường | Tốn thêm ~300–500 MB RAM cho hệ điều hành của VM |
| B. WSL2 + Docker Engine | Cài WSL2 (`wsl --install`), chạy Docker Engine trong distro | **Kém hơn**: WSL2 được thiết kế cho máy dev. VM của WSL tự tắt khi rảnh (`vmIdleTimeout`), không tự chạy khi khởi động máy nếu chưa có ai đăng nhập (đã có người gặp lỗi này khi chạy production trên Windows Server 2025), card mạng ảo đôi khi phải khởi động lại | Chỉ dùng nếu cách A không được |
| C. Không Docker (native Windows, như v0.2) | Chạy Node, PostgreSQL… như Windows Service | Ổn định nhưng không tận dụng được Docker | Phương án dự phòng cuối |
| ~~Docker Desktop~~ | | **Không dùng**: Docker không hỗ trợ Docker Desktop trên Windows Server | |
| ~~Windows container~~ | Docker Engine chạy container Windows | Không chạy được image Linux (PostgreSQL, NATS, Valkey, Node) | |

**Bước kiểm tra đầu tiên của P0** (anh làm hoặc giao cho agent qua RDP, ~15 phút):
1. Xem phiên bản: `Get-ComputerInfo | Select WindowsProductName, OsBuildNumber` (Hyper-V cần Windows Server 2016 trở lên; WSL2 cần 2022 trở lên).
2. Cài Hyper-V: `Install-WindowsFeature -Name Hyper-V -IncludeManagementTools -Restart`.
3. Tạo thử một VM Ubuntu nhỏ và khởi động. **Nếu VM chạy được → cách A.** Nếu báo lỗi thiếu hỗ trợ ảo hoá → hỏi nhà cung cấp bật "nested virtualization" cho VPS, hoặc thử cách B, cuối cùng là C.

**Gợi ý thêm (cân nhắc một lần):** nếu VPS chỉ dùng cho dự án này, một **VPS Linux** cùng cấu hình thường rẻ hơn và dư ra ~2 GB RAM (không có Windows + Hyper-V). Toàn bộ thiết kế Docker giữ nguyên, chỉ bỏ lớp máy ảo. Nếu anh cần giữ Windows thì cách A vẫn chạy tốt.

**Ngân sách RAM với cách A** (6 GB):

| Thành phần | RAM |
|---|---|
| Windows Server + Hyper-V (host) | ~1,8 GB |
| VM Ubuntu (cấp cố định) | **4,0 GB**, trong đó: |
| ↳ Ubuntu Server + Docker Engine | ~350 MB |
| ↳ PostgreSQL | ~800 MB |
| ↳ Valkey 192 MB, NATS 64 MB, Caddy + cloudflared 80 MB | ~340 MB |
| ↳ `web` 220 MB, `gateway` 110 MB, `realtime` 90 MB | ~420 MB |
| ↳ 8 service nghiệp vụ × ~90 MB | ~720 MB |
| ↳ Agent thu thập log/metrics (Grafana Alloy) | ~100 MB |
| ↳ Dư cho đỉnh tải, bộ đệm đĩa | ~1,2 GB |

Log và metrics được gửi lên **Grafana Cloud gói miễn phí** thay vì chạy Seq/Grafana trên VPS, tiết kiệm ~300–500 MB. Khi thiếu RAM, các service ít tải có thể gộp vào một container (§7).

## 5. Nguyên tắc để thêm tính năng không chồng chéo

Đây là phần trả lời yêu cầu "hệ thống đủ ổn, OOP, sau này thêm tính năng mới không bị rối hay xung đột".

1. **Một tính năng có một chủ sở hữu**: hoặc là module mới trong service hiện có (cùng miền dữ liệu), hoặc là service mới (miền dữ liệu mới). Bảng quyết định nằm trong Plan 7 (bộ rule cho agent).
2. **Điểm mở rộng (extension point) được thiết kế sẵn ở lõi**, tính năng mới cắm vào thay vì sửa lõi:
   - **Loại bài viết / đính kèm** (`PostKind`, `AttachmentKind`): bình chọn, check-in quán ăn, chia sẻ đánh giá giáo viên… mỗi loại là một class đăng ký vào registry, có schema Zod riêng. Bảng `posts` không đổi khi thêm loại mới.
   - **Loại thông báo** (`NotificationType`): đăng ký template + kênh, không sửa service notification.
   - **Cờ quyền** (permission flags): danh sách bit chỉ được **thêm**, không đổi nghĩa bit cũ.
   - **Sự kiện**: tính năng mới chỉ cần **đăng ký nghe** sự kiện có sẵn (ví dụ streak nghe `message.sent`), không sửa service phát.
   - **Loại tài khoản** (`AccountType`): mỗi loại là một class khai báo năng lực (capabilities), không rải `if (type === ...)` khắp code.
3. **Feature flag theo trường/người dùng**: tính năng mới bật dần (thử nghiệm kín → một nhóm → toàn trường).
4. **Hợp đồng có phiên bản**: sự kiện `content.post.created.v1`; thay đổi phá vỡ = phiên bản mới, giữ song song bản cũ đến khi mọi consumer chuyển xong.
5. **Không chia sẻ code nghiệp vụ giữa các service** qua thư viện chung; chỉ chia sẻ hạ tầng (logging, auth guard, outbox, client DB) và hợp đồng.

## 6. An toàn và riêng tư (bản gọn)

Phần pháp lý đã gỡ theo yêu cầu. Giữ lại những nguyên tắc kỹ thuật rẻ nhưng tránh được sự cố lớn:

1. **Ẩn danh với người dùng, truy vết được với hệ thống**: confession/đánh giá ẩn danh lưu người đăng ở bảng tách riêng; chỉ mod được cấp quyền đặc biệt mới xem, có ghi nhật ký.
2. **Kiểm duyệt theo báo cáo** (report-driven): nội dung đăng ngay, mod chỉ xử lý khi có báo cáo hoặc vấn đề lớn. Confession mặc định **đăng ngay**; có công tắc chuyển sang "duyệt trước" theo trường nếu cần.
3. **Một quy tắc tự động duy nhất bật mặc định**: ảnh khoả thân/tình dục bị **làm mờ và ẩn chờ mod xem** (quét tự động khi upload). Lý do: người dùng là học sinh, đây là loại nội dung mà một sự cố duy nhất cũng đủ gây hậu quả nghiêm trọng cho dự án. Có thể tắt theo cấu hình nếu anh muốn.
4. **Chặn, báo cáo, tắt tiếng** có mặt ở mọi chỗ có tương tác giữa người với người.
5. **Vị trí bạn bè**: mặc định tắt, chỉ chia sẻ với người được chọn, có chế độ ẩn, không lưu lịch sử.
6. **Ảnh xem một lần, bài tự xoá**: xoá thật khỏi DB và kho media khi hết hạn; thông báo rõ là người khác vẫn có thể chụp màn hình.
7. **Không thu thập dữ liệu không cần**: không có dữ liệu phụ huynh; SĐT là thông tin tuỳ chọn, không xác thực.
8. **Rate limit và chống spam** ở gateway.

## 7. Rủi ro chính

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| 10+ container trên 6 GB RAM (có thêm lớp VM) | Trung bình | Giới hạn RAM cứng cho từng container, giới hạn heap Node, đẩy quan sát lên Grafana Cloud, có phương án gộp service ít tải |
| VPS không hỗ trợ ảo hoá lồng | Thấp–trung bình | Kiểm tra ngay đầu P0 (§4.4); dự phòng WSL2 rồi native Windows; thiết kế không phụ thuộc cách chạy |
| Lỗi nhất quán dữ liệu giữa service | Trung bình | Outbox, idempotency, test hợp đồng, công cụ phát lại sự kiện |
| Realtime/presence làm chậm toàn hệ thống | Trung bình | Thiết kế theo cách Slack/Discord (Plan 4 §7): chỉ đẩy online cho người đang hiển thị trên màn hình, gộp và giảm tần suất |
| Mất dữ liệu | Trung bình | Backup + WAL ra nhà cung cấp khác, diễn tập khôi phục |
| AI agent làm lệch kiến trúc/không nhất quán | Trung bình | Bộ rule/skill (Plan 7), generator tạo khung code, test kiến trúc, review chéo Claude ↔ Codex |
| Tính năng vị trí không chạy nền trên web | Chắc chắn | Ghi rõ giới hạn; bản đầy đủ chờ app native |

## 8. Bản ghi quyết định kiến trúc (ADR)

Ghi vào `docs/adr/` sau khi plan được duyệt:

- ADR-0001: Microservices thô, ~10 service theo miền
- ADR-0002: Node.js 26 LTS + TypeScript + NestJS 12; realtime bằng uWebSockets.js
- ADR-0003: Next.js cho web; mọi logic nghiệp vụ ở backend
- ADR-0004: NATS JetStream + transactional outbox thay cho Kafka
- ADR-0005: Mỗi service một database PostgreSQL
- ADR-0006: Valkey làm cache/presence
- ADR-0007: Docker Swarm 1 node trong máy ảo Ubuntu trên Hyper-V; Caddy + Cloudflare Tunnel
- ADR-0008: Media trên Cloudflare R2, upload trực tiếp, kho lưu trữ có thể mở rộng nhiều nhà cung cấp
- ADR-0009: Mô hình phân quyền kiểu Discord (role, tag, huy hiệu, ghi đè theo không gian)
- ADR-0010: Đồng bộ kiểu Telegram (số thứ tự sự kiện theo người dùng + lấy phần chênh lệch)
- ADR-0011: Tiêu chí viết lại một service/hàm bằng Rust
