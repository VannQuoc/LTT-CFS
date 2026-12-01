# Plan 1 — Tổng quan và kiến trúc hệ thống

> Trạng thái: BẢN NHÁP **v0.2** · Ngày: 2026-12-01
> Thay đổi so với v0.1: chuyển sang **microservices + Node.js**, frontend **Next.js**, bỏ phần pháp lý, kiểm duyệt theo hướng **xử lý khi có báo cáo**, thêm nguyên tắc mở rộng tính năng.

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
| Server | 1 VPS Windows Server, **4 vCPU / 6 GB RAM**, thuê ở datacenter, coi như **không có Docker** |
| Ngân sách | Gần 0đ ngoài tiền VPS; đã có Cloudflare R2 (gói free 10 GB) |
| Đội ngũ | Chủ dự án (senior, quen production Windows) + AI agent (Claude, Codex) |
| Nền tảng | Web (Next.js, có SEO cơ bản) trước; app native iOS/Android (React Native) sau |
| Pháp lý | Tạm thời không làm phần tuân thủ pháp lý; vẫn giữ các nguyên tắc riêng tư và an toàn cơ bản (§6) |

## 3. Kiến trúc: microservices

### 3.1. Nhận định thẳng thắn (ghi một lần)

Microservices là lựa chọn của anh và là chuẩn của các hệ thống lớn, nên plan đi theo hướng này. Em ghi lại ba cái giá phải trả để thiết kế bù cho chúng:

1. **RAM**: mỗi service là một process Node (~70–120 MB). → Bù bằng cách chia service **thô (coarse-grained)**, khoảng 10 service theo miền nghiệp vụ, không chia vụn thành vài chục service.
2. **Độ phức tạp phân tán**: gọi qua mạng, dữ liệu nhất quán dần (eventual consistency), lỗi từng phần. → Bù bằng **outbox + message broker có đảm bảo giao nhận**, hợp đồng có kiểu, idempotency bắt buộc, trace xuyên service.
3. **Vận hành nhiều process trên Windows không Docker**. → Bù bằng mỗi service một **Windows Service** cấu hình bằng file trong repo, script deploy chung, health check chuẩn hoá.

Dù vậy, microservices mang lại đúng thứ anh muốn: **mỗi service độc lập, deploy riêng, scale riêng, tách sang máy khác khi đông**, và ranh giới cứng giúp AI agent không làm rối code của nhau.

### 3.2. Sơ đồ tổng thể

```
                          Người dùng (web / app native sau này)
                                        │
                              ┌─────────▼─────────┐
                              │    Cloudflare     │ DNS, TLS, chống DDoS, cache, Tunnel (gói Free)
                              └──┬─────────────┬──┘
                ảnh/video (CDN)  │             │  HTML + API + WebSocket
           ┌─────────────────────▼──┐   ┌──────▼──────────────────── VPS Windows Server ─────────────────┐
           │ Cloudflare R2          │   │  Caddy (reverse proxy, định tuyến, health check upstream)      │
           │ (media, lifecycle xoá) │   │    │               │                    │                      │
           └────────────────────────┘   │ ┌──▼─────┐   ┌─────▼──────┐   ┌─────────▼─────────┐            │
                    ▲ upload trực tiếp  │ │  web   │   │  gateway   │   │     realtime      │            │
                    │ bằng URL đã ký    │ │Next.js │──►│ (API edge) │   │ (WebSocket, uWS)  │            │
                                        │ └────────┘   └─────┬──────┘   └─────────▲─────────┘            │
                                        │          HTTP nội bộ│ (keep-alive)       │ sự kiện              │
                                        │   ┌───────────┬─────┴─────┬───────────┬─┴─────────┬─────────┐  │
                                        │   ▼           ▼           ▼           ▼           ▼         ▼  │
                                        │ identity  community   content    messaging    media   notification│
                                        │   │       moderation  campus        │           │         │   │
                                        │   └───────────┴───────────┴────┬────┴───────────┴─────────┘   │
                                        │                                │                              │
                                        │  ┌─────────────────────┐  ┌────▼──────────────┐ ┌───────────┐ │
                                        │  │ PostgreSQL 18       │  │ NATS JetStream    │ │ Garnet    │ │
                                        │  │ (mỗi service 1 DB)  │  │ (sự kiện, hàng đợi)│ │ (cache,   │ │
                                        │  └─────────────────────┘  └───────────────────┘ │ presence) │ │
                                        │                                                  └───────────┘ │
                                        └────────────────────────────────────────────────────────────────┘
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
- Một file thực thi, **có hướng dẫn chạy như Windows Service chính thức**, RAM vài chục MB.
- Có cả pub/sub nhanh (cho realtime) lẫn stream lưu bền (cho sự kiện nghiệp vụ, hàng đợi job), request/reply.
- Kafka cần JVM, tối thiểu 1–2 GB RAM, vận hành nặng — quá mức cho hệ thống này. Nếu sau này cần phân tích luồng sự kiện cực lớn mới cân nhắc.

### 3.5. Dữ liệu
- Một cụm PostgreSQL, **mỗi service một database riêng** (đúng nguyên tắc microservices, không thể join chéo service). Khi cần tách service sang máy khác, chỉ cần chuyển database của nó.
- Garnet (tương thích Redis, chạy native Windows) cho cache, presence, rate limit, hàng chờ ghép đôi.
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

**Đề xuất**: **Node.js + TypeScript cho toàn bộ hệ thống**, vì đúng như anh nói: hệ sinh thái lớn nhất, AI agent viết tốt nhất, một ngôn ngữ cho backend + web + app. Chỗ duy nhất cần hiệu năng mạng cao là `realtime`, dùng **uWebSockets.js** (lõi C++, nhanh và ít RAM hơn nhiều so với Socket.IO/ws). Nếu đo thực tế thấy một service nóng nào đó vượt khả năng Node, kiến trúc microservices cho phép **viết lại riêng service đó bằng Go** mà không ảnh hưởng phần còn lại.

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
| Cache | Garnet | Redis không có bản Windows chính thức |
| Web | **Next.js 16** (App Router) + React 19 | Bản stable mới nhất khi bắt đầu P0, ghim phiên bản |
| App native (sau) | React Native + Expo | Dùng chung `contracts`, `api-client`, design token |
| Reverse proxy | **Caddy** | Một file chạy, cấu hình bằng `Caddyfile` trong repo, health check upstream, hỗ trợ WebSocket tốt; IIS là phương án thay thế |
| Chạy như Windows Service | **WinSW** | Mỗi service một file XML trong repo |
| Monorepo | pnpm workspaces + Turborepo | Build/test có cache, chỉ chạy phần bị ảnh hưởng |
| Media | Cloudflare R2 (+ kho phụ khi cần, Plan 4) | Upload trực tiếp, CDN miễn phí băng thông |
| Quan sát | Pino (log) + OpenTelemetry + Seq/Grafana | Plan 3 §10 |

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
| 10+ process trên 6 GB RAM | Trung bình | Ngân sách RAM từng service (Plan 3 §7.2), giới hạn heap, đo liên tục, có phương án gộp service ít tải vào chung process khi cần |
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
- ADR-0006: Garnet thay cho Redis trên Windows
- ADR-0007: Không dùng Docker trên production; WinSW + Caddy
- ADR-0008: Media trên Cloudflare R2, upload trực tiếp, kho lưu trữ có thể mở rộng nhiều nhà cung cấp
- ADR-0009: Mô hình phân quyền kiểu Discord (role, tag, huy hiệu, ghi đè theo không gian)
- ADR-0010: Đồng bộ kiểu Telegram (số thứ tự sự kiện theo người dùng + lấy phần chênh lệch)
