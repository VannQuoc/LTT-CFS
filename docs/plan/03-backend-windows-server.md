# Plan 3 — Backend trên Windows Server

> Trạng thái: BẢN NHÁP v0.1 · Phụ thuộc: Plan 1 (kiến trúc, ❓ Q1 stack), Plan 4 (dữ liệu)
> Plan này giả định .NET 10. Nếu Q1 chọn Node.js, phần vận hành Windows giữ nguyên, phần code đổi tương ứng.

## 1. Mục tiêu vận hành

| Chỉ tiêu | Mục tiêu |
|---|---|
| Uptime | ≥ 99,5%/tháng (≈ 3,6 giờ downtime/tháng, chủ yếu là bảo trì có báo trước) |
| Độ trễ API p95 | ≤ 200 ms (đọc), ≤ 400 ms (ghi) |
| Độ trễ tin nhắn đầu-cuối p95 | ≤ 500 ms |
| RPO (mất dữ liệu tối đa) | ≤ 15 phút |
| RTO (thời gian khôi phục) | ≤ 2 giờ khi hỏng VPS hoàn toàn |
| Deploy | Không downtime cho API; chat kết nối lại tự động trong vài giây |

## 2. Cấu trúc solution

```
backend/
  src/
    Host.Api/              # entrypoint REST (ASP.NET Core Minimal API/Controllers)
    Host.Realtime/         # entrypoint SignalR
    Host.Worker/           # entrypoint job nền (Generic Host, BackgroundService)
    BuildingBlocks/        # dùng chung: kết quả/lỗi, outbox, event bus trong process,
                           # multi-tenant, phân trang con trỏ, clock, ID (UUIDv7), logging
    Modules/
      Identity/
        Identity.Contracts/      # interface + DTO + sự kiện công khai cho module khác
        Identity.Core/           # domain + use case (không phụ thuộc hạ tầng)
        Identity.Infrastructure/ # EF Core DbContext (schema riêng), repo, tích hợp ngoài
        Identity.Api/            # endpoint, ánh xạ request/response
      Content/ … Messaging/ … (tương tự cho mọi module trong Plan 1 §3.3)
  tests/
    Architecture.Tests/    # kiểm tra ranh giới module
    <Module>.UnitTests/
    <Module>.IntegrationTests/
    Api.ContractTests/
```

Phong cách bên trong module: **Vertical slice** (mỗi use case một thư mục: request, validator, handler, test) — dễ giao cho AI agent theo từng task nhỏ, ít đụng file của nhau.

## 3. Thiết kế API

- REST + JSON, tiền tố `/api/v1`. Đặc tả **OpenAPI** sinh từ code, được commit vào repo; CI so sánh để phát hiện thay đổi phá vỡ (breaking change).
- **Phân trang bằng con trỏ** (cursor) cho feed, bình luận, chat — ổn định khi có dữ liệu mới chèn vào, nhanh hơn `OFFSET`.
- Lỗi theo chuẩn RFC 9457 (`application/problem+json`) với mã lỗi ổn định (`content.post_not_found`) để frontend dịch sang tiếng Việt.
- **Idempotency-Key** cho các thao tác tạo (đăng bài, gửi tin, upload) để thử lại không tạo bản trùng.
- ID dạng UUIDv7 (sắp xếp theo thời gian, không lộ số lượng như ID tăng dần).
- Validate đầu vào bằng FluentValidation ở biên; domain tự bảo vệ bất biến của nó.
- Phiên bản hoá: thêm trường thì không đổi version; thay đổi phá vỡ thì `/api/v2` cho endpoint đó.

## 4. Xác thực và phân quyền

- Mật khẩu băm **Argon2id**; chặn mật khẩu đã lộ phổ biến.
- **Access token** JWT ngắn hạn (10 phút), ký bất đối xứng; **refresh token** xoay vòng, lưu băm trong DB, phát hiện tái sử dụng → thu hồi cả chuỗi phiên.
- Danh sách thiết bị/phiên đang đăng nhập, đăng xuất từ xa.
- Đăng nhập Google (tuỳ chọn, miễn phí). OTP số điện thoại khi bật Q3 (chi phí SMS: cân nhắc Zalo ZNS hoặc chỉ xác thực một lần lúc đăng ký).
- Phân quyền dựa trên **chính sách (policy)** kết hợp vai trò có phạm vi (xem Plan 4 §4): mỗi endpoint khai báo quyền cần có, ví dụ `content.post.delete_any` trong phạm vi trường X.
- Kiểm tra quyền sở hữu tài nguyên ở tầng use case, không chỉ ở endpoint.

## 5. Thiết kế các tính năng khó

### 5.1. Feed
- Quy mô 1 trường: **fan-out khi đọc** (truy vấn bài từ người/nhóm đang theo dõi + bài của trường, có index phù hợp), cache trang đầu trong Garnet 30–60 giây.
- Xếp hạng đơn giản, minh bạch: thời gian + tương tác có giảm dần theo thời gian; không thuật toán gây nghiện.
- Khi đa trường lớn: chuyển sang fan-out khi ghi cho người dùng hoạt động (bảng timeline), giữ fan-out khi đọc cho tài khoản nhiều người theo dõi (tài khoản trường).

### 5.2. Confession
Luồng: gửi → lọc tự động (từ khoá, số điện thoại, link, tên riêng trong danh sách học sinh/giáo viên, ảnh) → điểm rủi ro → hàng đợi mod (điểm cao lên trước) → duyệt → cấp số `#CFS` tăng dần theo trường → đăng dưới tên trang confession. Người gửi nhận thông báo kết quả. Liên kết người gửi lưu ở bảng riêng, mã hoá (Plan 4 §6).

### 5.3. Bài tự xoá, story, ảnh xem một lần
- Mỗi bản ghi có `expires_at`. **Truy vấn luôn lọc `expires_at > now()`**, nên nội dung biến mất đúng giờ dù job xoá chạy trễ.
- Worker chạy mỗi phút: xoá cứng bản ghi hết hạn theo lô, phát sự kiện `ContentExpired` → module Media xoá file trên R2, module Notifications xoá thông báo liên quan.
- Ảnh xem một lần: file lưu ở **bucket riêng không công khai**; khi người nhận bấm xem, API kiểm tra chưa xem → đánh dấu đã xem (trong cùng giao dịch) → trả URL đã ký sống 30 giây → worker xoá file sau khi xem hoặc sau 7 ngày nếu không xem.

### 5.4. Chat và streak
- Tin nhắn ghi vào PostgreSQL trước (nguồn sự thật), sau đó phát qua Realtime. Thứ tự trong một cuộc trò chuyện theo `seq` tăng dần mỗi hội thoại.
- Realtime process nhận sự kiện qua pub/sub của Garnet (để API và Realtime ở hai process khác nhau vẫn thông nhau, và sẵn sàng khi chạy nhiều bản Realtime).
- **Streak**: một cặp người dùng giữ streak nếu **cả hai** gửi ít nhất 1 tin trong mỗi ngày theo giờ Việt Nam (Asia/Ho_Chi_Minh). Cập nhật khi ghi tin nhắn (đặt lại cờ ngày); job lúc 00:05 chốt ngày hôm trước, gửi nhắc "Streak sắp mất" lúc 21:00. Quy tắc này cần anh duyệt (❓ có muốn kiểu "chỉ cần 1 bên" không).

### 5.5. Ghép đôi ẩn danh
- Hàng chờ trong Garnet theo trường (+ khối, sở thích tuỳ chọn). Điều kiện: đã xác minh học sinh, không bị cấm ghép, không chặn nhau, chưa ghép với nhau gần đây, chênh lệch tuổi trong giới hạn.
- Ghép thành công → tạo hội thoại loại `anonymous` với biệt danh ngẫu nhiên cho mỗi bên.
- **Hiện danh tính**: bảng `reveal_consents`; chỉ khi có đồng ý của cả hai trong cùng phiên thì API mới trả hồ sơ thật và chuyển hội thoại sang loại thường. Huỷ đồng ý được trước khi bên kia đồng ý.
- Báo cáo trong chat ẩn danh: mod xem được nội dung hội thoại (đã thông báo rõ trong quy tắc).

### 5.6. Vị trí bạn bè
- Client gửi vị trí khi app đang mở (tối đa 1 lần/30–60 giây, chỉ khi di chuyển đáng kể).
- Lưu **chỉ vị trí mới nhất** trong Garnet, khoá theo user, TTL 15 phút → không có lịch sử trong DB. Danh sách người được xem lưu trong PostgreSQL.
- Phát vị trí qua Realtime chỉ tới những người được phép và đang mở bản đồ.
- Làm mờ: chế độ "khu vực" làm tròn toạ độ ~1 km phía server trước khi phát.

### 5.7. Crawl tin trường
- Worker chạy theo lịch (ví dụ 30 phút/lần), tôn trọng robots.txt, User-Agent chung chung, giới hạn tốc độ.
- Phân tích danh sách bài → lưu tiêu đề, tóm tắt, ảnh đại diện, link gốc; khử trùng lặp theo URL/hash. Hiển thị luôn kèm nguồn và link về website trường.
- Bộ phân tích theo từng trường đặt sau một interface (`ISchoolNewsSource`) để thêm trường mới không sửa code lõi.

### 5.8. Thời khoá biểu
- Excel: parser theo mẫu (cấu hình ánh xạ cột/hàng cho từng trường) → dữ liệu có cấu trúc.
- Word/PDF/ảnh: giai đoạn đầu lưu file gốc + trình xem; mod hoặc người đóng góp nhập lưới tay. OCR/AI trích xuất là cải tiến sau, luôn qua mod duyệt.
- Phiên bản hoá: mỗi lớp có nhiều phiên bản TKB theo ngày hiệu lực.

### 5.9. Xử lý media
1. Client xin "phiếu upload" → API trả URL đã ký (presigned) để **upload thẳng lên R2**, không đi qua VPS (tiết kiệm băng thông và RAM của VPS).
2. Client báo hoàn tất → Worker tải về, kiểm tra loại file thật (magic bytes), xoá EXIF/GPS, quét nội dung nhạy cảm, tạo các kích thước 320/720/1080 dạng WebP (NetVips), tính blurhash → ghi lại lên R2.
3. Video story: giới hạn 15 giây, 720p; client nén trước; worker dùng ffmpeg với **tối đa 1 job đồng thời** để không chiếm hết CPU.
4. Quét nội dung nhạy cảm: model phân loại NSFW mã nguồn mở chạy bằng ONNX Runtime trên CPU trong Worker. Ảnh vượt ngưỡng → không hiển thị, vào hàng đợi mod.

## 6. Kiểm duyệt và chống lạm dụng

- **Rate limit** nhiều tầng: Cloudflare (theo IP), ASP.NET Core rate limiter + Garnet (theo user và theo hành động: đăng bài, bình luận, nhắn tin cho người lạ, ghép đôi).
- **Tài khoản mới** bị giới hạn (ví dụ: 3 ngày đầu không nhắn tin cho người lạ, không ghép đôi).
- Bộ lọc từ khoá tiếng Việt có xử lý không dấu, teencode, chèn ký tự (do mod cập nhật danh sách).
- Xử phạt theo bậc: cảnh cáo → hạn chế tính năng → khoá tạm → khoá vĩnh viễn; "ẩn bóng" (shadow-ban) cho spam.
- Mọi hành động của mod/admin ghi vào **nhật ký kiểm toán** không sửa được.

## 7. Vận hành trên Windows Server

### 7.1. Bố trí máy

| Ổ | Nội dung |
|---|---|
| C: | Hệ điều hành, phần mềm |
| D: (ổ dữ liệu riêng nếu VPS cho phép) | Dữ liệu PostgreSQL, WAL, log, bản sao lưu tạm |

### 7.2. Các dịch vụ (đều là Windows Service, tự khởi động, tự khởi động lại khi lỗi)

| Dịch vụ | Cổng (chỉ localhost) | Ngân sách RAM |
|---|---|---|
| Windows Server (hệ điều hành) | — | ~1,8–2,0 GB |
| PostgreSQL 18 | 5432 | ~1,5 GB (`shared_buffers` 512 MB, `work_mem` 8 MB, `max_connections` 60) |
| Garnet | 6379 | ≤ 384 MB (giới hạn cứng) |
| Host.Api | 5001 | ~300 MB |
| Host.Realtime | 5002 | ~250 MB |
| Host.Worker | — | ~400 MB (gồm xử lý ảnh, ONNX) |
| IIS | 443 | ~100 MB |
| Seq (log) | 5341 | ~300 MB |
| **Tổng** | | **~5,0–5,3 GB / 6 GB** |

→ 6 GB chạy được nhưng sát. **8 GB là mức khuyến nghị khi mở cho cả trường.** Dùng `DOTNET_GCHeapHardLimit` và Server GC/ chế độ tiết kiệm RAM (`DOTNET_GCConserveMemory`) cho từng process; PgBouncer không cần ở quy mô này (pool của Npgsql đủ).

Chạy .NET như Windows Service bằng `UseWindowsService()`; cấu hình Recovery: khởi động lại sau 10 giây, 3 lần, rồi báo động.

### 7.3. Mạng và bảo mật máy chủ

- DNS qua Cloudflare, bật proxy (đám mây cam). **Tường lửa Windows chỉ mở 443 cho dải IP của Cloudflare**, hoặc tốt hơn: dùng **Cloudflare Tunnel** (`cloudflared` chạy như Windows Service, kết nối ra ngoài) để **không mở cổng vào nào**.
- RDP: không mở ra Internet; truy cập qua Tailscale/WireGuard (miễn phí) hoặc giới hạn IP; bật NLA; tài khoản admin riêng, mật khẩu mạnh, khoá khi đăng nhập sai nhiều lần.
- PostgreSQL, Garnet chỉ lắng nghe `127.0.0.1`.
- Mỗi dịch vụ chạy bằng tài khoản dịch vụ riêng ít quyền (Virtual Service Account), không chạy bằng Administrator.
- Bí mật (chuỗi kết nối, khoá ký JWT, khoá R2) lưu bằng biến môi trường cấp máy được ACL hoặc DPAPI; không commit vào repo.
- Windows Defender: loại trừ thư mục dữ liệu PostgreSQL khỏi quét thời gian thực (tránh chậm I/O), vẫn quét thư mục upload tạm.
- Windows Update: tự tải, cài trong khung bảo trì cố định (ví dụ 3–5 giờ sáng Chủ nhật), có thông báo trước trong app.

### 7.4. IIS

- Site phục vụ file tĩnh của web app (đã build) với nén Brotli, cache header dài cho file có hash.
- URL Rewrite + ARR làm reverse proxy: `/api/*` → Api, `/hubs/*` → Realtime (bật WebSocket Protocol trong IIS).
- Hai bản Api (cổng 5001 và 5011) để **deploy xanh-lục (blue-green)**: deploy bản mới sang cổng rảnh, kiểm tra health, đổi rule ARR, tắt bản cũ.

### 7.5. Băng thông

| Loại dữ liệu | Đi qua VPS? | Biện pháp |
|---|---|---|
| Ảnh/video | Không (R2 + CDN) | Upload trực tiếp lên R2, tải qua tên miền media được Cloudflare cache |
| File tĩnh web | Lần đầu | Cloudflare cache, file có hash cache 1 năm |
| JSON API | Có | Nén Brotli/gzip, phân trang, chỉ trả trường cần thiết, ETag cho dữ liệu ít đổi (TKB, danh sách giáo viên) |
| WebSocket | Có | Payload nhỏ (chỉ ID + dữ liệu thay đổi), giảm tần suất khi tab ẩn |
| Bản đồ | Không | PMTiles trên R2 |

Ước tính: phần API + WebSocket cho 900 người/ngày chỉ vài GB/tháng — nằm trong mọi gói VPS.

## 8. Chịu tải và mở rộng

Thứ tự mở rộng (chỉ làm bước sau khi đo được bước trước không đủ):

1. **Tối ưu**: index, truy vấn, cache, giảm payload (rẻ nhất, làm trước).
2. **Tinh chỉnh RAM/process** (giới hạn heap, pool kết nối).
3. **Nâng VPS lên 8 GB** (khi mở cho toàn trường).
4. **Tách PostgreSQL ra VPS riêng** (Linux rẻ hơn) khi DB chiếm > 50% tài nguyên.
5. **Chạy nhiều bản Api/Realtime** (đã stateless; SignalR dùng backplane Garnet).
6. **Tách module nóng** (Messaging) thành service riêng; thêm NATS JetStream nếu cần broker thật.
7. **Bản sao đọc** PostgreSQL cho feed/tìm kiếm khi đa trường lớn.

Kiểm thử tải bằng k6 trước mỗi lần mở rộng người dùng (Plan 6 §6): mô phỏng 500 người online, 100 req/s, 500 kết nối WebSocket.

## 9. Triển khai (CI/CD)

1. GitHub Actions build + test (Plan 6) → tạo gói phát hành (self-contained, `win-x64`) + bản build web → đính vào GitHub Release.
2. Trên VPS: **GitHub Actions self-hosted runner** chạy như Windows Service với tài khoản ít quyền, chỉ nhận job deploy từ nhánh `main` có tag, cần duyệt thủ công (environment protection).
3. Script deploy PowerShell (có trong repo, idempotent):
   - Tải gói, kiểm tra checksum.
   - Chạy migration DB (chỉ migration tương thích ngược — kiểu "mở rộng rồi thu hẹp").
   - Deploy blue-green cho Api; khởi động lại Worker; Realtime khởi động lại lần lượt (client tự kết nối lại).
   - Kiểm tra `/health/ready`; lỗi → tự quay về bản trước.
4. Mọi lần deploy ghi lại phiên bản, thời gian, người duyệt.

## 10. Giám sát và cảnh báo

- **Log** có cấu trúc (Serilog) → Seq; giữ 14 ngày. Không ghi nội dung tin nhắn, mật khẩu, token, vị trí vào log.
- **Metrics/trace** OpenTelemetry → Seq (hoặc Grafana Cloud free sau này).
- **Health check**: `/health/live`, `/health/ready` (DB, Garnet, R2).
- **Giám sát từ bên ngoài**: UptimeRobot/Better Stack (miễn phí) gọi health mỗi 1–5 phút, báo qua Telegram/email.
- **Cảnh báo**: RAM > 85%, ổ đĩa > 80%, CPU > 80% trong 5 phút, lỗi 5xx > 1%, p95 > 1 s, backup thất bại, hàng đợi job tồn > 1000, hàng đợi kiểm duyệt tồn > 2 giờ.

## 11. Sao lưu và khôi phục

- `pg_dump` toàn bộ mỗi đêm + **lưu trữ WAL liên tục** (`archive_command`) → đẩy lên một bucket R2 riêng (khác tài khoản/khoá với bucket media) bằng rclone, mã hoá phía client.
- Giữ: 7 bản hằng ngày, 4 bản hằng tuần, 3 bản hằng tháng. Bản sao lưu của dữ liệu đã xoá sẽ hết hạn theo chu kỳ này (ghi trong chính sách quyền riêng tư).
- Media trên R2: bật versioning/lifecycle phù hợp; media đã xoá không giữ lại.
- **Diễn tập khôi phục hằng tháng** trên máy khác (script tự động), ghi kết quả.
- Runbook "VPS chết hoàn toàn": dựng VPS mới bằng script cài đặt (PowerShell DSC hoặc script thường) → khôi phục DB → trỏ Tunnel/DNS.

## 12. Bảo trì

- Lịch: cập nhật phụ thuộc hằng tuần (Dependabot/Renovate tạo PR, CI kiểm tra), cập nhật .NET/PostgreSQL bản vá hằng tháng, nâng bản lớn theo kế hoạch.
- `VACUUM/ANALYZE` tự động (autovacuum) + theo dõi bảng phình; `REINDEX CONCURRENTLY` khi cần.
- Runbook cho các sự cố thường gặp: hết RAM, đầy ổ, DB chậm, Realtime mất kết nối hàng loạt, bị spam tấn công.
- Tài liệu vận hành nằm trong `docs/ops/`.

## 13. Câu hỏi mở
- ❓ VPS có cho thêm ổ dữ liệu riêng và snapshot không? (snapshot của nhà cung cấp là lớp backup bổ sung rất rẻ)
- ❓ Quy tắc streak: cả hai cùng nhắn mỗi ngày (đề xuất) hay chỉ cần một bên?
