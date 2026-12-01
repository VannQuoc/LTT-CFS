# Plan 3 — Backend (Node.js microservices, Docker) và triển khai

> Trạng thái: BẢN NHÁP **v0.4** · Phụ thuộc: Plan 1 (kiến trúc, §4.4 máy chủ), Plan 4 (dữ liệu, quyền, presence)
> v0.4: production chạy **thẳng trên VPS Linux** (§7 viết lại: yêu cầu máy, các bước dựng máy, tường lửa với Docker), VPS Windows làm staging và dự phòng nguội; runbook chuyển máy (§11); thiết kế **nội dung nhạy cảm** có cảnh báo kiểu Facebook và các công tắc (§5.16); lưu ý email cho tên miền mới (§4.1). File đổi tên từ `03-backend-windows-server.md`.
> v0.3: viết lại phần hạ tầng cho **Docker Swarm trong máy ảo Ubuntu trên Hyper-V** (§7); Garnet → **Valkey**; thêm thiết kế thông báo, rate limit, tìm kiếm, tắt êm (graceful shutdown); thêm bước scale bằng Rust; sao lưu bằng pgBackRest; quan sát qua Grafana Cloud.
> v0.2: viết lại cho **Node.js + NestJS + microservices**; auth theo góp ý (Google, OTP email bật/tắt, SĐT chỉ là thông tin); phần tính năng lõi được nghiên cứu sâu theo cách các nền tảng lớn làm; thêm phần **kỹ thuật hiệu năng**; mở rộng phần scale.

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
  contracts-jsonschema/        # JSON Schema sinh từ Zod (cho service Rust sau này)
  design-tokens/
  testing/                     # fixture, factory dữ liệu giả, helper test hợp đồng
tools/
  generators/                  # sinh khung: service mới, endpoint, sự kiện, migration
ops/
  stack/                       # docker-stack.yml (production), compose.dev.yml, compose.ci.yml
  docker/                      # Dockerfile mẫu dùng chung, .dockerignore
  caddy/  cloudflared/  postgres/  nats/  valkey/  alloy/
  hosts/
    linux/                     # bootstrap.sh dựng VPS Linux production (chạy lại được) + script kiểm tra
    windows/                   # dựng staging trên VPS Windows: máy ảo Ubuntu (Hyper-V) hoặc WSL2
  env/                         # production.env, staging.env: khác biệt duy nhất giữa hai máy
  scripts/  runbooks/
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
- **Tên miền gửi thư** (dự kiến `lttcfs.xyz`): đuôi `.xyz` không tự làm thư vào thư rác, nhưng mọi tên miền **mới đăng ký** đều bị bộ lọc nghi ngờ trong khoảng 30 ngày đầu, và một số hệ thống lọc khắt khe với các đuôi mới. Vì vậy: mua tên miền sớm (≥ 1 tháng trước khi mở cho người dùng); gửi từ tên miền phụ riêng (ví dụ `mail.lttcfs.xyz`) để uy tín tách khỏi tên miền chính; cấu hình **SPF, DKIM, DMARC**; dùng dịch vụ email giao dịch có uy tín thay vì tự chạy máy chủ thư; thử gửi tới Gmail và Outlook (phần lớn học sinh dùng Gmail) trước khi bật OTP bắt buộc. Đăng nhập Google không phụ thuộc email nên vẫn chạy nếu email gặp trục trặc.

### 4.2. Token
- **Access token** JWT ký bất đối xứng (EdDSA), sống 10 phút. Gateway kiểm tra; service phía sau cũng tự kiểm tra bằng khoá công khai (không tin mù quáng mạng nội bộ).
- **Refresh token** ngẫu nhiên, lưu băm trong DB, **xoay vòng mỗi lần dùng**; phát hiện dùng lại token cũ → thu hồi cả chuỗi phiên (chống đánh cắp token).
- Web: refresh token trong cookie `HttpOnly; Secure; SameSite`. App native sau này: lưu trong kho bảo mật của hệ điều hành.
- Mỗi phiên gắn thiết bị; người dùng xem và đăng xuất từ xa.
- Thu hồi ngay lập tức (khi bị khoá tài khoản): danh sách phiên bị thu hồi trong Valkey, gateway kiểm tra.

### 4.3. Phân quyền
Theo mô hình kiểu Discord (chi tiết Plan 4 §4): **role** (mang quyền, có thứ tự, màu), **tag** (nhãn danh tính, không mang quyền), **huy hiệu xác minh**, **ghi đè quyền theo không gian**. Service `community` là nơi tính quyền; gateway và các service đọc kết quả đã tính sẵn từ cache (Plan 4 §4.6).

## 5. Thiết kế các tính năng lõi (đã nghiên cứu cách các nền tảng lớn làm)

### 5.1. Feed

**Các ông lớn làm thế nào:**
- Twitter/X: **fan-out lai** — khi đăng bài, đẩy ID bài vào timeline (danh sách trong Redis, giới hạn vài trăm mục) của từng người theo dõi; riêng tài khoản có rất nhiều người theo dõi thì không đẩy mà trộn vào lúc đọc.
- Instagram/Facebook: bắt đầu bằng thời gian, sau đó xếp hạng bằng mô hình học máy.

**Thiết kế cho LTT-CFS:**
- Mỗi bài có một **khoá người xem** (`audience_key`): `public`, `school:{id}`, `group:{id}:public`, `group:{id}:members`, `followers:{accountId}`.
- Mỗi người dùng có **tập khoá được xem** (tính từ trường, nhóm đã tham gia, người đang theo dõi), cache trong Valkey, cập nhật khi tham gia/rời nhóm.
- Giai đoạn đầu (≤ vài nghìn user): **fan-out khi đọc** — `WHERE audience_key = ANY($keys) ORDER BY id DESC` với index phù hợp, cache trang đầu 30–60 s. Đơn giản, đúng, nhanh ở quy mô này.
- Khi p95 feed vượt ngân sách (đo được): chuyển sang **timeline dựng sẵn** như Twitter cho người dùng hoạt động — sorted set trong Valkey, giới hạn 500 ID; trang tổ chức có nhiều người theo dõi (tài khoản trường) vẫn trộn lúc đọc.
- Xếp hạng "Dành cho bạn": thời gian + tín hiệu tương tác giảm dần theo thời gian + ưu tiên nhóm của mình. Công thức đặt sau interface `FeedRanker` để thay sau này.
- Số đếm (cảm xúc, bình luận, lượt xem): tăng trong Valkey, **gộp ghi xuống PostgreSQL mỗi vài giây** — tránh hàng trăm giao dịch tranh nhau cùng một dòng khi bài "hot".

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
- Story: hết hạn sau 24 giờ; danh sách người xem lưu PostgreSQL (cho chủ story); trạng thái "đã xem" của dải story lưu trong Valkey (set có TTL 24 giờ) để đọc rất nhanh.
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
- Hàng chờ theo trường trong Valkey (sorted set); ghép cặp bằng script Lua chạy nguyên tử (không bao giờ ghép một người với hai người).
- Điều kiện: cùng trường, không chặn nhau, chưa ghép gần đây, không bị cấm ghép.
- Hội thoại loại `anonymous`, biệt danh + avatar ngẫu nhiên; `reveal_consents`: chỉ khi cả hai đồng ý API mới trả hồ sơ thật.
- Bộ test bảo đảm không đường API nào (kể cả sự kiện realtime, thông báo đẩy) lộ danh tính trước khi cả hai đồng ý.

### 5.8. Vị trí bạn bè (làm sau)
**Zenly** từng tối ưu bằng cách thay đổi tần suất gửi vị trí theo trạng thái di chuyển (đứng yên thì gửi rất thưa) và chỉ giữ vị trí mới nhất ở server. Thiết kế: client gửi khi app mở, tối đa 1 lần/30–60 s và chỉ khi di chuyển đủ xa; server giữ **vị trí mới nhất trong Valkey (TTL 15 phút)**, không lưu lịch sử; chỉ đẩy tới người được phép và đang mở bản đồ. Bản web chỉ cập nhật khi app đang mở; app native mới chạy nền.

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
2. Client báo xong → `media` (worker) kiểm tra loại file thật, **xoá EXIF/GPS**, chấm mức nhạy cảm (§5.16), tạo các kích thước 320/720/1080 dạng WebP/AVIF bằng `sharp` (libvips), tính blurhash, **không giữ ảnh gốc** (cạnh dài tối đa 1600 px).
3. Video story: ≤ 15 s, 720p, client nén trước; worker dùng ffmpeg với **tối đa 1 job cùng lúc**.
4. Khử trùng lặp theo hash nội dung (cùng một ảnh đăng nhiều lần chỉ lưu một bản).

### 5.12. Thông báo

**Các ông lớn**: Instagram/Facebook **gộp** thông báo cùng loại cùng đối tượng ("Lan và 12 người khác đã thả cảm xúc bài viết của bạn"), giới hạn tần suất push, và không push những gì người dùng đang nhìn thấy.

**Thiết kế:**
- Mỗi loại thông báo là một class đăng ký vào `NotificationTypeRegistry` (template, kênh, có gộp hay không, khoá gộp).
- **Gộp theo khoá** `(người nhận, loại, đối tượng)` trong cửa sổ thời gian: bản ghi thông báo được cập nhật ("và N người khác") thay vì tạo mới.
- **Push có kiểm soát**: không push nếu người nhận đang online và đang mở đúng màn hình đó; tối đa N push/giờ/người; giờ yên lặng theo cài đặt; push gộp ("Bạn có 5 tin nhắn mới").
- Thông báo liên quan confession/chat ẩn danh: nội dung push **không chứa định danh**.
- Nội dung bị xoá → thông báo liên quan bị xoá theo (nghe `content.deleted.v1`).

### 5.13. Rate limit và chống lạm dụng
- Thuật toán **GCRA / token bucket** chạy bằng một script Lua nguyên tử trong Valkey (một lệnh mỗi lần kiểm tra, không race condition).
- Nhiều tầng: Cloudflare (theo IP, chặn bot thô) → gateway (theo user + theo IP thật lấy từ header `CF-Connecting-IP`, chỉ tin header này khi request đến qua Tunnel) → service (theo hành động: đăng bài, bình luận, nhắn người lạ, gửi OTP, upload).
- Giới hạn mặc định được cấu hình theo hành động, có thể nới cho tài khoản uy tín và siết cho tài khoản mới (vài ngày đầu).
- Khi vượt: trả 429 kèm `Retry-After`; frontend hiện thông báo rõ ràng.

### 5.14. Tìm kiếm
- Giai đoạn đầu: PostgreSQL full-text trên văn bản đã bỏ dấu (`unaccent`) + `pg_trgm` cho gõ sai/gõ thiếu; mỗi service tìm trên dữ liệu của mình, gateway gộp kết quả (người, nhóm từ `community`; bài viết từ `content`).
- Luôn lọc theo quyền xem (audience keys) và loại bỏ nội dung đã xoá/hết hạn.
- Khi dữ liệu lớn hoặc cần xếp hạng tốt hơn: service `search` riêng với Meilisearch hoặc OpenSearch, nạp dữ liệu qua sự kiện. Không làm sớm.

### 5.15. Tắt êm và khởi động an toàn (quan trọng khi deploy liên tục)
- Khi nhận `SIGTERM` (Docker gửi khi cập nhật): service báo `/health/ready` = không sẵn sàng → ngừng nhận request mới → hoàn tất request đang xử lý (tối đa 20 s) → đóng consumer NATS (tin chưa ack sẽ được giao lại) → đóng pool DB → thoát.
- `realtime`: gửi gói "server sắp khởi động lại, kết nối lại sau X ms" (X ngẫu nhiên 1–10 s để client không ồ ạt kết nối lại cùng lúc), rồi đóng kết nối.
- Khởi động: chỉ báo sẵn sàng khi đã kết nối được DB, NATS, Valkey và chạy xong việc khởi tạo; Swarm chỉ chuyển lưu lượng sang bản mới khi health check đạt.

### 5.16. Nội dung nhạy cảm (ảnh, video)

**Các nền tảng lớn làm thế nào:**
- **Facebook, Instagram**: ảnh bạo lực, máu me, gây sốc được phủ **màn cảnh báo** ("Nội dung nhạy cảm", bấm để xem); còn ảnh khoả thân, tình dục thì **bị gỡ**, không chỉ cảnh báo. Instagram có mục "Kiểm soát nội dung nhạy cảm", tài khoản dưới 18 tuổi bị đặt ở mức chặt nhất.
- **X**: người đăng tự đánh dấu "nội dung nhạy cảm"; người xem chọn có muốn thấy cảnh báo hay không.
- **Telegram**: công tắc bật/tắt lọc nội dung nhạy cảm trong cài đặt.

**Ba mức cho mỗi ảnh/video** (`media_assets.sensitivity`):

| Mức | Người khác thấy gì | Ví dụ | Ai đặt |
|---|---|---|---|
| `none` | Bình thường | Phần lớn ảnh | Mặc định |
| `sensitive` | **Ảnh mờ + cảnh báo**: "Nội dung nhạy cảm. Ảnh này có thể khiến một số người khó chịu." và nút "Xem ảnh"; xem xong có "Ẩn lại" | Vết thương, máu, tai nạn, ảnh gây sốc, hở hang nhẹ | Người đăng tự đánh dấu; bộ quét (điểm trung bình); mod; đủ N báo cáo "nhạy cảm" từ những người khác nhau |
| `restricted` | **Ẩn hẳn**, chỉ người đăng và mod thấy, kèm dòng "Ảnh đang chờ kiểm duyệt"; không có nút xem | Khoả thân, tình dục rõ ràng | Bộ quét (điểm cao); mod |

Mức cao nhất thắng. Người đăng chỉ được **nâng** mức (tự đánh dấu), không được hạ mức do bộ quét hoặc mod đặt; muốn hạ thì bấm "Yêu cầu xem xét lại", yêu cầu vào hàng đợi mod.

**Các công tắc:**

| Công tắc | Ai chỉnh | Mặc định |
|---|---|---|
| Bộ quét tự động (bật/tắt, ngưỡng cho `sensitive` và `restricted`) | Admin trường | Bật |
| Ẩn chờ mod với mức `restricted` | Admin trường | Bật. Plan khuyến nghị **không tắt** (lý do ở Plan 1 §6) |
| "Cảnh báo trước nội dung nhạy cảm" | Từng người dùng, trong Cài đặt > Nội dung | Bật. Tắt thì ảnh `sensitive` hiện thẳng; ảnh `restricted` không đổi |
| Cho phép người dùng tắt cảnh báo | Admin trường | Cho phép |

**Bộ quét**: model phân loại ảnh khoả thân/tình dục mã nguồn mở, chạy ONNX Runtime trên CPU trong worker của `media` (vài trăm ms mỗi ảnh, 1–2 job cùng lúc). Model cụ thể chọn ở P1 bằng một bộ ảnh thử, đo tỉ lệ bắt nhầm và bỏ sót rồi mới đặt ngưỡng. Giới hạn cần biết: model loại này **không nhận ra máu me, bạo lực**, nên mức `sensitive` cho các loại đó chủ yếu đến từ người đăng tự đánh dấu và báo cáo. Video story: quét 3–5 khung hình. Bộ quét lỗi thì thử lại; sau 3 lần vẫn lỗi thì đặt `sensitive` và đưa vào hàng đợi mod, an toàn hơn là cho hiện thẳng.

**Client không tải ảnh thật trước khi người xem bấm**: API trả `sensitivity` kèm blurhash; ảnh mờ dựng từ blurhash, URL ảnh thật chỉ được tải khi bấm "Xem ảnh". Vừa không lộ ảnh ngoài ý muốn, vừa đỡ tốn băng thông. Với `restricted`, API **không trả URL** cho người không có quyền.

**Áp dụng ở mọi nơi có ảnh**: feed, chi tiết bài, confession, bình luận, story (màn cảnh báo toàn màn hình trước khi phát), tin nhắn (người nhận thấy màn che, người gửi thấy bình thường), ảnh xem một lần (cảnh báo trước khi mở), kết quả tìm kiếm và lưới ảnh trên hồ sơ (hiện mờ). **Không bao giờ** dùng ảnh nhạy cảm cho: ảnh xem trước khi chia sẻ link (`og:image`), trang công khai có SEO, ảnh thu nhỏ trong push và thông báo, avatar và ảnh bìa (bộ quét chấm từ `sensitive` trở lên thì từ chối ngay lúc upload).

**Sự kiện**: `media.sensitivity.changed.v1` → `content` cập nhật cờ `has_sensitive_media` trên bài để lọc nhanh; `notification` bỏ ảnh thu nhỏ khỏi các thông báo đã tạo; `moderation` mở mục trong hàng đợi khi lên `restricted`. Mod xác nhận ảnh `restricted` vi phạm thì xoá, đồng thời ghi **hash nội dung và hash cảm quan (pHash, bắt được cả ảnh đã đổi kích thước)** vào danh sách chặn để lần upload lại bị chặn ngay.

## 6. Kỹ thuật hiệu năng (tinh thần "tối ưu kiểu WhatsApp")

WhatsApp nổi tiếng vì phục vụ hàng trăm triệu người với vài chục kỹ sư nhờ: **đo mọi thứ, loại bỏ việc thừa, tối thiểu RAM mỗi kết nối, giao thức gọn, lưu-rồi-chuyển**. Áp dụng:

| Lĩnh vực | Quy tắc |
|---|---|
| Đo trước, tối ưu sau | Mỗi endpoint có ngân sách p95; mọi tối ưu phải có số đo trước/sau trong PR |
| Event loop | Không chặn event loop (không xử lý ảnh, JSON lớn, crypto đồng bộ trên luồng chính); theo dõi độ trễ event loop; đặt `UV_THREADPOOL_SIZE` phù hợp cho `sharp`/Argon2 |
| Tự bảo vệ khi quá tải | Khi độ trễ event loop > 200 ms hoặc RAM gần giới hạn → trả 503 cho yêu cầu không quan trọng (load shedding), giữ chat và đăng nhập chạy |
| DB | Pool nhỏ mỗi service (5–10 kết nối), prepared statement, index phủ (covering), phân trang con trỏ, không N+1 (gộp truy vấn theo lô), `pg_stat_statements` theo dõi truy vấn chậm |
| Giữa service | HTTP keep-alive (undici), gộp yêu cầu theo lô (ví dụ lấy 50 tác giả trong một lần gọi), timeout + circuit breaker |
| Cache nhiều tầng | LRU trong process (vài giây, cho dữ liệu nóng như quyền, thẻ người dùng) → Valkey (phút) → DB |
| Payload | Chỉ trả trường cần; nén Brotli ở Cloudflare; ETag cho dữ liệu ít đổi (TKB, danh sách giáo viên) |
| WebSocket | Vài KB/kết nối, không nén, không timer riêng, chỉ đẩy cho người đang cần |
| RAM | `--max-old-space-size` riêng cho từng service; không giữ dữ liệu lớn trong bộ nhớ process |
| Việc nặng | Đẩy vào hàng đợi (JetStream) cho worker xử lý, giới hạn số job đồng thời |

## 7. Hạ tầng chạy: VPS Linux (production) và VPS Windows (staging)

### 7.1. Hai máy, một stack

| Máy | Vai trò | Lớp chạy | Ghi chú |
|---|---|---|---|
| **VPS Linux** (thuê mới) | **Production** | Ubuntu Server LTS → Docker Engine (Swarm 1 node) → stack | Không có lớp máy ảo |
| **VPS Windows** (đang có) | **Staging** + **dự phòng nguội** | Windows Server → máy ảo Ubuntu trên Hyper-V (hoặc WSL2) → Docker Engine → stack | Tắt được khi không dùng |

Hai máy chạy **cùng image, cùng `ops/stack/docker-stack.yml`**; khác biệt duy nhất nằm trong `ops/env/production.env`, `ops/env/staging.env` (tên miền, giới hạn RAM, số bản) và các secret. Quy tắc để chuyển qua lại giữa hai hệ điều hành: Plan 1 §4.4.

### 7.2. Yêu cầu VPS Linux

Bảng yêu cầu đầy đủ ở Plan 1 §4.4. Tóm tắt: VPS loại **KVM** (không thuê OpenVZ/LXC), **không cần bật ảo hoá lồng**; Ubuntu Server 26.04 LTS hoặc 24.04 LTS; 4 vCPU / 6–8 GB; SSD/NVMe ≥ 80 GB; 1 IPv4; đặt ở Việt Nam hoặc Singapore. Kiểm tra ngay khi nhận máy:

```
systemd-detect-virt      # phải ra kvm (hoặc vmware, xen, microsoft); ra openvz/lxc thì trả máy
nproc && free -h && df -h /
```

### 7.3. Dựng máy Linux (script `ops/hosts/linux/bootstrap.sh`, chạy lại được)

1. **Tài khoản**: tạo user quản trị riêng; SSH chỉ bằng khoá; tắt đăng nhập bằng mật khẩu và đăng nhập root.
2. **Docker**: cài Docker Engine, Compose plugin, Buildx từ **kho apt chính thức của Docker**. Gỡ trước các gói không chính thức nếu có (`docker.io`, `docker-compose`, `podman-docker`, `containerd`, `runc`); không dùng bản snap. Sau đó `docker swarm init`.
3. **Tailscale**: đăng nhập máy vào tailnet; SSH quản trị chỉ đi qua Tailscale. Kiểm tra vào được qua Tailscale rồi mới đóng cổng 22 với Internet.
4. **Tường lửa `ufw`**: chặn mọi kết nối vào, chỉ cho phép qua giao diện Tailscale. **Lưu ý quan trọng**: cổng do Docker publish **đi vòng qua ufw** (Docker tự thêm luật iptables). Vì vậy stack **không publish cổng nào** ra Internet: cloudflared kết nối ra ngoài tới Cloudflare nên không cần cổng vào. Nếu buộc phải publish (ví dụ công cụ quản trị), chỉ bind `127.0.0.1` hoặc lọc trong chain `DOCKER-USER`. CI có bước kiểm tra file stack không chứa `ports:` mở ra ngoài. Nếu nhà cung cấp có tường lửa ở tầng mạng thì bật thêm, chỉ để mở cổng UDP của Tailscale.
5. **Cập nhật**: `unattended-upgrades` tự cài bản vá bảo mật; nếu cần khởi động lại thì làm trong khung 3–5 giờ sáng Chủ nhật. Mọi container có `restart_policy`, Swarm tự chạy lại stack sau khi máy khởi động.
6. **Giờ hệ thống**: `chrony` đồng bộ giờ (quan trọng cho token, streak, hết hạn nội dung); múi giờ máy để UTC, ứng dụng tự đổi sang giờ Việt Nam khi hiển thị.
7. **Bộ nhớ**: swap file 2 GB với `vm.swappiness=10`, chỉ là lưới an toàn để tránh hệ điều hành giết process khi có đỉnh tải bất thường, không phải RAM để dùng thường xuyên.
8. **Giới hạn hệ thống cho WebSocket**: tăng số file được mở (`nofile`) cho Docker daemon và container, `net.core.somaxconn`, dải cổng tạm.
9. **Log**: journald tối đa 500 MB; Docker log driver `local` có xoay vòng.
10. **Ổ dữ liệu**: nếu nhà cung cấp bán thêm ổ (block storage) thì gắn vào `/var/lib/docker` để tách dữ liệu khỏi ổ hệ điều hành; không thì dùng chung ổ.
11. **Kiểm tra cuối** (`ops/hosts/linux/verify.sh`): Docker chạy, Swarm sẵn sàng, ufw đúng luật, không có cổng nào mở ra Internet ngoài cổng của Tailscale, giờ đồng bộ, swap bật. Khi có từ 3 máy trở lên, chuyển script sang Ansible với cùng các bước.

### 7.4. Dựng staging trên VPS Windows (`ops/hosts/windows/`)

- Bước kiểm tra ảo hoá lồng của v0.3 giờ chỉ quyết định cách chạy staging: chạy được máy ảo Hyper-V thì dùng **máy ảo Ubuntu** với cấu hình của v0.3 (RAM cố định, ổ dữ liệu riêng, Automatic Start/Stop Action, internal switch + NAT, `chrony`); không được thì dùng **WSL2 + Docker Engine**. Nhược điểm của WSL2 (không tự chạy khi chưa có ai đăng nhập, tự tắt khi rảnh) chấp nhận được cho staging, nhưng khi phải dùng máy này thay production thì cần đặt lịch khởi động WSL bằng Task Scheduler và tắt `vmIdleTimeout`.
- Bên trong máy ảo/WSL chạy cùng `bootstrap.sh` như máy Linux (bỏ qua các bước không áp dụng), nên môi trường Docker giống hệt production.
- Bỏ phương án "chạy native Windows" của v0.2/v0.3, vì không dùng chung được image và file stack với production.
- Windows host: tài khoản admin riêng, RDP chỉ qua Tailscale, Windows Update trong khung bảo trì.

### 7.5. Docker Swarm stack
- Một file `ops/stack/docker-stack.yml` khai báo toàn bộ hệ thống; `compose.dev.yml` cho máy dev dùng cùng image.
- Mọi service ứng dụng:
  - `deploy.resources.limits.memory` cứng (ví dụ 128 MB cho service nghiệp vụ), và `NODE_OPTIONS=--max-old-space-size` ≈ 75% giới hạn để Node dọn rác trước khi bị hệ điều hành giết.
  - `healthcheck` gọi `/health/ready`.
  - `update_config: order: start-first, failure_action: rollback, monitor: 30s` → bản mới chạy và khoẻ thì bản cũ mới tắt; lỗi thì tự quay lại.
  - `restart_policy: on-failure` với giới hạn số lần.
  - `stop_grace_period: 25s` cho tắt êm (§5.15).
- Mạng overlay riêng cho từng nhóm: `edge` (cloudflared, Caddy, web, gateway, realtime), `app` (service với nhau), `data` (DB, NATS, Valkey chỉ nối với service cần). PostgreSQL/NATS/Valkey **không publish cổng** ra ngoài máy (xem lưu ý về ufw ở §7.3).
- **Docker secrets** cho mật khẩu DB, khoá JWT, khoá R2/B2; không đưa bí mật vào biến môi trường thường hay image.
- Log driver `local` có giới hạn dung lượng (tránh đầy ổ vì log).

### 7.6. Image
- **Multi-stage build**: stage build dùng `pnpm deploy --filter <service>` để chỉ lấy đúng phụ thuộc của service; stage chạy dùng `node:26-bookworm-slim` (có glibc cho `sharp`, uWebSockets.js, ONNX Runtime), chạy bằng user không phải root, `tini` làm init để chuyển tín hiệu đúng.
- Mục tiêu: image service nghiệp vụ ≤ 200 MB; các service chia sẻ lớp nền nên tải về nhanh.
- Mỗi image gắn nhãn phiên bản git; quét lỗ hổng bằng Trivy và lint Dockerfile bằng hadolint trong CI.
- Registry: GitHub Container Registry. Nếu vượt hạn mức miễn phí cho repo private thì build image ngay trên máy chủ bằng runner (không cần registry); chọn khi thiết lập P0.

### 7.7. Cấu hình các thành phần hạ tầng

| Thành phần | Image | Cấu hình chính |
|---|---|---|
| PostgreSQL 18 | `postgres:18` (+ PostGIS cho `campus`) | Volume riêng trên ổ dữ liệu; `shm_size` 256 MB; cấu hình ở Plan 4 §12; mỗi service một database + user riêng chỉ có quyền trên database đó |
| NATS 2.x | `nats` chính thức | JetStream bật, lưu file trên volume, giới hạn bộ nhớ/đĩa cho stream; tài khoản/quyền subject riêng cho từng service |
| Valkey 9 | `valkey/valkey` | `maxmemory 256mb`; cache dùng `allkeys-lru` hoặc khoá có TTL; **tắt lưu đĩa** (dữ liệu tạm, mất không sao) hoặc RDB thưa nếu muốn giữ hàng chờ khi khởi động lại; mật khẩu + ACL theo service |
| Caddy 2 | `caddy` | `/` → web, `/api/*` → gateway, `/ws` → realtime; nén; giới hạn kích thước body |
| cloudflared | `cloudflare/cloudflared` | Tunnel tới Caddy; 2 bản để dự phòng; token tunnel là Docker secret. Production và staging dùng **hai tunnel khác nhau** (`lttcfs.xyz` và `staging.lttcfs.xyz`) |
| Grafana Alloy | `grafana/alloy` | Thu log container + metrics + trace (OTLP), gửi lên Grafana Cloud |

### 7.8. Bảo mật máy chủ
- **Không mở cổng vào nào** ra Internet ở cả hai máy: web đi qua Cloudflare Tunnel; quản trị (SSH máy Linux, RDP máy Windows) chỉ qua **Tailscale**.
- Máy Linux: các bước 1, 3, 4, 5 ở §7.3. Máy Windows: §7.4.
- Container: user không phải root, file hệ thống chỉ đọc khi được, không mount Docker socket vào service ứng dụng.
- Bí mật production và staging tách riêng; staging không bao giờ dùng khoá R2/B2 hay khoá JWT của production.

### 7.9. Băng thông
Ảnh/video và bản đồ không đi qua VPS (R2 + CDN). File tĩnh của Next.js được Cloudflare cache. Chỉ JSON API và WebSocket đi qua VPS — vài GB/tháng ở quy mô 1 trường.

## 8. Chịu tải và mở rộng (lộ trình có số đo)

Nguyên tắc: **chỉ bước sang bước sau khi số đo chứng minh bước trước không đủ**.

| Bước | Khi nào (tín hiệu đo được) | Làm gì |
|---|---|---|
| 0. Tối ưu | Luôn luôn | Index, truy vấn, cache, payload, gộp lô |
| 1. Tinh chỉnh | RAM > 80% hoặc GC nhiều | Giới hạn heap, pool, gộp service ít tải vào một container |
| 2. Nhiều bản service nóng | CPU một service > 70% kéo dài | Tăng `replicas` trong stack (service stateless), Swarm tự cân bằng tải |
| 3. Nâng VPS Linux lên 8 GB | Mở cho toàn trường + bước 1 không đủ | Nâng gói VPS, tăng giới hạn RAM trong `production.env` |
| 4. Tách PostgreSQL ra máy riêng | DB chiếm > 50% tài nguyên | VPS Linux rẻ cho DB; mỗi service chỉ đổi chuỗi kết nối |
| 5. Nhiều máy ứng dụng | Một máy không đủ | Thêm node vào Swarm (cùng file stack), NATS cluster 3 node, `realtime` nhiều bản (định tuyến qua NATS subject); khi > 3–5 node cân nhắc Kubernetes (k3s) |
| 6. Bản sao đọc DB | Đọc feed/tìm kiếm chiếm ưu thế | Replica cho `content` |
| 7. Viết lại service/hàm nóng bằng Rust | p99 bị giật do GC, hoặc RAM/kết nối vượt ngân sách sau khi đã tối ưu Node | Thường là `realtime`; hợp đồng giữ nguyên (Plan 1 §4.1) |
| 8. Timeline dựng sẵn | p95 feed vượt ngân sách | §5.1 |

Kiểm thử tải k6 trước mỗi lần mở rộng người dùng: 500 người dùng ảo (70% lướt feed, 20% chat, 10% đăng/bình luận) + 500 kết nối WebSocket trong 30 phút.

## 9. Triển khai (CI/CD)
1. GitHub Actions: lint, test, build image cho service bị ảnh hưởng (Turborepo), quét Trivy, đẩy lên registry với tag = commit.
2. **Self-hosted runner** trên mỗi máy (user riêng, chỉ có quyền chạy `docker stack deploy`), chỉ nhận job deploy đã được duyệt (GitHub Environment protection). Thứ tự: deploy staging (VPS Windows) → smoke test → deploy production (VPS Linux).
3. Trình tự deploy (script trong repo, chạy lại được):
   - Chạy migration bằng một container chạy-một-lần (chỉ migration tương thích ngược).
   - `docker stack deploy` với tag mới → Swarm cập nhật **từng service, từng bản**, start-first, theo dõi health 30 s, lỗi thì tự quay lui.
   - Smoke test sau deploy (health, đăng nhập tài khoản test, đọc feed); lỗi → `docker service rollback`.
4. Staging: chạy trên VPS Windows (§7.4), database riêng, tên miền phụ `staging.lttcfs.xyz`, dữ liệu giả hoặc bản khôi phục đã được xoá thông tin cá nhân; tắt khi không dùng.

## 10. Giám sát
- Log có cấu trúc **Pino** (JSON) → Grafana Alloy → **Grafana Cloud** (gói miễn phí). Không log nội dung tin nhắn, mật khẩu, token, vị trí, định danh người đăng ẩn danh.
- **OpenTelemetry**: trace xuyên service (gateway → content → NATS → notification), metrics: độ trễ, lỗi, event loop lag, heap, số kết nối WebSocket, độ tồn consumer NATS, RAM từng container, RAM máy chủ.
- Health: `/health/live`, `/health/ready` cho mọi service.
- Giám sát từ ngoài: UptimeRobot/Better Stack (miễn phí), báo qua Telegram/email.
- Cảnh báo: RAM máy chủ > 85%, container bị giết vì hết RAM (OOM), ổ dữ liệu > 80%, 5xx > 1%, p95 vượt ngân sách, consumer NATS tồn > 1.000 tin, backup lỗi, event loop lag > 200 ms, service khởi động lại liên tục.
- Nếu sau này không muốn dùng dịch vụ ngoài: chạy Grafana + Loki + Tempo ngay trong stack (tốn thêm ~500 MB RAM).

## 11. Sao lưu và khôi phục
- **pgBackRest** (container): sao lưu đầy đủ hằng tuần, sao lưu chênh lệch hằng ngày, **lưu trữ WAL liên tục** → khôi phục về bất kỳ thời điểm nào (PITR). Kho lưu: **Backblaze B2** (khác nhà cung cấp với media), mã hoá phía client.
- Giữ 7 ngày / 4 tuần / 3 tháng. Sao lưu cả volume JetStream (sự kiện chưa xử lý) và file cấu hình.
- Diễn tập khôi phục hằng tháng bằng script: dựng PostgreSQL tạm, khôi phục, chạy kiểm tra số liệu, ghi kết quả.
- Runbook **"VPS Linux chết hẳn"** (dự phòng nguội): trên VPS Windows dừng staging → pgBackRest khôi phục bản production mới nhất từ B2 → `docker stack deploy` với `production.env` → bật cloudflared bằng token tunnel production → smoke test. Mục tiêu ≤ 1 giờ. Song song dựng VPS Linux mới bằng `bootstrap.sh` rồi chuyển về theo runbook dưới.
- Runbook **"chuyển máy có kế hoạch"** (Linux ↔ Windows, hoặc sang VPS mới): bật chế độ bảo trì ở máy cũ (chỉ đọc, chặn ghi) → đẩy nốt WAL lên B2 → khôi phục ở máy mới tới thời điểm cuối → deploy stack → bật cloudflared ở máy mới, kiểm tra → tắt cloudflared và stack ở máy cũ. Cloudflare Tunnel cho nhiều connector chạy cùng một tunnel nên **không phải đổi DNS**; chặn ghi ở máy cũ trước để hai database không lệch nhau.
- Diễn tập chuyển máy cuối mỗi giai đoạn roadmap, ghi thời gian thực tế vào runbook.

## 12. Bảo trì
- Renovate tạo PR cập nhật phụ thuộc và image nền hằng tuần; CI kiểm tra.
- Vá bảo mật Ubuntu tự động trên cả hai máy; Windows Update (chỉ máy staging) theo khung bảo trì; nâng bản lớn PostgreSQL/Node theo kế hoạch.
- Autovacuum + theo dõi bảng phình; `REINDEX CONCURRENTLY` khi cần; dọn image/volume không dùng (`docker system prune` theo lịch, có loại trừ).
- Runbook trong `ops/runbooks/`: hết RAM, đầy ổ, DB chậm, NATS tồn, mất kết nối realtime hàng loạt, bị spam, chuyển máy, máy staging không tự chạy lại sau khi Windows khởi động lại.
