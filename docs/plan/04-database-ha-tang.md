# Plan 4 — Database, hệ thống tài khoản và hạ tầng

> Trạng thái: BẢN NHÁP v0.1 · Phụ thuộc: Plan 1 (module), Plan 3 (vận hành)

## 1. Tổng quan các kho dữ liệu

| Kho | Vai trò | Dữ liệu |
|---|---|---|
| **PostgreSQL 18 + PostGIS** | Nguồn sự thật duy nhất | Mọi dữ liệu nghiệp vụ, outbox, hàng đợi job, nhật ký kiểm toán |
| **Garnet** (tương thích Redis) | Dữ liệu tạm, có thể mất mà không hỏng hệ thống | Cache, phiên ghép đôi, presence (online), đang gõ, vị trí mới nhất, rate limit, pub/sub giữa các process, backplane SignalR |
| **Cloudflare R2** | File | Ảnh, video, file TKB gốc, bản sao lưu (bucket riêng) |
| **Seq** | Quan sát | Log, trace |

Nguyên tắc: **Garnet mất sạch thì hệ thống vẫn đúng**, chỉ chậm hơn và mọi người phải ghép đôi/hiện vị trí lại. Không có dữ liệu nào chỉ tồn tại trong Garnet mà cần giữ lâu dài.

## 2. Vì sao không dùng Kafka (và khi nào dùng)

| | Kafka | RabbitMQ | NATS JetStream | **PostgreSQL (outbox + job queue)** |
|---|---|---|---|---|
| RAM tối thiểu | ~1–2 GB (JVM) | ~200 MB (Erlang) | ~30 MB | 0 (đã có sẵn) |
| Chạy native Windows | Không khuyến nghị | Có | Có (1 file .exe) | Có |
| Vận hành thêm | Nhiều | Vừa | Ít | Không |
| Nhất quán với dữ liệu nghiệp vụ | Cần outbox | Cần outbox | Cần outbox | **Cùng giao dịch** |
| Thông lượng | Hàng triệu/s | Hàng chục nghìn/s | Hàng trăm nghìn/s | Hàng nghìn/s — **dư cho 1.500–50.000 user** |

**Quyết định**: PostgreSQL làm outbox + hàng đợi job (`SELECT … FOR UPDATE SKIP LOCKED`), pub/sub thời gian thực qua Garnet. Toàn bộ nằm sau interface `IEventBus` / `IJobQueue`, nên khi đa trường lớn có thể thay bằng **NATS JetStream** (ưu tiên vì nhẹ) mà không sửa nghiệp vụ. Kafka chỉ cân nhắc nếu cần phân tích luồng sự kiện quy mô rất lớn.

### Outbox
1. Use case ghi dữ liệu + ghi sự kiện vào bảng `outbox` **trong cùng một giao dịch**.
2. Worker đọc outbox, phát cho các handler (trong process) và pub/sub (Garnet), đánh dấu đã xử lý.
3. Handler phải **idempotent** (xử lý lại không gây hại) vì có thể chạy lại khi lỗi.

## 3. Đa trường (multi-tenant)

```
platform
 └── schools (trường)                       ← tenant
      ├── grades (khối 10/11/12)
      │    └── classes (lớp 10A1…)          ← theo năm học
      ├── organizations (CLB, đoàn trường…)
      └── spaces: không gian riêng của trường
 └── shared space: không gian chung liên trường
```

- Bảng thuộc trường có `school_id NOT NULL`; bảng có thể ở không gian chung dùng `space_id` trỏ tới không gian riêng của trường hoặc không gian chung.
- EF Core **global query filter** tự thêm điều kiện theo trường của người dùng hiện tại; truy vấn liên trường phải gọi rõ ràng (`IgnoreTenantFilter` có kiểm tra quyền).
- Cân nhắc thêm **Row-Level Security** của PostgreSQL làm lớp bảo vệ thứ hai cho các bảng nhạy cảm (tin nhắn, báo cáo) khi đa trường.
- Năm học: lớp và thành viên lớp gắn với `school_year` để lên lớp mỗi năm không mất lịch sử.

## 4. Người dùng, loại tài khoản và phân quyền

### 4.1. Người dùng và tài khoản

- **User** = một con người đăng nhập (email/SĐT, mật khẩu, ngày sinh, trạng thái xác minh).
- **Account (hồ sơ hiển thị)** gồm hai loại:
  - `personal`: mỗi user có đúng một tài khoản cá nhân.
  - Tài khoản **tổ chức**: `club` (CLB), `class` (lớp), `grade` (khối), `school_official` (trường), `confession_page` (trang confession của trường), `moderation` (tài khoản mod đăng thông báo).
- Tài khoản tổ chức **không có mật khẩu riêng**; được quản lý bởi nhiều user với vai trò `owner / admin / editor` → không chia sẻ mật khẩu, biết ai đăng gì, rút quyền dễ dàng.
- Người dùng chuyển "đăng với tư cách" giữa tài khoản cá nhân và các tài khoản tổ chức mình quản lý.
- Huy hiệu xác minh: `✓ Trường` (chính thức), `✓ CLB`, `✓ Lớp` do mod cấp.

### 4.2. Trạng thái xác minh của user

| Mức | Ý nghĩa | Mở khoá |
|---|---|---|
| `registered` | Đã đăng ký, xác nhận email | Xem, đăng bài, bình luận (có giới hạn) |
| `phone_verified` | Đã xác thực SĐT (khi bật Q3) | Theo yêu cầu pháp lý |
| `student_verified` | Mod/lớp xác nhận là học sinh trường X | Ghép đôi ẩn danh, vị trí bạn bè, đánh giá giáo viên, nhóm lớp |
| `guardian_consented` | Có đồng ý của phụ huynh (nếu cần) | Các tính năng nhạy cảm cho người dưới tuổi quy định |

### 4.3. Phân quyền: RBAC có phạm vi

```
permissions        (khoá cố định trong code, ví dụ: content.post.delete_any)
roles              (tập quyền: platform_admin, school_admin, moderator, campus_editor,
                    club_admin, class_monitor, member…)
role_assignments   (user_id, role_id, scope_type, scope_id)
                    scope_type ∈ {platform, school, organization, class, account}
```

- Ví dụ: Lan là `moderator` ở phạm vi `school = LTT`; Minh là `club_admin` ở phạm vi `organization = CLB Âm nhạc`.
- Kiểm tra: "user có quyền P trên tài nguyên R?" = có role chứa P với phạm vi bao trùm R (platform ⊃ school ⊃ organization/class).
- Cache quyền của user trong Garnet 5 phút, xoá cache khi thay đổi vai trò.
- Vai trò mặc định chuẩn bị sẵn:

| Vai trò | Phạm vi | Quyền chính |
|---|---|---|
| `platform_admin` | platform | Mọi thứ, quản lý trường |
| `school_admin` | school | Quản lý mod, tài khoản tổ chức, cấu hình trường |
| `moderator` | school | Duyệt confession, xử lý báo cáo, xử phạt, duyệt đóng góp |
| `senior_moderator` | school | Như trên + mở xem danh tính người đăng ẩn danh (ghi nhật ký, cần lý do) |
| `campus_editor` | school | Quản lý TKB, danh sách giáo viên, tin trường, quán ăn |
| `org_owner/admin/editor` | account | Quản lý/đăng bài cho tài khoản tổ chức |
| `class_monitor` | class | Xác minh học sinh trong lớp, đóng góp TKB lớp |
| `member` | school | Quyền người dùng thường |

## 5. Mô hình dữ liệu chính (rút gọn)

Mỗi module một schema. Cột chung: `id uuid (v7)`, `created_at`, `updated_at`, `school_id` (nếu thuộc trường), `deleted_at` (xoá mềm ở nơi cần khôi phục, ví dụ báo cáo); **nội dung tự xoá thì xoá cứng**.

### identity
- `users` (email, phone, password_hash, birth_date, status, verification_level, primary_school_id)
- `user_sessions` (refresh_token_hash, device, ip_hash, expires_at, revoked_at)
- `verifications` (loại, mã/bằng chứng, trạng thái, người duyệt)
- `guardian_consents`

### tenancy
- `schools`, `school_years`, `grades`, `classes`, `class_memberships`, `spaces`

### accounts / access / social
- `accounts` (type, handle, display_name, avatar, bio, is_private, verified_badge)
- `account_managers` (account_id, user_id, role)
- `roles`, `role_permissions`, `role_assignments`
- `follows`, `friendships` (yêu cầu/đã chấp nhận), `blocks`, `mutes`, `close_friends`

### content
- `posts` (author_account_id, space_id, kind: normal|confession|news, body, visibility, expires_at, reply_policy, counters)
- `post_media`, `comments` (post_id, parent_id, depth ≤ 2), `reactions` (target_type, target_id, account_id, kind — khoá duy nhất)
- `confession_submissions` (body, status, risk_score, reviewed_by, published_post_id, cfs_number)
- `anonymous_authorship` (content_type, content_id, **encrypted_user_id**) — bảng tách riêng, chỉ `senior_moderator` truy cập qua use case có ghi nhật ký

### stories
- `stories` (account_id, media_id, audience, expires_at), `story_views`

### messaging
- `conversations` (type: direct|group|anonymous, …), `conversation_members` (last_read_seq, muted, role)
- `messages` (conversation_id, seq, sender_id, kind: text|image|view_once|system, body, client_message_id, deleted_at) — **phân vùng theo tháng** (partition) khi lớn
- `view_once_media` (message_id, media_id, viewed_at)
- `streaks` (user_a, user_b, current_days, last_day_a, last_day_b, best_days)
- Mã hoá đầu-cuối: **không** ở giai đoạn đầu (cần cho kiểm duyệt khi có báo cáo và vì người dùng là trẻ vị thành niên); mã hoá khi lưu trữ (at-rest) bằng mã hoá ổ đĩa của VPS (BitLocker nếu có thể) + bản sao lưu mã hoá.

### anonmatch
- `match_sessions` (user_a, user_b, alias_a, alias_b, conversation_id, status, ended_reason)
- `reveal_consents` (session_id, user_id, consented_at, withdrawn_at)
- `match_bans`, `match_feedback`

### moderation
- `reports` (reporter, target_type, target_id, reason, status, priority)
- `moderation_actions` (moderator, action, target, reason, expires_at)
- `sanctions` (user, kind, until)
- `keyword_rules` (pattern, severity, school_id)
- `audit_log` (actor, action, target, metadata, ip_hash) — **chỉ thêm, không sửa/xoá** (quyền DB chỉ INSERT)

### campus
- `teachers` (school_id, name, subjects), `teacher_reviews` (teacher_id, account_id, is_anonymous, scores jsonb, body, status)
- `timetables` (class_id, effective_from, source_file_id, status), `timetable_slots` (day, period, subject, teacher_id, room)
- `news_items` (source: official_account|crawler, url, title, summary, published_at, hash)

### places
- `places` (school_id, name, category, price_range, `location geography(Point)`, hours, status)
- `place_reviews`, `place_photos`
- Truy vấn "gần trường": `ST_DWithin` với index GiST.

### location
- `location_shares` (owner_user_id, viewer_user_id, precision, until) — trong PostgreSQL
- Vị trí mới nhất: **chỉ trong Garnet** (`loc:{user_id}`, TTL 15 phút)

### notifications / media
- `notifications` (user_id, kind, payload, read_at) — dọn sau 90 ngày
- `push_subscriptions` (Web Push endpoint, keys)
- `media` (owner, bucket, key, kind, sizes, blurhash, status, scan_result, expires_at)

### hạ tầng chung
- `outbox`, `jobs` (queue, payload, run_at, attempts, locked_until), `idempotency_keys`

## 6. Bảo vệ dữ liệu nhạy cảm

| Dữ liệu | Biện pháp |
|---|---|
| Mật khẩu | Argon2id |
| Liên kết người đăng ẩn danh | Mã hoá ở tầng ứng dụng (AES-GCM, khoá riêng không nằm trong DB), bảng tách riêng, truy cập có ghi nhật ký |
| SĐT, email phụ huynh | Mã hoá ở tầng ứng dụng + cột băm để tra cứu |
| Ngày sinh | Chỉ dùng để tính tuổi/giới hạn tính năng, không hiển thị công khai |
| Vị trí | Không lưu lịch sử; chỉ trong bộ nhớ có TTL |
| Ảnh thẻ học sinh (xác minh) | Bucket riêng, xoá ngay sau khi duyệt |
| IP | Lưu dạng băm có salt, giữ 30 ngày cho chống lạm dụng |

Quyền người dùng: xem/xuất dữ liệu (file JSON + media), sửa, xoá tài khoản (xoá cứng sau 30 ngày chờ, trừ dữ liệu bắt buộc giữ vì lý do pháp lý/kiểm duyệt có thời hạn), rút lại đồng ý (vị trí, thông báo).

## 7. Index và hiệu năng truy vấn

- Feed: `posts (space_id, created_at DESC) WHERE expires_at IS NULL OR …`, `posts (author_account_id, created_at DESC)`.
- Chat: `messages (conversation_id, seq DESC)`; danh sách chat: `conversation_members (user_id, last_message_at DESC)`.
- Tìm kiếm tiếng Việt: extension `unaccent` + `pg_trgm`; cột `search_vector` dùng cấu hình `simple` trên văn bản đã bỏ dấu; index GIN.
- Đếm (like, bình luận): cột đếm phi chuẩn hoá cập nhật trong cùng giao dịch hoặc gộp định kỳ qua Garnet để tránh tranh chấp khóa khi bài "hot".
- `pg_stat_statements` bật sẵn; CI chạy kiểm tra truy vấn chậm trên dữ liệu mẫu (Plan 6).

## 8. Migration

- EF Core migrations, mỗi module một lịch sử migration riêng.
- Quy tắc **mở rộng → di chuyển → thu hẹp** (expand/contract): không đổi tên/xoá cột trong cùng lần deploy với code dùng cột mới.
- Migration chạy trong CI trên DB trống **và** trên bản sao dữ liệu mẫu; migration nguy hiểm (khóa bảng lớn) phải có ghi chú review.
- Dữ liệu mẫu (seed) cho dev: 1 trường, 3 khối, 30 lớp, 300 học sinh giả, bài viết, tin nhắn (không dùng dữ liệu thật).

## 9. Cấu hình PostgreSQL ban đầu (6 GB RAM, chia sẻ với app)

```
shared_buffers = 512MB
effective_cache_size = 2GB
work_mem = 8MB
maintenance_work_mem = 128MB
max_connections = 60
wal_level = replica
archive_mode = on
archive_command = '<script đẩy WAL lên R2>'
max_wal_size = 2GB
random_page_cost = 1.1        # SSD
shared_preload_libraries = 'pg_stat_statements'
```
Các giá trị sẽ được hiệu chỉnh sau kiểm thử tải.

## 10. Garnet — quy ước khoá

| Khoá | Kiểu | TTL | Dùng cho |
|---|---|---|---|
| `cache:feed:{school}:{cursor}` | string | 60 s | Cache feed |
| `perm:{user}` | hash | 5 phút | Cache quyền |
| `presence:{user}` | string | 90 s (gia hạn bởi heartbeat) | Online |
| `typing:{conv}:{user}` | string | 5 s | Đang gõ |
| `rl:{action}:{user}` | counter | theo cửa sổ | Rate limit |
| `match:queue:{school}` | sorted set | — | Hàng chờ ghép đôi |
| `loc:{user}` | hash | 15 phút | Vị trí mới nhất |
| kênh `evt:*` | pub/sub | — | Phát sự kiện giữa Api/Worker → Realtime |

Giới hạn bộ nhớ cứng, chính sách đuổi khoá LRU cho `cache:*`. Garnet hỗ trợ tập lệnh Redis phổ biến; mọi lệnh dùng được liệt kê và test tích hợp, để đổi sang Redis/Valkey (nếu chuyển Linux) không bất ngờ.

## 11. Lưu media

- Bucket `media-public` (ảnh bài viết, avatar, story — qua tên miền `media.<domain>` có Cloudflare cache; tên file là UUID ngẫu nhiên không đoán được).
- Bucket `media-private` (ảnh xem một lần, file TKB chờ duyệt, ảnh xác minh) — chỉ truy cập bằng URL đã ký ngắn hạn.
- Bucket `backups` — khoá truy cập riêng, chỉ ghi từ VPS.
- Lớp `IMediaStorage` có 2 bản cài đặt: R2 (S3 API) và ổ đĩa cục bộ (cho dev và phương án dự phòng).
- Chi phí ước tính năm đầu: ≤ 10 GB miễn phí, sau đó ~0,015 USD/GB/tháng, băng thông tải xuống miễn phí → **dưới 50.000đ/tháng** ở quy mô 1 trường.

## 12. Realtime

- SignalR hub duy nhất `/hubs/app`, xác thực bằng access token.
- Nhóm (group): `user:{id}`, `conv:{id}`, `school:{id}` (tin trường khẩn), `loc-viewers:{id}`.
- Backplane: Garnet pub/sub (bật khi chạy > 1 bản Realtime).
- Không có dữ liệu nào chỉ đi qua realtime: client luôn có thể lấy lại qua REST.

## 13. Danh sách dịch vụ đi kèm (tổng hợp chi phí)

| Dịch vụ | Mục đích | Chi phí dự kiến |
|---|---|---|
| VPS Windows (đã có) | Toàn bộ backend | Chi phí hiện tại của anh |
| Tên miền | | ~300.000đ/năm (.com) hoặc theo giá .vn |
| Cloudflare Free | DNS, proxy, Tunnel, WAF cơ bản, cache | 0đ |
| Cloudflare R2 | Media, backup, bản đồ | 0đ → vài chục nghìn đồng/tháng |
| Email giao dịch (gói free) | Xác minh, đặt lại mật khẩu | 0đ (giới hạn ~100–300 email/ngày) |
| SMS OTP (nếu bật Q3) | Xác thực SĐT | ~300–800đ/tin — cân nhắc kỹ |
| UptimeRobot/Better Stack free | Giám sát từ ngoài | 0đ |
| GitHub (repo private + Actions) | Code, CI | 0đ trong hạn mức miễn phí |
| Tailscale free | Truy cập quản trị an toàn | 0đ |

## 14. Câu hỏi mở
- ❓ Q5: chấp nhận R2 cho media không (cần thẻ thanh toán quốc tế để kích hoạt, kể cả khi dùng trong hạn mức miễn phí)?
- ❓ VPS có hỗ trợ BitLocker/mã hoá ổ đĩa không?
