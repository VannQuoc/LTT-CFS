# Plan 3 — Backend (Node.js microservices) trên Windows Server

> Trạng thái: BẢN NHÁP **v0.2** · Phụ thuộc: Plan 1 (kiến trúc), Plan 4 (dữ liệu, quyền, presence)
> Thay đổi so với v0.1: viết lại cho **Node.js + NestJS + microservices**; auth theo góp ý (Google, OTP email bật/tắt, SĐT chỉ là thông tin); phần tính năng lõi được nghiên cứu sâu theo cách các nền tảng lớn làm; thêm phần **kỹ thuật hiệu năng**; mở rộng phần scale.

## 1. Mục tiêu vận hành

| Chỉ tiêu | Mục tiêu |
|---|---|
| Uptime | ≥ 99,5%/tháng |
| API p95 | ≤ 150 ms (đọc), ≤ 300 ms (ghi), đo tại gateway |
| Tin nhắn đầu-cuối p95 | ≤ 300 ms |
| RAM toàn hệ thống lúc đỉnh | ≤ 85% của 6 GB |
| RAM mỗi kết nối WebSocket | ≤ 10 KB |
| RPO / RTO | ≤ 15 phút / ≤ 2 giờ |
| Deploy | Không downtime cho API; client realtime tự kết nối lại trong vài giây |

## 2. Cấu trúc monorepo

```
apps/
  web/                         # Next.js
services/
  gateway/  identity/  community/  content/  media/
  notification/  moderation/  messaging/  realtime/  campus/
packages/
  contracts/                   # Zod: DTO HTTP, sự kiện, mã lỗi — nguồn sự thật duy nhất
  api-client/                  # sinh từ contracts (cho web và app native)
  service-kit/                 # hạ tầng dùng chung: bootstrap NestJS, auth guard, logger,
                               # outbox, consumer NATS, idempotency, health, tracing, config
  db-kit/                      # Drizzle client, helper giao dịch, phân trang con trỏ
  realtime-client/             # client WebSocket cho web/app
  design-tokens/
  testing/                     # fixture, factory dữ liệu giả, helper test hợp đồng
tools/
  generators/                  # sinh khung: service mới, endpoint, sự kiện, migration
ops/
  caddy/  winsw/  scripts/  runbooks/
docs/
```

### 2.1. Cấu trúc bên trong một service (giống nhau cho mọi service)

```
services/content/
  src/
    main.ts                    # chỉ gọi service-kit.bootstrap()
    app.module.ts
    modules/
      posts/
        domain/                # entity, value object, quy tắc nghiệp vụ thuần (không import hạ tầng)
        application/           # use case: CreatePost, DeletePost... (mỗi use case 1 class)
        infrastructure/        # repository Drizzle, adapter gọi service khác
        http/                  # controller, ánh xạ DTO từ contracts
        events/                # handler sự kiện đến; định nghĩa sự kiện đi ở contracts
        __tests__/
      comments/ reactions/ confessions/ feed/ ...
    db/
      schema/                  # bảng Drizzle
      migrations/
  test/                        # integration test (DB thật)
  AGENTS.md                    # hướng dẫn riêng cho agent khi làm service này
```

Quy tắc phụ thuộc (test kiến trúc kiểm tra): `domain` không import gì ngoài chính nó; `application` chỉ import `domain` và interface; `infrastructure`/`http` phụ thuộc vào `application`. Đây là kiến trúc phân lớp/hexagonal theo OOP, giúp đổi DB hay đổi cách gọi service mà không chạm nghiệp vụ.

## 3. Thiết kế API

- Client chỉ nói chuyện với **gateway** (`/api/v1/...`). Gateway định tuyến tới service và có thể gộp dữ liệu (ví dụ feed: lấy bài từ `content`, gắn thông tin tác giả từ `community` theo lô, có cache).
- REST + JSON; OpenAPI sinh từ `contracts`, commit vào repo; CI phát hiện thay đổi phá vỡ.
- Phân trang **con trỏ** (cursor) ở mọi danh sách.
- Lỗi chuẩn RFC 9457 với mã ổn định (`content.post_not_found`); frontend dịch sang tiếng Việt.
- `Idempotency-Key` cho mọi thao tác tạo.
- ID: **UUIDv7** (tăng theo thời gian, `uuidv7()` có sẵn trong PostgreSQL 18).
- Thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh.
- Serialization nhanh: Fastify + JSON schema sinh từ Zod (`fast-json-stringify`), chỉ trả trường cần thiết.

## 4. Xác thực và phân quyền

### 4.1. Đăng nhập
- **Email + mật khẩu** (băm Argon2id) và **Đăng nhập Google** (OpenID Connect).
- **SĐT**: chỉ là thông tin hồ sơ tuỳ chọn, không xác thực, không bắt buộc.
- **Xác minh email bằng OTP**: công tắc cấu hình (toàn nền tảng hoặc theo trường). Mã 6 số, hết hạn 10 phút, tối đa 5 lần nhập sai, giới hạn gửi lại.
- Email gửi qua interface `MailTransport` với 2 cách cài đặt: **SMTP của tên miền** (ví dụ hộp thư của tên miền riêng) và **dịch vụ giá rẻ** (Amazon SES ~0,1 USD/1.000 email, hoặc gói miễn phí của Brevo/Resend). Đổi bằng cấu hình.

### 4.2. Token
- **Access token** JWT ký bất đối xứng (EdDSA), sống 10 phút. Gateway kiểm tra; service phía sau cũng tự kiểm tra bằng khoá công khai (không tin mù quáng mạng nội bộ).
- **Refresh token** ngẫu nhiên, lưu băm trong DB, **xoay vòng mỗi lần dùng**; phát hiện dùng lại token cũ → thu hồi cả chuỗi phiên (chống đánh cắp token).
- Web: refresh token trong cookie `HttpOnly; Secure; SameSite`. App native sau này: lưu trong kho bảo mật của hệ điều hành.
- Mỗi phiên gắn thiết bị; người dùng xem và đăng xuất từ xa.
- Thu hồi ngay lập tức (khi bị khoá tài khoản): danh sách phiên bị thu hồi trong Garnet, gateway kiểm tra.

### 4.3. Phân quyền
Theo mô hình kiểu Discord (chi tiết Plan 4 §4): **role** (mang quyền, có thứ tự, màu), **tag** (nhãn danh tính, không mang quyền), **huy hiệu xác minh**, **ghi đè quyền theo không gian**. Service `community` là nơi tính quyền; gateway và các service đọc kết quả đã tính sẵn từ cache (Plan 4 §4.6).

## 5. Thiết kế các tính năng lõi (đã nghiên cứu cách các nền tảng lớn làm)

### 5.1. Feed

**Các ông lớn làm thế nào:**
- Twitter/X: **fan-out lai** — khi đăng bài, đẩy ID bài vào timeline (danh sách trong Redis, giới hạn vài trăm mục) của từng người theo dõi; riêng tài khoản có rất nhiều người theo dõi thì không đẩy mà trộn vào lúc đọc.
- Instagram/Facebook: bắt đầu bằng thời gian, sau đó xếp hạng bằng mô hình học máy.

**Thiết kế cho LTT-CFS:**
- Mỗi bài có một **khoá người xem** (`audience_key`): `public`, `school:{id}`, `group:{id}:public`, `group:{id}:members`, `followers:{accountId}`.
- Mỗi người dùng có **tập khoá được xem** (tính từ trường, nhóm đã tham gia, người đang theo dõi), cache trong Garnet, cập nhật khi tham gia/rời nhóm.
- Giai đoạn đầu (≤ vài nghìn user): **fan-out khi đọc** — `WHERE audience_key = ANY($keys) ORDER BY id DESC` với index phù hợp, cache trang đầu 30–60 s. Đơn giản, đúng, nhanh ở quy mô này.
- Khi p95 feed vượt ngân sách (đo được): chuyển sang **timeline dựng sẵn** như Twitter cho người dùng hoạt động — sorted set trong Garnet, giới hạn 500 ID; trang tổ chức có nhiều người theo dõi (tài khoản trường) vẫn trộn lúc đọc.
- Xếp hạng "Dành cho bạn": thời gian + tín hiệu tương tác giảm dần theo thời gian + ưu tiên nhóm của mình. Công thức đặt sau interface `FeedRanker` để thay sau này.
- Số đếm (cảm xúc, bình luận, lượt xem): tăng trong Garnet, **gộp ghi xuống PostgreSQL mỗi vài giây** — tránh hàng trăm giao dịch tranh nhau cùng một dòng khi bài "hot".

### 5.2. Bài viết, bình luận, cảm xúc
- Bình luận luồng 2 cấp như Threads (trả lời của trả lời được làm phẳng về cấp 2, kèm mention).
- Cảm xúc: một người một cảm xúc mỗi đối tượng (khoá duy nhất), đổi cảm xúc là cập nhật.
- `PostKind` và `AttachmentKind` là registry mở rộng (Plan 1 §5): tính năng mới thêm loại đính kèm mà không sửa bảng lõi.
- Chỉnh sửa bài: lưu lịch sử phiên bản (hiện "đã chỉnh sửa").

### 5.3. Confession
- Mặc định **đăng ngay** (theo góp ý). Công tắc "duyệt trước" theo trường.
- Người gửi lưu ở bảng `anonymous_authorship` tách riêng; API không bao giờ trả về; chỉ quyền `VIEW_ANONYMOUS_AUTHOR` (cấp cho mod cao cấp) mới xem, phải nhập lý do, có nhật ký.
- Số `#CFS` tăng dần theo từng trường (sequence riêng mỗi trường).
- Kiểm tra tự động tối thiểu: rate limit, chống spam lặp, quét ảnh nhạy cảm. Còn lại xử lý khi có báo cáo.
- Chống lộ danh tính gián tiếp: thời gian đăng hiển thị làm tròn (ví dụ theo giờ) để không đối chiếu được với hoạt động khác; ảnh bị xoá EXIF.

### 5.4. Bài tự xoá, story, ảnh xem một lần

**Các ông lớn**: Snapchat/Instagram lọc nội dung hết hạn ngay khi đọc và dọn dữ liệu phía sau bằng job; file media có vòng đời tự xoá ở tầng lưu trữ.

**Thiết kế:**
- Mọi bản ghi có `expires_at`; **mọi truy vấn lọc `expires_at > now()`** → nội dung biến mất đúng giờ dù job dọn chạy trễ.
- Job dọn (mỗi phút, theo lô) xoá cứng bản ghi → phát `content.expired.v1` → `media` xoá file, `notification` xoá thông báo liên quan.
- **Lưới an toàn ở tầng lưu trữ**: file tạm nằm dưới tiền tố `ephemeral/` có **quy tắc vòng đời của R2** tự xoá sau 2 ngày, phòng khi job lỗi.
- Story: hết hạn sau 24 giờ; danh sách người xem lưu PostgreSQL (cho chủ story); trạng thái "đã xem" của dải story lưu trong Garnet (set có TTL 24 giờ) để đọc rất nhanh.
- Ảnh xem một lần: bucket riêng không công khai; khi người nhận mở: kiểm tra chưa xem → đánh dấu đã xem (cùng giao dịch) → trả URL ký sống 30 giây → xoá file ngay sau đó; không mở sau 7 ngày thì tự xoá.

### 5.5. Nhắn tin

**Các ông lớn làm thế nào:**
- WhatsApp: tin gửi tới server, server xác nhận đã lưu (1 dấu tích), chuyển tới máy người nhận (2 dấu tích), người nhận mở (dấu tích xanh). Nếu người nhận offline, tin chờ trong hàng đợi.
- Discord: mỗi kênh có tin nhắn sắp theo ID tăng theo thời gian; client tải theo trang trước/sau một ID.
- Telegram: mỗi người dùng có một **số thứ tự cập nhật (pts)**; client nhớ số cuối cùng đã nhận; mất kết nối thì gọi `getDifference` lấy phần chênh lệch; kênh lớn có số thứ tự riêng của kênh.

**Thiết kế (kết hợp ba cách trên):**
- **Tin nhắn**: mỗi hội thoại có `seq` tăng dần (cấp trong cùng giao dịch ghi tin). Client tải theo `seq` (trước/sau).
- **Luồng sự kiện theo người dùng** (kiểu Telegram): mọi thay đổi liên quan đến một người (tin mới trong hội thoại của họ, ai đó đã xem, được thêm vào nhóm, thông báo mới) được ghi thành sự kiện có `pts` tăng dần cho người đó. Realtime đẩy kèm `pts`; client thấy hụt số → gọi `GET /sync?since=pts` lấy phần thiếu; nếu quá cũ (> 14 ngày) → đồng bộ lại toàn bộ danh sách hội thoại.
- **Nhóm lớn** (> 200 thành viên, ví dụ kênh thông báo của trường): không ghi sự kiện cho từng người mà dùng số thứ tự của kênh (như kênh Telegram) để tránh khuếch đại ghi.
- **Trạng thái**: đã gửi (đã lưu DB) → đã nhận (thiết bị người nhận xác nhận qua WebSocket) → đã xem (`last_read_seq`). Cập nhật "đã xem" được **gộp**: chỉ giữ số lớn nhất, ghi xuống DB mỗi 1–2 giây.
- `client_message_id` chống trùng khi client gửi lại.
- Thu hồi tin: thay nội dung bằng trạng thái "đã thu hồi", phát sự kiện.
- **Streak** (tính năng phụ, làm sau): service riêng hoặc module nghe sự kiện `messaging.message.sent.v1`; quy tắc cả hai cùng nhắn mỗi ngày theo giờ Việt Nam. Không chạm code nhắn tin — đây là ví dụ điển hình của "thêm tính năng bằng cách nghe sự kiện".

### 5.6. Realtime gateway

- `realtime` dùng **uWebSockets.js**: mỗi kết nối chỉ vài KB RAM; không có timer riêng cho từng kết nối (dùng một vòng quét chung cho heartbeat).
- Giao thức có phiên bản, gói tin JSON gọn (`{"t":"msg.new","d":{...},"pts":123}`); có thể chuyển sang MessagePack nếu đo thấy cần — client và server đàm phán khi kết nối.
- **Tắt nén `permessage-deflate`**: tốn rất nhiều RAM mỗi kết nối, trong khi gói tin nhỏ.
- Xác thực bằng access token lúc kết nối; token hết hạn → client gửi token mới qua kênh đang mở, không cần ngắt kết nối.
- Định tuyến: `realtime` đăng ký các subject NATS tương ứng (`rt.user.{id}`, `rt.conv.{id}`, `presence.{id}`) **chỉ khi có client cần**, huỷ khi không còn ai → khi chạy nhiều bản `realtime` trên nhiều máy, NATS tự định tuyến.
- Presence, đang gõ, đã xem: Plan 4 §7.

### 5.7. Ghép đôi ẩn danh (làm sau)
- Hàng chờ theo trường trong Garnet (sorted set); ghép cặp bằng script Lua chạy nguyên tử (không bao giờ ghép một người với hai người).
- Điều kiện: cùng trường, không chặn nhau, chưa ghép gần đây, không bị cấm ghép.
- Hội thoại loại `anonymous`, biệt danh + avatar ngẫu nhiên; `reveal_consents`: chỉ khi cả hai đồng ý API mới trả hồ sơ thật.
- Bộ test bảo đảm không đường API nào (kể cả sự kiện realtime, thông báo đẩy) lộ danh tính trước khi cả hai đồng ý.

### 5.8. Vị trí bạn bè (làm sau)
**Zenly** từng tối ưu bằng cách thay đổi tần suất gửi vị trí theo trạng thái di chuyển (đứng yên thì gửi rất thưa) và chỉ giữ vị trí mới nhất ở server. Thiết kế: client gửi khi app mở, tối đa 1 lần/30–60 s và chỉ khi di chuyển đủ xa; server giữ **vị trí mới nhất trong Garnet (TTL 15 phút)**, không lưu lịch sử; chỉ đẩy tới người được phép và đang mở bản đồ. Bản web chỉ cập nhật khi app đang mở; app native mới chạy nền.

### 5.9. Crawl tin trường
- Mỗi trường một adapter (`SchoolNewsSource`). Ưu tiên RSS/sitemap nếu có; nếu không thì phân tích HTML.
- Dùng **GET có điều kiện** (ETag/If-Modified-Since) để không tải lại khi không có tin mới; 15–30 phút/lần; tôn trọng robots.txt; User-Agent chung.
- Tránh trình duyệt headless (Playwright tốn hàng trăm MB RAM); chỉ dùng nếu website bắt buộc chạy JavaScript, và chạy rất thưa.
- Khử trùng lặp theo URL chuẩn hoá + hash nội dung; luôn ghi nguồn và link gốc.

### 5.10. Thời khoá biểu
- Excel: parser theo mẫu cấu hình cho từng trường → dữ liệu có cấu trúc.
- Word/PDF/ảnh: lưu file gốc + trình xem; người đóng góp hoặc mod nhập lưới; trích xuất tự động là cải tiến sau, luôn qua duyệt.
- Phiên bản theo ngày hiệu lực.

### 5.11. Xử lý media
1. Client xin phiếu upload → `media` trả **URL đã ký** để upload thẳng lên R2 (không đi qua VPS).
2. Client báo xong → `media` (worker) kiểm tra loại file thật, **xoá EXIF/GPS**, quét nhạy cảm (model NSFW chạy ONNX Runtime trên CPU), tạo các kích thước 320/720/1080 dạng WebP/AVIF bằng `sharp` (libvips), tính blurhash, **không giữ ảnh gốc** (cạnh dài tối đa 1600 px).
3. Video story: ≤ 15 s, 720p, client nén trước; worker dùng ffmpeg với **tối đa 1 job cùng lúc**.
4. Khử trùng lặp theo hash nội dung (cùng một ảnh đăng nhiều lần chỉ lưu một bản).

## 6. Kỹ thuật hiệu năng (tinh thần "tối ưu kiểu WhatsApp")

WhatsApp nổi tiếng vì phục vụ hàng trăm triệu người với vài chục kỹ sư nhờ: **đo mọi thứ, loại bỏ việc thừa, tối thiểu RAM mỗi kết nối, giao thức gọn, lưu-rồi-chuyển**. Áp dụng:

| Lĩnh vực | Quy tắc |
|---|---|
| Đo trước, tối ưu sau | Mỗi endpoint có ngân sách p95; mọi tối ưu phải có số đo trước/sau trong PR |
| Event loop | Không chặn event loop (không xử lý ảnh, JSON lớn, crypto đồng bộ trên luồng chính); theo dõi độ trễ event loop; đặt `UV_THREADPOOL_SIZE` phù hợp cho `sharp`/Argon2 |
| Tự bảo vệ khi quá tải | Khi độ trễ event loop > 200 ms hoặc RAM gần giới hạn → trả 503 cho yêu cầu không quan trọng (load shedding), giữ chat và đăng nhập chạy |
| DB | Pool nhỏ mỗi service (5–10 kết nối), prepared statement, index phủ (covering), phân trang con trỏ, không N+1 (gộp truy vấn theo lô), `pg_stat_statements` theo dõi truy vấn chậm |
| Giữa service | HTTP keep-alive (undici), gộp yêu cầu theo lô (ví dụ lấy 50 tác giả trong một lần gọi), timeout + circuit breaker |
| Cache nhiều tầng | LRU trong process (vài giây, cho dữ liệu nóng như quyền, thẻ người dùng) → Garnet (phút) → DB |
| Payload | Chỉ trả trường cần; nén Brotli ở Cloudflare; ETag cho dữ liệu ít đổi (TKB, danh sách giáo viên) |
| WebSocket | Vài KB/kết nối, không nén, không timer riêng, chỉ đẩy cho người đang cần |
| RAM | `--max-old-space-size` riêng cho từng service; không giữ dữ liệu lớn trong bộ nhớ process |
| Việc nặng | Đẩy vào hàng đợi (JetStream) cho worker xử lý, giới hạn số job đồng thời |

## 7. Vận hành trên Windows Server

### 7.1. Thành phần (đều là Windows Service, tự khởi động lại khi lỗi)

| Thành phần | Cách chạy | Cổng (localhost) |
|---|---|---|
| Caddy | WinSW | 443/80 (hoặc chỉ nhận từ Cloudflare Tunnel) |
| cloudflared (Tunnel) | Service chính thức | — (kết nối ra ngoài) |
| PostgreSQL 18 | Bộ cài chính thức cho Windows | 5432 |
| NATS Server (JetStream) | Chạy native như Windows Service theo hướng dẫn chính thức của NATS (`sc.exe create`) | 4222 |
| Garnet | WinSW | 6379 |
| Mỗi service Node | WinSW (một file XML mỗi service trong `ops/winsw/`) | 41xx |
| Seq | Bộ cài Windows | 5341 |

### 7.2. Ngân sách RAM (6 GB)

| Thành phần | RAM |
|---|---|
| Windows Server | ~1,8 GB |
| PostgreSQL (`shared_buffers` 384 MB, `max_connections` 100) | ~1,0 GB |
| Garnet (giới hạn cứng) | 256 MB |
| NATS JetStream | ~64 MB |
| Caddy + cloudflared | ~80 MB |
| `web` (Next.js) | ~250 MB |
| `gateway`, `realtime` | ~120 + 100 MB |
| 8 service nghiệp vụ × ~100 MB | ~800 MB |
| Seq | ~250 MB |
| **Tổng** | **~4,7 GB** (dư ~1,3 GB cho đỉnh tải và bộ đệm hệ điều hành) |

Phương án dự phòng khi thiếu RAM (không phải nâng máy ngay): các service ít tải (`moderation`, `notification`, `campus`) có thể chạy **chung một process** nhờ NestJS module (cấu hình "host gộp"), vẫn giữ database và hợp đồng riêng, tách lại bất cứ lúc nào.

### 7.3. Mạng và bảo mật máy chủ
- **Cloudflare Tunnel**: không mở cổng vào nào trên VPS; mọi truy cập đi qua Cloudflare.
- RDP không mở ra Internet; quản trị qua Tailscale (miễn phí) hoặc giới hạn IP.
- PostgreSQL, NATS, Garnet chỉ nghe `127.0.0.1`; NATS và Garnet có mật khẩu.
- Mỗi service chạy bằng tài khoản dịch vụ ít quyền.
- Bí mật (khoá JWT, mật khẩu DB, khoá R2) lưu ngoài repo (biến môi trường cấp máy có ACL); repo chỉ có file mẫu.
- Windows Update cài trong khung bảo trì cố định (ví dụ 3–5 giờ sáng Chủ nhật).
- Defender: loại trừ thư mục dữ liệu PostgreSQL/NATS khỏi quét thời gian thực.

### 7.4. Caddy
- `Caddyfile` trong repo: `/` → `web`, `/api/*` → `gateway`, `/ws` → `realtime`.
- Mỗi service quan trọng chạy **2 bản trên 2 cổng**; Caddy kiểm tra health và chỉ gửi vào bản khỏe → deploy lần lượt từng bản = không downtime.

### 7.5. Băng thông
Ảnh/video và bản đồ không đi qua VPS (R2 + CDN). File tĩnh của Next.js được Cloudflare cache. Chỉ JSON API và WebSocket đi qua VPS — vài GB/tháng ở quy mô 1 trường.

## 8. Chịu tải và mở rộng (lộ trình có số đo)

Nguyên tắc: **chỉ bước sang bước sau khi số đo chứng minh bước trước không đủ**.

| Bước | Khi nào (tín hiệu đo được) | Làm gì |
|---|---|---|
| 0. Tối ưu | Luôn luôn | Index, truy vấn, cache, payload, gộp lô |
| 1. Tinh chỉnh | RAM > 80% hoặc GC nhiều | Giới hạn heap, pool, gộp service ít tải vào một process |
| 2. Nhiều bản service nóng | CPU một service > 70% kéo dài | Chạy thêm bản (stateless), Caddy cân bằng tải |
| 3. Nâng VPS lên 8 GB | Mở cho toàn trường + bước 1 không đủ | |
| 4. Tách PostgreSQL ra máy riêng | DB chiếm > 50% tài nguyên | VPS Linux rẻ cho DB; mỗi service chỉ đổi chuỗi kết nối |
| 5. Nhiều máy ứng dụng | Một máy không đủ | NATS cluster, `realtime` nhiều bản (định tuyến qua NATS subject), service nào nóng thì chuyển máy đó |
| 6. Bản sao đọc DB | Đọc feed/tìm kiếm chiếm ưu thế | Replica cho `content` |
| 7. Viết lại service nóng bằng Go | Node không đáp ứng sau khi đã tối ưu | Thường là `realtime`; hợp đồng giữ nguyên |
| 8. Timeline dựng sẵn | p95 feed vượt ngân sách | §5.1 |

Kiểm thử tải k6 trước mỗi lần mở rộng người dùng: 500 người dùng ảo (70% lướt feed, 20% chat, 10% đăng/bình luận) + 500 kết nối WebSocket trong 30 phút.

## 9. Triển khai (CI/CD)
1. GitHub Actions build + test (Plan 6) → đóng gói từng service đã thay đổi (Turborepo chỉ build phần bị ảnh hưởng) → GitHub Release.
2. VPS chạy **GitHub Actions self-hosted runner** (Windows Service, tài khoản ít quyền), chỉ nhận job deploy đã được duyệt (Environment protection).
3. Script PowerShell idempotent: tải gói + kiểm checksum → chạy migration (chỉ loại tương thích ngược) → deploy lần lượt từng bản service → kiểm tra `/health/ready` → lỗi thì tự quay lại bản trước.
4. Deploy theo từng service: sửa `content` chỉ deploy `content`.

## 10. Giám sát
- Log có cấu trúc **Pino** → Seq (giữ 14 ngày). Không log nội dung tin nhắn, mật khẩu, token, vị trí.
- **OpenTelemetry**: trace xuyên service (gateway → content → NATS → notification), metrics (độ trễ, lỗi, độ trễ event loop, heap, số kết nối WebSocket, độ tồn của consumer NATS).
- Health: `/health/live`, `/health/ready` cho mọi service.
- Giám sát từ ngoài: UptimeRobot/Better Stack (miễn phí), báo qua Telegram/email.
- Cảnh báo: RAM > 85%, ổ đĩa > 80%, 5xx > 1%, p95 vượt ngân sách, consumer NATS tồn > 1.000 tin, backup lỗi, event loop lag > 200 ms.

## 11. Sao lưu và khôi phục
- `pg_dump` mỗi đêm cho từng database + lưu trữ WAL liên tục → đẩy lên **nhà cung cấp khác với nơi lưu media** (ví dụ Backblaze B2 gói 10 GB miễn phí) bằng rclone, mã hoá phía client.
- Giữ 7 ngày / 4 tuần / 3 tháng. Sao lưu cả thư mục dữ liệu JetStream (sự kiện chưa xử lý).
- Diễn tập khôi phục hằng tháng bằng script, ghi kết quả.
- Runbook "VPS chết hẳn": dựng VPS mới bằng script `ops/scripts/provision.ps1` → khôi phục DB → trỏ Tunnel.

## 12. Bảo trì
- Renovate tạo PR cập nhật phụ thuộc hằng tuần; CI kiểm tra.
- Vá bảo mật Node/PostgreSQL hằng tháng; nâng bản lớn theo kế hoạch.
- Autovacuum + theo dõi bảng phình; `REINDEX CONCURRENTLY` khi cần.
- Runbook trong `ops/runbooks/`: hết RAM, đầy ổ, DB chậm, NATS tồn, mất kết nối realtime hàng loạt, bị spam.
