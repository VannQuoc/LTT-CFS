# Plan 1 — Tổng quan và kiến trúc hệ thống

> Trạng thái: BẢN NHÁP **v0.5** · Ngày: 2026-12-02
> v0.2: chuyển sang **microservices + Node.js**, frontend **Next.js**, bỏ phần pháp lý, kiểm duyệt theo hướng **xử lý khi có báo cáo**, thêm nguyên tắc mở rộng tính năng.
> v0.3: **chạy toàn bộ bằng Docker** trong một máy ảo Linux trên VPS Windows (§4.4); Garnet đổi thành **Valkey**; thêm **đường lên Rust** cho phần nóng (§4.1).
> v0.4: **production chạy trên VPS Linux** (Docker chạy thẳng, không lớp máy ảo), VPS Windows làm staging và máy dự phòng; quy tắc để chuyển qua lại giữa hai hệ điều hành (§4.4); ảnh nhạy cảm hiện **cảnh báo kiểu Facebook**, bật tắt được (§6); tên miền dự kiến `lttcfs.xyz`.
> v0.5: **cấu hình ba lớp** (biến môi trường / config có trang quản trị / tính năng bật tắt ở bốn cấp) và service `settings` (§3.3, §3.6); ẩn ảnh khoả thân thành tính năng bật tắt (§6); bổ sung Turnstile, xác thực hai bước cho admin và mod, kháng nghị, tải dữ liệu cá nhân, giữ bằng chứng khi nội dung tạm bị báo cáo (§6); rủi ro về hạn mức gói miễn phí, chỉnh cấu hình qua giao diện và runner CI tự host (§7); ADR-0013, ADR-0014 (§8); ngân sách RAM tính thêm `settings` (§4.4).
> v0.5, bổ sung lần 2 (theo review của Codex CLI): bảng RAM có tổng và ngưỡng 85%, **khuyến nghị VPS 8 GB** (6 GB là mức tối thiểu, chỉ chốt sau số đo ở P1), PostgreSQL ~1,3 GB theo cấu hình mới (§4.4); mốc xoá nội dung tạm (§6); gọi nội bộ có token dịch vụ (§3.4).
> v0.5, bổ sung lần 5 (02/12/2026, anh yêu cầu **hạ cấu hình không được hạ chất lượng**, thảo luận lại với Codex CLI): bỏ hồ sơ S; hồ sơ máy chỉ khác nhau ở tài nguyên, không khác cách cài đặt; mọi thành phần lõi chạy ở mọi hồ sơ; staging chạy đúng file stack của production trên Swarm một node; ngân sách RAM tính lại khi không đánh đổi: 4 GB đủ cho P0 và thử kín, còn toàn trường cần qua bài nghiệm thu trên gói này, không qua thì nâng 4 vCPU / 6 GB (§1, §2, §4.4, §7, §8).
> v0.5, bổ sung lần 4 (02/12/2026, sau review tối ưu cấu hình của Codex CLI): **hồ sơ máy theo giai đoạn** S / M / L; thuê ban đầu **2 vCPU / 4 GB** (hồ sơ M) vì tính năng nặng còn tắt; staging chuyển sang môi trường tạm trên runner của GitHub, không chạy trên máy production ở hồ sơ S, M; ngân sách RAM tính lại theo từng hồ sơ (§2, §4.4, §7).
> v0.5, bổ sung lần 3 (02/12/2026, anh chốt **Linux làm chính, Windows chỉ dự phòng nếu cần**): chỉ **một VPS Linux**; staging là bản thu gọn chạy trên chính máy đó, chỉ bật khi cần; mọi job CI chạy trên runner của GitHub (repo public nên miễn phí), bỏ runner tự host; không còn máy dự phòng nguội: VPS chính hỏng thì thuê máy mới và khôi phục từ B2; VPS Windows chỉ còn là tuỳ chọn (§2, §3.2, §4.4, §7, §8).

## 1. Mục tiêu

Mạng xã hội riêng cho học sinh THPT, lấy confession làm hạt nhân, kèm tiện ích học đường. Hệ thống phải:

- **Lõi thật vững**: tài khoản, nhóm/phân quyền, bài viết, feed, nhắn tin, realtime phải đúng và nhanh ngay từ đầu, vì mọi tính năng sau xây trên đó.
- **Tối ưu đến mức "cực đoan" bằng code và cấu hình** (truy vấn gọn, gộp theo lô, giới hạn hàng đợi, ít dependency), không giải quyết vấn đề bằng cách nâng phần cứng, và **không bao giờ hạ chất lượng để vừa máy** (không cắt test, bảo mật, quan sát, không chấp nhận downtime, không có hai cách cài đặt cho một việc). Bắt đầu bằng VPS **2 vCPU / 4 GB**; máy chỉ nâng khi số đo cho thấy cần (§4.4).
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
| Tải để thiết kế | ~900 người dùng hoạt động mỗi ngày (~60% của 1.500 học sinh), đỉnh 300–500 online, ~100 request/giây, 500 kết nối WebSocket |
| Server | **Một VPS Linux** (Ubuntu Server LTS, KVM), Docker chạy thẳng, chạy theo **hồ sơ máy** M / L (cùng kiến trúc, chỉ khác tài nguyên): thuê ban đầu **2 vCPU / 4 GB** cho P0 và thử kín; mở toàn trường trên gói này khi bài nghiệm thu đạt, không đạt thì nâng 4 vCPU / 6 GB; bật quét ảnh và video thì lập kế hoạch 8 GB. Staging là Swarm một node dựng tạm trên runner của GitHub với đúng file stack của production. VPS thuê theo giờ cho diễn tập khôi phục và khi máy chính hỏng. VPS Windows đang có không còn vai trò bắt buộc. Chi tiết §4.4 |
| Tên miền | Dự kiến **`lttcfs.xyz`** (chưa chốt) |
| Ngân sách | Gần 0đ ngoài tiền VPS và tên miền; Cloudflare R2, Turnstile, Backblaze B2, Grafana Cloud đều dùng gói miễn phí (hạn mức ở Plan 4 §13). Repo để public nên GitHub Actions trên runner của GitHub, GHCR, bảo vệ nhánh, CodeQL và secret scanning đều miễn phí, không cần GitHub Pro (Plan 3 §9) |
| Đội ngũ | Chủ dự án (senior, nhiều năm chạy production trên Windows, nay chuyển sang Linux làm chính) + AI agent (Claude, Codex) |
| Nền tảng | Web (Next.js, có SEO cơ bản) trước; app native iOS/Android (React Native) sau |
| Pháp lý | Tạm thời không làm phần tuân thủ pháp lý; vẫn giữ các nguyên tắc riêng tư và an toàn cơ bản (§6) |

## 3. Kiến trúc: microservices

### 3.1. Nhận định thẳng thắn (ghi một lần)

Microservices là lựa chọn của anh và là chuẩn của các hệ thống lớn, nên plan đi theo hướng này. Em ghi lại ba cái giá phải trả để thiết kế bù cho chúng:

1. **RAM**: mỗi service là một process Node (~70–120 MB). → Bù bằng cách chia service **thô (coarse-grained)**, khoảng 12 service theo miền nghiệp vụ (kể cả `web`, `gateway`, `realtime`), không chia vụn thành vài chục service.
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
   ┌─────────────────────────────▼─┐   ┌───────▼ VPS Linux: production (Ubuntu Server LTS) ───────────────────────┐
   │ Cloudflare R2                  │   │ Docker Engine chạy thẳng, chế độ Swarm 1 node; Tailscale để quản trị    │
   │ (media công khai + riêng tư)   │   │                                                                         │
   └────────────────────────────────┘   │ cloudflared ─► Caddy ─┬─► web (Next.js)                                 │
                ▲ upload trực tiếp      │                       ├─► gateway ──HTTP nội bộ──┐                      │
                │ bằng URL đã ký        │                       └─► realtime (uWS)         │                      │
                                        │       ┌──────────┬──────────┬─────────┬─────────┴─┬──────────┐          │
                                        │    identity  community  content  messaging   media  notification        │
                                        │              moderation  campus  settings                               │
                                        │       └──────────┴─────┬────┴─────────┴───────────┴──────────┘          │
                                        │  PostgreSQL 18 ◄───────┼──────► NATS JetStream      Valkey              │
                                        │  (mỗi service 1 DB)    │        (sự kiện, job, KV)  (cache, presence)   │
                                        │                                                                         │
                                        │  Hồ sơ máy M / L: cùng kiến trúc, cùng thành phần, chỉ khác tài nguyên. │
                                        │  Staging: Swarm một node dựng tạm trên runner GitHub, không ở máy này.  │
                                        └──────────────┬──────────────────────────────────────────────────────────┘
                                                       │ sao lưu liên tục (pgBackRest)
                                        ┌──────────────▼───────────┐    ┌───────────────────────────────────────┐
                                        │ Backblaze B2             │───►│ VPS thuê theo giờ (khi cần):          │
                                        │ (bản sao lưu, mã hoá)    │    │ diễn tập khôi phục hằng tháng, hoặc   │
                                        └──────────────────────────┘    │ máy thay thế khi VPS chính hỏng       │
                                                                        └───────────────────────────────────────┘
```

### 3.3. Danh sách service

| Service | Trách nhiệm | Giai đoạn |
|---|---|---|
| `web` | Next.js: trang công khai có SEO (giới thiệu, tin trường, quán ăn) + giao diện app | P1 |
| `gateway` | Điểm vào duy nhất của API: xác thực token, rate limit, định tuyến, gộp dữ liệu (BFF) cho client | P1 |
| `identity` | Đăng ký, đăng nhập, Google, OTP email, refresh token, phiên, thiết bị | P1 |
| `community` | Hồ sơ, loại tài khoản, **nhóm** (trường/khối/lớp/CLB), thành viên, **role, tag, huy hiệu xác minh, quyền**, theo dõi/bạn bè/chặn | P1 |
| `content` | Bài viết, bình luận, reaction, confession, feed, story, bài tự xoá | P1 (story: P3) |
| `media` | Phiếu upload, xử lý ảnh/video, phân phối, xoá, nhiều kho lưu trữ. Một codebase, **hai container**: `media` (API, nhẹ) và `media-worker` (sharp, ffmpeg, bộ quét ONNX; mỗi lần một job) | P1 |
| `notification` | Thông báo trong app, Web Push, email (SMTP) | P1 |
| `moderation` | Báo cáo, hồ sơ và hàng đợi xử lý, xử phạt theo bậc, kháng nghị, bộ lọc, nhật ký kiểm toán | P1 |
| `settings` | Cấu hình ba lớp (§3.6): lưu và kiểm tra config, tính năng ở bốn cấp, cài đặt cá nhân; lịch sử thay đổi; chép giá trị sang NATS KV cho các service đọc | P0 (khung, registry); P1 (trang quản trị, cài đặt) |
| `messaging` | Hội thoại 1-1/nhóm, tin nhắn, trạng thái đã xem, ảnh xem một lần, streak | P2 |
| `realtime` | Giữ kết nối WebSocket, online/presence, đang gõ, đẩy sự kiện tới client | P2 |
| `campus` | Tin trường (gồm crawler), thời khoá biểu, đánh giá giáo viên, quán ăn/bản đồ | P4 |
| `match` | Ghép đôi ẩn danh, đồng ý hiện danh tính | Sau P4 |
| `location` | Vị trí bạn bè | Sau P4 |

Quy tắc chia service: **một service sở hữu một nhóm dữ liệu và các quy tắc nghiệp vụ trên dữ liệu đó**. Service khác muốn dữ liệu thì gọi API hoặc giữ bản sao chỉ-đọc cập nhật qua sự kiện, **không bao giờ đọc thẳng DB của service khác**.

### 3.4. Giao tiếp giữa các service

| Kiểu | Dùng khi | Công nghệ |
|---|---|---|
| **Đồng bộ (request/response)** | Cần câu trả lời ngay: gateway gọi service, kiểm tra quyền | HTTP nội bộ qua `undici` (keep-alive, pool), client có kiểu sinh từ `packages/contracts`; mỗi lời gọi mang token dịch vụ, service đích tự kiểm tra quyền (Plan 3 §4.2) |
| **Bất đồng bộ (sự kiện)** | Hiệu ứng phụ: bài bị xoá → xoá media, gửi thông báo, cập nhật feed | **NATS JetStream** (lưu bền, phát lại, consumer group), qua **transactional outbox** |
| **Đẩy tới client** | Tin nhắn mới, thông báo, online | Service phát sự kiện → `realtime` nhận → đẩy qua WebSocket |
| **Đọc cấu hình** | Service cần giá trị config, tính năng, cài đặt người dùng | **NATS KV**: tải lúc khởi động, theo dõi thay đổi, giữ sẵn trong RAM (§3.6) |

Vì sao **NATS JetStream** mà không phải Kafka hay RabbitMQ:
- Image Docker chính thức, một tiến trình, RAM vài chục MB.
- Có cả pub/sub nhanh (cho realtime) lẫn stream lưu bền (cho sự kiện nghiệp vụ, hàng đợi job), request/reply.
- Kafka cần JVM, tối thiểu 1–2 GB RAM, vận hành nặng — quá mức cho hệ thống này. Nếu sau này cần phân tích luồng sự kiện cực lớn mới cân nhắc.

### 3.5. Dữ liệu
- Một cụm PostgreSQL, **mỗi service một database riêng** (đúng nguyên tắc microservices, không thể join chéo service). Khi cần tách service sang máy khác, chỉ cần chuyển database của nó.
- **Valkey** (bản fork mã nguồn mở của Redis do Linux Foundation quản lý, giấy phép BSD) cho cache, presence, rate limit, hàng chờ ghép đôi. v0.2 chọn Garnet chỉ vì Redis không có bản Windows; nay chạy Linux trong Docker thì Valkey là lựa chọn chuẩn, dùng được ngay các thư viện Redis phổ biến cho Node (ioredis, node-redis).
- Chi tiết ở Plan 4.

### 3.6. Cấu hình ba lớp

Theo góp ý vòng 5, mọi thứ chỉnh được nằm ở **đúng một trong ba lớp**:

| Lớp | Chứa gì | Ai chỉnh, ở đâu | Khi đổi |
|---|---|---|---|
| 1. Biến môi trường | Bí mật và những gì cần để khởi động: chuỗi kết nối, khoá dịch vụ ngoài, khoá ký, số kết nối DB | Anh, qua file `ops/env/*.env` và Docker secrets | Deploy lại service |
| 2. Config | Mọi tham số vận hành chỉnh được, chia theo mục: tài khoản, bài viết, bảng tin, media, kiểm duyệt, thông báo, email, tin nhắn, realtime, rate limit, lưu giữ dữ liệu, vận hành, tiện ích học đường | Admin hệ thống trên **trang quản trị Config**; khoá nào cho phép thì admin trường chỉnh cho trường mình | Áp dụng trong khoảng 1 giây, có lịch sử và quay lại |
| 3. Tính năng | Công tắc hành vi sản phẩm: duyệt confession, duyệt bài và thành viên nhóm, che mờ ảnh nhạy cảm, gửi email, đăng nhập Google… | Bốn cấp: admin hệ thống, admin trường, mod nhóm, từng người dùng trong Cài đặt; cấp trên **khoá** được cấp dưới | Như config |

- Mọi khoá lớp 2 và 3 khai báo **một lần** trong registry ở `packages/contracts` (kiểu, mặc định, khoảng hợp lệ, nhãn tiếng Việt, cấp được đặt, mức rủi ro), nên giao diện quản trị dựng tự động và CI kiểm tra được. Không hardcode tham số vận hành trong code.
- Service `settings` chỉ lo đường ghi (kiểm tra, lịch sử, phân quyền). Các service đọc giá trị từ NATS KV và giữ sẵn trong RAM, nên `settings` dừng thì hệ thống vẫn chạy với giá trị đang có.
- Khoá liên quan tới riêng tư và an toàn có **giá trị an toàn khi lỗi** (không đọc được "tài khoản riêng tư" thì coi là riêng tư); staging và lúc diễn tập khôi phục bị ép tắt email, push ra ngoài.
- Chi tiết: Plan 3 §13; dữ liệu: Plan 4 §5; màn hình: Plan 2 §8.10, §8.11.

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
| Chạy trong container Linux (production) | Ổn định, phổ biến nhất | Ổn định | Ổn định | Chạy được, ít người dùng production hơn |
| Dùng chung code với Next.js / React Native | **Có** (một ngôn ngữ cho toàn bộ) | Không | Không | Có |

**Đề xuất**: **Node.js + TypeScript cho toàn bộ hệ thống ở giai đoạn đầu**, vì đúng như anh nói: hệ sinh thái lớn nhất, AI agent viết tốt nhất, một ngôn ngữ cho backend + web + app. Chỗ duy nhất cần hiệu năng mạng cao là `realtime`, dùng **uWebSockets.js** (lõi C++, nhanh và ít RAM hơn nhiều so với Socket.IO/ws). Nếu đo thực tế thấy một service nóng nào đó vượt khả năng Node, kiến trúc microservices cho phép **viết lại riêng service đó bằng Rust** (xem ngay dưới) mà không ảnh hưởng phần còn lại.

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
| Framework service | **NestJS 12** (adapter Fastify) | Cấu trúc OOP rõ ràng (module, provider, DI) — đúng yêu cầu dễ bảo trì, dễ thêm tính năng; AI agent quen thuộc. Transport NATS có sẵn của Nest chỉ hỗ trợ NATS lõi (không có JetStream, KV), nên `service-kit` dùng thẳng thư viện chính thức `@nats-io/transport-node`, `@nats-io/jetstream`, `@nats-io/kv` |
| Realtime | **uWebSockets.js** | Kết nối nhẹ, nhanh; giao thức tự định nghĩa có phiên bản |
| Ngôn ngữ | TypeScript `strict` | Không `any` |
| Validate & hợp đồng | **Zod** (Standard Schema) trong `packages/contracts` | Một schema dùng cho validate, sinh OpenAPI, sinh client, kiểm tra sự kiện |
| Truy cập DB | **Drizzle ORM** + SQL thuần ở chỗ nóng | Kiểm soát SQL tốt, migration bằng drizzle-kit |
| CSDL | PostgreSQL 18 (+ PostGIS cho bản đồ) | Có `uuidv7()` sẵn. PostgreSQL 19 đã phát hành (kiểm tra 12/2026): chốt 18 hay 19 **trước khi có dữ liệu thật** (Plan 5 P0); chọn 19 nếu khi đó đã có bản vá 19.1 trở lên và PostGIS, pgBackRest đã hỗ trợ, để khỏi phải nâng bản lớn ngay năm đầu |
| Broker | NATS JetStream | §3.4 |
| Cache | **Valkey 9** | Tương thích Redis, giấy phép BSD |
| Web | **Next.js 16** (App Router) + React 19 | Bản stable mới nhất khi bắt đầu P0, ghim phiên bản |
| App native (sau) | React Native + Expo | Dùng chung `contracts`, `api-client`, design token |
| Reverse proxy | **Caddy** (container) | Cấu hình bằng `Caddyfile` trong repo, hỗ trợ WebSocket tốt |
| Máy chủ | Một **VPS Linux, Docker chạy thẳng trên Ubuntu Server LTS**, chạy theo hồ sơ máy M / L (cùng kiến trúc, chỉ khác tài nguyên; thuê ban đầu 2 vCPU / 4 GB); staging là Swarm một node tạm trên runner của GitHub | §4.4 |
| Container | **Docker Engine + Docker Swarm (1 node)**; Docker Compose cho máy dev và CI | Swarm cho cập nhật lần lượt, health check, secret, giới hạn RAM; Mirantis đã gia hạn hỗ trợ Swarm thêm 5 năm từ 2025 |
| Monorepo | pnpm workspaces + Turborepo | Build/test có cache, chỉ chạy phần bị ảnh hưởng |
| Media | Cloudflare R2 (+ kho phụ khi cần, Plan 4) | Upload trực tiếp, CDN miễn phí băng thông. Hai bucket: công khai (qua CDN) chỉ cho nội dung công khai; còn lại ở bucket riêng tư, xem bằng URL ký (Plan 4 §9.3) |
| Quan sát | Pino (log) + OpenTelemetry; gửi lên **Grafana Cloud gói miễn phí** để không tốn RAM VPS; Grafana Faro cho lỗi phía trình duyệt | Plan 3 §10 |
| Cấu hình | Registry Zod trong `contracts` + service `settings` + NATS KV | §3.6, Plan 3 §13 |
| Chống bot | **Cloudflare Turnstile** (miễn phí, thường không bắt người dùng giải đố) | Plan 3 §4.1 |
| CI/CD | GitHub Actions, **mọi job chạy trên runner của GitHub** (repo public: miễn phí), không có runner tự host; image trên GHCR; máy chủ tự kéo bản mới, mỗi bản phát hành qua staging trước, production chỉ nhận tag có chữ ký của anh | Plan 3 §9 |

### 4.4. Máy chủ: một VPS Linux

Vòng 4 anh thuê thêm VPS Linux cho production và giữ VPS Windows làm staging, dự phòng. Ngày 02/12/2026 anh chốt **Linux làm chính, Windows chỉ dự phòng nếu cần**, và chọn phương án rẻ nhất: chỉ một máy thường trực.

| Máy | Vai trò | Cách chạy Docker |
|---|---|---|
| **VPS Linux** (thường trực) | **Production**, chạy theo hồ sơ máy (mục bên dưới). Không chạy staging | Docker Engine chạy thẳng trên Ubuntu Server LTS, chế độ Swarm 1 node. Không có lớp máy ảo |
| **VPS thuê theo giờ** (không thường trực) | Diễn tập khôi phục hằng tháng, diễn tập chuyển máy, bài nghiệm thu tải trước mỗi lần mở rộng phạm vi, thử bản nâng Docker hay nâng Ubuntu; **máy thay thế** khi VPS chính hỏng | Dựng bằng cùng `bootstrap.sh`, xong việc thì huỷ (trừ khi nó trở thành máy chính). Dưới 0,1 USD mỗi giờ ở các nhà cung cấp phổ biến |
| **VPS Windows đang có** (tuỳ chọn) | Không có vai trò bắt buộc, plan không phụ thuộc vào nó. Nếu anh vẫn giữ và nhà cung cấp bật ảo hoá lồng, dùng được làm nơi diễn tập khôi phục thay cho VPS thuê theo giờ (Plan 3 §7.4) | Máy ảo Ubuntu trên Hyper-V chạy cùng `bootstrap.sh` |

**Đánh đổi đã chấp nhận**: không có máy dự phòng chạy sẵn, nên khi VPS chính hỏng hẳn phải thuê máy mới, dựng bằng script rồi khôi phục từ B2. Mục tiêu khôi phục là ≤ 4 giờ thay vì ≤ 1 giờ (Plan 3 §11). Dữ liệu không mất thêm: RPO vẫn 15 phút vì WAL lên B2 liên tục, media nằm ở R2.

Vì sao chọn Linux:
- Docker trên Linux dùng thẳng tính năng của nhân Linux (namespaces, cgroups), **không cần ảo hoá hay máy ảo**. Bỏ được lớp Windows + Hyper-V (~1,8 GB RAM) và lớp VM, ít thứ có thể hỏng hơn.
- Đây là cách chạy phổ biến nhất của PostgreSQL, NATS, Valkey, Node trong container: tài liệu và kinh nghiệm cộng đồng nhiều nhất, ít bất ngờ nhất.
- VPS Linux cùng cấu hình thường rẻ hơn vì không có license Windows.

#### Yêu cầu khi thuê VPS Linux

| Hạng mục | Yêu cầu |
|---|---|
| Loại ảo hoá của VPS | **KVM** (hoặc VMware, Xen, Hyper-V: loại ảo hoá đầy đủ). **Không thuê loại OpenVZ/LXC**: đó là VPS dạng container, dùng chung nhân với máy chủ của nhà cung cấp, Docker thường không chạy được hoặc thiếu tính năng. **Không cần bật ảo hoá lồng**. Kiểm tra khi nhận máy: lệnh `systemd-detect-virt` phải in ra `kvm` (hoặc `vmware`, `xen`, `microsoft`) |
| Hệ điều hành | Ubuntu Server **26.04 LTS**, hoặc 24.04 LTS nếu nhà cung cấp chưa có. Cả hai nằm trong danh sách Docker hỗ trợ chính thức |
| CPU / RAM | **2 vCPU / 4 GB** để bắt đầu (hồ sơ M: P0, thử kín, toàn trường nếu bài nghiệm thu đạt); 4 vCPU / 6 GB (hồ sơ L) nếu bài nghiệm thu trên 4 GB không đạt; bật quét ảnh và video thì lập kế hoạch 8 GB. Nên chọn nhà cung cấp nâng gói tại chỗ được và cho thuê cùng gói theo giờ. CPU đời mới, không bị chia quá mức. Bảng hồ sơ và ngân sách RAM bên dưới |
| Ổ đĩa | SSD hoặc NVMe. Hồ sơ M tối thiểu 35 GB (đủ cho giai đoạn đầu, khi mới chạy máy dùng khoảng 15–20 GB), nên có 80 GB khi dữ liệu lớn dần; hồ sơ L tối thiểu 75 GB. Ngưỡng là khoá HOST_MIN_DISK_GB trong file hồ sơ, cảnh báo khi đĩa đầy 80% (chủ dự án duyệt 03/12/2026) |
| Mạng | 1 IPv4; băng thông không giới hạn hoặc ≥ 2 TB/tháng; đặt ở Việt Nam (hoặc Singapore) cho độ trễ thấp |
| Nên có | Snapshot do nhà cung cấp làm, console khẩn cấp (VNC) khi lỡ khoá SSH, tường lửa ở tầng nhà cung cấp |

**Công cụ trên máy Linux**: chỉ cài tối thiểu lên máy, mọi thứ khác chạy trong container. Trên máy: Docker Engine + Compose + Buildx (từ kho apt chính thức của Docker), Tailscale để quản trị, tường lửa `ufw`, `unattended-upgrades` tự vá bảo mật, `chrony` đồng bộ giờ. **cloudflared chạy như một container trong stack**; Cloudflare có image chính thức cho Linux. Grafana Alloy và pgBackRest cũng là container. Các bước dựng máy ở Plan 3 §7.3.

#### Chuyển sang máy khác

Mọi thành phần chạy trong **container Linux** và mọi dữ liệu cần giữ nằm ngoài máy (bản sao lưu trên B2, media trên R2), nên chuyển sang một VPS mới (máy hỏng, nâng cấp, đổi nhà cung cấp) là dựng máy bằng script rồi khôi phục, không phải chép thư mục. Máy mới dùng **cùng image, cùng file stack, cùng `production.env`**. Điều kiện là giữ đúng các quy tắc sau (có kiểm tra trong CI ở chỗ làm được):

1. **Không gì của ứng dụng cài thẳng lên máy chủ.** Phần riêng của máy chỉ nằm trong `ops/hosts/linux/`: script dựng máy, chạy lại bao nhiêu lần cũng ra cùng kết quả.
2. **Dữ liệu không dính vào máy**: database ở volume Docker và được sao lưu liên tục lên B2; media ở R2; Valkey chỉ chứa dữ liệu tạm. Đổi máy là khôi phục từ bản sao lưu, không phải chép thư mục.
3. **Không bind mount đường dẫn của máy chủ** (`C:\…`, `/home/…`). Cấu hình đưa vào bằng Docker configs, bí mật bằng Docker secrets.
4. **Repo dùng được trên cả Windows lẫn Linux** (máy dev có thể là Windows): `.gitattributes` ép kiểu xuống dòng LF; tên file chữ thường, không có hai file chỉ khác nhau chữ hoa/thường; không dùng symlink; script công cụ viết bằng Node/TypeScript hoặc chạy trong container, không phụ thuộc bash hay PowerShell.
5. **Cùng kiến trúc CPU** (máy chính và máy thay thế đều x86-64). Nếu sau này dùng máy ARM, CI build image đa kiến trúc bằng Buildx.
6. **Cloudflare Tunnel cho phép nhiều connector cùng chạy một tunnel**, nên chuyển máy không phải đổi DNS: tắt connector ở máy cũ rồi mới bật ở máy mới (không để hai connector cùng phục vụ, vì Cloudflare chia traffic giữa chúng). Trước đó phải dừng ghi ở máy cũ để hai database không lệch nhau (Plan 3 §11).
7. **Diễn tập chuyển máy** cuối mỗi giai đoạn roadmap: thuê theo giờ một VPS Linux, dựng bằng `bootstrap.sh`, khôi phục bản sao lưu production, chạy smoke test, ghi thời gian từng bước, rồi huỷ máy (mục tiêu ≤ 4 giờ, Plan 3 §11).

Máy dev (của anh và agent): Windows 10/11 dùng Docker Desktop với WSL2 (Docker Desktop chỉ không hỗ trợ Windows Server, bản Windows thường thì được), để mã nguồn trong ổ của WSL cho nhanh; macOS dùng Docker Desktop hoặc OrbStack; Linux dùng Docker Engine.

#### Hồ sơ máy

Nguyên tắc anh chốt ngày 02/12/2026: **hạ cấu hình không được hạ chất lượng**. Máy nhỏ hơn phải đạt được bằng code và cấu hình tốt hơn, không bằng hai cách cài đặt cho cùng một việc, nới bảo mật, bớt test, bớt quan sát hay chấp nhận downtime. Vì vậy hồ sơ máy (`ops/env/profile-m.env`, `profile-l.env`, dùng cùng `production.env`) **chỉ được khác nhau** ở:

- giới hạn RAM và CPU của từng container;
- tham số số học: pool kết nối, bộ nhớ PostgreSQL, `maxmemory` của Valkey, trần của NATS và Alloy;
- worker nặng nào được cấp chỗ (quét ảnh bằng AI, video).

Hồ sơ **không được khác nhau** ở cách cài đặt, cách render web, cơ chế bảo mật, bộ test, quy trình deploy hay SLO. Mọi hồ sơ chạy cùng một tập thành phần: 8 service nghiệp vụ (mỗi service một process), `gateway`, `realtime`, `web` (Next.js standalone), `media-worker`, PostgreSQL, NATS, Valkey, Caddy, hai `cloudflared`, Alloy. CI render và kiểm tra cả hai file hồ sơ (Plan 6 §7.1). Lượt trước có thêm hồ sơ S (2 vCPU / 2 GB: web tĩnh, không Valkey, không realtime); đã bỏ, vì đó là một kiến trúc khác chứ không phải một máy nhỏ hơn ([ra-soat-v0.5.md](ra-soat-v0.5.md) §12).

| Hồ sơ | Máy | Dùng cho | Worker nặng được cấp chỗ |
|---|---|---|---|
| **M** (thuê ban đầu) | **2 vCPU / 4 GB** | P0 và thử kín 5–10 người; toàn trường **chỉ khi** bài nghiệm thu bên dưới đạt trên đúng gói này | `media-worker` xử lý ảnh (kiểm tra file, xoá EXIF/GPS, tạo WebP, ảnh tới 40 MP, mỗi lần một job). Quét ảnh bằng AI và video chưa bật |
| **L** | **4 vCPU / 6 GB** | Toàn trường nếu bài nghiệm thu trên 4 GB không đạt; bật quét ảnh và video | Như M, cộng quét ảnh (ONNX Runtime một luồng) và video (ffmpeg 1–2 luồng), cả máy một job nặng tại một thời điểm. Bật quét và video thì lập kế hoạch **8 GB**, chỉ giữ 6 GB nếu bài tải có bật quét và video đạt |

- **Tính năng chưa bật là quyết định sản phẩm theo giai đoạn** (Plan 5), không phải do máy: quét ảnh bằng AI, video, crawl tin trường, ghép đôi, vị trí, nhập thời khoá biểu từ file. Chúng bị khoá ở cấp hệ thống (§3.6); code và test của chúng vẫn chạy trong CI ở trạng thái bật. Quét ảnh tắt là bớt một lớp bảo vệ: ảnh vẫn qua kiểm tra file, xoá EXIF/GPS, đối chiếu danh sách hash bị chặn, người đăng tự gắn nhãn nhạy cảm, người xem báo cáo (Plan 3 §5.16). Nếu lúc mở toàn trường cần quét tự động thì máy phải ở hồ sơ L và bài nghiệm thu chạy với quét bật.
- **Không gộp service để tiết kiệm**: mọi hồ sơ giữ mỗi service một process, một database và user riêng, outbox riêng.
- **Đổi hồ sơ** là nâng gói VPS (hoặc chuyển máy theo runbook, Plan 3 §11), đổi file hồ sơ rồi deploy lại theo manifest. Không đổi code.
- **Tín hiệu phải nâng máy** (đo trong giờ cao điểm, sau khi đã sửa rò rỉ bộ nhớ và dời việc nặng ra ngoài giờ cao điểm; tìm thủ phạm bằng `memory.current`, `memory.stat`, `memory.events` của cgroup từng container):
  - RAM máy > 80% kéo dài 15 phút ở nhiều đỉnh, hoặc vượt 85% lặp lại.
  - Có OOM, hoặc áp lực bộ nhớ (PSI `memory full avg60` > 1%) trùng lúc p95 tăng.
  - CPU > 70% kéo dài 15 phút kèm p95 vượt ngân sách hoặc event loop lag > 200 ms.
  - Thời gian chờ pool DB p95 > 20 ms kéo dài.
  - Hàng đợi media tăng mãi trong khi CPU đã hết (Plan 3 §10).

#### Staging: Swarm một node dựng tạm trên runner của GitHub

Không có máy staging, và không chạy staging trên máy production. Repo public nên runner chuẩn của GitHub (4 vCPU / 16 GB, có Docker) miễn phí. Staging là một môi trường dựng tạm trên runner đó rồi bỏ, nhưng **chạy đúng như production**:

- **Cùng stack**: runner chạy `docker swarm init` rồi deploy **đúng `docker-stack.yml` và `profile-m.env`** bằng cùng công cụ render, cùng digest, cùng cách dùng Swarm secret và config (giá trị giả), cùng giới hạn RAM và CPU. Chỉ dữ liệu, bí mật, tên miền và đầu ra là khác. Job so cấu hình Swarm đã áp dụng (`docker service inspect`) với manifest và file hồ sơ. Không còn file `compose.ci.yml` riêng.
- **Trước mỗi bản phát hành**: job `release-staging` trên PR phát hành nâng schema từ `source_schema` ghi trong manifest (schema của bản production đang chạy), nạp dữ liệu giả, chạy smoke test, e2e luồng chính, thử cập nhật lần lượt và quay lui giữa digest cũ và mới, k6 ngắn kèm đo RAM từng container. Job đỏ thì PR không được merge, nên không có tag nào để ký. Lúc deploy, agent so schema đang chạy trên production với `source_schema` của manifest; khác thì dừng (Plan 3 §9).
- **Hằng đêm**: workflow theo lịch chạy cùng bộ đó với bản mới nhất của `main`, thêm **ma trận tính năng** (bật quét ảnh và video, vì runner đủ RAM) và **thử xoá cache CDN thật** trên tên miền và bucket staging. Số đo k6 chỉ để so giữa các đêm.
- **Việc cần máy thật** (Cloudflare Tunnel, bài nghiệm thu tải, thử nâng Docker hay Ubuntu, diễn tập khôi phục): làm trên VPS thuê theo giờ **cùng gói** với máy production.
- **Cách ly**: chỉ dữ liệu giả; `APP_ENV=staging` ép tắt push và email ra ngoài. Khoá của bucket R2 staging và token xoá cache chỉ có quyền trên tài nguyên staging, lưu trong environment `staging` của GitHub và chỉ workflow chạy trên nhánh `main` dùng được (PR không nhận được). Không bao giờ dùng khoá production.

#### Ngân sách RAM theo hồ sơ

Đơn vị là MiB. Đây là ngân sách thiết kế khi phục vụ tải toàn trường (100 request/giây, 500 WebSocket), không phải tổng giới hạn cgroup; số đo thật thay thế ở P0–P1. Vùng nhớ chung của PostgreSQL tính một lần, swap tính bằng 0. Số lấy theo hai lượt review của Codex CLI ([giảm cấu hình](reviews/codex-cli-toi-uu-cau-hinh.md), [không hạ chất lượng](reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md)).

| Thành phần (MiB) | M · 4 GB | L · 6 GB |
|---|---:|---:|
| Linux, Docker/Swarm, Tailscale, deploy agent, phần kernel | 400 | 450 |
| Caddy + hai `cloudflared` | 140 | 140 |
| `web` (Next.js standalone) | 200 | 230 |
| `gateway` | 125 | 150 |
| `realtime` (gồm hàng đợi gửi) | 125 | 160 |
| 8 service nghiệp vụ, phần nền | 905 | 1.040 |
| Hai lượt băm Argon2id đồng thời trong `identity` | 128 | 128 |
| PostgreSQL (Plan 4 §12) | 680 | 950 |
| NATS JetStream + KV | 95 | 125 |
| Valkey | 100 | 170 |
| Alloy: log, metrics, trace (gồm tail sampling) | 125 | 170 |
| pgBackRest, đẩy WAL | 35 | 50 |
| `media-worker` (ảnh 40 MP, một job; quét và video tắt) | 384 | 384 |
| **Đỉnh phục vụ** | **3.442** | **4.147** |
| Dự phòng cho **một** tác vụ vận hành: bản mới lớn nhất khi cập nhật lần lượt (`identity`, ~288 MiB gồm hai lượt băm), hoặc sao lưu đầy đủ, hoặc migration | 300 | 480 |
| **Đỉnh phải nghiệm thu** | **3.742** | **4.627** |
| Ngưỡng 85% | 3.481 | 5.222 |
| **Chênh lệch** | **thiếu 261** | **dư 595** |

Bật quét ảnh và video ở hồ sơ L: `media-worker` lên ~1.152 MiB, đỉnh phải nghiệm thu ~5.395 MiB, vượt ngưỡng 85% của máy 6 GB khoảng 173 MiB. Vì vậy lập kế hoạch 8 GB (ngưỡng 6.963 MiB), chỉ giữ 6 GB nếu bài tải đầy đủ đạt.

**Kết luận**: máy 4 GB đủ cho P0 và thử kín, vì tải lúc đó nhỏ hơn nhiều so với bảng. Với tải toàn trường, ngân sách thiết kế vượt ngưỡng 85% khoảng 261 MiB. Số đo thật có thể thấp hơn ngân sách nhưng không được giả định: toàn trường trên 4 GB chỉ được duyệt khi bài nghiệm thu dưới đây đạt trên VPS cùng gói; không đạt thì nâng lên 4 vCPU / 6 GB trước khi mở toàn trường. **Không** tắt thành phần, đổi cách cài đặt hay nới giới hạn an toàn để vừa 4 GB.

**Bài nghiệm thu mở toàn trường** (trên VPS thuê theo giờ cùng gói, tải bắn từ một máy khác, Plan 6 §7.2): 100 request/giây thực tới origin theo kịch bản của phạm vi sắp mở, 500 WebSocket trong ít nhất 30 phút, upload ảnh sát giới hạn; thêm một đợt đăng nhập dồn, client đọc chậm và kết nối lại hàng loạt; lặp dưới tải với **từng** tác vụ: sao lưu đầy đủ, migration, cập nhật lần lượt, quay lui. Phải đạt đồng thời:

- API đọc p95 ≤ 150 ms, ghi và chat p95 ≤ 300 ms, lỗi ngoài dự kiến < 0,1%; cập nhật lần lượt và quay lui không gây lỗi phục vụ; đồng bộ lại không mất, không trùng tin.
- RAM máy (`1 − MemAvailable/MemTotal`) ≤ 85% ở mọi kịch bản, không OOM, không swap-in/out kéo dài; chờ pool DB p95 ≤ 20 ms ở tải ổn định; hàng đợi không tăng mãi; worker xong việc trong thời hạn đã đặt.
- RPO ≤ 15 phút, RTO ≤ 4 giờ qua diễn tập; có bằng chứng về xoá cache CDN, bảo vệ đăng nhập khi Valkey lỗi và trace của request lỗi, chậm.

Điều kiện vận hành bắt buộc ở mọi hồ sơ:

1. Sao lưu đầy đủ, migration nặng và deploy **không chạy chồng nhau**: dùng chung một khoá trên máy (Plan 3 §9, §11). Đẩy WAL vẫn chạy liên tục.
2. Deploy luôn `start-first` cho service không có dữ liệu. Agent kiểm tra RAM và kết nối DB trước mỗi service; không đủ thì **dừng và báo**, không tự chuyển sang `stop-first` (Plan 3 §9).
3. **Ngân sách theo service nằm trong repo** (`ops/budgets/`): RAM lúc nền, lúc đỉnh tải và lúc khởi động của từng service ở hồ sơ M. `perf-smoke` đo bằng cgroup trên staging và chặn hồi quy (Plan 6 §6.1). Muốn vượt thì sửa code, hoặc chuyển ngân sách giữa các service có duyệt; trần của máy và SLO không đổi.

Kết quả đo ghi theo từng container bằng cgroup (`memory.current`, `memory.peak`, `memory.events`, `memory.stat`, gồm tiến trình con), kèm RSS và PSS để chẩn đoán. Swap 2 GB chỉ là lưới an toàn. Trên máy production không có runner CI, việc build image hay staging nào.

## 5. Nguyên tắc để thêm tính năng không chồng chéo

Đây là phần trả lời yêu cầu "hệ thống đủ ổn, OOP, sau này thêm tính năng mới không bị rối hay xung đột".

1. **Một tính năng có một chủ sở hữu**: hoặc là module mới trong service hiện có (cùng miền dữ liệu), hoặc là service mới (miền dữ liệu mới). Bảng quyết định nằm trong Plan 7 (bộ rule cho agent).
2. **Điểm mở rộng (extension point) được thiết kế sẵn ở lõi**, tính năng mới cắm vào thay vì sửa lõi:
   - **Loại bài viết / đính kèm** (`PostKind`, `AttachmentKind`): bình chọn, check-in quán ăn, chia sẻ đánh giá giáo viên… mỗi loại là một class đăng ký vào registry, có schema Zod riêng. Bảng `posts` không đổi khi thêm loại mới.
   - **Loại thông báo** (`NotificationType`): đăng ký template + kênh, không sửa service notification.
   - **Cờ quyền** (permission flags): danh sách bit chỉ được **thêm**, không đổi nghĩa bit cũ.
   - **Sự kiện**: tính năng mới chỉ cần **đăng ký nghe** sự kiện có sẵn (ví dụ streak nghe `message.sent`), không sửa service phát.
   - **Loại tài khoản** (`AccountType`): mỗi loại là một class khai báo năng lực (capabilities), không rải `if (type === ...)` khắp code.
3. **Tính năng mới bật dần bằng công tắc lớp 3** (khoá `release.<tên>`, §3.6): thử nghiệm kín → một nhóm → toàn trường. Mỗi công tắc phát hành có người phụ trách và hạn gỡ, phát hành xong thì gỡ để code không tích tụ nhánh `if` cũ.
4. **Hợp đồng có phiên bản**: sự kiện `content.post.created.v1`; thay đổi phá vỡ = phiên bản mới, giữ song song bản cũ đến khi mọi consumer chuyển xong.
5. **Không chia sẻ code nghiệp vụ giữa các service** qua thư viện chung; chỉ chia sẻ hạ tầng (logging, auth guard, outbox, client DB) và hợp đồng.
6. **Không hardcode tham số vận hành**: giới hạn, ngưỡng, thời hạn, kích thước là khoá config; hành vi admin hay người dùng có thể muốn bật tắt là khoá tính năng (§3.6). Thêm khoá là thêm một dòng vào registry, không sửa trang quản trị.

## 6. An toàn và riêng tư (bản gọn)

Phần pháp lý đã gỡ theo yêu cầu. Giữ lại những nguyên tắc kỹ thuật rẻ nhưng tránh được sự cố lớn:

1. **Ẩn danh với người dùng, truy vết được với hệ thống**: confession/đánh giá ẩn danh lưu người đăng ở bảng tách riêng; chỉ mod được cấp quyền đặc biệt mới xem, có ghi nhật ký.
2. **Kiểm duyệt theo báo cáo** (report-driven): nội dung đăng ngay, mod chỉ xử lý khi có báo cáo hoặc vấn đề lớn. Confession mặc định **đăng ngay**; có công tắc chuyển sang "duyệt trước" theo trường nếu cần (tính năng `content.confession.preApproval`).
3. **Ảnh nhạy cảm: cảnh báo kiểu Facebook, bật tắt được** (chi tiết Plan 3 §5.16). Ảnh bị đánh dấu nhạy cảm (người đăng tự đánh dấu, bộ quét tự động, báo cáo, hoặc mod) hiện mờ kèm dòng "Nội dung nhạy cảm" và nút "Xem ảnh". Người dùng tắt được cảnh báo cho riêng mình trong cài đặt; mỗi trường bật tắt được bộ quét tự động. Riêng ảnh bộ quét chấm là **khoả thân/tình dục rõ ràng** thì ẩn hẳn chờ mod xem, không có nút xem: phần lớn người dùng dưới 18 tuổi nên loại ảnh này có thể là nội dung phạm pháp, và Facebook cũng gỡ loại ảnh này chứ không chỉ cảnh báo. Vòng 5 chốt việc ẩn này là **tính năng bật tắt được** (`safety.restricted.hideUntilReviewed`): mặc định bật và khuyến nghị khoá ở cấp hệ thống; trường nào tắt thì ảnh đó vẫn bị che với cảnh báo rõ hơn, không bao giờ tự hiện, và vẫn vào hàng đợi mod.
4. **Chặn, báo cáo, tắt tiếng** có mặt ở mọi chỗ có tương tác giữa người với người.
5. **Vị trí bạn bè**: mặc định tắt, chỉ chia sẻ với người được chọn, có chế độ ẩn, không lưu lịch sử.
6. **Story, ảnh xem một lần, bài tự xoá**: không ai xem được ngay khi hết hạn, xoá thật khỏi DB và kho media trong vòng 2 giờ sau hạn (ảnh xem một lần: 24 giờ sau khi được xem, để người nhận kịp báo cáo); nội dung đang bị báo cáo được giữ làm bằng chứng tới khi hồ sơ đóng, chỉ mod xử lý hồ sơ xem được (Plan 3 §5.4, §5.17); thông báo rõ là người khác vẫn có thể chụp màn hình.
7. **Không thu thập dữ liệu không cần**: không có dữ liệu phụ huynh; SĐT là thông tin tuỳ chọn, không xác thực.
8. **Rate limit và chống spam** ở gateway, giới hạn chỉnh được trong config `ratelimit.*`; **Cloudflare Turnstile** ở đăng ký, đăng nhập sai nhiều lần, quên mật khẩu.
9. **Xử phạt có lý do và được kháng nghị**: người bị gỡ nội dung hay bị xử phạt biết vi phạm quy tắc nào và được yêu cầu xem xét lại; người xem lại khác người quyết định ban đầu (Plan 3 §5.17).
10. **Dữ liệu của mình**: người dùng tải được dữ liệu của mình và xoá tài khoản thật sự; dữ liệu đã xoá không "sống lại" sau khi khôi phục bản sao lưu (Plan 3 §5.18, Plan 4 §15).
11. **Xác thực hai bước bắt buộc cho admin và mod** (passkey hoặc ứng dụng xác thực), vì các tài khoản này xem được danh tính người đăng ẩn danh và đổi được cấu hình của cả trường (Plan 3 §4.1).

## 7. Rủi ro chính

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Ngân sách RAM sát trên máy 4 GB (OOM lúc deploy, sao lưu, migration) | Trung bình | Không cắt thành phần hay chất lượng để vừa máy; sao lưu đầy đủ, migration nặng và deploy dùng chung một khoá để không chồng nhau; deploy `start-first`, thiếu RAM hay kết nối DB thì dừng và báo; giới hạn RAM cứng từng container; ngân sách RAM theo service kiểm tra trong CI; mở toàn trường chỉ khi bài nghiệm thu trên VPS cùng gói đạt, không đạt thì nâng 4 vCPU / 6 GB; tín hiệu nâng máy rõ ràng (§4.4) |
| VPS Linux hỏng hẳn | Thấp | Không có máy chạy sẵn (anh chấp nhận để tiết kiệm): cô lập máy cũ bằng cách đổi token tunnel, thuê VPS Linux mới cùng gói, dựng bằng `bootstrap.sh`, khôi phục từ B2; mục tiêu ≤ 4 giờ, RPO vẫn 15 phút; diễn tập cuối mỗi giai đoạn trên VPS thuê theo giờ (Plan 3 §11) |
| Staging trên runner GitHub khác máy thật | Thấp–trung bình | Cùng image, cùng digest, cùng `docker-stack.yml` và file hồ sơ trên Swarm một node, cùng giới hạn RAM; kết quả `release-staging` gắn với `source_schema` của manifest; việc cần máy thật (tunnel, CDN, kiểm thử tải, nâng hệ điều hành) làm trên VPS thuê theo giờ trước mỗi lần mở rộng giai đoạn (§4.4) |
| Cổng Docker publish đi vòng qua tường lửa `ufw` | Trung bình nếu không biết | Stack không publish cổng nào ra Internet (cloudflared kết nối ra ngoài); CI chặn file stack có `ports:` công khai (Plan 3 §7.3) |
| Tên miền mới bị bộ lọc thư rác nghi ngờ (email OTP vào thư rác) | Trung bình | Mua tên miền sớm, cấu hình SPF/DKIM/DMARC, gửi qua dịch vụ email giao dịch có uy tín, thử với Gmail/Outlook trước khi ra mắt (Plan 3 §4.1) |
| Lỗi nhất quán dữ liệu giữa service | Trung bình | Outbox, idempotency, test hợp đồng, công cụ phát lại sự kiện |
| Realtime/presence làm chậm toàn hệ thống | Trung bình | Thiết kế theo cách Slack/Discord (Plan 4 §7): chỉ đẩy online cho người đang hiển thị trên màn hình, gộp và giảm tần suất |
| Mất dữ liệu | Trung bình | Backup + WAL ra nhà cung cấp khác, `archive_timeout` 5 phút để giữ RPO 15 phút, diễn tập khôi phục hằng tháng |
| Vượt hạn mức gói miễn phí (GitHub Actions, Grafana Cloud, R2, email) | Trung bình | Bảng hạn mức ở Plan 4 §13; đo hằng tuần, cảnh báo ở 70%; repo public nên runner của GitHub không tính hạn mức (nếu chuyển private thì e2e chạy hằng đêm thay vì mỗi PR); nhãn metrics không chứa id (Plan 3 §9, §10) |
| Chỉnh sai config hoặc tính năng qua giao diện (tắt bộ quét, nới rate limit…) | Trung bình | Kiểm tra kiểu và ràng buộc trước khi lưu, khoá rủi ro cao bắt nhập lý do và xác nhận, lịch sử và quay lại một nút, thử trên staging rồi xuất/nhập file (Plan 3 §13) |
| Workflow CI bị lợi dụng (repo public, người lạ mở PR) | Thấp–trung bình | Không có runner tự host; PR của người ngoài phải được anh duyệt mới chạy workflow; workflow chạy code PR chỉ có quyền đọc, không có bí mật, không dùng `pull_request_target`; action ghim theo SHA; production chỉ deploy tag có chữ ký của anh (Plan 3 §9) |
| AI agent làm lệch kiến trúc/không nhất quán | Trung bình | Bộ rule/skill (Plan 7), generator tạo khung code, test kiến trúc, review chéo Claude ↔ Codex |
| Tính năng vị trí không chạy nền trên web | Chắc chắn | Ghi rõ giới hạn; bản đầy đủ chờ app native |

## 8. Bản ghi quyết định kiến trúc (ADR)

Ghi vào `docs/adr/` sau khi plan được duyệt:

- ADR-0001: Microservices thô, ~12 service theo miền
- ADR-0002: Node.js 26 LTS + TypeScript + NestJS 12; realtime bằng uWebSockets.js
- ADR-0003: Next.js cho web; mọi logic nghiệp vụ ở backend
- ADR-0004: NATS JetStream + transactional outbox thay cho Kafka
- ADR-0005: Mỗi service một database PostgreSQL
- ADR-0006: Valkey làm cache/presence
- ADR-0007: Docker Swarm 1 node chạy thẳng trên một VPS Linux theo hồ sơ máy M / L, hồ sơ chỉ khác tài nguyên, không khác cách cài đặt; staging là Swarm một node dựng tạm trên runner của GitHub với đúng file stack của production; máy thay thế thuê theo giờ khi cần; quy tắc chuyển máy; Caddy + Cloudflare Tunnel
- ADR-0008: Media trên Cloudflare R2, upload trực tiếp; bucket công khai qua CDN chỉ cho nội dung công khai, còn lại ở bucket riêng tư với URL ký; kho lưu trữ mở rộng được nhiều nhà cung cấp
- ADR-0009: Mô hình phân quyền kiểu Discord (role, tag, huy hiệu, ghi đè theo không gian)
- ADR-0010: Đồng bộ kiểu Telegram (số thứ tự sự kiện theo người dùng + lấy phần chênh lệch)
- ADR-0011: Tiêu chí viết lại một service/hàm bằng Rust
- ADR-0012: Nội dung nhạy cảm ba mức (bình thường, cảnh báo, ẩn chờ mod) và các công tắc
- ADR-0013: Cấu hình ba lớp (biến môi trường, config, tính năng); registry trong `contracts`; service `settings` + NATS KV
- ADR-0014: CI/CD trên GitHub cho repo public: mọi job trên runner của GitHub, không runner tự host, deploy kiểu kéo qua staging, production chỉ nhận tag có chữ ký của chủ dự án, image trên GHCR
