# Plan 1 — Tổng quan và kiến trúc hệ thống

> Trạng thái: BẢN NHÁP v0.1 · Ngày: 2026-12-01

## 1. Mục tiêu

Xây dựng một mạng xã hội riêng cho học sinh THPT, lấy "confession" làm hạt nhân, kết hợp các tiện ích học đường (thời khoá biểu, đánh giá giáo viên, quán ăn gần trường, tin trường). Hệ thống phải:

- **An toàn cho người dùng chưa thành niên**: kiểm duyệt, chống quấy rối, bảo vệ dữ liệu vị trí, tuân thủ pháp luật Việt Nam về dữ liệu cá nhân.
- **Chạy ổn định trên một VPS Windows cấu hình nhỏ** với chi phí gần như bằng 0 ngoài tiền VPS.
- **Mở rộng được** từ 1 trường lên nhiều trường mà không phải viết lại.
- **Dễ giao việc cho AI agent**: ranh giới module rõ, quy ước chặt, test tự động bắt lỗi trước khi người duyệt.

### Không phải mục tiêu (ít nhất ở giai đoạn đầu)
- Không kiếm tiền, không quảng cáo, không thu thập dữ liệu để bán.
- Không làm livestream, gọi video/voice (rất tốn băng thông và CPU).
- Không đạt "chống chụp màn hình tuyệt đối" trên web (về kỹ thuật là không thể, xem mục 6).

## 2. Giả định

| Hạng mục | Giả định | Nguồn |
|---|---|---|
| Người dùng | 1 trường, ~1.500 học sinh; ra mắt với 5–10 người quen | Chủ dự án |
| Tải mục tiêu thiết kế | 1.500 user đăng ký, ~900 hoạt động/ngày, đỉnh ~300–500 online cùng lúc (giờ ra chơi, tối) | Ước tính của Claude |
| Đa trường | Sau này nhiều trường trên 1 hệ thống, mỗi trường có không gian riêng + không gian chung | Chủ dự án |
| Server | 1 VPS Windows Server thuê ở datacenter, 4 vCPU / 6 GB RAM (❓ Q2), chưa rõ chạy được Docker/WSL2 | Chủ dự án |
| Ngân sách | Càng rẻ càng tốt, tự chi trả | Chủ dự án |
| Đội ngũ | Chủ dự án (senior, có kinh nghiệm production Windows) + AI agent viết code | Chủ dự án |
| Nền tảng | Web app (PWA) trước, app native iOS/Android sau | Chủ dự án |

### Ước tính tải (để chọn kiến trúc, không phải để mua phần cứng)

- Đỉnh ~500 người online, mỗi người ~1 request/5 giây khi lướt feed → **~100 request/giây** đỉnh. ASP.NET Core trên 4 vCPU xử lý hàng nghìn request/giây với truy vấn có index; tức là dư 10–20 lần.
- 500 kết nối realtime (WebSocket) → vài chục MB RAM.
- Media: 900 người × 2 ảnh/ngày × ~250 KB (sau nén WebP) ≈ **450 MB/ngày**. Story tự xoá sau 24h, nên dung lượng lưu lâu dài chỉ khoảng **8–12 GB/tháng**.
- Băng thông: phần nặng nhất là ảnh. Nếu ảnh đi qua CDN (Cloudflare) thì VPS gần như không tốn băng thông cho ảnh.

**Kết luận**: điểm nghẽn thật sự không phải CPU mà là **RAM (6 GB chia cho Windows + DB + app)** và **băng thông ảnh/video**. Kiến trúc phải tối ưu hai thứ này.

## 3. Phân tích kiến trúc

### 3.1. Các lựa chọn

| Tiêu chí | A. Microservices | B. Monolith "một cục" | C. **Monolith module hoá (Modular Monolith)** |
|---|---|---|---|
| RAM trên VPS 6 GB | Tệ: mỗi service một runtime (~150–300 MB), cộng service mesh/broker | Tốt nhất | Tốt (1–3 process) |
| Vận hành trên Windows không Docker | Rất khó (10+ Windows Service, phiên bản lệch nhau) | Dễ | Dễ |
| Độ phức tạp phân tán (mạng, retry, nhất quán dữ liệu) | Cao | Không có | Không có (giao tiếp trong process) |
| Ranh giới code rõ cho AI agent | Rõ | **Kém** — dễ thành "spaghetti" | **Rõ** — mỗi module là một thư mục/project có hợp đồng riêng, được kiểm tra bằng test kiến trúc |
| Scale khi đông | Scale từng service | Scale cả khối | Scale cả khối; khi cần thì **tách module nóng** (ví dụ chat) thành service riêng |
| Phù hợp đội 1 người + AI | Không | Tạm | **Có** |

### 3.2. Đề xuất: Monolith module hoá, chạy thành 3 process

Một codebase, một solution, nhưng **3 điểm khởi chạy (entrypoint)** để cô lập lỗi và tài nguyên:

```
                    Internet
                       │
              ┌────────▼────────┐
              │  Cloudflare     │  DNS, TLS, chống DDoS, cache ảnh & file tĩnh (gói Free)
              └───┬─────────┬───┘
     ảnh/video    │         │  API + WebSocket
   ┌──────────────▼─┐   ┌───▼──────────────────────────── VPS Windows Server ─────┐
   │ Cloudflare R2  │   │  IIS (reverse proxy, file tĩnh của web app)              │
   │ (lưu media)    │   │     │                       │                           │
   └────────────────┘   │  ┌──▼──────────┐   ┌────────▼────────┐  ┌────────────┐  │
           ▲            │  │ Api         │   │ Realtime        │  │ Worker     │  │
           │ upload     │  │ (REST)      │   │ (SignalR hub)   │  │ (job nền)  │  │
           │ trực tiếp  │  └──┬──────────┘   └────────┬────────┘  └─────┬──────┘  │
           │ bằng URL   │     │   cùng codebase, cùng các module        │         │
           │ đã ký      │  ┌──▼─────────────────────────────────────────▼──────┐  │
           │            │  │ PostgreSQL (dữ liệu chính, hàng đợi job, outbox)  │  │
                        │  │ Garnet (cache, presence, rate limit, pub/sub)      │  │
                        │  └────────────────────────────────────────────────────┘  │
                        └──────────────────────────────────────────────────────────┘
```

- **Api**: REST API cho web/app. Không giữ trạng thái, có thể chạy nhiều bản.
- **Realtime**: giữ kết nối WebSocket (chat, thông báo, đang gõ, online). Tách riêng để deploy API không làm rớt kết nối chat, và để tiến trình giữ hàng trăm kết nối không ảnh hưởng API.
- **Worker**: việc nền — xử lý ảnh, xoá bài hết hạn, crawl tin trường, gửi thông báo đẩy, quét nội dung vi phạm, tính streak.

Ba process **dùng chung các module nghiệp vụ**, chỉ khác phần "host". Khi một module cần scale riêng (thường là chat), ta tách nó ra thành service mà không phải viết lại logic.

### 3.3. Các module nghiệp vụ (bounded context)

| Module | Trách nhiệm |
|---|---|
| `Identity` | Đăng ký, đăng nhập, phiên, xác minh (email/số điện thoại/học sinh) |
| `Tenancy` | Trường, không gian riêng/chung, cấu hình theo trường |
| `Accounts` | Hồ sơ, loại tài khoản (cá nhân, CLB, lớp, khối, trường), quản trị viên của tài khoản tổ chức |
| `Access` | Vai trò, quyền, phạm vi (nền tảng/trường/nhóm) |
| `Social` | Theo dõi, bạn bè, chặn |
| `Content` | Bài viết, bình luận, reaction, bài tự xoá, confession |
| `Stories` | Story 24h, lượt xem |
| `Messaging` | Chat 1-1, nhóm, ảnh xem một lần, streak |
| `AnonMatch` | Ghép đôi ẩn danh, đồng ý hiện danh tính |
| `Moderation` | Báo cáo, hàng đợi duyệt, lọc tự động, xử phạt, nhật ký |
| `Campus` | Thời khoá biểu, đánh giá giáo viên, tin trường (gồm crawler) |
| `Places` | Quán ăn, đánh giá, bản đồ |
| `Location` | Chia sẻ vị trí bạn bè |
| `Notifications` | Thông báo trong app, Web Push, email |
| `Media` | Upload, xử lý, phân phối, xoá ảnh/video |
| `Search` | Tìm kiếm tiếng Việt (có dấu/không dấu) |

Quy tắc giữa các module (bắt buộc, được kiểm tra tự động — xem Plan 6):
1. Module chỉ gọi module khác qua **interface công khai** (`Contracts`) hoặc **sự kiện (domain event)**; không truy cập bảng của module khác.
2. Mỗi module sở hữu một **schema PostgreSQL riêng**.
3. Hiệu ứng phụ chéo module (ví dụ: bài bị xoá → xoá media → xoá thông báo) đi qua **outbox + sự kiện**, không gọi trực tiếp đồng bộ.

## 4. Chọn công nghệ

### 4.1. Backend — ❓ Q1

| Tiêu chí | **.NET 10 (ASP.NET Core)** | Node.js 24 (NestJS) | Go |
|---|---|---|---|
| Chạy native trên Windows Server | Tốt nhất (chạy như Windows Service, tích hợp IIS, Event Log) | Được, nhưng hệ sinh thái thiên về Linux | Tốt |
| RAM / hiệu năng | Rất tốt | Trung bình | Rất tốt |
| Realtime | **SignalR** có sẵn: tự fallback, nhóm, backplane | Socket.IO | Tự xây |
| Thư viện xử lý ảnh, job, ORM | ImageSharp/NetVips, EF Core, Npgsql | Sharp, Prisma/Drizzle | Ít hơn |
| AI agent viết code chất lượng | Tốt (kiểu tĩnh, compiler bắt lỗi sớm) | Tốt | Tốt |
| Dùng chung code với frontend | Không (dùng OpenAPI để sinh client TypeScript) | Có (cùng TypeScript) | Không |
| Hỗ trợ dài hạn | .NET 10 là LTS (hỗ trợ đến 11/2028) | Node 24 LTS | — |

**Đề xuất .NET 10**: phù hợp nhất với ràng buộc "Windows Server, không Docker, RAM ít, chủ dự án quen Windows production". Nhược điểm duy nhất (không chia sẻ code TypeScript với frontend) được giải quyết bằng **sinh client TypeScript tự động từ OpenAPI**, giúp frontend và app native sau này luôn khớp kiểu với backend.

### 4.2. Các thành phần còn lại

| Thành phần | Chọn | Lý do | Phương án thay thế |
|---|---|---|---|
| Frontend web | React 19 + Vite + TypeScript, PWA | Không cần SEO (mạng xã hội đóng) → SPA tĩnh, không tốn RAM server cho SSR. Phần lớn kiến thức dùng lại được cho React Native | Next.js (tốn thêm Node process) |
| App native (sau) | React Native + Expo | Dùng chung client API, design token, logic | Flutter |
| CSDL | PostgreSQL 18 + PostGIS | Có bản Windows chính thức; JSONB, full-text, truy vấn địa lý, `SKIP LOCKED` làm hàng đợi | — |
| Cache / presence / pub-sub | **Garnet** (Microsoft, tương thích giao thức Redis, chạy native Windows) | Redis không có bản Windows chính thức; Garnet nhẹ, nhanh, miễn phí | Memurai (bản free giới hạn), Valkey qua WSL2 |
| Hàng đợi / message broker | **PostgreSQL** (bảng outbox + job queue) | 1.500 user không cần Kafka. Kafka cần JVM, ≥ 2 GB RAM, vận hành phức tạp | Khi đa trường lớn: NATS JetStream (một file .exe, chạy được trên Windows) |
| Lưu media | **Cloudflare R2** | 10 GB miễn phí, **không tính phí băng thông tải xuống**, có CDN | Ổ đĩa VPS (qua cùng interface) |
| Reverse proxy | IIS + URL Rewrite + ARR | Có sẵn trên Windows Server, chủ dự án quen | Caddy, YARP |
| Bản đồ | MapLibre GL + bản đồ vector PMTiles (Protomaps) đặt trên R2 | Không trả phí theo lượt xem như Google Maps | Leaflet + tile miễn phí có giới hạn |
| Email | Dịch vụ có gói miễn phí (Resend/Brevo…) | Gửi xác minh, đặt lại mật khẩu | SMTP tự dựng (dễ vào spam) |
| Push | Web Push (VAPID) — miễn phí | iOS hỗ trợ từ 16.4 nếu đã "Thêm vào màn hình chính" | FCM/APNs khi có app native |
| Giám sát | Serilog + Seq (bản miễn phí 1 người dùng) + OpenTelemetry; UptimeRobot/Better Stack gói free | Chạy native Windows, nhẹ | Grafana stack |

### 4.3. Docker: không dùng trên production (giai đoạn đầu)

- VPS chưa chắc hỗ trợ ảo hoá lồng (nested virtualization) để chạy WSL2/Docker.
- Docker trên Windows Server tốn thêm RAM đáng kể — thứ ta đang thiếu nhất.
- Mọi thành phần đã chọn đều **chạy native trên Windows**, nên không cần Docker.
- Docker vẫn được dùng **trên CI (Linux) và máy dev** để chạy test tích hợp với PostgreSQL thật.
- Nếu sau này chuyển sang VPS Linux, các thành phần trên đều chạy được trên Linux (thiết kế không khoá vào Windows).

## 5. Đa trường (multi-tenant) ngay từ đầu

- Mọi dữ liệu thuộc về một trường đều có cột `school_id`. Cơ chế lọc theo trường đặt ở tầng truy cập dữ liệu (global query filter) **và** được kiểm tra bằng test, không dựa vào việc từng dev nhớ thêm điều kiện.
- Có **không gian chung** (`school_id = NULL` hoặc một "trường ảo" liên trường) cho bài đăng/nhóm liên trường.
- Người dùng có **trường chính** (đã xác minh hoặc tự khai) và có thể xem không gian chung.
- Một database duy nhất cho mọi trường (tách DB theo trường chỉ cần khi có yêu cầu pháp lý hay quy mô rất lớn).

Chi tiết trong Plan 4.

## 6. An toàn, quyền riêng tư và pháp lý

> ⚠️ Phần này không phải tư vấn pháp lý. Chủ dự án nên kiểm tra lại các văn bản hiện hành trước khi mở rộng ra toàn trường.

### 6.1. Khung pháp lý cần lưu ý
- **Luật Bảo vệ dữ liệu cá nhân (Luật số 91/2025/QH15, hiệu lực 01/01/2026)** và **Nghị định 13/2023/NĐ-CP** cùng văn bản hướng dẫn: dữ liệu **vị trí** và dữ liệu **trẻ em** là dữ liệu nhạy cảm; xử lý dữ liệu của trẻ từ đủ 7 tuổi cần sự đồng ý của trẻ **và** cha mẹ/người giám hộ. Học sinh THPT phần lớn 15–17 tuổi.
- **Nghị định 147/2024/NĐ-CP** về quản lý dịch vụ Internet: quy định về xác thực tài khoản mạng xã hội (số điện thoại), tài khoản người dưới 16 tuổi, và điều kiện thiết lập mạng xã hội. ❓ Q3: cần xác định nghĩa vụ áp dụng khi mở rộng ra toàn trường.
- Bộ luật Dân sự về danh dự, nhân phẩm (liên quan confession và đánh giá giáo viên).

### 6.2. Nguyên tắc sản phẩm bắt buộc
1. **Ẩn danh với người dùng, không ẩn danh với hệ thống.** Confession và đánh giá ẩn danh vẫn lưu người đăng, được mã hoá và tách bảng. Chỉ người kiểm duyệt cấp cao mới mở xem được, phải nhập lý do, và hành động này được ghi nhật ký.
2. **Confession qua kiểm duyệt trước khi hiện** (lọc tự động + người duyệt). Chế độ "đăng ngay" chỉ bật cho tài khoản uy tín.
3. **Chat ẩn danh ghép đôi chỉ dành cho học sinh đã xác minh thuộc trường** (❓ Q4). Vì ai cũng đăng ký được, nếu không giới hạn thì người lạ (kể cả người lớn) có thể tiếp cận học sinh.
4. **Vị trí bạn bè**: mặc định tắt, bật phải đồng ý rõ ràng, chỉ chia sẻ với người được chọn, có "chế độ ẩn", có làm mờ độ chính xác, **không lưu lịch sử vị trí** (chỉ giữ vị trí gần nhất trong bộ nhớ, tự hết hạn).
5. **Ảnh xem một lần và bài tự xoá**: nói rõ với người dùng rằng người khác vẫn có thể chụp màn hình; dữ liệu bị xoá thật khỏi DB và kho media khi hết hạn; nêu rõ thời gian giữ bản sao lưu.
6. **Chặn, báo cáo, tắt tiếng** có mặt ở mọi nơi có tương tác giữa người với người.
7. **Nội dung khoả thân/tình dục tuyệt đối cấm** (người dùng là trẻ vị thành niên): quét ảnh tự động trước khi hiển thị.
8. **Từ khoá nguy cơ tự hại** → hiện thông tin hỗ trợ (Tổng đài quốc gia bảo vệ trẻ em 111) và báo cho kiểm duyệt.
9. **Tối thiểu hoá dữ liệu**: không thu những gì không cần; người dùng xuất được và xoá được dữ liệu của mình.

## 7. Rủi ro chính

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Confession bị dùng để bắt nạt, bôi nhọ | Cao | Duyệt trước, lọc tên riêng/số điện thoại, xử phạt theo bậc, nhật ký |
| Người lạ tiếp cận học sinh qua chat ẩn danh/vị trí | Cao | Chỉ học sinh đã xác minh, giới hạn trong trường, giới hạn độ tuổi, nút báo cáo khẩn |
| Hết RAM trên VPS | Trung bình | Ngân sách RAM cho từng thành phần (Plan 3), giám sát, cảnh báo |
| Mất dữ liệu | Trung bình | Backup hằng đêm + WAL ra ngoài VPS, diễn tập khôi phục hằng tháng |
| Tính năng vị trí không chạy nền trên web | Chắc chắn | Ghi rõ giới hạn; bản đầy đủ chờ app native |
| AI agent viết code lệch kiến trúc | Trung bình | Test kiến trúc, CI chặn, task có phạm vi hẹp, review theo checklist (Plan 6) |
| Rủi ro pháp lý khi mở rộng | Trung bình | Mục 6, làm việc với nhà trường, chính sách quyền riêng tư rõ ràng |

## 8. Bản ghi quyết định kiến trúc (ADR)

Mỗi quyết định lớn được ghi thành một ADR trong `docs/adr/NNNN-ten.md` (bối cảnh, lựa chọn, quyết định, hệ quả). ADR đầu tiên sau khi duyệt plan:

- ADR-0001: Monolith module hoá, 3 process
- ADR-0002: Stack backend (.NET 10 hoặc theo Q1)
- ADR-0003: Không dùng Docker trên production
- ADR-0004: PostgreSQL làm hàng đợi thay cho Kafka
- ADR-0005: Garnet thay cho Redis trên Windows
- ADR-0006: Media trên Cloudflare R2
- ADR-0007: Ẩn danh với người dùng, truy vết được với hệ thống
