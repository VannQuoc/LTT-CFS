# Plan 4 — Database, tài khoản, phân quyền và hạ tầng

> Trạng thái: BẢN NHÁP **v0.4** · Phụ thuộc: Plan 1, Plan 3
> v0.4: dữ liệu cho **nội dung nhạy cảm** (mức nhạy cảm của media, cài đặt người dùng, cài đặt trường, danh sách chặn theo hash); cấu hình PostgreSQL theo VPS Linux 6 GB; chi phí có thêm VPS Linux; trường hợp biên cho ảnh nhạy cảm và cho việc chạy trên hai máy (§14.6, §14.8).
> v0.3: Garnet → **Valkey** (chạy trong Docker); thêm **§14 ma trận trường hợp biên** (tài khoản, nhóm/quyền, nội dung, confession, chặn, media, nhắn tin, đồng bộ, hệ thống); bổ sung xử lý xoá tài khoản xuyên service, lên lớp/ra trường, đếm tham chiếu media.
> v0.2: phân quyền viết lại theo **mô hình Discord** (role, tag, huy hiệu, ghi đè theo không gian) + **nhóm kiểu VNOJ** (vào lớp/CLB để xem feed riêng); mỗi loại tài khoản có năng lực riêng; mỗi service một database; NATS JetStream; nghiên cứu **online/presence và đồng bộ** theo Slack, Discord, WhatsApp, Telegram; media nhiều kho miễn phí; bỏ mã hoá ổ đĩa, bỏ dữ liệu phụ huynh, bỏ xác minh ảnh thẻ (để sau).

## 1. Các kho dữ liệu

| Kho | Vai trò | Ghi chú |
|---|---|---|
| **PostgreSQL 18** | Nguồn sự thật | Một cụm, **mỗi service một database** |
| **NATS JetStream** | Sự kiện giữa service, hàng đợi job, pub/sub cho realtime | Lưu bền trên đĩa |
| **Valkey 9** | Dữ liệu tạm: cache, presence, đang gõ, rate limit, hàng chờ ghép đôi, vị trí | **Mất sạch vẫn không sai dữ liệu**, chỉ chậm hơn |
| **Cloudflare R2** (+ kho phụ) | File media | §9 |

## 2. Database theo service

| Database | Bảng chính |
|---|---|
| `identity` | users, credentials, oauth_identities, sessions (refresh token băm), email_otps, auth_settings |
| `community` | accounts, account_managers, groups, spaces, memberships, join_requests, invites, roles, member_roles, space_overwrites, tags, member_tags, badges, account_badges, follows, friendships, blocks, mutes |
| `content` | posts, post_versions, post_attachments, comments, reactions, confession_counters, anonymous_authorship, stories, story_views, feature_projections (bản sao chặn/nhóm) |
| `media` | media_objects, media_variants, storage_pools, upload_tickets |
| `messaging` | conversations, conversation_members, messages (phân vùng theo tháng), user_events (pts), view_once, read_states |
| `notification` | notifications, push_subscriptions, notification_preferences, email_log |
| `moderation` | reports, cases, actions, sanctions, keyword_rules, audit_log (chỉ thêm) |
| `campus` | news_sources, news_items, teachers, teacher_reviews, timetables, timetable_slots, places, place_reviews |

Mỗi database đều có `outbox` (sự kiện chờ phát) và `inbox` (sự kiện đã xử lý, để chống xử lý trùng).

**Dữ liệu cần từ service khác** được lấy theo 2 cách:
- Gọi API theo lô có cache (ví dụ gateway lấy thẻ tác giả từ `community`).
- Giữ **bản sao chỉ-đọc** cập nhật qua sự kiện khi cần lọc trong truy vấn (ví dụ `content` giữ danh sách chặn và tập khoá người xem để lọc feed ngay trong SQL).

## 3. Đa trường

```
platform
 └── group: school (trường)                ← tenant
      ├── group: grade (khối 10/11/12)
      │     └── group: class (lớp 10A1…, theo năm học)
      ├── group: club (CLB)
      └── group: custom (nhóm tự lập, nếu trường cho phép)
 └── shared: không gian chung liên trường
```

- Trường cũng là một **group** (loại `school`) → cùng một cơ chế thành viên/role/quyền cho mọi cấp, không viết hai hệ thống.
- Mọi dữ liệu thuộc trường có `school_id`; lọc theo trường đặt ở tầng truy cập dữ liệu và được test.
- Thêm trường mới = tạo group `school` + cấu hình (crawler, mẫu TKB), không sửa code.

## 4. Tài khoản, nhóm và phân quyền (mô hình Discord + VNOJ)

### 4.1. Bốn khái niệm tách bạch

| Khái niệm | Là gì | Mang quyền? | Ví dụ |
|---|---|---|---|
| **Role** | Tập quyền trong một nhóm, có thứ tự (cao/thấp), màu, icon | **Có** | "Ban cán sự 12A1", "Chủ nhiệm CLB", "Mod trường" |
| **Tag** | Nhãn danh tính hiển thị trên hồ sơ, dùng để lọc/mention | **Không** | "12A1", "Đội tuyển Toán", "Cựu học sinh", "Khối 11" |
| **Huy hiệu xác minh** | Dấu xác nhận do nền tảng/trường cấp | **Không** | ✓ Tài khoản chính thức của trường, ✓ CLB chính thức |
| **Loại tài khoản** | Bản chất tài khoản, quyết định năng lực cơ bản | Năng lực cố định | Cá nhân, Trang trường, Trang CLB, Trang lớp, Trang confession |

Tách như vậy để không bao giờ xảy ra chuyện "gắn tag cho vui mà lại mở quyền xoá bài".

### 4.2. Loại tài khoản và năng lực

Mỗi loại là một class đăng ký vào `AccountTypeRegistry`, khai báo năng lực; code nghiệp vụ hỏi năng lực, không hỏi loại.

| Năng lực | Cá nhân | Trang trường | Trang CLB/lớp/khối | Trang confession |
|---|---|---|---|---|
| Đăng nhập trực tiếp | ✓ | — (do người quản lý điều khiển) | — | — |
| Tham gia nhóm | ✓ | — | — | — |
| Nhận tin nhắn | ✓ | ✓ (hộp thư chung cho người quản lý) | ✓ | — |
| Đăng tin chính thức của trường | — | ✓ | — | — |
| Đăng bài ẩn danh thay người gửi | — | — | — | ✓ |
| Có người theo dõi | ✓ | ✓ | ✓ | ✓ |
| Xuất hiện trong tìm kiếm | Tuỳ cài đặt | ✓ | ✓ | ✓ |

Trang tổ chức **không có mật khẩu riêng**; được quản lý bởi nhiều người dùng (owner/admin/editor) → không chia sẻ mật khẩu, biết ai đăng gì, rút quyền dễ.

### 4.3. Nhóm, không gian và tham gia (kiểu VNOJ)

- Mỗi nhóm có các **không gian (space)** mặc định:
  - `public`: ai được xem theo cài đặt nhóm (cả nền tảng / trong trường).
  - `members`: **chỉ thành viên**.
  - `announcements`: chỉ role có quyền mới đăng.
  - Chat nhóm (P2).
- Chính sách tham gia: `open` (bấm là vào), `request` (cần duyệt), `invite` (mã/link mời), `school_only` (chỉ thành viên trường), kết hợp được.
- Ví dụ: Lan bấm vào lớp 12A1 → thấy tab Công khai; tab Thành viên bị khoá → bấm "Tham gia" → lớp trưởng duyệt → Lan thấy feed riêng của lớp.

### 4.4. Cờ quyền (bitfield, giống Discord)

Quyền lưu dạng số nguyên 64 bit (`bigint` trong PostgreSQL, chuỗi trong JSON). Danh sách bit **chỉ được thêm, không đổi nghĩa** (registry trong `packages/contracts`).

| Nhóm | Quyền |
|---|---|
| Xem & tương tác | `VIEW_SPACE`, `POST`, `COMMENT`, `REACT`, `ATTACH_MEDIA`, `POST_ANONYMOUS`, `MENTION_EVERYONE`, `CREATE_POLL` |
| Quản lý nội dung | `PIN_POSTS`, `MANAGE_POSTS` (ẩn/xoá bài người khác), `MANAGE_COMMENTS` |
| Quản lý thành viên | `INVITE_MEMBERS`, `APPROVE_JOIN_REQUESTS`, `KICK_MEMBERS`, `BAN_MEMBERS`, `TIMEOUT_MEMBERS` |
| Quản lý nhóm | `MANAGE_ROLES`, `MANAGE_TAGS`, `MANAGE_SPACES`, `MANAGE_GROUP`, `VIEW_AUDIT_LOG` |
| Cấp trường (chỉ có nghĩa ở nhóm `school`) | `MODERATE_REPORTS`, `SANCTION_USERS`, `VIEW_ANONYMOUS_AUTHOR`, `GRANT_BADGES`, `POST_OFFICIAL_NEWS`, `MANAGE_CAMPUS_DATA`, `MANAGE_CHILD_GROUPS` |
| Đặc biệt | `ADMINISTRATOR` (có mọi quyền trong nhóm) |

Nền tảng có thêm cờ `platform_admin` ở bảng user (rất ít người).

### 4.5. Cách tính quyền (theo đúng thuật toán của Discord)

```
quyền_cơ_bản = quyền(@everyone) OR quyền(mọi role của thành viên)
nếu là chủ nhóm hoặc có ADMINISTRATOR → toàn quyền
với một không gian cụ thể:
  áp ghi đè của @everyone:      bỏ deny, thêm allow
  áp ghi đè của các role:       bỏ (OR các deny), thêm (OR các allow)
  áp ghi đè riêng thành viên:   bỏ deny, thêm allow
```

Bổ sung cho mô hình trường học:
- **Kế thừa quyền quản lý xuống nhóm con**: mod có `MANAGE_POSTS` ở nhóm `school` cũng có quyền đó ở mọi lớp/CLB của trường (chỉ các quyền quản lý, không phải quyền xem nội dung riêng, trừ khi xử lý báo cáo).
- **Thứ bậc role**: chỉ quản lý được role thấp hơn role cao nhất của mình (như Discord), không tự nâng quyền được.
- **Timeout/ban** ghi đè mọi quyền tương tác.

### 4.6. Hiệu năng của phân quyền
- `community` tính sẵn **quyền hiệu lực** cho (user, nhóm, không gian) khi có thay đổi, lưu vào Valkey; phát sự kiện `community.permissions.changed.v1`.
- Gateway và các service đọc từ cache trong process (vài giây) → Valkey → nếu thiếu thì hỏi `community`.
- **Tập khoá người xem** (`audience keys`) của mỗi user (Plan 3 §5.1) được tính cùng lúc, dùng để lọc feed bằng một điều kiện SQL duy nhất.

### 4.7. Role mặc định khi tạo nhóm

| Loại nhóm | Role mặc định |
|---|---|
| Trường | `@everyone` (thành viên trường), Mod, Mod cao cấp, Biên tập tiện ích, Quản trị trường |
| Lớp | `@everyone`, Ban cán sự (đăng thông báo, duyệt thành viên), Lớp trưởng |
| CLB | `@everyone`, Ban chủ nhiệm, Chủ nhiệm |
| Khối | `@everyone`, Ban điều hành khối |

Quản trị có thể tạo thêm role/tag tuỳ ý.

## 5. Mô hình dữ liệu chính (rút gọn)

Cột chung: `id uuid` (v7), `created_at`, `updated_at`; `school_id` nếu thuộc trường. Nội dung tự xoá thì **xoá cứng**; những gì cần khôi phục/điều tra (báo cáo, xử phạt) thì xoá mềm.

**identity**: `users(email, email_verified_at, phone_optional, password_hash, birth_date, status, platform_admin)`, `oauth_identities(provider, subject)`, `sessions(user_id, refresh_hash, family_id, device, expires_at, revoked_at)`, `email_otps(user_id, code_hash, purpose, expires_at, attempts)`.

**community**: `accounts(type, handle, display_name, avatar, bio, privacy, school_id)`, `account_settings(account_id, sensitive_warning boolean default true, …)`, `school_settings(school_id, key, value jsonb)` (ví dụ `sensitive_media.auto_scan`, ngưỡng quét, `sensitive_media.allow_user_disable_warning`, `confession.pre_moderation`, `auth.email_otp_required`), `account_managers(account_id, user_id, role)`, `groups(type, parent_id, school_id, name, join_policy, visibility)`, `spaces(group_id, kind, name)`, `memberships(group_id, user_id, status, joined_at, timeout_until)`, `roles(group_id, name, color, position, permissions bigint)`, `member_roles`, `space_overwrites(space_id, target_type, target_id, allow bigint, deny bigint)`, `tags(group_id, name, self_assignable)`, `member_tags`, `badges(kind, issuer)`, `account_badges`, `follows`, `friendships`, `blocks`, `mutes`.

**content**: `posts(author_account_id, posted_as, space_id, audience_key, kind, body, attachments jsonb, has_sensitive_media, expires_at, edited_at, counters)`, `comments(post_id, parent_id, depth ≤ 2)`, `reactions(target_type, target_id, account_id, kind)` (khoá duy nhất), `anonymous_authorship(content_type, content_id, user_id)` (chỉ truy cập qua use case có quyền + nhật ký), `confession_counters(school_id, last_number)`, `stories(account_id, media_id, audience, expires_at)`, `story_views`.

**messaging**: `conversations(type: direct|group|anonymous|broadcast, last_seq)`, `conversation_members(conversation_id, user_id, last_read_seq, last_delivered_seq, muted_until, role)`, `messages(conversation_id, seq, sender_id, kind, body, client_message_id, revoked_at)` (phân vùng theo tháng), `user_events(user_id, pts, type, payload, created_at)` (giữ 14 ngày), `view_once(message_id, media_id, viewed_at)`.

**media**: `media_assets(owner_account_id, bucket, object_key, content_hash, phash, sensitivity none|sensitive|restricted, sensitivity_source author|scanner|reports|mod, scan_score, ref_count, variants jsonb, blurhash)`, `media_blocklist(content_hash, phash, reason, case_id)` (ảnh đã bị xoá vì vi phạm, chặn upload lại).

**moderation**: `reports`, `cases`, `actions`, `sanctions`, `keyword_rules`, `audit_log` (user DB chỉ có quyền INSERT).

**campus**: `teachers`, `teacher_reviews(is_anonymous, scores jsonb, body)`, `timetables(class_group_id, effective_from, source_media_id, status)`, `timetable_slots`, `news_items(source, url, hash)`, `places(location geography(Point))` (PostGIS), `place_reviews`.

## 6. Sự kiện và NATS JetStream

- Stream `EVENTS` (subject `evt.<service>.<entity>.<action>.v<n>`), lưu file, giữ 7 ngày.
- Stream `JOBS` (work-queue) cho việc nền: xử lý ảnh, dọn nội dung hết hạn, gửi email/push, crawl.
- Subject realtime không lưu bền (`rt.>`, `presence.>`): pub/sub thuần, nhanh.
- **Transactional outbox**: use case ghi dữ liệu + ghi sự kiện vào `outbox` trong **cùng giao dịch** → relay đọc outbox, phát lên JetStream với `Nats-Msg-Id = event_id` (JetStream tự loại trùng trong cửa sổ thời gian).
- **Consumer idempotent**: ghi `event_id` vào `inbox` trong cùng giao dịch với hiệu ứng → nhận lại cũng không xử lý hai lần.
- Lỗi lặp lại → chuyển sang subject "thư chết" (dead letter) + cảnh báo; có công cụ phát lại.
- Mọi sự kiện có schema Zod trong `contracts`; CI kiểm tra tương thích ngược.

## 7. Online/presence, đang gõ, đã xem, đồng bộ — làm sao không kéo sập hiệu năng

### 7.1. Các ông lớn đã gặp vấn đề gì
- **Slack (2017)**: phát mọi thay đổi online cho mọi client khiến lưu lượng bùng nổ ở workspace lớn. Họ chuyển sang **đăng ký presence**: client chỉ đăng ký nhận online của những người **đang hiển thị trên màn hình**, sự kiện được **gộp theo lô**, và từ cuối 2017 presence chỉ gửi khi đã đăng ký.
- **Discord**: với server lớn, không gửi online của mọi thành viên; danh sách thành viên được tải lười, chỉ gửi trạng thái cho phần danh sách đang nhìn thấy.
- **WhatsApp**: "online/lần cuối truy cập" chỉ lấy khi mở cuộc trò chuyện; có cài đặt ẩn (ẩn của mình thì cũng không thấy của người khác).
- **Telegram**: đồng bộ bằng số thứ tự cập nhật theo người dùng (`pts`) + `getDifference` khi hụt.

### 7.2. Thiết kế presence
- Kết nối WebSocket gửi heartbeat mỗi 25 s; `presence:{user}` trong Valkey có TTL 60 s.
- **Không phát cho tất cả bạn bè.** Client gửi `presence.sub([userIds])` cho những người đang hiển thị (danh sách chat đang thấy, đầu hộp thoại, danh sách thành viên đang cuộn tới), tối đa 200 người/kết nối; rời màn hình thì huỷ.
- `realtime` chỉ đăng ký subject `presence.{id}` trên NATS khi có ít nhất một client cần.
- **Chống nhấp nháy**: offline chỉ phát sau 30 s không có kết nối nào (đổi wifi sang 4G không làm nhảy trạng thái).
- Thay đổi được **gộp mỗi 1 s** thành một gói.
- "Lần cuối truy cập" làm tròn (vừa xong / x phút / x giờ / hôm qua).
- Cài đặt "Ẩn trạng thái online" (có đi có lại như WhatsApp).

### 7.3. Đang gõ
- Client gửi tối đa 1 lần/3 s khi đang gõ; server chỉ chuyển tiếp tới thành viên đang mở hội thoại đó; không lưu; client tự ẩn sau 6 s.

### 7.4. Đã nhận, đã xem
- Client gửi "đã xem tới `seq` X"; server chỉ giữ số lớn nhất, **ghi xuống DB theo lô mỗi 1–2 s**, phát cho các thành viên đang mở hội thoại.
- Nhóm lớn: không hiện danh sách từng người đã xem theo thời gian thực; chỉ tải khi bấm vào.

### 7.5. Đồng bộ đa thiết bị và khi mất kết nối
- Như Plan 3 §5.5: `seq` theo hội thoại + `pts` theo người dùng (`user_events`, giữ 14 ngày).
- Client lưu `pts` cuối cùng; kết nối lại → `GET /sync?since=pts` → nhận sự kiện bị lỡ (tối đa N, phân trang) → quá cũ thì tải lại danh sách hội thoại.
- Hội thoại > 200 thành viên và kênh thông báo dùng `seq` của kênh, không ghi `user_events` cho từng người.

## 8. Valkey — quy ước khoá

| Khoá | Kiểu | TTL | Dùng cho |
|---|---|---|---|
| `perm:{user}:{group}` | hash | 10 phút (xoá khi đổi quyền) | Quyền hiệu lực theo không gian |
| `aud:{user}` | set | 10 phút | Tập khoá người xem cho feed |
| `card:{account}` | hash | 10 phút | Thẻ hiển thị tác giả |
| `feed:{user}:first` | string | 60 s | Trang đầu feed |
| `cnt:{type}:{id}` | hash | — (gộp ghi DB) | Số đếm cảm xúc/bình luận |
| `presence:{user}` | hash (thiết bị → thời điểm) | 60 s | Online |
| `story_seen:{user}` | set | 24 giờ | Story đã xem |
| `rl:{action}:{key}` | counter | theo cửa sổ | Rate limit |
| `revoked:{session}` | string | đến khi token hết hạn | Thu hồi phiên ngay |
| `match:q:{school}` | sorted set | — | Hàng chờ ghép đôi |
| `loc:{user}` | hash | 15 phút | Vị trí mới nhất |

Giới hạn bộ nhớ cứng; khoá `cache`/`card`/`feed` được phép bị đuổi (LRU). Script Lua (rate limit, ghép đôi) được test tích hợp với đúng phiên bản Valkey chạy trên production.

## 9. Lưu trữ media: R2 + kho phụ miễn phí

### 9.1. Về việc gom nhiều tài khoản Cloudflare
**Không nên.** Điều khoản của Cloudflare cấm lách giới hạn sử dụng (circumventing usage limits). Nếu bị phát hiện, các tài khoản có thể bị khoá cùng lúc → **mất dữ liệu media**. Rủi ro này lớn hơn nhiều so với vài chục nghìn đồng tiết kiệm được.

### 9.2. Cách hợp lệ để dùng lâu dài gần như miễn phí
1. **Giảm dung lượng trước tiên** (hiệu quả nhất):
   - Không giữ ảnh gốc; cạnh dài tối đa 1600 px, WebP/AVIF → ảnh trung bình ~150–250 KB.
   - Story, bài tự xoá, ảnh xem một lần **tự xoá** (vòng đời R2 làm lưới an toàn).
   - Khử trùng lặp theo hash.
   - Video giới hạn 15 s, 720p.
   - Ước tính ở quy mô 1 trường sau khi áp dụng: **~3–5 GB dữ liệu lâu dài mỗi tháng** → 10 GB miễn phí đủ cho vài tháng đầu (và rất lâu khi mới có 5–10 người dùng).
2. **Nhiều kho thuộc các nhà cung cấp khác nhau** (hợp lệ): lớp `StoragePool` cho phép mỗi file ghi nhớ nó nằm ở kho nào; khi R2 gần đầy, file mới được ghi sang kho tiếp theo:
   - **Cloudflare R2**: 10 GB miễn phí, không tính phí tải xuống.
   - **Backblaze B2**: 10 GB miễn phí; tải xuống qua Cloudflare không mất phí băng thông. (Đề xuất dùng B2 cho **backup** trước, để backup nằm ở nhà cung cấp khác với media.)
   - **Oracle Cloud Always Free** có object storage miễn phí (cần kiểm tra hạn mức hiện tại trước khi dùng).
   - Ổ đĩa VPS làm kho cuối (không có CDN, chỉ dùng cho file ít truy cập).
3. **Khi vượt mức miễn phí**: R2 tính khoảng 0,015 USD/GB/tháng, tải xuống miễn phí → 50 GB ≈ 0,75 USD/tháng (~20.000đ). Ở thời điểm đó, trả tiền R2 thường **rẻ hơn công sức vận hành nhiều kho**.

### 9.3. Bucket
- `media-public`: ảnh bài viết, avatar, story — qua tên miền media có Cloudflare cache; tên file là UUID không đoán được.
- `media-private`: ảnh xem một lần, file TKB chờ duyệt — chỉ truy cập bằng URL ký ngắn hạn.
- Backup ở nhà cung cấp khác (B2).

## 10. Index và truy vấn nóng
- Feed: `posts (audience_key, id DESC)` (id là UUIDv7 nên sắp theo thời gian), lọc `expires_at`.
- Hồ sơ: `posts (author_account_id, id DESC)`.
- Chat: `messages (conversation_id, seq DESC)`; danh sách chat: `conversation_members (user_id, last_message_at DESC)`.
- Đồng bộ: `user_events (user_id, pts)`.
- Tìm kiếm tiếng Việt: `unaccent` + `pg_trgm`, index GIN trên văn bản đã bỏ dấu.
- Gần trường: `places` index GiST trên `location`, truy vấn `ST_DWithin`.
- `pg_stat_statements` bật sẵn; CI chạy kiểm tra kế hoạch truy vấn (EXPLAIN) cho các truy vấn nóng trên dữ liệu mẫu.

## 11. Migration
- Drizzle-kit, mỗi service một lịch sử migration.
- Quy tắc **mở rộng → di chuyển → thu hẹp**: không đổi tên/xoá cột cùng lần deploy với code mới.
- CI chạy migration trên DB trống và DB có dữ liệu mẫu.
- Seed cho dev: 1 trường, 3 khối, 30 lớp, 10 CLB, 300 học sinh giả, bài viết, tin nhắn.

## 12. Cấu hình PostgreSQL khởi đầu (VPS Linux 6 GB, dùng chung với các service)

```
shared_buffers = 768MB
effective_cache_size = 3GB
work_mem = 8MB
maintenance_work_mem = 256MB
max_connections = 100          # 10 service × pool 5–10
wal_level = replica
archive_mode = on
max_wal_size = 2GB
random_page_cost = 1.1
shared_preload_libraries = 'pg_stat_statements'
```
Staging trên VPS Windows dùng giá trị thấp hơn (đặt trong `staging.env`). Sẽ hiệu chỉnh sau kiểm thử tải.

## 13. Dịch vụ đi kèm và chi phí

| Dịch vụ | Chi phí |
|---|---|
| VPS Linux (production, thuê mới: KVM, 4 vCPU / 6–8 GB, Ubuntu) | Theo báo giá nhà cung cấp; thường rẻ hơn VPS Windows cùng cấu hình |
| VPS Windows (staging, dự phòng nguội) | Chi phí hiện tại |
| Tên miền (dự kiến `lttcfs.xyz`) | ~300.000–400.000đ/năm; năm đầu thường rẻ hơn, xem kỹ **giá gia hạn** trước khi mua |
| Cloudflare Free (DNS, Tunnel, cache, WAF cơ bản) | 0đ |
| Cloudflare R2 | 0đ trong 10 GB |
| Backblaze B2 (backup) | 0đ trong 10 GB |
| Email (SMTP tên miền hoặc SES/Brevo/Resend) | 0đ – vài nghìn đồng/tháng |
| Giám sát ngoài (UptimeRobot/Better Stack free) | 0đ |
| Grafana Cloud gói miễn phí (log, metrics, trace) | 0đ trong hạn mức |
| GitHub (repo private + Actions) | 0đ trong hạn mức |
| Tailscale | 0đ |

## 14. Ma trận trường hợp biên

Mỗi dòng là một tình huống dễ bị bỏ sót. Cột "Xử lý" là hành vi bắt buộc; mỗi dòng sẽ thành ít nhất một test (Plan 6).

### 14.1. Tài khoản và đăng nhập
| Tình huống | Xử lý |
|---|---|
| Đăng nhập Google bằng email đã đăng ký bằng mật khẩu | Không tự gộp. Yêu cầu đăng nhập bằng mật khẩu một lần rồi mới liên kết Google (chống chiếm tài khoản qua email trùng) |
| Đổi email | Gửi OTP tới email mới; email cũ nhận thông báo kèm link huỷ trong 48 giờ |
| Đặt lại mật khẩu | Thu hồi mọi phiên khác; gửi thông báo |
| Tắt rồi bật lại xác minh OTP email | Tài khoản tạo trong lúc tắt được đánh dấu "chưa xác minh", bị yêu cầu xác minh ở lần đăng nhập kế tiếp nếu cấu hình yêu cầu |
| Đổi handle | Handle cũ bị giữ 30 ngày (tránh người khác chiếm để mạo danh); mention cũ vẫn trỏ đúng người vì lưu theo id |
| Xoá tài khoản | Trạng thái "chờ xoá" 30 ngày (đăng nhập lại để huỷ) → phát `identity.user.erased.v1` → **mỗi service tự xoá/ẩn danh hoá dữ liệu của mình** (bài viết xoá, bình luận thành "Người dùng đã xoá", tin nhắn trong hội thoại của người khác giữ nội dung nhưng ẩn danh người gửi, confession giữ nhưng xoá liên kết tác giả) → mỗi service báo đã xong, có job đối soát |
| Bị khoá tài khoản khi đang online | Thu hồi phiên ngay (danh sách thu hồi trong Valkey), `realtime` đóng kết nối, client về màn hình thông báo |
| Lách lệnh cấm bằng tài khoản mới | Rate limit tài khoản mới, đánh dấu theo thiết bị/IP băm, mod thấy liên kết nghi vấn (không tự khoá) |
| Đăng nhập trên quá nhiều thiết bị | Giới hạn N phiên; vượt thì phiên cũ nhất bị thu hồi |
| Hai tab cùng làm mới token | Xoay vòng refresh token có "cửa sổ ân hạn" vài giây cho request đồng thời, tránh tự đăng xuất nhầm |

### 14.2. Trường, nhóm, năm học
| Tình huống | Xử lý |
|---|---|
| Lên lớp mỗi năm học | Nhóm lớp gắn năm học; cuối năm, lớp cũ chuyển "lưu trữ" (chỉ đọc), thành viên được mời vào lớp mới; tag "12A1" cập nhật theo năm |
| Ra trường | Tag "Cựu học sinh", rời các nhóm lớp đang hoạt động, giữ tài khoản và bài viết |
| Chuyển trường | Đổi trường chính; rời nhóm trường cũ (bài cũ ở lại); quyền theo trường cũ bị thu hồi ngay |
| Chủ nhóm rời nhóm hoặc xoá tài khoản | Bắt chuyển quyền chủ trước khi rời; nếu tài khoản bị xoá thì quyền chủ chuyển cho quản trị cao nhất, không có thì cho mod trường |
| Xoá nhóm | Ẩn ngay; xoá thật sau 30 ngày; bài viết trong nhóm bị xoá theo; thông báo cho thành viên |
| Xoá một role đang được gán | Thành viên mất các quyền từ role đó ngay; ghi đè quyền tham chiếu role đó bị xoá theo |
| Đổi quyền khi người dùng đang thao tác | Cache quyền bị xoá theo sự kiện; request kế tiếp dùng quyền mới; thao tác đang dở bị từ chối nếu không còn quyền |
| Link mời hết hạn / hết lượt / bị thu hồi | Thông báo rõ, không lộ thông tin nhóm riêng |
| Spam yêu cầu tham gia | Rate limit; bị từ chối 3 lần thì chờ 7 ngày |
| Mod trường xử lý báo cáo trong feed "chỉ thành viên" của lớp | Chỉ xem được nội dung bị báo cáo và ngữ cảnh gần, có ghi nhật ký; không duyệt toàn bộ feed riêng |
| Không gian chung liên trường | Do mod cấp nền tảng quản lý; mod trường chỉ xử lý người của trường mình |

### 14.3. Nội dung và feed
| Tình huống | Xử lý |
|---|---|
| Đổi phạm vi người xem sau khi đăng (công khai → chỉ thành viên) | Cập nhật `audience_key`, xoá cache feed liên quan; thông báo/bản chia sẻ đã gửi trước đó trỏ về bài sẽ hiện "Bạn không có quyền xem" |
| Chia sẻ bài "chỉ thành viên" ra ngoài | Không cho chia sẻ ngoài nhóm; link trực tiếp hiện màn hình khoá |
| Bài gốc bị xoá khi có bài trích dẫn/chia sẻ | Bài trích dẫn hiện "Bài viết không còn tồn tại" |
| Bình luận/cảm xúc vào bài vừa hết hạn hoặc vừa bị xoá | Từ chối với mã lỗi rõ; client gỡ bài khỏi danh sách |
| Số đếm lệch do gộp ghi | Job đối soát định kỳ đếm lại từ bảng gốc cho bài có hoạt động |
| Phân trang khi có bài bị xoá giữa chừng | Phân trang con trỏ theo id nên không lặp/không sót; bài bị xoá đơn giản không trả về |
| Chỉnh sửa bài | Lưu lịch sử; thông báo đã gửi không đổi nội dung; bài bị báo cáo thì mod xem được bản trước khi sửa |
| Đăng "với tư cách" trang tổ chức rồi bị rút quyền quản lý | Bài vẫn thuộc trang; người đó không sửa/xoá được nữa |
| Mention người đã chặn mình / người đã xoá tài khoản | Không tạo thông báo; hiển thị như văn bản thường |
| Tìm kiếm trả nội dung đã xoá/hết hạn | Luôn lọc ở truy vấn; chỉ mục tìm kiếm (nếu có service riêng) xoá theo sự kiện |

### 14.4. Confession và ẩn danh
| Tình huống | Xử lý |
|---|---|
| Tác giả muốn xoá/sửa confession của mình | Cho phép qua mục "Confession của tôi"; server kiểm tra liên kết tác giả ở bảng riêng, không lộ ra API |
| Tác giả trả lời bình luận trong confession của mình | Hiện nhãn "Tác giả", không hiện danh tính |
| Biệt danh "Ẩn danh N" | Cố định theo (confession, người bình luận), cấp tăng dần trong luồng; không suy được giữa các luồng khác nhau |
| Chặn "tác giả" của một confession | Cho phép "Ẩn confession từ người này": server ghi chặn theo người thật mà không tiết lộ là ai; các confession sau của họ bị ẩn với mình |
| Báo cáo confession | Mod xử lý nội dung; chỉ mod có quyền `VIEW_ANONYMOUS_AUTHOR` mới xem tác giả, phải nhập lý do, có nhật ký |
| Thời gian đăng chính xác làm lộ tác giả | Hiển thị thời gian làm tròn; thời điểm chính xác chỉ có trong DB |
| Số #CFS khi confession bị xoá | Số không tái sử dụng (lỗ hổng trong dãy số là bình thường) |
| Trường bật "duyệt trước" giữa chừng | Áp dụng cho confession gửi sau thời điểm bật |

### 14.5. Chặn, tắt tiếng, quyền riêng tư
| Tình huống | Xử lý |
|---|---|
| Hai người chặn nhau nhưng cùng một nhóm lớp | Không thấy bài/bình luận của nhau trong nhóm (hiện "Nội dung từ người bạn đã chặn" có thể bấm xem); không mention, không nhắn tin |
| Người bị chặn đang ở trong chat nhóm chung | Vẫn ở nhóm; tin của họ bị thu gọn với người chặn |
| Tài khoản riêng tư | Bài chỉ người theo dõi được duyệt mới xem; đổi từ công khai sang riêng tư không ảnh hưởng bài trong nhóm |
| Ẩn trạng thái online | Có đi có lại: ẩn của mình thì không thấy của người khác |

### 14.6. Media
| Tình huống | Xử lý |
|---|---|
| Upload xong nhưng không đăng bài | File "mồ côi" bị xoá sau 24 giờ (vòng đời bucket `uploads/` + job đối soát) |
| Khử trùng lặp theo hash | **Đếm tham chiếu**: chỉ xoá file khi không còn bài nào dùng; không khử trùng lặp giữa bucket công khai và riêng tư (ảnh xem một lần luôn là bản riêng) |
| Ảnh HEIC từ iPhone | Client nén lại thành JPEG/WebP trước khi upload; server từ chối định dạng không hỗ trợ với thông báo rõ |
| Ảnh xoay sai | Xoay theo EXIF rồi mới xoá EXIF |
| File giả đuôi | Kiểm tra magic bytes, không tin đuôi file hay `Content-Type` |
| Ảnh bị bộ quét đánh dấu nhầm | Người đăng bấm "Yêu cầu xem xét lại" → vào hàng đợi mod; trong lúc chờ, mức hiện tại giữ nguyên |
| Người đăng tự gỡ đánh dấu nhạy cảm mà bộ quét hoặc mod đã đặt | Không cho phép: người đăng chỉ được nâng mức, không được hạ |
| Bộ quét lỗi hoặc quá tải | Thử lại; sau 3 lần đặt `sensitive` + đưa vào hàng đợi mod (không cho hiện thẳng) |
| Upload lại ảnh đã bị xoá vì vi phạm (kể cả đã đổi kích thước) | Chặn ngay nhờ `media_blocklist` theo hash nội dung và pHash |
| Một ảnh dùng chung (khử trùng lặp) ở nhiều bài, một bài bị đánh dấu | Mức nhạy cảm gắn với file, nên áp dụng cho mọi bài dùng file đó |
| Ảnh nhạy cảm làm avatar hoặc ảnh bìa | Từ chối khi upload nếu bộ quét chấm từ `sensitive` trở lên; nếu lọt qua và bị báo cáo, mod gỡ |
| Ảnh nhạy cảm trong link chia sẻ, trang SEO, push | Không bao giờ dùng làm `og:image`, ảnh thu nhỏ trong push hay thông báo |
| Người dùng tắt cảnh báo, rồi trường tắt quyền tự tắt cảnh báo | Cài đặt của trường thắng; công tắc của người dùng bị khoá kèm dòng giải thích |
| Ảnh `restricted` trong tin nhắn hoặc ảnh xem một lần | Người nhận thấy "Ảnh đang chờ kiểm duyệt"; ảnh xem một lần không bị tính là đã xem |
| Người xem bấm "Xem ảnh" rồi lướt đi | Lựa chọn chỉ giữ trong phiên xem màn hình đó; quay lại thấy màn che như cũ |
| Kho R2 gần đầy | Cảnh báo ở 80%; StoragePool chuyển file mới sang kho kế tiếp |

### 14.7. Nhắn tin và đồng bộ
| Tình huống | Xử lý |
|---|---|
| Gửi lại tin khi mạng chập chờn | `client_message_id` duy nhất theo người gửi → server trả lại tin đã có, không tạo bản trùng |
| Hai thiết bị cùng đọc | `last_read_seq` chỉ tăng, không giảm; các thiết bị đồng bộ qua `pts` |
| Offline lâu hơn thời gian giữ `user_events` (14 ngày) | Server trả "cần đồng bộ lại toàn bộ"; client tải lại danh sách hội thoại và trang tin mới nhất mỗi hội thoại |
| Thu hồi tin đã được đọc/đã có trong push | Thay nội dung bằng "Tin nhắn đã thu hồi" ở mọi thiết bị; push đã hiện trên máy thì không thu hồi được (nói rõ) |
| Người nhận chặn người gửi giữa cuộc trò chuyện | Tin mới bị từ chối với mã lỗi chung (không tiết lộ là bị chặn, theo cách các app lớn làm) |
| Rời chat nhóm | Không nhận tin mới; vẫn xem được lịch sử đến lúc rời (tuỳ cài đặt nhóm) |
| Streak qua nửa đêm | Ngày tính theo giờ Việt Nam, dùng giờ server (không tin giờ client) |

### 14.8. Hệ thống
| Tình huống | Xử lý |
|---|---|
| Sự kiện đến sai thứ tự | Consumer kiểm tra phiên bản/thời điểm của thực thể, bỏ qua sự kiện cũ hơn trạng thái hiện tại |
| Sự kiện bị giao hai lần | Bảng `inbox` theo `event_id` |
| Service phụ thuộc bị chết | Timeout + circuit breaker; gateway trả dữ liệu thiếu phần đó (ví dụ feed vẫn hiện, thiếu số đếm) thay vì lỗi cả trang |
| Valkey khởi động lại, mất cache | Hệ thống vẫn đúng: quyền và feed tính lại từ DB; presence trống vài giây rồi tự điền lại |
| NATS tạm dừng | Outbox giữ sự kiện trong DB, relay phát lại khi NATS trở lại |
| Migration chạy giữa lúc đang có traffic | Chỉ migration tương thích ngược; thay đổi khoá bảng lớn chạy ngoài giờ cao điểm, có ghi chú review |
| Giờ máy lệch | `chrony` trên máy chủ (và trong máy ảo staging); mọi so sánh hết hạn dùng giờ của PostgreSQL |
| Cổng do Docker publish đi vòng qua tường lửa `ufw` | Stack không publish cổng nào ra Internet; CI chặn file stack có `ports:` mở ra ngoài; `verify.sh` quét cổng đang mở sau mỗi lần dựng máy |
| Chuyển máy: hai connector Cloudflare Tunnel cùng chạy nhưng trỏ về hai database khác nhau | Runbook bắt buộc chặn ghi ở máy cũ trước khi bật connector ở máy mới; connector của máy cũ tắt ngay sau khi kiểm tra xong |
| Staging dùng nhầm bí mật của production (gửi email thật, ghi vào bucket thật) | Bí mật tách riêng theo môi trường; staging dùng bucket và tunnel riêng; email ở staging chỉ gửi tới danh sách địa chỉ cho phép |
| Script có ký tự xuống dòng kiểu Windows (CRLF) chạy lỗi trong container Linux | `.gitattributes` ép LF; CI kiểm tra không có file CRLF trong repo |
| VPS Linux tự khởi động lại sau khi cài bản vá | Chỉ trong khung 3–5 giờ sáng Chủ nhật; Swarm tự chạy lại stack; cảnh báo nếu stack chưa khoẻ sau 5 phút |
| Máy staging (WSL2) không tự chạy sau khi Windows khởi động lại | Chấp nhận với staging; khi máy này phải thay production thì bật Task Scheduler khởi động WSL và tắt `vmIdleTimeout` (Plan 3 §7.4) |

