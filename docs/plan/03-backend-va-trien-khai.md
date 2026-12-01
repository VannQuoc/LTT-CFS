# Plan 3 — Backend (Node.js microservices, Docker) và triển khai

> Trạng thái: BẢN NHÁP **v0.5** · Phụ thuộc: Plan 1 (kiến trúc, §4.4 máy chủ), Plan 4 (dữ liệu, quyền, presence)
> v0.5: **cấu hình ba lớp** (biến môi trường / config có trang quản trị / tính năng bật tắt ở bốn cấp) và service `settings` (§13); ẩn ảnh khoả thân thành tính năng bật tắt (§5.16). Rà soát toàn bộ, bổ sung: kiểm duyệt và kháng nghị (§5.17), tải dữ liệu và xoá tài khoản (§5.18), quên mật khẩu, Turnstile, xác thực hai bước bắt buộc cho admin và mod, xoay khoá JWT, chống CSRF (§4), phiên bản API (§3), xác thực WebSocket không đặt token trên URL (§5.6), phân phối media theo phạm vi và xoá cache CDN (§5.11), hạn của nội dung tạm khớp với vòng đời kho và giữ bằng chứng khi nội dung bị báo cáo (§5.4, §5.17), đọc file Office an toàn (§5.10), email dội (§5.12), CI/CD khớp giới hạn GitHub cho repo private (§9), hạn mức Grafana Cloud và số liệu sản phẩm (§10), `archive_timeout` cho RPO và diễn tập khôi phục cách ly (§11), lịch bảo trì (§12).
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
| RPO / RTO | ≤ 15 phút / ≤ 1 giờ (đo bằng diễn tập chuyển máy, §11) |
| Deploy | Không downtime cho API; client realtime tự kết nối lại trong vài giây |

## 2. Cấu trúc monorepo

```
apps/
  web/                         # Next.js
services/
  gateway/  identity/  community/  content/  media/
  notification/  moderation/  messaging/  realtime/  campus/  settings/
packages/
  contracts/                   # Zod: DTO HTTP, sự kiện, mã lỗi, registry config và tính năng (§13)
  api-client/                  # sinh từ contracts (cho web và app native)
  service-kit/                 # hạ tầng dùng chung: bootstrap NestJS, auth guard, logger,
                               # outbox, consumer NATS, idempotency, health, tracing,
                               # kiểm tra env, SettingsClient (§13)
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
  r2/                          # bucket, CORS, quy tắc vòng đời (lifecycle.json), áp bằng script
  hosts/
    linux/                     # bootstrap.sh dựng VPS Linux production (chạy lại được) + script kiểm tra
    windows/                   # dựng staging trên VPS Windows: máy ảo Ubuntu (Hyper-V) hoặc WSL2
  env/                         # production.env, staging.env: biến môi trường không bí mật (§13.2)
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
- **Phiên bản API và phiên bản app**: thay đổi phá vỡ chỉ làm ở `/api/v2`, chạy song song với `/api/v1` cho tới khi không còn client cũ (app native: tối thiểu 3 tháng). Web gửi kèm `X-App-Version`; nhỏ hơn config `ops.minClientVersion` (§13) thì gateway trả mã `app.update_required` và web hiện "Đã có phiên bản mới. Tải lại để tiếp tục". Cần thiết vì tab mở nhiều ngày hoặc service worker có thể giữ bản JavaScript cũ sau khi deploy.

## 4. Xác thực và phân quyền

### 4.1. Đăng nhập
- **Email + mật khẩu** (băm Argon2id) và **Đăng nhập Google** (OpenID Connect).
- **SĐT**: chỉ là thông tin hồ sơ tuỳ chọn, không xác thực, không bắt buộc.
- **Xác minh email bằng OTP**: tính năng bật tắt `auth.emailOtp` ở cấp hệ thống hoặc trường (§13.4). Mã 6 số; thời hạn (10 phút), số lần nhập sai (5), thời gian chờ gửi lại (60 s) là config `auth.otp.*`.
- **Quên mật khẩu**: nhập email → luôn trả cùng một thông báo (không lộ email có tồn tại hay không) → email chứa link dùng một lần, sống 30 phút (token ngẫu nhiên 256 bit, DB chỉ lưu bản băm, bảng `password_resets`) → đặt mật khẩu mới → thu hồi mọi phiên, gửi email báo mật khẩu vừa đổi. Tài khoản chỉ đăng nhập bằng Google thì email hướng dẫn dùng Google.
- **Chống bot bằng Cloudflare Turnstile** (gói miễn phí: không giới hạn lượt kiểm tra, tối đa 20 widget mỗi tài khoản, đã kiểm tra 12/2026): ở đăng ký, đăng nhập sau vài lần sai, quên mật khẩu, gửi lại OTP. Server luôn xác minh token với Cloudflare; khoá bí mật nằm ở lớp env. Đây là lớp thêm, không thay rate limit (§5.13).
- **Xác thực hai bước cho người có quyền cao**: admin hệ thống, admin trường, mod và người có quyền `VIEW_ANONYMOUS_AUTHOR` bắt buộc bật **passkey** (WebAuthn) hoặc mã từ ứng dụng xác thực (TOTP); khi bật nhận 10 mã khôi phục dùng một lần. Chưa bật thì tài khoản chỉ dùng được như người dùng thường. Thao tác nhạy cảm (đổi khoá rủi ro cao, xem danh tính ẩn danh, cấp quyền quản trị, nhập file cấu hình) bắt xác thực lại nếu lần xác thực cuối đã quá 15 phút (config `auth.staffReauthMinutes`). Lý do: những tài khoản này xem được danh tính người đăng ẩn danh và đổi được cấu hình của cả trường, mất một mật khẩu là sự cố lớn. Tính năng `auth.mfa.requiredForStaff` (§13.4). Người dùng thường bật tuỳ chọn, làm ở P5+.
- Email gửi qua interface `MailTransport` với 2 cách cài đặt: **SMTP của tên miền** (ví dụ hộp thư của tên miền riêng) và **dịch vụ giá rẻ** (Amazon SES ~0,1 USD/1.000 email, hoặc gói miễn phí của Brevo/Resend). Chọn bằng config `email.transport`; tài khoản và khoá của nhà cung cấp nằm ở lớp env (§13).
- **Tên miền gửi thư** (dự kiến `lttcfs.xyz`): đuôi `.xyz` không tự làm thư vào thư rác, nhưng mọi tên miền **mới đăng ký** đều bị bộ lọc nghi ngờ trong khoảng 30 ngày đầu, và một số hệ thống lọc khắt khe với các đuôi mới. Vì vậy: mua tên miền sớm (≥ 1 tháng trước khi mở cho người dùng); gửi từ tên miền phụ riêng (ví dụ `mail.lttcfs.xyz`) để uy tín tách khỏi tên miền chính; cấu hình **SPF, DKIM, DMARC**; dùng dịch vụ email giao dịch có uy tín thay vì tự chạy máy chủ thư; thử gửi tới Gmail và Outlook (phần lớn học sinh dùng Gmail) trước khi bật OTP bắt buộc. Đăng nhập Google không phụ thuộc email nên vẫn chạy nếu email gặp trục trặc.

### 4.2. Token
- **Access token** JWT ký bất đối xứng (EdDSA), sống 10 phút. Gateway kiểm tra; service phía sau cũng tự kiểm tra bằng khoá công khai (không tin mù quáng mạng nội bộ).
- **Refresh token** ngẫu nhiên, lưu băm trong DB, **xoay vòng mỗi lần dùng**; phát hiện dùng lại token cũ → thu hồi cả chuỗi phiên (chống đánh cắp token).
- Web: refresh token trong cookie `__Secure-rt` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`), chỉ gửi kèm khi gọi endpoint làm mới token; access token chỉ nằm trong bộ nhớ của tab (Plan 2 §12). Endpoint dùng cookie kiểm tra thêm header `Origin` để chống CSRF; các API khác nhận token qua header `Authorization` nên không bị CSRF. App native sau này: lưu trong kho bảo mật của hệ điều hành.
- **Xoay khoá ký**: mỗi khoá có `kid`; `identity` ký bằng khoá mới nhất, gateway và các service chấp nhận mọi khoá còn hiệu lực (danh sách khoá công khai phát qua NATS KV). Đổi khoá mỗi quý (§12) hoặc ngay khi nghi lộ: thêm khoá mới → ký bằng khoá mới → sau 10 phút (thời gian sống của access token) gỡ khoá cũ. Khoá riêng là Docker secret, staging và production khác nhau.
- Mỗi phiên gắn thiết bị; người dùng xem và đăng xuất từ xa.
- **Gọi giữa các service**: mỗi service có khoá ký riêng (Docker secret). Khi gọi service khác (HTTP nội bộ hoặc NATS request), `service-kit` gắn **token dịch vụ** sống 60 giây (`sub = service:<tên>`, `aud = <service đích>`); service đích kiểm tra bằng danh sách khoá công khai trong NATS KV và chỉ cho mỗi service gọi những endpoint nội bộ đã khai báo trong `contracts`. Request bắt nguồn từ người dùng thì gửi kèm access token gốc để service đích tự kiểm tra quyền; request không có người dùng (trang công khai qua gateway, job của worker) chỉ có token dịch vụ và được xử lý như khách hoặc như hệ thống tuỳ endpoint. NATS còn có tài khoản và quyền subject riêng cho từng service (§7.7).
- Thu hồi ngay lập tức (khi bị khoá tài khoản): danh sách phiên bị thu hồi trong Valkey, gateway kiểm tra.

### 4.3. Phân quyền
Theo mô hình kiểu Discord (chi tiết Plan 4 §4): **role** (mang quyền, có thứ tự, màu), **tag** (nhãn danh tính, không mang quyền), **huy hiệu xác minh**, **ghi đè quyền theo không gian**. Service `community` là nơi tính quyền; gateway và các service đọc kết quả đã tính sẵn từ cache (Plan 4 §4.6).

**Đăng với tư cách tài khoản khác** (trang trường, CLB, lớp; Plan 4 §4.2): access token chỉ chứa `userId` và phiên, không chứa tài khoản đang đóng vai. Request thay mặt một tài khoản tổ chức gửi header `X-Act-As: <accountId>`; không có header thì là tài khoản cá nhân. Gateway kiểm tra người dùng có trong `account_managers` của tài khoản đó (đọc cache quyền của `community`), rồi chuyển xuống service phía sau cả `userId` lẫn `actingAccountId`; service ghi cả hai (tài khoản để hiển thị, người thật để kiểm toán). Confession và chat ẩn danh không nhận header này. Bị rút quyền quản lý thì cache bị xoá ngay qua `community.permissions.changed.v1`.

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
- Mặc định **đăng ngay** (theo góp ý). "Duyệt trước" là tính năng `content.confession.preApproval` cấp trường (§13.4).
- Người gửi lưu ở bảng `anonymous_authorship` tách riêng; API không bao giờ trả về; chỉ quyền `VIEW_ANONYMOUS_AUTHOR` (cấp cho mod cao cấp) mới xem, phải nhập lý do, có nhật ký.
- Số `#CFS` tăng dần theo từng trường (sequence riêng mỗi trường).
- Kiểm tra tự động tối thiểu: rate limit, chống spam lặp, quét ảnh nhạy cảm. Còn lại xử lý khi có báo cáo.
- Chống lộ danh tính gián tiếp: thời gian đăng hiển thị làm tròn (ví dụ theo giờ) để không đối chiếu được với hoạt động khác; ảnh bị xoá EXIF.

### 5.4. Bài tự xoá, story, ảnh xem một lần

**Các ông lớn**: Snapchat/Instagram lọc nội dung hết hạn ngay khi đọc và dọn dữ liệu phía sau bằng job; file media có vòng đời tự xoá ở tầng lưu trữ.

**Thiết kế:**
- Mọi bản ghi có `expires_at`; **mọi truy vấn lọc `expires_at > now()`** → nội dung biến mất đúng giờ dù job dọn chạy trễ.
- Job dọn (mỗi phút, theo lô) xoá cứng bản ghi **đã quá hạn hơn 1 giờ** → phát `content.expired.v1` → `media` xoá file, `notification` xoá thông báo liên quan. Trong 1 giờ đó không ai thấy nội dung (truy vấn đã lọc); khoảng này để yêu cầu giữ bằng chứng của một báo cáo gửi sát giờ hết hạn kịp tới (§5.17).
- **Hạn có giới hạn trên**: story 24 giờ; bài tự xoá chọn 1 giờ, 24 giờ, 3 ngày hoặc 7 ngày, chỉ đặt lúc đăng, không thêm hay kéo dài về sau; ảnh xem một lần không mở thì tự xoá sau 7 ngày. Ảnh của bài tự xoá luôn nằm ở `media-private`, kể cả khi bài công khai, vì ảnh đã vào cache của CDN không biến mất đúng hạn.
- **Lưới an toàn ở tầng lưu trữ**, phòng khi job lỗi: file của nội dung tạm nằm dưới hai tiền tố có **quy tắc vòng đời của R2**, tính từ lúc file được tạo: `ephemeral/2d/` (story) tự xoá sau 2 ngày, `ephemeral/10d/` (bài tự xoá, ảnh xem một lần) tự xoá sau 10 ngày. Vòng đời phải dài hơn hạn dài nhất cộng thời gian giữ thêm, nên các khoá config về hạn (§13.3) có giới hạn trên cố định trong registry, và một test so các giới hạn đó với vòng đời khai báo trong `ops/r2/lifecycle.json` (Plan 6 §7.1); muốn cho hạn dài hơn thì tăng vòng đời trước. File dưới `ephemeral/` không bao giờ được khử trùng lặp với file lâu dài, vì vòng đời sẽ xoá mất file mà bài lâu dài đang dùng.
- Story: hết hạn sau 24 giờ; danh sách người xem lưu PostgreSQL (cho chủ story); trạng thái "đã xem" của dải story lưu trong Valkey (set có TTL 24 giờ) để đọc rất nhanh.
- Ảnh xem một lần: nằm ở `media-private`; khi người nhận mở: kiểm tra chưa xem → đánh dấu đã xem (cùng giao dịch) → trả URL ký sống 30 giây; từ đó không ai lấy lại được URL. File được giữ thêm **24 giờ** sau khi xem để người nhận kịp báo cáo nếu ảnh có vấn đề (config `messaging.viewOnce.reportWindowHours`, đặt 0 thì xoá ngay), rồi bị xoá.
- Nội dung tạm đang bị báo cáo được giữ làm bằng chứng đến khi hồ sơ đóng (§5.17).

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
- Thu hồi tin: thay nội dung bằng trạng thái "đã thu hồi" ở mọi thiết bị, phát sự kiện. Bản gốc ẩn với mọi người nhưng được giữ 30 ngày chỉ để xử lý báo cáo, như bài viết người dùng tự xoá (Plan 4 §15); người nhận vẫn báo cáo được tin đã thu hồi.
- **Streak** (tính năng phụ, làm sau): service riêng hoặc module nghe sự kiện `messaging.message.sent.v1`; quy tắc cả hai cùng nhắn mỗi ngày theo giờ Việt Nam. Không chạm code nhắn tin — đây là ví dụ điển hình của "thêm tính năng bằng cách nghe sự kiện".

### 5.6. Realtime gateway

- `realtime` dùng **uWebSockets.js**: mỗi kết nối chỉ vài KB RAM; không có timer riêng cho từng kết nối (dùng một vòng quét chung cho heartbeat).
- Giao thức có phiên bản, gói tin JSON gọn (`{"t":"msg.new","d":{...},"pts":123}`); có thể chuyển sang MessagePack nếu đo thấy cần — client và server đàm phán khi kết nối.
- **Tắt nén `permessage-deflate`**: tốn rất nhiều RAM mỗi kết nối, trong khi gói tin nhỏ.
- **Xác thực không đặt token trên URL** (URL hay bị ghi vào log của proxy, Cloudflare, lịch sử trình duyệt): mở kết nối tới `/ws`, gói tin đầu tiên là `{"t":"auth","d":{"token":"…"}}`; quá 5 s chưa xác thực thì đóng. Server kiểm tra header `Origin` (chống trang lạ mở WebSocket bằng phiên của người dùng) và giới hạn số kết nối chưa xác thực theo IP. Token hết hạn → client gửi token mới qua kênh đang mở, không cần ngắt kết nối.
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
- **Đọc file an toàn** (file Office/PDF là dữ liệu không tin cậy): kiểm tra loại file thật bằng magic bytes; giới hạn dung lượng (config `campus.timetable.maxFileMB`); từ chối file có macro (`.xlsm`, `.docm`) và file có mật khẩu; giải nén có giới hạn tổng dung lượng và số file (chống zip bomb); trình đọc XML tắt thực thể ngoài (chống XXE); chỉ đọc giá trị ô, không tính công thức; chạy trong worker riêng có giới hạn RAM và thời gian. File gốc chỉ tải về dạng tệp đính kèm (`Content-Disposition: attachment`) từ bucket riêng tư, không mở thẳng trong trình duyệt ở tên miền chính. Khi xuất ra Excel, ô bắt đầu bằng `=`, `+`, `-`, `@` được thêm ký tự thoát để chống chèn công thức.

### 5.11. Xử lý media
1. Client xin phiếu upload (ghi mục đích: bài, story, tin nhắn, ảnh xem một lần, avatar) → `media` trả **URL đã ký** để upload thẳng lên R2 (không đi qua VPS), vào tiền tố tạm `uploads/` của `media-private` (vòng đời 1 ngày).
2. Client báo xong → `media` (worker) kiểm tra loại file thật, **xoá EXIF/GPS**, chấm mức nhạy cảm (§5.16), tạo các kích thước 320/720/1080 dạng WebP/AVIF bằng `sharp` (libvips), tính blurhash, **không giữ ảnh gốc** (cạnh dài tối đa 1600 px). Bản đã xử lý ghi vào `media-private`; khi nội dung được đăng hoặc gửi, `media` chuyển file sang đúng chỗ theo phạm vi và hạn (bài công khai → `media-public`, story → `ephemeral/2d/`, bài tự xoá và ảnh xem một lần → `ephemeral/10d/`), nên vòng đời của kho luôn tính từ lúc đăng.
3. Video story: ≤ 15 s, 720p, client nén trước; worker dùng ffmpeg với **tối đa 1 job cùng lúc**.
4. Khử trùng lặp theo hash nội dung (cùng một ảnh đăng nhiều lần chỉ lưu một bản), chỉ trong cùng bucket và không bao giờ giữa file tạm dưới `ephemeral/` với file lâu dài (§5.4).
5. **Phân phối theo phạm vi người xem** (Plan 4 §9.3): ảnh của bài công khai (trừ bài hẹn giờ tự xoá), avatar, ảnh bìa nằm ở bucket `media-public`, phát qua tên miền media có cache của Cloudflare. Mọi ảnh còn lại (bài trong trường, trong nhóm, cho người theo dõi; bài tự xoá; tin nhắn; story; ảnh xem một lần; ảnh `restricted`) nằm ở `media-private`: API trả **URL ký có hạn** (mặc định 1 giờ, ảnh xem một lần 30 giây), không cache ở CDN. Nhờ vậy link ảnh của nhóm lớp bị chép ra ngoài sẽ hết hiệu lực, và nội dung hết hạn hoặc bị xoá không còn nằm trong cache. Đổi phạm vi bài (công khai ↔ riêng) thì chuyển file sang bucket tương ứng; chuyển từ công khai sang riêng thì xoá cache CDN như ở mục 6.
6. **Xoá thật, kể cả trong cache**: khi xoá hoặc gỡ ảnh công khai (người dùng xoá, mod gỡ, bị nâng mức nhạy cảm), `media` xoá file trên R2 rồi gọi API **xoá cache theo URL** của Cloudflare (có ở gói Free), qua hàng đợi có thử lại; khoá API nằm ở lớp env. Tên file là chuỗi ngẫu nhiên 128 bit, không dùng UUIDv7 (UUIDv7 lộ thời điểm tạo).

### 5.12. Thông báo

**Các ông lớn**: Instagram/Facebook **gộp** thông báo cùng loại cùng đối tượng ("Lan và 12 người khác đã thả cảm xúc bài viết của bạn"), giới hạn tần suất push, và không push những gì người dùng đang nhìn thấy.

**Thiết kế:**
- Mỗi loại thông báo là một class đăng ký vào `NotificationTypeRegistry` (template, kênh, có gộp hay không, khoá gộp).
- **Gộp theo khoá** `(người nhận, loại, đối tượng)` trong cửa sổ thời gian: bản ghi thông báo được cập nhật ("và N người khác") thay vì tạo mới.
- **Push có kiểm soát**: không push nếu người nhận đang online và đang mở đúng màn hình đó; tối đa N push/giờ/người; giờ yên lặng theo cài đặt; push gộp ("Bạn có 5 tin nhắn mới").
- Thông báo liên quan confession/chat ẩn danh: nội dung push **không chứa định danh**.
- Nội dung bị xoá → thông báo liên quan bị xoá theo (nghe `content.deleted.v1`).
- **Tuỳ chọn của người dùng** đọc từ lớp tính năng (§13.4): bật tắt email và push theo từng loại, giờ yên lặng. Email bảo mật (đặt lại mật khẩu, đăng nhập từ thiết bị lạ, đổi email) luôn được gửi.
- **Email bị trả lại hoặc bị đánh dấu thư rác**: nhận webhook của nhà cung cấp email → ghi vào `email_suppressions` (chỉ lưu bản băm của email) → không gửi tới địa chỉ đó nữa, nhắc người dùng cập nhật email. Email không phải giao dịch có header `List-Unsubscribe` một chạm (RFC 8058) và link huỷ nhận trong thư. Có trần số email mỗi ngày (config `email.dailyCap`) để không vượt hạn mức gói miễn phí; gần chạm trần thì chỉ gửi email bảo mật và OTP.

### 5.13. Rate limit và chống lạm dụng
- Thuật toán **GCRA / token bucket** chạy bằng một script Lua nguyên tử trong Valkey (một lệnh mỗi lần kiểm tra, không race condition).
- Nhiều tầng: Cloudflare (theo IP, chặn bot thô) → gateway (theo user + theo IP thật lấy từ header `CF-Connecting-IP`, chỉ tin header này khi request đến qua Tunnel) → service (theo hành động: đăng bài, bình luận, nhắn người lạ, gửi OTP, upload).
- Giới hạn của từng hành động là config `ratelimit.*` (§13.3), sửa trên trang quản trị và áp dụng ngay; có thể nới cho tài khoản uy tín và siết cho tài khoản mới (vài ngày đầu).
- Khi vượt: trả 429 kèm `Retry-After`; frontend hiện thông báo rõ ràng.

### 5.14. Tìm kiếm
- Giai đoạn đầu: PostgreSQL full-text trên văn bản đã bỏ dấu (`unaccent`) + `pg_trgm` cho gõ sai/gõ thiếu; mỗi service tìm trên dữ liệu của mình, gateway gộp kết quả (người, nhóm từ `community`; bài viết từ `content`).
- Luôn lọc theo quyền xem (audience keys) và loại bỏ nội dung đã xoá/hết hạn.
- Khi dữ liệu lớn hoặc cần xếp hạng tốt hơn: service `search` riêng với Meilisearch hoặc OpenSearch, nạp dữ liệu qua sự kiện. Không làm sớm.

### 5.15. Tắt êm và khởi động an toàn (quan trọng khi deploy liên tục)
- Khi nhận `SIGTERM` (Docker gửi khi cập nhật): service báo `/health/ready` = không sẵn sàng → ngừng nhận request mới → hoàn tất request đang xử lý (tối đa 20 s) → đóng consumer NATS (tin chưa ack sẽ được giao lại) → đóng pool DB → thoát.
- `realtime`: gửi gói "server sắp khởi động lại, kết nối lại sau X ms" (X ngẫu nhiên 1–10 s để client không ồ ạt kết nối lại cùng lúc), rồi đóng kết nối.
- Khởi động: chỉ báo sẵn sàng khi đã kiểm tra env (§13.2), kết nối được DB, NATS, Valkey, tải xong cấu hình (§13.5) và chạy xong việc khởi tạo; Swarm chỉ chuyển lưu lượng sang bản mới khi health check đạt.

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

**Các công tắc** (đều là khoá của lớp config hoặc lớp tính năng, §13):

| Công tắc | Khoá | Ai chỉnh | Mặc định |
|---|---|---|---|
| Bộ quét tự động | `safety.scanner.enabled` (tính năng) | Admin hệ thống, admin trường | Bật |
| Ngưỡng điểm cho `sensitive` và `restricted` | `media.scanner.sensitiveThreshold`, `media.scanner.restrictedThreshold` (config) | Admin hệ thống, admin trường | Đặt ở P1 sau khi đo trên bộ ảnh thử |
| Ẩn chờ mod với mức `restricted` | `safety.restricted.hideUntilReviewed` (tính năng) | Admin hệ thống, admin trường | **Bật**; khuyến nghị admin hệ thống khoá ở trạng thái bật (lý do ở Plan 1 §6) |
| "Cảnh báo trước nội dung nhạy cảm" | `safety.sensitive.warn` (tính năng cấp người dùng) | Từng người dùng, trong Cài đặt > Nội dung | Bật. Tắt thì ảnh `sensitive` hiện thẳng; ảnh `restricted` không đổi |
| Không cho người dùng tắt cảnh báo | Khoá (lock) `safety.sensitive.warn` ở cấp trường | Admin trường | Không khoá |

Vòng 5 chốt: **ẩn ảnh khoả thân là tính năng bật tắt được**. Khi một trường tắt `safety.restricted.hideUntilReviewed`, ảnh mức `restricted` hiện như mức `sensitive` nhưng câu cảnh báo nói rõ hơn ("Ảnh có thể chứa nội dung khoả thân"); ảnh đó **không bao giờ tự hiện** kể cả khi người xem đã tắt cảnh báo: URL ảnh không nằm sẵn trong dữ liệu feed, chỉ được trả khi người xem bấm "Xem ảnh" (endpoint riêng `POST /api/v1/media/{id}/reveal`, có giới hạn tần suất); ảnh vẫn vào hàng đợi mod, và không bao giờ dùng trong thông báo, link chia sẻ hay trang công khai. Tắt khoá này là thay đổi rủi ro cao: bắt nhập lý do, ghi lịch sử, trang cài đặt hiện cảnh báo.

**Bộ quét**: model phân loại ảnh khoả thân/tình dục mã nguồn mở, chạy ONNX Runtime trên CPU trong container `media-worker` (vài trăm ms mỗi ảnh, mỗi lần một job). Model cụ thể chọn ở P1 bằng một bộ ảnh thử, đo tỉ lệ bắt nhầm và bỏ sót rồi mới đặt ngưỡng. Giới hạn cần biết: model loại này **không nhận ra máu me, bạo lực**, nên mức `sensitive` cho các loại đó chủ yếu đến từ người đăng tự đánh dấu và báo cáo. Video story: quét 3–5 khung hình. Bộ quét lỗi thì thử lại; sau 3 lần vẫn lỗi thì đặt `sensitive` và đưa vào hàng đợi mod, an toàn hơn là cho hiện thẳng.

**Client không tải ảnh thật trước khi người xem bấm**: API trả `sensitivity` kèm blurhash; ảnh mờ dựng từ blurhash, URL ảnh thật chỉ được tải khi bấm "Xem ảnh". Vừa không lộ ảnh ngoài ý muốn, vừa đỡ tốn băng thông. Với `restricted`, API **không trả URL** cho người không có quyền.

**Áp dụng ở mọi nơi có ảnh**: feed, chi tiết bài, confession, bình luận, story (màn cảnh báo toàn màn hình trước khi phát), tin nhắn (người nhận thấy màn che, người gửi thấy bình thường), ảnh xem một lần (cảnh báo trước khi mở), kết quả tìm kiếm và lưới ảnh trên hồ sơ (hiện mờ). **Không bao giờ** dùng ảnh nhạy cảm cho: ảnh xem trước khi chia sẻ link (`og:image`), trang công khai có SEO, ảnh thu nhỏ trong push và thông báo, avatar và ảnh bìa (bộ quét chấm từ `sensitive` trở lên thì từ chối ngay lúc upload).

**Sự kiện**: `media.sensitivity.changed.v1` → `content` cập nhật cờ `has_sensitive_media` trên bài để lọc nhanh; `notification` bỏ ảnh thu nhỏ khỏi các thông báo đã tạo; `moderation` mở mục trong hàng đợi khi lên `restricted`. Mod xác nhận ảnh `restricted` vi phạm thì xoá, đồng thời ghi **hash nội dung và hash cảm quan (pHash, bắt được cả ảnh đã đổi kích thước)** vào danh sách chặn để lần upload lại bị chặn ngay.

### 5.17. Kiểm duyệt, xử phạt và kháng nghị

**Các nền tảng lớn**: Facebook và Instagram cho người bị gỡ nội dung "yêu cầu xem xét lại", và người xem lại khác người quyết định lần đầu; Discord và Reddit xử phạt theo bậc tăng dần (cảnh cáo → khoá tạm → khoá vĩnh viễn), mỗi lần đều ghi lý do.

**Thiết kế** (service `moderation`, dữ liệu ở Plan 4 §5):
- **Báo cáo → hồ sơ (case)**: nhiều báo cáo về cùng một nội dung gộp vào một hồ sơ. Mức ưu tiên tính từ loại báo cáo (tự hại, khoả thân, đe doạ, lộ thông tin cá nhân cao nhất), số người báo cáo khác nhau, và mức lan truyền của nội dung.
- **Giữ bằng chứng**: mỗi hồ sơ mới làm `moderation` phát `moderation.evidence.hold.v1`; service sở hữu nội dung gắn `hold_case_id` cho bản ghi bị báo cáo, còn `media` chép file của nó sang tiền tố `evidence/` của `media-private` (không có vòng đời). Nhờ vậy dù nội dung hết hạn (story, bài tự xoá, ảnh xem một lần), bị tác giả xoá hay thu hồi, kể cả khi tác giả xoá tài khoản, mod vẫn xem được đúng bản bị báo cáo cho tới khi hồ sơ đóng. Người khác vẫn không thấy nó; mod chỉ thấy khi đang xử lý hồ sơ đó, có ghi nhật ký; bản giữ không mang thêm thông tin nào so với bản gốc (nội dung ẩn danh không kèm liên kết tác giả). Hồ sơ đóng (`moderation.case.closed.v1`): không vi phạm thì xoá bản giữ ngay, có vi phạm thì giữ theo Plan 4 §15.
- **Hàng đợi**: sắp theo ưu tiên rồi theo thời gian chờ; mod nhận hồ sơ thì hồ sơ được giữ cho người đó 10 phút để hai mod không làm trùng. Hạn xử lý theo mức ưu tiên là config `moderation.queue.*`; quá hạn thì báo mod cấp trên.
- **Xử lý theo bậc**: ẩn tạm (trong lúc xem xét) → gỡ nội dung → cảnh cáo → hạn chế tính năng (không đăng bài, không nhắn người lạ) trong N ngày → khoá tạm → khoá vĩnh viễn. Mỗi hành động bắt chọn lý do theo quy tắc cộng đồng và ghi nhật ký kiểm toán (chỉ thêm, không sửa).
- **Báo cho người bị xử lý**: nội dung nào, vi phạm quy tắc nào, hậu quả, và nút "Yêu cầu xem xét lại". Không bao giờ tiết lộ ai đã báo cáo.
- **Kháng nghị**: gửi trong 14 ngày (config `moderation.appeal.windowDays`), mỗi quyết định một lần. Người xem kháng nghị **phải khác** người quyết định ban đầu; trường chỉ có một mod thì chuyển lên mod cấp hệ thống. Kết quả: giữ nguyên, giảm mức, hoặc huỷ (khôi phục nội dung, gỡ hoặc giảm hình phạt).
- **Trường hợp khẩn**: báo cáo về tự hại hoặc nguy hiểm tới tính mạng được đẩy lên đầu hàng đợi, mod thấy hướng dẫn xử lý (liên hệ nhà trường); không để máy tự quyết thay người.
- **Công tắc liên quan** (lớp tính năng, §13.4): duyệt confession trước, duyệt bài trong nhóm, duyệt thành viên; số báo cáo "nhạy cảm" để tự che ảnh là config (§5.16).

### 5.18. Tải dữ liệu của tôi, xoá tài khoản
- **Tải dữ liệu**: người dùng yêu cầu trong Cài đặt → `identity` tạo yêu cầu, phát `identity.export.requested.v1` → mỗi service ghi phần dữ liệu của mình (JSON) vào bucket riêng tư → `identity` gộp thành file ZIP và gửi link tải (URL ký, sống 7 ngày, phải đăng nhập đúng tài khoản mới tải được). File không chứa danh tính người khác đang được ẩn (ví dụ ai là "Ẩn danh 3"). Tối đa 1 yêu cầu mỗi 7 ngày.
- **Xoá tài khoản**: theo Plan 4 §14.1 (chờ 30 ngày, mỗi service tự xoá hoặc ẩn danh hoá phần của mình, có job đối soát). `identity` giữ **nhật ký xoá** (chỉ id và thời điểm); sau mỗi lần khôi phục từ bản sao lưu, chạy lại việc xoá cho các tài khoản trong nhật ký để dữ liệu đã xoá không "sống lại" (Plan 4 §15). Bản đang giữ làm bằng chứng cho hồ sơ kiểm duyệt còn mở chỉ bị xoá khi hồ sơ đóng (§5.17), để xoá tài khoản không thành cách xoá dấu vết.

## 6. Kỹ thuật hiệu năng (tinh thần "tối ưu kiểu WhatsApp")

WhatsApp nổi tiếng vì phục vụ hàng trăm triệu người với vài chục kỹ sư nhờ: **đo mọi thứ, loại bỏ việc thừa, tối thiểu RAM mỗi kết nối, giao thức gọn, lưu-rồi-chuyển**. Áp dụng:

| Lĩnh vực | Quy tắc |
|---|---|
| Đo trước, tối ưu sau | Mỗi endpoint có ngân sách p95; mọi tối ưu phải có số đo trước/sau trong PR |
| Event loop | Không chặn event loop (không xử lý ảnh, JSON lớn, crypto đồng bộ trên luồng chính); theo dõi độ trễ event loop; đặt `UV_THREADPOOL_SIZE` phù hợp cho `sharp`/Argon2 |
| Tự bảo vệ khi quá tải | Khi độ trễ event loop > 200 ms hoặc RAM gần giới hạn → trả 503 cho yêu cầu không quan trọng (load shedding), giữ chat và đăng nhập chạy |
| DB | Pool nhỏ mỗi service theo ngân sách kết nối (3–10, tổng ≤ 80, Plan 4 §12), prepared statement, index phủ (covering), phân trang con trỏ, không N+1 (gộp truy vấn theo lô), `pg_stat_statements` theo dõi truy vấn chậm |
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
  - `deploy.resources.limits.memory` cứng theo số đo: service nghiệp vụ 192 MB (thường dùng 110–140 MB), `web` 320 MB, `media-worker` 768 MB; `NODE_OPTIONS=--max-old-space-size` ≈ 60–75% giới hạn để Node dọn rác trước khi bị hệ điều hành giết. Với `media-worker`, phần lớn bộ nhớ của sharp, ffmpeg và ONNX Runtime nằm ngoài heap của V8 nên giới hạn heap không đủ: worker chỉ xử lý **mỗi lần một job**, sharp đặt `concurrency(1)` và tắt cache, ảnh vượt kích thước bị từ chối trước khi giải nén. Đo lại ở P1 rồi chỉnh.
  - `healthcheck` gọi `/health/ready`.
  - `update_config: order: start-first, failure_action: rollback, monitor: 30s` → bản mới chạy và khoẻ thì bản cũ mới tắt; lỗi thì tự quay lại. Riêng `media-worker` dùng `stop-first` (không nhận request, job chờ trong hàng đợi) để không có hai worker nặng cùng lúc.
  - `restart_policy: on-failure` với giới hạn số lần.
  - `stop_grace_period: 25s` cho tắt êm (§5.15).
- Mạng overlay riêng cho từng nhóm: `edge` (cloudflared, Caddy, web, gateway, realtime), `app` (service với nhau), `data` (DB, NATS, Valkey chỉ nối với service cần). PostgreSQL/NATS/Valkey **không publish cổng** ra ngoài máy (xem lưu ý về ufw ở §7.3).
- **Docker secrets** cho mật khẩu DB, khoá JWT, khoá R2/B2 và mọi bí mật khác; service đọc qua biến `*_FILE` (§13.2); không đưa bí mật vào biến môi trường thường hay image.
- Log driver `local` có giới hạn dung lượng (tránh đầy ổ vì log).

### 7.6. Image
- **Multi-stage build**: stage build dùng `pnpm deploy --filter <service>` để chỉ lấy đúng phụ thuộc của service; stage chạy dùng `node:26-bookworm-slim` (có glibc cho `sharp`, uWebSockets.js, ONNX Runtime), chạy bằng user không phải root, `tini` làm init để chuyển tín hiệu đúng.
- Mục tiêu: image service nghiệp vụ ≤ 200 MB; các service chia sẻ lớp nền nên tải về nhanh.
- Mỗi image gắn nhãn phiên bản git; quét lỗ hổng bằng Trivy và lint Dockerfile bằng hadolint trong CI.
- Registry: **GitHub Container Registry (GHCR)**. Theo tài liệu GitHub (kiểm tra 12/2026), dung lượng và băng thông image trên GHCR **hiện miễn phí**, kể cả image private, và GitHub cam kết báo trước ít nhất một tháng nếu đổi; hạn mức 500 MB của GitHub Packages áp dụng cho các loại gói khác. Giữ 10 bản gần nhất mỗi image, job dọn hằng tuần. Dự phòng nếu GHCR bắt đầu tính phí: registry riêng (`registry:2`) trên VPS Windows, chỉ truy cập qua Tailscale; **không bao giờ build image trên máy production** (build Next.js và cả monorepo chiếm hết CPU và RAM của máy đang phục vụ người dùng); image luôn build trên runner `ci`.

### 7.7. Cấu hình các thành phần hạ tầng

| Thành phần | Image | Cấu hình chính |
|---|---|---|
| PostgreSQL 18 | Tự build từ `postgres:18`, thêm PostGIS (cho `campus`) và pgBackRest | Volume riêng trên ổ dữ liệu; `shm_size` 256 MB; cấu hình ở Plan 4 §12; mỗi service một database + user riêng chỉ có quyền trên database đó |
| NATS 2.x | `nats` chính thức | JetStream bật, lưu file trên volume, giới hạn bộ nhớ/đĩa cho stream; tài khoản/quyền subject riêng cho từng service; KV bucket `cfg`, `feat`, `uprefs`, `svcstat` cho cấu hình (§13.5): chỉ `settings` được ghi |
| Valkey 9 | `valkey/valkey` | `maxmemory 256mb`; cache dùng `allkeys-lru` hoặc khoá có TTL; **tắt lưu đĩa** (dữ liệu tạm, mất không sao) hoặc RDB thưa nếu muốn giữ hàng chờ khi khởi động lại; mật khẩu + ACL theo service |
| Caddy 2 | `caddy` | `/` → web, `/api/*` → gateway, `/ws` → realtime; nén; giới hạn kích thước body |
| cloudflared | `cloudflare/cloudflared` | Tunnel tới Caddy; 2 bản để dự phòng; token tunnel là Docker secret. Production và staging dùng **hai tunnel khác nhau** (`lttcfs.xyz` và `staging.lttcfs.xyz`) |
| Grafana Alloy | `grafana/alloy` | Thu log container + metrics + trace (OTLP), lọc bớt rồi gửi lên Grafana Cloud (§10) |
| pgBackRest | Cài trong image PostgreSQL ở trên | `archive_command` đẩy WAL lên B2 liên tục; sao lưu full/chênh lệch theo lịch bằng container chạy-một-lần cùng image (§11); khoá mã hoá là Docker secret |

### 7.8. Bảo mật máy chủ
- **Không mở cổng vào nào** ra Internet ở cả hai máy: web đi qua Cloudflare Tunnel; quản trị (SSH máy Linux, RDP máy Windows) chỉ qua **Tailscale**.
- Máy Linux: các bước 1, 3, 4, 5 ở §7.3. Máy Windows: §7.4.
- Container: user không phải root, file hệ thống chỉ đọc khi được, không mount Docker socket vào service ứng dụng.
- Bí mật production và staging tách riêng; staging không bao giờ dùng khoá R2/B2 hay khoá JWT của production.
- **Tài khoản dịch vụ là chìa khoá của toàn hệ thống**: bật xác thực hai bước (ưu tiên passkey hoặc khoá bảo mật) cho GitHub, Cloudflare, nhà cung cấp VPS, Backblaze, Grafana, nhà cung cấp email và nơi mua tên miền; mã khôi phục cất trong trình quản lý mật khẩu của anh.

### 7.9. Băng thông
Ảnh/video và bản đồ không đi qua VPS (R2 + CDN). File tĩnh của Next.js được Cloudflare cache. Chỉ JSON API và WebSocket đi qua VPS — vài GB/tháng ở quy mô 1 trường.

## 8. Chịu tải và mở rộng (lộ trình có số đo)

Nguyên tắc: **chỉ bước sang bước sau khi số đo chứng minh bước trước không đủ**.

| Bước | Khi nào (tín hiệu đo được) | Làm gì |
|---|---|---|
| 0. Tối ưu | Luôn luôn | Index, truy vấn, cache, payload, gộp lô |
| 1. Tinh chỉnh | RAM > 80% hoặc GC nhiều | Giới hạn heap, pool, gộp service ít tải vào một container |
| 2. Nhiều bản service nóng | CPU một service > 70% kéo dài | Tăng `replicas` trong stack (service stateless), Swarm tự cân bằng tải; giữ tổng kết nối DB trong ngân sách (Plan 4 §12) |
| 3. Nâng VPS Linux lên 8 GB | Mở cho toàn trường + bước 1 không đủ | Nâng gói VPS, tăng giới hạn RAM trong `production.env` |
| 4. Tách PostgreSQL ra máy riêng | DB chiếm > 50% tài nguyên | VPS Linux rẻ cho DB; mỗi service chỉ đổi chuỗi kết nối |
| 5. Nhiều máy ứng dụng | Một máy không đủ | Thêm node vào Swarm (cùng file stack), NATS cluster 3 node, `realtime` nhiều bản (định tuyến qua NATS subject); khi > 3–5 node cân nhắc Kubernetes (k3s) |
| 6. Bản sao đọc DB | Đọc feed/tìm kiếm chiếm ưu thế | Replica cho `content` |
| 7. Viết lại service/hàm nóng bằng Rust | p99 bị giật do GC, hoặc RAM/kết nối vượt ngân sách sau khi đã tối ưu Node | Thường là `realtime`; hợp đồng giữ nguyên (Plan 1 §4.1) |
| 8. Timeline dựng sẵn | p95 feed vượt ngân sách | §5.1 |

Kiểm thử tải k6 trước mỗi lần mở rộng người dùng: 500 người dùng ảo (70% lướt feed, 20% chat, 10% đăng/bình luận) + 500 kết nối WebSocket trong 30 phút.

## 9. Triển khai (CI/CD)

**Giới hạn của GitHub với repo private** (đã kiểm tra tài liệu GitHub 12/2026). Bản v0.4 dựa vào "GitHub Environment protection" và bảo vệ nhánh, nhưng repo private ở gói Free không có các tính năng này:

| Tính năng | GitHub Free | GitHub Pro (khoảng 4 USD/tháng, xem giá hiện tại khi mua) |
|---|---|---|
| Phút GitHub Actions trên runner của GitHub | 2.000/tháng | 3.000/tháng |
| Bảo vệ nhánh, ruleset (kể cả chỉ cho một số người tạo tag `v*`), CODEOWNERS | Không | Có |
| Environment, secret riêng theo environment, giới hạn nhánh/tag được deploy | Không | Có |
| Người duyệt bắt buộc trước khi deploy (required reviewers) | Không | Không (chỉ gói Enterprise hoặc repo public) |
| CodeQL, secret scanning | Không | Không (cần gói Team kèm GitHub Code Security / Secret Protection) |
| Runner tự host | Miễn phí | Miễn phí |

Vì vậy thiết kế **không dựa vào tính năng trả phí để giữ an toàn production**:

1. **CI trên mỗi PR**:
   - Job nhẹ (lint, typecheck, unit, kiến trúc, hợp đồng, test-integrity, portability, quét bảo mật miễn phí) chạy trên **runner của GitHub** (sạch, cách ly); cache Turborepo; commit mới thì huỷ lần chạy cũ (`concurrency`); PR nháp chỉ chạy job nhẹ.
   - Job nặng (integration với Testcontainers, e2e, build image) chạy trên **runner tự host `ci`** đặt trên VPS Windows: user riêng, Docker rootless (tách khỏi Docker đang chạy staging), chế độ ephemeral (mỗi job một runner sạch), không giữ bí mật nào; Tailscale ACL không cho máy này kết nối tới production. Mỗi lần một job để không tranh RAM với staging.
   - Theo dõi số phút đã dùng mỗi tuần; vượt 70% thì chuyển thêm job sang runner tự host bằng một biến của repo.
2. **Build image** khi merge vào `main` và khi có tag: chạy trên runner `ci`, quét Trivy, đẩy lên GHCR với tag = commit SHA (thêm `vX.Y.Z` cho bản phát hành).
3. **Deploy kiểu kéo (pull), GitHub không giữ khoá nào vào máy chủ**: mỗi máy có một **deploy agent** nhỏ (systemd timer chạy script trong repo bằng user `deploy`), mỗi phút kiểm tra:
   - Staging: commit mới nhất của `main` đã build xong image → deploy staging.
   - Production: có tag `vX.Y.Z` mới **mang chữ ký của anh** (`git tag -s` bằng khoá SSH của anh, có passphrase, tốt nhất nằm trên khoá bảo mật phần cứng; máy chủ chỉ tin khoá công khai trong `ops/deploy/allowed_signers`) → kiểm tra chữ ký trước khi chạy bất kỳ script nào của tag đó → deploy production. Agent tạo được tag nhưng không giả được chữ ký, nên **ký tag chính là bấm duyệt deploy**.
   - Máy chủ chỉ cần quyền đọc repo (deploy key chỉ đọc) và quyền kéo image (token chỉ đọc của GHCR), lưu ngay trên máy đó. Một workflow bị sửa bậy trên GitHub cũng không chạm được production.
4. **Trình tự deploy** (`ops/scripts/deploy.sh <phiên bản>`, chạy lại được):
   - Chạy migration **theo từng service có thay đổi**: image của mỗi service chứa migration của nó; `deploy.sh` chạy container một-lần `<service> migrate` bằng user migration của riêng database đó (chủ schema, không phải superuser của PostgreSQL), xong service này mới tới service kia. Chỉ migration tương thích ngược (mở rộng trước, thu hẹp ở bản sau). Migration lỗi thì dừng deploy, không cập nhật service nào nữa.
   - Cập nhật **lần lượt từng service** bằng `docker service update --image … --detach=false` (start-first, theo dõi health 30 s, lỗi thì tự quay lui), service này khoẻ rồi mới tới service kia. Không dùng một lệnh `docker stack deploy` khi chỉ đổi image, vì lệnh đó cập nhật mọi service cùng lúc và cộng dồn RAM của bản cũ và bản mới; `docker stack deploy` chỉ dùng khi file stack đổi.
   - Smoke test sau deploy (health, đăng nhập tài khoản test, đọc feed); lỗi → `docker service rollback`; báo kết quả qua Telegram/email.
5. **Bảo vệ nhánh `main`**: có GitHub Pro thì bật ruleset (bắt buộc PR, CI xanh, cấm force-push và xoá nhánh, không ai được vượt luật). Agent mở PR bằng tài khoản GitHub của anh, mà GitHub không cho người mở PR tự duyệt, nên **không dùng luật "bắt buộc có người duyệt"**: lần merge của anh là lần duyệt. Cũng vì dùng chung tài khoản, luật "chỉ anh được tạo tag" không ngăn được agent; thứ ngăn được là chữ ký ở bước 3. Nếu giữ gói Free: workflow `main-guard` kiểm tra mọi commit vào `main` phải đến từ PR đã merge và đã được review, sai thì báo ngay cho anh; production vẫn an toàn nhờ bước 3. Chi tiết ở Plan 6 §6.2; câu hỏi chọn gói nằm ở README.
6. **Staging** chạy trên VPS Windows (§7.4) với database riêng, tên miền phụ `staging.lttcfs.xyz`, **chỉ dữ liệu giả**; `APP_ENV=staging` ép tắt push và chỉ cho gửi email tới danh sách địa chỉ cho phép (§13.4). Diễn tập khôi phục bằng dữ liệu thật chạy riêng, cách ly (§11); trong lúc diễn tập thì tạm dừng tự deploy staging.

## 10. Giám sát
- Log có cấu trúc **Pino** (JSON) → Grafana Alloy → **Grafana Cloud** (gói miễn phí). Không log nội dung tin nhắn, mật khẩu, token, vị trí, định danh người đăng ẩn danh.
- **OpenTelemetry**: trace xuyên service (gateway → content → NATS → notification), metrics: độ trễ, lỗi, event loop lag, heap, số kết nối WebSocket, độ tồn consumer NATS, RAM từng container, RAM máy chủ.
- Health: `/health/live`, `/health/ready` cho mọi service.
- Giám sát từ ngoài: UptimeRobot/Better Stack (miễn phí), báo qua Telegram/email.
- Cảnh báo: RAM máy chủ > 85%, container bị giết vì hết RAM (OOM), ổ dữ liệu > 80%, 5xx > 1%, p95 vượt ngân sách, consumer NATS tồn > 1.000 tin, backup lỗi, event loop lag > 200 ms, service khởi động lại liên tục.
- Nếu sau này không muốn dùng dịch vụ ngoài: chạy Grafana + Loki + Tempo ngay trong stack (tốn thêm ~500 MB RAM).
- **Hạn mức Grafana Cloud Free** (kiểm tra 12/2026): 10.000 chuỗi metrics đang hoạt động, 50 GB log/tháng, 50 GB trace/tháng, giữ dữ liệu 14 ngày, 3 người dùng. Giữ trong hạn mức bằng cách: không dùng id người dùng, id bài hay URL đầy đủ làm nhãn metrics (chỉ tên route); Alloy bỏ metrics không dùng trước khi gửi; trace lấy mẫu 10% cộng toàn bộ request lỗi hoặc chậm; production chỉ gửi log từ mức `info`. Ước tính dùng ~5.000–6.000 chuỗi và vài GB log mỗi tháng; cảnh báo khi chạm 70% hạn mức. Log chỉ giữ 14 ngày, nên thứ cần giữ lâu (kiểm toán, xử phạt, lịch sử cấu hình) nằm trong DB, không dựa vào log.
- **Lỗi phía trình duyệt**: Grafana Faro (Frontend Observability, gói miễn phí 50.000 phiên/tháng), lấy mẫu để nằm trong hạn mức; xoá thông tin cá nhân (email, nội dung, token) trước khi gửi.
- **Số liệu sản phẩm** (không dùng công cụ theo dõi của bên thứ ba vì phần lớn người dùng chưa đủ 18 tuổi): người dùng hoạt động theo ngày/tuần/tháng đếm bằng HyperLogLog trong Valkey (mỗi trường mỗi ngày một khoá, sai số ~1%, không lưu danh sách ai đã vào), job cuối ngày ghi số vào DB và metrics; số bài, confession, tin nhắn mỗi ngày; tỉ lệ quay lại sau 1 và 7 ngày; số báo cáo và thời gian xử lý báo cáo. Valkey khởi động lại giữa ngày thì số của ngày đó thiếu một phần, chấp nhận được. Một bảng điều khiển riêng cho anh.

## 11. Sao lưu và khôi phục
- **pgBackRest** (container): sao lưu đầy đủ hằng tuần, sao lưu chênh lệch hằng ngày, **lưu trữ WAL liên tục** → khôi phục về bất kỳ thời điểm nào (PITR). Kho lưu: **Backblaze B2** (khác nhà cung cấp với media), mã hoá phía client.
- Giữ 7 ngày / 4 tuần / 3 tháng. **RPO 15 phút cần `archive_timeout = 300`** (Plan 4 §12): lúc ít ghi, một file WAL 16 MB có thể nhiều giờ mới đầy nên chưa được đẩy đi; đặt 5 phút thì WAL được đẩy ít nhất 5 phút một lần. pgBackRest đẩy WAL bất đồng bộ, có giới hạn hàng đợi để B2 chậm không làm đầy ổ; cảnh báo khi WAL chưa đẩy được quá 10 phút.
- **NATS không cần sao lưu**: cấu hình stream và KV nằm trong repo (`ops/nats/`); KV cấu hình được `settings` dựng lại từ DB (§13.5); sự kiện chưa phát vẫn nằm trong outbox của từng DB. Mất volume NATS chỉ mất các job đang chờ, và job đối soát sẽ đưa lại các việc bị kẹt (ảnh chưa xử lý xong, thông báo chưa gửi).
- Diễn tập khôi phục hằng tháng bằng script: dựng PostgreSQL tạm, khôi phục, chạy kiểm tra số liệu, ghi kết quả.
- **Khoá mã hoá bản sao lưu** (`repo-cipher-pass` của pgBackRest) có bản sao ngoại tuyến trong trình quản lý mật khẩu của anh và một bản in cất riêng: mất khoá là mất toàn bộ bản sao lưu. Diễn tập hằng tháng cũng là cách chứng minh khoá vẫn đúng.
- **Cách ly khi diễn tập** (bản khôi phục chứa dữ liệu thật của học sinh): chạy với `APP_ENV=drill` → push và email ra ngoài bị ép tắt (§13.4), không bật cloudflared (chỉ vào qua Tailscale), không chạy crawler hay job gửi thông báo; khoá giải mã bản sao lưu chỉ được đưa vào trong lúc diễn tập; xong thì xoá volume và secret, ghi biên bản. Dữ liệu này không bao giờ dùng để dev hay test (Plan 6 §7.3).
- Runbook **"VPS Linux chết hẳn"** (dự phòng nguội): trên VPS Windows dừng staging → pgBackRest khôi phục bản production mới nhất từ B2 → `docker stack deploy` với `production.env` **cộng `failover.env`** → bật cloudflared bằng token tunnel production → smoke test. Mục tiêu ≤ 1 giờ. VPS Windows 6 GB chỉ còn ~3,8 GB cho máy ảo sau phần của Windows và Hyper-V/WSL2, nên `ops/env/failover.env` hạ tài nguyên: PostgreSQL `shared_buffers` 512 MB, mỗi service một bản với giới hạn RAM thấp hơn, `media-worker` trần 512 MB, tạm dừng crawl tin trường, Alloy chỉ gửi log từ mức `warn`; admin bật công tắc khẩn cấp tạm dừng upload video. Ưu tiên giữ đăng nhập, feed, đăng bài và chat. Diễn tập chuyển máy dùng đúng file này. Song song dựng VPS Linux mới bằng `bootstrap.sh` rồi chuyển về theo runbook dưới.
- Runbook **"chuyển máy có kế hoạch"** (Linux ↔ Windows, hoặc sang VPS mới): bật chế độ bảo trì ở máy cũ (chỉ đọc, chặn ghi) → đẩy nốt WAL lên B2 → khôi phục ở máy mới tới thời điểm cuối → deploy stack → bật cloudflared ở máy mới, kiểm tra → tắt cloudflared và stack ở máy cũ. Cloudflare Tunnel cho nhiều connector chạy cùng một tunnel nên **không phải đổi DNS**; chặn ghi ở máy cũ trước để hai database không lệch nhau.
- Diễn tập chuyển máy cuối mỗi giai đoạn roadmap, ghi thời gian thực tế vào runbook.

## 12. Bảo trì
| Nhịp | Việc |
|---|---|
| Tự động hằng ngày | Vá bảo mật Ubuntu (`unattended-upgrades`); sao lưu chênh lệch; dọn file mồ côi và nội dung hết hạn; đối soát số đếm |
| Hằng tuần | Renovate tạo PR cập nhật phụ thuộc và image nền (CI kiểm tra); sao lưu full; dọn image cũ trên GHCR và trên máy (`docker system prune` có loại trừ); xem bảng điều khiển: RAM, ổ đĩa, truy vấn chậm, hạn mức Grafana, GitHub, R2, email |
| Hằng tháng | Diễn tập khôi phục (§11); khởi động lại máy trong khung 3–5 giờ sáng Chủ nhật nếu có bản vá nhân; Windows Update cho máy staging |
| Hằng quý | Xoay khoá ký JWT (§4.2); rà quyền: ai là admin hệ thống, admin trường, mod, gỡ người không còn làm; dọn khoá `release.*` đã phát hành xong (§13.4); thử chuyển máy nếu giai đoạn roadmap chưa làm |
| Hằng năm | Gia hạn tên miền (bật tự gia hạn, nhắc trước 30 ngày); xem lại chi phí, nhà cung cấp VPS; nâng PostgreSQL bản lớn (khi bản mới đã có bản vá .2) và Node LTS, diễn tập trên staging trước |
| Cuối năm học | Lên lớp, ra trường (Plan 4 §14.2): chạy script chuyển năm học, thử trên staging trước |

- Autovacuum và theo dõi bảng phình; `REINDEX CONCURRENTLY` khi cần.
- Runbook trong `ops/runbooks/`: hết RAM, đầy ổ, DB chậm, NATS tồn, mất kết nối realtime hàng loạt, bị spam (tắt `auth.registration`, siết `ratelimit.*`), chuyển máy, khôi phục, xoay khoá, máy staging không tự chạy lại sau khi Windows khởi động lại.

## 13. Cấu hình ba lớp: biến môi trường, config, tính năng

Theo góp ý vòng 5. Mục tiêu: mọi thứ chỉnh được đều có **đúng một chỗ**, có kiểu dữ liệu, giá trị mặc định, kiểm tra hợp lệ và lịch sử; người chỉnh không phải sửa code hay deploy lại (trừ lớp 1).

### 13.1. Ba lớp và cách chọn lớp

| | Lớp 1: biến môi trường (env) | Lớp 2: config | Lớp 3: tính năng |
|---|---|---|---|
| Chứa gì | Bí mật và những gì cần để khởi động, kết nối hạ tầng | Mọi tham số vận hành chỉnh được: giới hạn, ngưỡng, thời hạn, kích thước, tần suất | Công tắc bật/tắt hoặc chọn kiểu hành vi của sản phẩm |
| Ví dụ | `DATABASE_URL_FILE`, `NATS_URL`, khoá R2, khoá ký JWT, `DB_POOL_MAX`, `PUBLIC_URL` | Dung lượng ảnh tối đa, số ảnh mỗi bài, thời hạn mã OTP, ngưỡng bộ quét ảnh, giới hạn đăng bài mỗi giờ, số ngày giữ thông báo | Duyệt confession trước, che mờ ảnh nhạy cảm, gửi email thông báo, duyệt thành viên nhóm, đăng nhập Google |
| Ai chỉnh | Người vận hành (anh): file `ops/env/*.env` và Docker secrets | Admin hệ thống trên **trang quản trị Config**; khoá nào cho phép thì admin trường chỉnh cho trường mình | Admin hệ thống, admin trường, mod nhóm, và **từng người dùng** trong Cài đặt, tuỳ khoá |
| Giao diện | Không (chỉ có trang tình trạng, không hiện giá trị) | Có | Có, ở bốn cấp |
| Khi đổi | Deploy lại service | Áp dụng trong khoảng 1 giây; số ít khoá cần khởi động lại được đánh dấu rõ | Áp dụng trong khoảng 1 giây |
| Lưu ở đâu | File env không bí mật trong repo; bí mật trong Docker secrets | Mặc định nằm trong code (registry), giá trị ghi đè nằm trong DB của service `settings` | Như config |
| Khác nhau giữa production và staging | Có, theo file env | Mỗi môi trường một DB nên tự khác nhau; chép giữa hai bên bằng xuất/nhập file | Như config |

**Quy tắc chọn lớp** (nằm trong kit cho agent, Plan 7):
1. Là bí mật → **env** (Docker secret). Không bao giờ đặt bí mật ở lớp 2 hay 3; CI chặn khoá có tên dạng `secret`, `password`, `token`, `apiKey`, `privateKey`.
2. Phải có trước khi service kết nối được NATS/DB, hoặc gắn với cách triển khai (địa chỉ, số kết nối DB, giới hạn RAM) → **env**.
3. Là công tắc hành vi sản phẩm mà admin trường, mod hoặc người dùng có thể muốn bật/tắt → **tính năng**.
4. Còn lại: mọi con số, chuỗi, danh sách mà ai đó có thể muốn chỉnh → **config**. **Không hardcode** tham số vận hành trong code; review và lint bắt "số ma thuật".

### 13.2. Lớp 1: biến môi trường
- Mỗi service khai báo `src/env.ts` bằng Zod qua `service-kit` (`defineEnv`): tên, kiểu, bắt buộc hay không, mô tả, có phải bí mật không.
- Kiểm tra lúc khởi động: thiếu hoặc sai thì in danh sách **tên** biến lỗi kèm lý do (không bao giờ in giá trị) rồi thoát. Swarm không chuyển lưu lượng sang bản lỗi (start-first + healthcheck), bản cũ vẫn chạy.
- Bí mật đọc từ file: biến `X_FILE=/run/secrets/x` (Docker secret), service-kit đọc nội dung file. Không đặt bí mật trong biến thường, image, log hay repo.
- Code chỉ đọc env qua đối tượng đã kiểm tra; lint cấm dùng `process.env` ở chỗ khác.
- `ops/env/production.env`, `ops/env/staging.env` chứa giá trị không bí mật theo môi trường và được commit. Bí mật tạo bằng `docker secret create` từ trình quản lý mật khẩu của anh; đổi bí mật = tạo secret phiên bản mới (`jwt_keys_v2`), cập nhật stack, xoá bản cũ.
- `docs/architecture/env-catalog.md` và `.env.example` cho máy dev **sinh tự động** từ các schema; CI báo lỗi khi lệch.
- Trang quản trị có mục **"Tình trạng hệ thống"** chỉ đọc: phiên bản từng service, môi trường đang chạy, nhà cung cấp nào đã cấu hình (email, Turnstile, R2…). Chỉ hiện "đã cấu hình" hoặc "còn thiếu", không bao giờ hiện giá trị.

| Nhóm biến | Ví dụ |
|---|---|
| Môi trường | `APP_ENV` (`production`, `staging`, `drill`, `dev`), `SERVICE_NAME`, `PUBLIC_URL`, `LOG_LEVEL` |
| Kết nối | `DATABASE_URL_FILE`, `DB_POOL_MAX` (theo ngân sách ở Plan 4 §12), `NATS_URL`, `NATS_CREDS_FILE`, `VALKEY_URL`, `VALKEY_PASSWORD_FILE` |
| Khoá dịch vụ ngoài | R2, B2 (chỉ container sao lưu), email, Google OAuth, Turnstile, Cloudflare API (xoá cache), Grafana Cloud, VAPID (Web Push) |
| Khoá ký | `JWT_KEYS_FILE` (nhiều khoá theo `kid`, §4.2) |
| Tài nguyên | `NODE_OPTIONS` (giới hạn heap), `UV_THREADPOOL_SIZE` |

### 13.3. Registry: một chỗ khai báo cho lớp 2 và lớp 3

Mọi khoá config và tính năng khai báo trong `packages/contracts/src/settings/`, mỗi **mục** (section) một file:

```ts
// packages/contracts/src/settings/media.config.ts
export const mediaConfig = defineConfigSection('media', 'Ảnh và media', {
  'upload.maxImageMB': {
    label: 'Dung lượng tối đa mỗi ảnh',
    description: 'Ảnh lớn hơn bị từ chối khi xin phiếu upload. App vẫn nén ảnh trước khi gửi.',
    schema: z.number().int().min(1).max(25), default: 10, unit: 'MB',
    scopes: ['platform'], apply: 'live', risk: 'normal', readers: ['media', 'web'],
  },
  'scanner.restrictedThreshold': {
    label: 'Ngưỡng điểm để ẩn ảnh chờ kiểm duyệt',
    schema: z.number().min(0.5).max(0.99), default: 0.85,
    scopes: ['platform', 'school'], apply: 'live', risk: 'high', readers: ['media'],
  },
});

// packages/contracts/src/settings/safety.features.ts
export const safetyFeatures = defineFeatureSection('safety', 'Nội dung nhạy cảm và an toàn', {
  'restricted.hideUntilReviewed': {
    label: 'Ẩn ảnh khoả thân, tình dục cho tới khi kiểm duyệt xong',
    type: 'boolean', default: true, recommended: true,
    scopes: ['platform', 'school'], lockable: true, risk: 'high',
    offWarning: 'Ảnh bị bộ quét chấm khoả thân sẽ chỉ bị che mờ, người xem bấm là thấy.',
    failClosedValue: true, readers: ['media', 'content', 'web'],
  },
});
```

Mỗi khoá có: tên ổn định dạng `<mục>.<chủ đề>.<tên>`; nhãn và mô tả tiếng Việt (giao diện dùng thẳng); kiểu và khoảng hợp lệ; giá trị mặc định; các cấp được phép đặt (`platform`, `school`, `group`, `user`); áp dụng ngay hay cần khởi động lại; mức rủi ro; service nào đọc. Ràng buộc giữa các khoá khai báo cùng chỗ (ví dụ ngưỡng `restricted` phải lớn hơn ngưỡng `sensitive`). Quy tắc phiên bản như contracts: **chỉ thêm**; đổi kiểu thì tạo khoá mới; bỏ khoá thì đánh dấu ngừng dùng → hết service đọc → xoá (giá trị ghi đè cũ được lưu trữ, không mất).

**Các mục của config** (chia nhỏ để trang quản trị không thành một danh sách dài):

| Mục | Ví dụ khoá (mặc định) |
|---|---|
| `auth` Tài khoản và đăng nhập | thời hạn OTP (10 phút), số lần nhập sai (5), chờ gửi lại (60 s), độ dài mật khẩu tối thiểu (8), số thiết bị đăng nhập (10), thời hạn phiên (30 ngày), hạn link đặt lại mật khẩu (30 phút), xác thực lại trước thao tác nhạy cảm (15 phút) |
| `content` Bài viết và confession | độ dài bài (5.000 ký tự), số ảnh mỗi bài (10), độ dài bình luận (2.000), làm tròn giờ đăng confession (60 phút), các mức hẹn giờ tự xoá (1 giờ, 24 giờ, 3 ngày, 7 ngày; tối đa 7 ngày vì vòng đời kho, §5.4) |
| `feed` Bảng tin | số bài mỗi trang (20), thời gian cache trang đầu (60 s), hệ số xếp hạng |
| `media` Ảnh và media | dung lượng ảnh (10 MB), cạnh dài tối đa (1.600 px), độ dài video (15 s), ngưỡng bộ quét, thời hạn URL ký (1 giờ), giờ xoá file mồ côi (24) |
| `moderation` Kiểm duyệt | số báo cáo "nhạy cảm" để tự che ảnh (3), hạn xử lý theo mức ưu tiên, hạn gửi kháng nghị (14 ngày) |
| `notification` Thông báo | push tối đa mỗi giờ (10), cửa sổ gộp thông báo, giờ yên lặng mặc định |
| `email` | nhà cung cấp đang dùng, địa chỉ gửi, trần email mỗi ngày, danh sách địa chỉ được nhận ở staging |
| `messaging` Tin nhắn | độ dài tin (4.000), số thành viên chat nhóm, số yêu cầu nhắn người lạ mỗi ngày, ảnh xem một lần không mở tự xoá sau (7 ngày, tối đa 7), giữ sau khi xem để báo cáo (24 giờ, tối đa 24) |
| `realtime` | nhịp heartbeat (25 s), số người theo dõi online mỗi kết nối (200), chờ trước khi báo offline (30 s), cửa sổ gộp presence (1 s) |
| `ratelimit` Giới hạn tần suất | mỗi hành động một bộ `{tốc độ, cửa sổ, burst}`: đăng bài, bình luận, nhắn người lạ, gửi OTP, xin phiếu upload, báo cáo, đăng nhập |
| `retention` Lưu giữ dữ liệu | các thời hạn ở Plan 4 §15 |
| `ops` Vận hành | phiên bản app tối thiểu (§3), nội dung banner bảo trì, ngưỡng tự bảo vệ khi quá tải (event loop 200 ms) |
| `campus` Tiện ích học đường | chu kỳ crawl (30 phút), dung lượng file thời khoá biểu |

**Các mục của tính năng**: `auth`, `content`, `group`, `safety`, `notification`, `privacy`, `display`, `ops` (công tắc khẩn cấp), `release` (tính năng mới đang phát hành dần).

### 13.4. Lớp 3: tính năng ở bốn cấp

Cấp từ trên xuống: **hệ thống → trường → nhóm → người dùng**. Mỗi khoá khai báo những cấp được đặt. Cấp trên có thể **khoá** (lock) một giá trị để cấp dưới không đổi được.

Cách tính giá trị đang có hiệu lực (một hàm thuần trong `service-kit`, có bộ test bảng ở Plan 6):
```
1. Đi từ trên xuống (hệ thống → trường → nhóm): gặp cấp nào khoá thì lấy giá trị của cấp đó, dừng.
2. Không có khoá: lấy giá trị đặt ở cấp gần nhất (người dùng → nhóm → trường → hệ thống).
3. Không cấp nào đặt: dùng giá trị mặc định trong registry.
4. Không đọc được giá trị (NATS lỗi): khoá có failClosedValue (quyền riêng tư, an toàn) dùng giá trị
   an toàn đó; khoá khác dùng mặc định. Ví dụ: không đọc được "tài khoản riêng tư" thì coi là riêng tư.
```
Khoá có thể khai báo **phụ thuộc** (`requires`): ví dụ "Gửi email thông báo" cần nhà cung cấp email đã cấu hình và công tắc email cấp hệ thống đang bật; không đủ điều kiện thì giao diện hiện công tắc mờ kèm lý do. `APP_ENV=staging` hoặc `drill` **ép khoá** push và email ra ngoài ở trạng thái tắt (email chỉ tới danh sách cho phép), bất kể giá trị trong DB.

| Khoá | Cấp được đặt | Mặc định | Ghi chú |
|---|---|---|---|
| `auth.google` Đăng nhập bằng Google | hệ thống, trường | Bật | |
| `auth.emailOtp` Xác minh email bằng OTP | hệ thống, trường | Bật | §4.1 |
| `auth.registration` Cho đăng ký tài khoản mới | hệ thống, trường | Bật | Công tắc khẩn cấp khi bị spam |
| `auth.mfa.requiredForStaff` Bắt buộc xác thực hai bước cho admin và mod | hệ thống | Bật, khuyến nghị khoá | §4.1; tắt là thay đổi rủi ro cao |
| `content.confession.enabled` Cho gửi confession | trường | Bật | |
| `content.confession.preApproval` Duyệt confession trước khi đăng | trường | Tắt | Đã chốt đăng ngay (§5.3) |
| `group.posts.preApproval` Duyệt bài trước khi hiện trong nhóm | nhóm | Tắt | Mod nhóm chỉnh |
| `group.join.requireApproval` Duyệt thành viên mới | nhóm | Lớp: bật; CLB: bật; nhóm tự lập: tắt | Plan 4 §4.3 |
| `group.posts.anonymous` Cho đăng ẩn danh trong nhóm | trường, nhóm | Tắt | Trường khoá được |
| `safety.scanner.enabled` Bộ quét ảnh tự động | hệ thống, trường | Bật | §5.16 |
| `safety.restricted.hideUntilReviewed` Ẩn ảnh khoả thân chờ kiểm duyệt | hệ thống, trường | Bật, khuyến nghị khoá | §5.16 |
| `safety.sensitive.warn` Cảnh báo trước nội dung nhạy cảm | trường, người dùng | Bật | Trường khoá thì người dùng không tắt được |
| `notification.email.<loại>` Email theo từng loại | hệ thống, trường, người dùng | Bật cho loại quan trọng | Email bảo mật luôn gửi, không có công tắc |
| `notification.push.<loại>` Push theo từng loại | hệ thống, người dùng | Bật | |
| `privacy.privateAccount` Tài khoản riêng tư | người dùng | Tắt | Khi không đọc được: riêng tư |
| `privacy.showOnline` Hiện trạng thái online | người dùng | Bật | Khi không đọc được: ẩn |
| `privacy.dmFrom` Ai được nhắn tin cho tôi | người dùng | Mọi người (người lạ vào hộp yêu cầu) | Khi không đọc được: chỉ bạn bè |
| `display.decorativeFonts` Dùng font trang trí | người dùng | Bật | Plan 2 §3.2 |
| `ops.readOnly` Chế độ chỉ đọc | hệ thống | Tắt | Dùng khi chuyển máy (§11) |
| `ops.uploads` Cho tải ảnh và video lên | hệ thống | Bật | Công tắc khẩn cấp |
| `ops.outboundEmail`, `ops.outboundPush` Gửi email, push ra ngoài | hệ thống | Bật | Bị ép tắt ở staging và khi diễn tập |
| `release.<tên>` Tính năng đang phát hành dần | hệ thống, trường, nhóm | Tắt | Có người phụ trách và hạn gỡ; CI cảnh báo khi quá hạn (P5+) |

Một số thay đổi kéo theo việc của service khác, service đó nghe sự kiện `settings.changed.v1` để xử lý: bật `privacy.privateAccount` thì `content` cập nhật phạm vi các bài cũ; tắt `group.join.requireApproval` hoặc `content.confession.preApproval` thì mục đang chờ **giữ nguyên** trong hàng đợi, mod thấy nút "Duyệt tất cả".

### 13.5. Service `settings` và đường đi của giá trị
- Service nhỏ (giới hạn RAM 128 MB), database `settings` (Plan 4 §2, §5). Chỉ làm **đường ghi**: API cho trang quản trị và trang cài đặt, kiểm tra hợp lệ, lưu lịch sử, phát giá trị mới.
- **Đường đọc không đi qua `settings`**: giá trị được chép sang **NATS KV** (kho khoá–giá trị có sẵn trong NATS JetStream): bucket `cfg` (config cấp hệ thống và trường), `feat` (tính năng cấp hệ thống, trường, nhóm), `uprefs` (mỗi người dùng một khoá chứa toàn bộ cài đặt của người đó). `SettingsClient` trong service-kit tải phần service cần lúc khởi động rồi **theo dõi (watch)** thay đổi, nên giá trị nằm sẵn trong RAM và đọc tức thì. Cài đặt người dùng đọc theo khoá khi cần, có LRU trong process.
- Service chỉ báo sẵn sàng khi đã tải xong cấu hình, nên không bao giờ phục vụ request với giá trị chưa đúng.
- `settings` ngừng chạy: mọi service vẫn chạy bình thường với giá trị đang có, chỉ tạm không sửa được.
- NATS mất dữ liệu KV: `settings` dựng lại toàn bộ từ DB lúc khởi động và đối soát định kỳ (cột `kv_synced_version`).
- Mỗi service ghi phiên bản cấu hình đã áp dụng vào bucket `svcstat` (có hạn sống) → trang quản trị hiện "Đã áp dụng ở 9/9 service".
- Service đang chạy bản cũ gặp khoá nó chưa biết thì bỏ qua; gặp giá trị không qua được schema thì giữ giá trị trước đó và báo cảnh báo.
- **Web và app đọc cấu hình** qua `GET /api/v1/client-config?school=<id>`: gateway trả từ RAM các khoá có `web` trong `readers` (ví dụ dung lượng ảnh tối đa, đăng nhập Google có bật không), cache 60 s, có ETag; dùng được cả khi chưa đăng nhập. `web` trong `readers` nghĩa là giá trị **công khai với mọi người**, nên review phải chặn những khoá giúp lách kiểm duyệt (ngưỡng bộ quét, giới hạn chống spam). Cài đặt cá nhân trả kèm dữ liệu khởi động sau khi làm mới token (Plan 2 §5).

Luồng ghi:
```
Trang quản trị → gateway (kiểm tra cờ quyền) → settings:
   khoá có trong registry? cấp này được đặt? giá trị đúng schema? ràng buộc chéo?
   cấp trên có khoá không? đủ phụ thuộc chưa? khoá rủi ro cao đã có lý do và xác nhận?
 → một giao dịch: cập nhật giá trị (version + 1, chống ghi đè lẫn nhau bằng If-Match)
                  + ghi lịch sử (giá trị cũ, mới, ai, lý do) + outbox settings.changed.v1
 → ghi NATS KV → các service nhận qua watch, thường dưới 1 giây
```

### 13.6. Ai chỉnh được gì

| Cấp | Ai | Điều kiện |
|---|---|---|
| Config và tính năng cấp hệ thống | Admin hệ thống | `platform_admin` (Plan 4 §4.4) |
| Config và tính năng cấp trường | Admin trường | Cờ quyền mới `MANAGE_SCHOOL_SETTINGS` ở nhóm trường |
| Tính năng cấp nhóm | Quản trị, mod của nhóm | `MANAGE_GROUP` |
| Cài đặt cá nhân | Chính người dùng | Đã đăng nhập |

Khoá rủi ro cao (tắt bộ quét, tắt ẩn ảnh khoả thân, nới rate limit, tăng dung lượng upload…) bắt nhập lý do và xác nhận. Mọi thay đổi vào lịch sử, xem được trên trang quản trị và trong nhật ký kiểm toán.

### 13.7. Giao diện (chi tiết màn hình ở Plan 2 §8.11)
- **Trang Config** (admin hệ thống): cột trái là các mục; mỗi khoá một dòng gồm nhãn, mô tả, giá trị hiện tại, mặc định, đơn vị, khoảng hợp lệ, nhãn "Áp dụng ngay" hoặc "Cần khởi động lại". Có ô tìm kiếm và bộ lọc "Đã chỉnh khác mặc định". Sửa nhiều khoá → xem bảng khác biệt → nhập lý do → lưu một lần. Mỗi khoá có lịch sử, quay về phiên bản cũ bằng một nút. **Xuất/nhập file YAML**: thử trên staging rồi nhập vào production, luôn hiện bảng khác biệt trước khi áp dụng; một khoá sai thì không áp dụng khoá nào.
- **Trang tính năng** ở bốn cấp, dựng tự động từ registry nên luôn đúng và đồng nhất: mỗi công tắc hiện trạng thái kế thừa ("Theo cài đặt của trường: Bật"), trạng thái khoá ("Trường đã khoá cài đặt này"), phụ thuộc còn thiếu, và cảnh báo khi tắt khoá được khuyến nghị bật.
- Thay đổi hoàn tác được thì dùng toast "Hoàn tác" (Plan 2 §2); khoá rủi ro cao thì dùng dialog có ô lý do.
- Khoá "cần khởi động lại" hiện "Chờ áp dụng" cho tới lần deploy hoặc khởi động lại kế tiếp. Ứng dụng không có quyền điều khiển Docker; muốn áp dụng ngay thì chạy lệnh khởi động lại lần lượt trong runbook.

### 13.8. Agent và CI
- Thêm tham số mới = thêm khoá vào registry (skill `config-key`, `feature-toggle`, `env-var` ở Plan 7). CI sinh `docs/architecture/config-catalog.md` và `feature-catalog.md` từ registry.
- CI kiểm tra: mặc định thoả schema của chính nó; đủ nhãn và mô tả tiếng Việt; tên đúng mẫu, không trùng; không khoá nào mang tên kiểu bí mật; khoá `release.*` quá hạn gỡ thì cảnh báo.
- Agent **không** sửa config hay tính năng trên production. Muốn đổi giá trị mặc định thì mở PR; muốn đổi giá trị đang chạy thì đưa vào hàng đợi quyết định cho anh (Plan 5 §4.5).
