# Plan 4 — Database, tài khoản, phân quyền và hạ tầng

> Trạng thái: BẢN NHÁP **v0.5** · Phụ thuộc: Plan 1, Plan 3
> v0.5: database `settings` và bucket NATS KV cho cấu hình ba lớp (§2, §5, §6); cài đặt người dùng, cài đặt trường, chính sách tham gia nhóm chuyển sang `settings`; cờ quyền `MANAGE_SCHOOL_SETTINGS`; bảng cho quên mật khẩu, xác thực hai bước, kháng nghị, email bị trả lại, nhật ký xoá; phân bucket media theo phạm vi người xem và tiền tố có vòng đời khớp với hạn của nội dung tạm (§9.3); sửa cấu hình PostgreSQL: `archive_timeout`, ngân sách kết nối (§12); chi phí theo hạn mức đã kiểm tra (§13); trường hợp biên cho cấu hình (§14.9) và cho bằng chứng khi nội dung bị báo cáo (§14.3, §14.7); **bảng lưu giữ dữ liệu** (§15).
> v0.5, bổ sung lần 2 (theo review của Codex CLI, `ra-soat-v0.5.md` §9): cơ sở cấp tư cách thành viên trường ở P1 (§3); quyền của người quản lý trang tổ chức (§4.2); làm mất hiệu lực cache quyền (§4.6); schema: `sessions` cho refresh nhiều tab, `public_id` cho nội dung ẩn danh, `post_attachments` là nguồn sự thật, `messages` chưa phân vùng, `scan_status` của media, bỏ khử trùng lặp object (§2, §5, §9); quy tắc tên sự kiện, giữ outbox 7 ngày, quyền NATS theo user (§6); hợp đồng migration (§11); cấu hình bộ nhớ PostgreSQL (§12); nhiều dòng mới trong §14, §15.
> v0.5, bổ sung lần 5 (02/12/2026, hạ cấu hình không được hạ chất lượng): bỏ hồ sơ S khỏi cấu hình PostgreSQL và ngân sách kết nối, `max_connections` đủ chỗ cho đỉnh lúc cập nhật lần lượt (§12); bảng `auth_throttle` cho chống dò mật khẩu, không dựa vào Valkey (§5, §8, §14.1); ảnh WebP (§9.2); trường hợp biên về deploy và schema (§14.8).
> v0.5, bổ sung lần 4 (02/12/2026, sau review tối ưu cấu hình của Codex CLI): cấu hình PostgreSQL và ngân sách kết nối theo hồ sơ máy S / M / L, sửa công thức bộ nhớ lúc đỉnh (§12); presence tối đa 50 người mỗi kết nối (§7.2); chi phí VPS 2 vCPU / 4 GB (§13).
> v0.5, bổ sung lần 3 (02/12/2026, chỉ một VPS Linux): chi phí bỏ VPS Windows, thêm VPS thuê theo giờ, GitHub không cần Pro vì repo public (§13); kết nối DB của staging thu gọn (§12); trường hợp biên của staging chung máy (§14).
> v0.4: dữ liệu cho **nội dung nhạy cảm** (mức nhạy cảm của media, cài đặt người dùng, cài đặt trường, danh sách chặn theo hash); cấu hình PostgreSQL theo VPS Linux 6 GB; chi phí có thêm VPS Linux; trường hợp biên cho ảnh nhạy cảm và cho việc chạy trên hai máy (§14.6, §14.8).
> v0.3: Garnet → **Valkey** (chạy trong Docker); thêm **§14 ma trận trường hợp biên** (tài khoản, nhóm/quyền, nội dung, confession, chặn, media, nhắn tin, đồng bộ, hệ thống); bổ sung xử lý xoá tài khoản xuyên service, lên lớp/ra trường, đếm tham chiếu media.
> v0.2: phân quyền viết lại theo **mô hình Discord** (role, tag, huy hiệu, ghi đè theo không gian) + **nhóm kiểu VNOJ** (vào lớp/CLB để xem feed riêng); mỗi loại tài khoản có năng lực riêng; mỗi service một database; NATS JetStream; nghiên cứu **online/presence và đồng bộ** theo Slack, Discord, WhatsApp, Telegram; media nhiều kho miễn phí; bỏ mã hoá ổ đĩa, bỏ dữ liệu phụ huynh, bỏ xác minh ảnh thẻ (để sau).

## 1. Các kho dữ liệu

| Kho | Vai trò | Ghi chú |
|---|---|---|
| **PostgreSQL 18** | Nguồn sự thật | Một cụm, **mỗi service một database** |
| **NATS JetStream** | Sự kiện giữa service, hàng đợi job, pub/sub cho realtime; **KV** chứa bản sao cấu hình cho các service đọc (Plan 3 §13.5) | Lưu bền trên đĩa; không sao lưu, mất thì dựng lại và phát lại outbox (Plan 3 §11) |
| **Valkey 9** | Dữ liệu tạm: cache, presence, đang gõ, rate limit, hàng chờ ghép đôi, vị trí | **Mất sạch vẫn không sai dữ liệu**, chỉ chậm hơn |
| **Cloudflare R2** (+ kho phụ) | File media | §9 |

## 2. Database theo service

| Database | Bảng chính |
|---|---|
| `identity` | users, credentials, oauth_identities, sessions (refresh token băm), email_otps, password_resets, data_exports, erasure_log |
| `community` | accounts, account_managers, groups, spaces, memberships, join_requests, invites, roles, member_roles, space_overwrites, tags, member_tags, badges, account_badges, follows, friendships, blocks, mutes |
| `content` | posts, post_versions, post_attachments, comments, reactions, confession_counters, anonymous_authorship, stories, story_views, content_holds, feature_projections (bản sao chặn/nhóm) |
| `media` | media_assets, media_blocklist, storage_pools, upload_tickets |
| `messaging` | conversations, conversation_members, messages (chưa phân vùng, §5), user_events (pts), view_once, read_states |
| `notification` | notifications, push_subscriptions, email_log, email_suppressions (tuỳ chọn nhận thông báo nằm ở `settings`) |
| `moderation` | reports, cases, actions, sanctions, appeals, keyword_rules, audit_log (chỉ thêm) |
| `campus` | news_sources, news_items, teachers, teacher_reviews, timetables, timetable_slots, places, place_reviews |
| `settings` | config_values, feature_values, user_prefs, settings_history (chỉ thêm), import_jobs |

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
- **Tư cách thành viên trường ở P1** (xác minh học sinh tự động để ở P5+): trường người dùng chọn khi đăng ký chỉ là **dữ liệu tự khai**, dùng để gợi ý lớp, CLB và trang nên theo dõi, **không** tự cấp quyền xem nội dung "chỉ trong trường". Tư cách thành viên của nhóm `school` được cấp bằng một trong hai cách: link hoặc mã mời do người có `INVITE_MEMBERS` của trường tạo (ví dụ ban cán sự phát cho lớp mình), hoặc mod trường duyệt yêu cầu tham gia (tính năng `group.join.requireApproval` của nhóm `school`, mặc định bật). Người chưa là thành viên vẫn dùng được phần công khai. Chuyển trường hoặc ra trường thì tư cách thành viên bị thu hồi theo §14.2. Đây là đề xuất của Claude, anh có thể đổi (README).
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

| Việc trên trang tổ chức | owner | admin | editor |
|---|---|---|---|
| Đăng bài với tư cách trang | ✓ | ✓ | ✓ |
| Sửa, xoá bài của trang do chính mình đăng | ✓ | ✓ | ✓ |
| Sửa, xoá bài của trang do người khác đăng | ✓ | ✓ | — |
| Đọc và trả lời hộp thư của trang | ✓ | ✓ | — |
| Sửa hồ sơ trang (tên, avatar, giới thiệu) | ✓ | ✓ | — |
| Thêm, gỡ người quản lý; đổi vai trò | ✓ | Chỉ thêm, gỡ editor | — |
| Chuyển quyền owner, xoá trang | ✓ | — | — |

Bài, bình luận, tin nhắn đăng với tư cách trang lưu `author_account_id` (trang, hiển thị công khai) và `actor_user_id` (người thật, chỉ dùng cho kiểm toán và cho chính các người quản lý của trang xem "ai đã đăng"). Quyền kiểm tra tại service sở hữu dữ liệu ở thời điểm ghi (Plan 3 §4.3): bị rút vai trò giữa chừng thì thao tác kế tiếp bị từ chối. Trang confession không đăng qua cơ chế này: bài của trang confession do hệ thống tạo từ confession ẩn danh, liên kết tác giả nằm ở `anonymous_authorship` và nhật ký xem tác giả riêng (§5).

### 4.3. Nhóm, không gian và tham gia (kiểu VNOJ)

- Mỗi nhóm có các **không gian (space)** mặc định:
  - `public`: ai được xem theo cài đặt nhóm (cả nền tảng / trong trường).
  - `members`: **chỉ thành viên**.
  - `announcements`: chỉ role có quyền mới đăng.
  - Chat nhóm (P2).
- Chính sách tham gia là các **tính năng cấp nhóm** (Plan 3 §13.4), kết hợp được: duyệt thành viên mới (`group.join.requireApproval`), cho vào bằng mã/link mời (`group.join.inviteLinks`), chỉ thành viên trường (`group.join.schoolOnly`). Không bật duyệt thì bấm là vào.
- Ví dụ: Lan bấm vào lớp 12A1 → thấy tab Công khai; tab Thành viên bị khoá → bấm "Tham gia" → lớp trưởng duyệt → Lan thấy feed riêng của lớp.

### 4.4. Cờ quyền (bitfield, giống Discord)

Quyền lưu dạng số nguyên 64 bit (`bigint` trong PostgreSQL, chuỗi trong JSON). Danh sách bit **chỉ được thêm, không đổi nghĩa** (registry trong `packages/contracts`).

| Nhóm | Quyền |
|---|---|
| Xem & tương tác | `VIEW_SPACE`, `POST`, `COMMENT`, `REACT`, `ATTACH_MEDIA`, `POST_ANONYMOUS`, `MENTION_EVERYONE`, `CREATE_POLL` |
| Quản lý nội dung | `PIN_POSTS`, `MANAGE_POSTS` (ẩn/xoá bài người khác), `MANAGE_COMMENTS` |
| Quản lý thành viên | `INVITE_MEMBERS`, `APPROVE_JOIN_REQUESTS`, `KICK_MEMBERS`, `BAN_MEMBERS`, `TIMEOUT_MEMBERS` |
| Quản lý nhóm | `MANAGE_ROLES`, `MANAGE_TAGS`, `MANAGE_SPACES`, `MANAGE_GROUP`, `VIEW_AUDIT_LOG` |
| Cấp trường (chỉ có nghĩa ở nhóm `school`) | `MODERATE_REPORTS`, `SANCTION_USERS`, `VIEW_ANONYMOUS_AUTHOR`, `GRANT_BADGES`, `POST_OFFICIAL_NEWS`, `MANAGE_CAMPUS_DATA`, `MANAGE_CHILD_GROUPS`, `MANAGE_SCHOOL_SETTINGS` (config và tính năng cấp trường, Plan 3 §13.6) |
| Đặc biệt | `ADMINISTRATOR` (có mọi quyền trong nhóm) |

Nền tảng có thêm cờ `platform_admin` ở bảng user (rất ít người); chỉ cờ này sửa được config và tính năng cấp hệ thống. **Khởi tạo production lần đầu** bằng `ops/scripts/bootstrap-production` (chạy lại được; bước nào xong rồi thì bỏ qua; trình tự đầy đủ từ máy trắng, gồm secret, sao lưu đầu tiên, NATS và khoá ký, ở Plan 3 §7.10): tạo database và user riêng cho từng service (lần duy nhất dùng quyền superuser của PostgreSQL), chạy migration của mọi service, tạo trường đầu tiên (THPT Lý Tự Trọng) cùng nhóm `school`, bộ role mặc định (§4.7), trang tổ chức của trường và trang confession, ghi giá trị config ban đầu. Sau đó admin hệ thống đầu tiên được cấp bằng `ops/scripts/grant-platform-admin` (vào máy qua Tailscale); không có API nào cấp hay gỡ cờ này (trang "Người quản trị" chỉ hiện danh sách admin hệ thống; thêm, gỡ admin trường và mod là gán role trong nhóm `school`, làm được trên giao diện, Plan 2 §8.11). Tài khoản có quyền quản trị hoặc kiểm duyệt bắt buộc xác thực hai bước (Plan 3 §4.1).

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
- Gateway và các service đọc từ cache trong process (tối đa 5 s) → Valkey → nếu thiếu thì hỏi `community`. Valkey bị đuổi khoá hay khởi động lại chỉ làm chậm (tính lại), không làm sai.
- **Làm mất hiệu lực khi quyền đổi**: `community.permissions.changed.v1` làm mọi gateway và service xoá cả cache trong process lẫn khoá Valkey của người đó (`perm`, `aud`, `feed:{user}:first`), nên thường dưới 1 giây quyền mới có hiệu lực; trường hợp xấu nhất (lỡ sự kiện) là hết 5 s của cache trong process. Thao tác ghi và đường đọc nhạy cảm (feed "chỉ thành viên", hộp thư trang tổ chức, công cụ mod) được service sở hữu dữ liệu kiểm tra lại với `community` khi cache trong process cũ hơn 1 s. Thu hồi phiên (khoá tài khoản) không dùng các cache này mà theo Plan 3 §4.2.
- **Tập khoá người xem** (`audience keys`) của mỗi user (Plan 3 §5.1) được tính cùng lúc, dùng để lọc feed bằng một điều kiện SQL duy nhất.

### 4.7. Role mặc định khi tạo nhóm

| Loại nhóm | Role mặc định |
|---|---|
| Trường | `@everyone` (thành viên trường), Mod, Mod cao cấp, Biên tập tiện ích, Quản trị trường (có `MANAGE_SCHOOL_SETTINGS`) |
| Lớp | `@everyone`, Ban cán sự (đăng thông báo, duyệt thành viên), Lớp trưởng |
| CLB | `@everyone`, Ban chủ nhiệm, Chủ nhiệm |
| Khối | `@everyone`, Ban điều hành khối |

Quản trị có thể tạo thêm role/tag tuỳ ý.

## 5. Mô hình dữ liệu chính (rút gọn)

Cột chung: `id uuid` (v7), `created_at`, `updated_at`; `school_id` nếu thuộc trường. Nội dung tự xoá thì **xoá cứng**; những gì cần khôi phục/điều tra (báo cáo, xử phạt) thì xoá mềm. Bản ghi đang bị báo cáo có `hold_case_id`: hết hạn hay bị tác giả xoá thì chỉ bị ẩn, hồ sơ đóng mới xử lý tiếp (Plan 3 §5.17).

**identity**: `users(email, email_verified_at, phone_optional, password_hash, birth_date, status, platform_admin)`, `oauth_identities(provider, subject)`, `sessions(user_id, family_id, current_hash, previous_hash, rotated_at, current_token_enc (chỉ giữ trong cửa sổ ân hạn), device, expires_at, revoked_at)` (quy tắc xoay vòng ở Plan 3 §4.2), `email_otps(user_id, code_hash, purpose, expires_at, attempts)`, `password_resets(user_id, token_hash, expires_at, used_at)`, `auth_throttle(scope account|source, key_hash, window_start, failures, blocked_until)` (chống dò mật khẩu; khoá chính `(scope, key_hash)`, index theo `window_start` để dọn theo lô; Plan 3 §4.1), `mfa_factors(user_id, kind totp|webauthn, secret_enc|credential, created_at, last_used_at)`, `mfa_recovery_codes(user_id, code_hash, used_at)`, `data_exports(user_id, status, object_key, expires_at)`, `erasure_log(user_id, requested_at, cancelled_at, erased_at)` (nhật ký xoá; mỗi dòng còn được chép thành object trong bucket `ops-erasure` có khoá chống xoá trên B2, nằm ngoài bản sao lưu PostgreSQL, để xoá lại sau khi khôi phục kể cả khi bản khôi phục cũ hơn lần xoá; Plan 3 §5.18; thời hạn ở §15).

**community**: `accounts(type, handle, display_name, avatar, bio, school_id)`, `account_managers(account_id, user_id, role)`, `groups(type, parent_id, school_id, name, visibility)`, `spaces(group_id, kind, name)`, `memberships(group_id, user_id, status, joined_at, timeout_until)`, `roles(group_id, name, color, position, permissions bigint)`, `member_roles`, `space_overwrites(space_id, target_type, target_id, allow bigint, deny bigint)`, `tags(group_id, name, self_assignable)`, `member_tags`, `badges(kind, issuer)`, `account_badges`, `follows`, `friendships`, `blocks`, `mutes`. (v0.5: `account_settings`, `school_settings`, cột `privacy` và `join_policy` chuyển sang `settings` thành tính năng cấp người dùng, trường, nhóm.)

**content**: `posts(public_id (UUIDv4, chỉ dùng cho confession), author_account_id, actor_user_id (người thật khi đăng với tư cách trang), space_id, audience_key, kind, body, has_sensitive_media, expires_at (NULL = không hết hạn), edited_at, hold_case_id, counters)`, `post_attachments(post_id, position, kind, media_id, data jsonb)` (nguồn sự thật cho đính kèm: loại theo `AttachmentKind`, `data` theo schema của loại đó; tìm được "bài nào dùng ảnh X" để cập nhật cờ nhạy cảm), `post_versions(post_id, version, body, created_at)`, `content_holds(case_id, target_type, target_id, pinned_version, created_at, released_at)` (bản ghim khi giữ bằng chứng, Plan 3 §5.17), `comments(post_id, parent_id, depth ≤ 2)`, `reactions(target_type, target_id, account_id, kind)` (khoá duy nhất), `anonymous_authorship(content_type, content_id, user_id)` (chỉ truy cập qua use case có quyền + nhật ký), `confession_counters(school_id, last_number)`, `stories(account_id, media_id, audience, expires_at)`, `story_views`.

**messaging**: `conversations(type: direct|group|anonymous|broadcast, last_seq)`, `conversation_members(conversation_id, user_id, last_read_seq, last_delivered_seq, muted_until, role)`, `messages(conversation_id, seq, sender_id, public_id (chat ẩn danh), kind, body, client_message_id, revoked_at, hold_case_id)` với khoá duy nhất `(conversation_id, seq)` và `(sender_id, client_message_id)`, `user_events(user_id, pts, type, payload, created_at)` (giữ 14 ngày), `view_once(message_id, media_id, viewed_at, viewed_session_id)`. **Chưa phân vùng `messages`** (bản v0.5 đầu ghi phân vùng theo tháng): khoá duy nhất trên bảng phân vùng của PostgreSQL phải chứa cột phân vùng, nên `client_message_id` chỉ còn duy nhất trong từng tháng và tin gửi lại qua nửa đêm cuối tháng có thể bị trùng. Ở quy mô một trường, một bảng có index đúng chịu được hàng chục triệu dòng. Khi số đo cần phân vùng, chuyển chống trùng sang bảng `message_idempotency(sender_id, client_message_id, message_id)` ghi cùng giao dịch, rồi mới phân vùng.

**media**: `media_assets(owner_account_id, bucket public|private, object_key (chuỗi ngẫu nhiên 128 bit), content_hash, phash, sensitivity none|sensitive|restricted, sensitivity_source author|scanner|reports|mod, scan_status pending|done|failed|skipped, scan_score, variants jsonb, blurhash, upload_etag)`, `media_blocklist(content_hash, phash, reason, case_id)` (ảnh đã bị xoá vì vi phạm, chặn upload lại), `storage_pools(name, provider, bucket, capacity_bytes, used_bytes, state)` (các kho của StoragePool, §9.2), `upload_tickets(owner_account_id, purpose, object_key, max_bytes, expires_at, status)`. Mỗi `media_assets` có `pool_id`; các kích thước ảnh nằm trong cột `variants`, không có bảng riêng. Mỗi asset thuộc đúng một nội dung và có object riêng (không khử trùng lặp, Plan 3 §5.11), nên không cần đếm tham chiếu.

**notification**: `notifications(recipient_id, type, group_key, actors, count, read_at)`, `push_subscriptions(user_id, endpoint, keys)`, `email_log`, `email_suppressions(email_hash, reason bounce|complaint|unsubscribe, created_at)`.

**moderation**: `reports(case_id, reporter_id, reason, note)`, `cases(target_type, target_id, priority, status, assignee_id, claimed_until)`, `actions(case_id, actor_id, kind, rule, reason)`, `sanctions(user_id, kind, until, case_id)`, `appeals(case_id, user_id, body, status, reviewer_id, decided_at)` (người xem kháng nghị phải khác người ra quyết định, kiểm tra trong use case), `keyword_rules`, `audit_log` (user DB chỉ có quyền INSERT).

**settings** (Plan 3 §13): `config_values(key, scope_type platform|school, scope_id, value jsonb, version, kv_synced_version, updated_by, updated_at)`, `feature_values(key, scope_type platform|school|group, scope_id, value jsonb, locked, version, kv_synced_version, updated_by, updated_at)`, `user_prefs(user_id, values jsonb, version, kv_synced_version, updated_at)` (một dòng mỗi người, khớp một khoá trong KV `uprefs`), `settings_history(layer, key, scope_type, scope_id, old_value, new_value, old_locked, new_locked, actor_id, reason, request_id, created_at)` (chỉ thêm; chỉ ghi thay đổi cấp hệ thống, trường, nhóm, không ghi lịch sử cài đặt cá nhân), `import_jobs(file_hash, diff jsonb, status, actor_id)`.

**campus**: `teachers`, `teacher_reviews(is_anonymous, scores jsonb, body)`, `timetables(class_group_id, effective_from, source_media_id, status)`, `timetable_slots`, `news_items(source, url, hash)`, `places(location geography(Point))` (PostGIS), `place_reviews`.

## 6. Sự kiện và NATS JetStream

- **Tên sự kiện**: tên logic `<service>.<thực thể>.<hành động>.v<n>` (ví dụ `content.post.created.v1`, `settings.value.changed.v1`); subject trên NATS là `evt.` + tên logic. Tên logic dùng trong tài liệu và code; `event-catalog.md` sinh từ `contracts` liệt kê cả hai, và CI kiểm tra mọi tên sự kiện nhắc trong `docs/` có trong catalog.
- Stream `EVENTS` (subject `evt.>`), lưu file, giữ 7 ngày.
- Stream `JOBS` (work-queue) cho việc nền: xử lý ảnh, dọn nội dung hết hạn, gửi email/push, crawl.
- Subject realtime không lưu bền (`rt.>`, `presence.>`): pub/sub thuần, nhanh.
- **Transactional outbox**: use case ghi dữ liệu + ghi sự kiện vào `outbox` trong **cùng giao dịch** → relay đọc outbox, phát lên JetStream với `Nats-Msg-Id = event_id` (JetStream tự loại trùng trong cửa sổ thời gian). Relay chạy trong mỗi bản của service, lấy từng lô nhỏ (≤ 100) bằng `SELECT … FOR UPDATE SKIP LOCKED` theo thứ tự `id`, chờ NATS xác nhận từng sự kiện rồi mới đánh dấu `published_at` trong cùng giao dịch, nên tăng `replicas` không làm các bản tranh nhau phát; relay chết sau khi NATS xác nhận nhưng trước khi đánh dấu thì sự kiện được phát lại, và `Nats-Msg-Id` cùng `inbox` chặn trùng. Hai bản relay có thể phát hai sự kiện của cùng một thực thể theo thứ tự đảo, nên mọi sự kiện mang `version` của thực thể và consumer bỏ qua sự kiện cũ hơn trạng thái đang có (§14.8). Relay thức dậy bằng `LISTEN/NOTIFY`, quét lại mỗi giây phòng mất thông báo. Dòng đã phát **được giữ 7 ngày** để phát lại khi mất volume NATS (Plan 3 §11), rồi job xoá.
- **Consumer idempotent**: ghi `event_id` vào `inbox` trong cùng giao dịch với hiệu ứng → nhận lại cũng không xử lý hai lần; `inbox` giữ 8 ngày (dài hơn outbox). Hiệu ứng nằm ngoài DB (gửi email, push, xoá file trên R2, xoá cache CDN) không nằm trong giao dịch được: consumer ghi trạng thái việc đó vào DB trước (`pending` → `done`), gửi kèm khoá chống trùng nếu nơi nhận hỗ trợ (ví dụ header idempotency của nhà cung cấp email), và chỉ làm những việc lặp lại vô hại (xoá một file hai lần không sao).
- Lỗi lặp lại → chuyển sang subject "thư chết" (dead letter) + cảnh báo; có công cụ phát lại.
- Mọi sự kiện có schema Zod trong `contracts`; CI kiểm tra tương thích ngược.
- **KV cho cấu hình** (Plan 3 §13.5): bucket `cfg`, `feat`, `uprefs` (giữ bản mới nhất của mỗi khoá, lưu file) và `svcstat` (hạn sống 60 s). Mọi service dùng chung **một account NATS**, mỗi service một user có credential riêng; quyền ghi theo subject: `cfg`, `feat`, `uprefs` chỉ user của `settings` được ghi, service khác chỉ đọc phần mình cần; `svcstat` mỗi service chỉ ghi khoá `svcstat.<service>.>` của chính nó. Ma trận quyền NATS nằm trong `ops/nats/` và có test (một service thử ghi sai chỗ phải bị từ chối).
- Cấu hình stream, consumer và KV nằm trong `ops/nats/`, áp dụng bằng script lúc deploy. NATS không sao lưu; mất volume thì dựng lại từ `ops/nats/` và phát lại outbox (Plan 3 §11).

## 7. Online/presence, đang gõ, đã xem, đồng bộ — làm sao không kéo sập hiệu năng

### 7.1. Các ông lớn đã gặp vấn đề gì
- **Slack (2017)**: phát mọi thay đổi online cho mọi client khiến lưu lượng bùng nổ ở workspace lớn. Họ chuyển sang **đăng ký presence**: client chỉ đăng ký nhận online của những người **đang hiển thị trên màn hình**, sự kiện được **gộp theo lô**, và từ cuối 2017 presence chỉ gửi khi đã đăng ký.
- **Discord**: với server lớn, không gửi online của mọi thành viên; danh sách thành viên được tải lười, chỉ gửi trạng thái cho phần danh sách đang nhìn thấy.
- **WhatsApp**: "online/lần cuối truy cập" chỉ lấy khi mở cuộc trò chuyện; có cài đặt ẩn (ẩn của mình thì cũng không thấy của người khác).
- **Telegram**: đồng bộ bằng số thứ tự cập nhật theo người dùng (`pts`) + `getDifference` khi hụt.

### 7.2. Thiết kế presence
- Kết nối WebSocket gửi heartbeat mỗi 25 s; `presence:{user}` trong Valkey có TTL 60 s.
- **Không phát cho tất cả bạn bè.** Client gửi `presence.sub([userIds])` cho những người đang hiển thị (danh sách chat đang thấy, đầu hộp thoại, danh sách thành viên đang cuộn tới), tối đa 50 người/kết nối (một màn hình hiếm khi hiện quá 50 người; bản trước 200); rời màn hình thì huỷ.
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
| `rl:{action}:{key}` | counter | theo cửa sổ | Rate limit chung (mất khoá thì còn trần trong process, Plan 3 §5.13) |
| `match:q:{school}` | sorted set | — | Hàng chờ ghép đôi |
| `loc:{user}` | hash | 15 phút | Vị trí mới nhất |
| `hll:active:{school}:{yyyymmdd}` | HyperLogLog | 40 ngày | Đếm người dùng hoạt động theo ngày/tuần/tháng (Plan 3 §10) |

Giới hạn bộ nhớ cứng, chính sách `allkeys-lru`: **mọi khoá đều có thể bị đuổi**, nên Valkey chỉ chứa dữ liệu mất vẫn đúng. Danh sách phiên bị thu hồi không nằm ở đây (Plan 3 §4.2; bản v0.5 đầu có khoá `revoked:{session}`, đã bỏ), bộ đếm chống dò mật khẩu cũng không (bảng `auth_throttle` của `identity`, Plan 3 §4.1). Số đếm gộp ghi (`cnt`) mất thì dựng lại từ dữ liệu gốc (job đối soát hằng ngày, Plan 3 §12); HyperLogLog chỉ phục vụ thống kê, mất thì bảng điều khiển ghi rõ ngày bị thiếu. Đo hit rate và số khoá bị đuổi theo tiền tố khoá. Script Lua (rate limit, ghép đôi) được test tích hợp với đúng phiên bản Valkey chạy trên production.

## 9. Lưu trữ media: R2 + kho phụ miễn phí

### 9.1. Về việc gom nhiều tài khoản Cloudflare
**Không nên.** Điều khoản của Cloudflare cấm lách giới hạn sử dụng (circumventing usage limits). Nếu bị phát hiện, các tài khoản có thể bị khoá cùng lúc → **mất dữ liệu media**. Rủi ro này lớn hơn nhiều so với vài chục nghìn đồng tiết kiệm được.

### 9.2. Cách hợp lệ để dùng lâu dài gần như miễn phí
1. **Giảm dung lượng trước tiên** (hiệu quả nhất):
   - Không giữ ảnh gốc; cạnh dài tối đa 1600 px, WebP → ảnh trung bình ~150–250 KB.
   - Story, bài tự xoá, ảnh xem một lần **tự xoá** (vòng đời R2 làm lưới an toàn).
   - Video giới hạn 15 s, 720p.
   - Ước tính ở quy mô 1 trường sau khi áp dụng: **~3–5 GB dữ liệu lâu dài mỗi tháng** → 10 GB miễn phí đủ cho vài tháng đầu (và rất lâu khi mới có 5–10 người dùng).
2. **Nhiều kho thuộc các nhà cung cấp khác nhau** (hợp lệ): lớp `StoragePool` cho phép mỗi file ghi nhớ nó nằm ở kho nào; khi R2 gần đầy, file mới được ghi sang kho tiếp theo:
   - **Cloudflare R2**: 10 GB miễn phí, không tính phí tải xuống.
   - **Backblaze B2**: 10 GB miễn phí; tải xuống qua Cloudflare không mất phí băng thông. (Đề xuất dùng B2 cho **backup** trước, để backup nằm ở nhà cung cấp khác với media.)
   - **Oracle Cloud Always Free** có object storage miễn phí (cần kiểm tra hạn mức hiện tại trước khi dùng).
   - Ổ đĩa VPS làm kho cuối (không có CDN, chỉ dùng cho file ít truy cập).
3. **Khi vượt mức miễn phí**: R2 tính khoảng 0,015 USD/GB/tháng, tải xuống miễn phí → 50 GB ≈ 0,75 USD/tháng (~20.000đ). Ở thời điểm đó, trả tiền R2 thường **rẻ hơn công sức vận hành nhiều kho**.

### 9.3. Bucket
- `media-public`: ảnh của bài **công khai** (trừ bài hẹn giờ tự xoá), avatar, ảnh bìa, qua tên miền media có cache của Cloudflare. Khi xoá hoặc gỡ: xoá file rồi xoá cache theo URL (Plan 3 §5.11).
- `media-private`: mọi ảnh và video còn lại (bài trong trường, trong nhóm, cho người theo dõi; bài tự xoá; tin nhắn; story; ảnh xem một lần; ảnh `restricted`; bằng chứng của hồ sơ kiểm duyệt; file TKB; file xuất dữ liệu), chỉ truy cập bằng URL ký có hạn (mặc định 1 giờ, ảnh xem một lần 30 giây), không cache ở CDN.
- Tiền tố trong `media-private` (vòng đời của R2 tính từ lúc file được tạo, khai báo trong `ops/r2/lifecycle.json`): `uploads/` cho file vừa upload chưa xử lý (1 ngày); `ephemeral/2d/` cho story (2 ngày); `ephemeral/10d/` cho bài tự xoá và ảnh xem một lần (10 ngày, dài hơn hạn dài nhất 7 ngày cộng thời gian giữ thêm, Plan 3 §5.4); `evidence/` cho bằng chứng của hồ sơ kiểm duyệt, không có vòng đời, xoá theo hồ sơ (Plan 3 §5.17).
- v0.4 để story ở bucket công khai có cache: sai, vì story hết hạn vẫn có thể còn trong cache của CDN. Đã sửa.
- Tên file là chuỗi ngẫu nhiên 128 bit (không dùng UUIDv7 vì lộ thời điểm tạo). Không khử trùng lặp: mỗi nội dung một object riêng (Plan 3 §5.11). Gỡ, xoá hay chuyển sang giữ làm bằng chứng thì đổi khoá object ngay để URL ký đã cấp chết theo.
- R2 tính mỗi lượt đọc file là một thao tác loại B (gói miễn phí 10 triệu lượt/tháng; lượt đọc được CDN phục vụ từ cache thì không tính). Ở quy mô một trường ước tính vài triệu lượt mỗi tháng; theo dõi hằng tuần.
- Backup ở nhà cung cấp khác (B2).

## 10. Index và truy vấn nóng
- Feed: `posts (audience_key, id DESC)` (id là UUIDv7 nên sắp theo thời gian), lọc bằng điều kiện chung `expires_at IS NULL OR expires_at > now()` (Plan 3 §5.4); job dọn dùng index riêng `posts (expires_at) WHERE expires_at IS NOT NULL`.
- Hồ sơ: `posts (author_account_id, id DESC)`.
- Chat: `messages (conversation_id, seq DESC)`; danh sách chat: `conversation_members (user_id, last_message_at DESC)`.
- Đồng bộ: `user_events (user_id, pts)`.
- Tìm kiếm tiếng Việt: `unaccent` + `pg_trgm`, index GIN trên văn bản đã bỏ dấu.
- Gần trường: `places` index GiST trên `location`, truy vấn `ST_DWithin`.
- `pg_stat_statements` bật sẵn; CI chạy kiểm tra kế hoạch truy vấn (EXPLAIN) cho các truy vấn nóng trên dữ liệu mẫu.

## 11. Migration
- Drizzle-kit, mỗi service một lịch sử migration, nằm trong image của service đó.
- Quy tắc **mở rộng → di chuyển → thu hẹp**: một bản phát hành chỉ chứa migration mở rộng (thêm cột cho phép NULL hoặc có mặc định, thêm bảng, `CREATE INDEX CONCURRENTLY`); di chuyển dữ liệu chạy bằng job nền theo lô; thu hẹp (xoá cột, thêm ràng buộc chặt) ở bản phát hành sau, khi không còn image nào đọc cột cũ. Nhờ vậy image cũ chạy đúng trên schema mới, và quay lui ứng dụng không cần quay lui schema.
- **Hợp đồng chạy** (Plan 3 §9): manifest phát hành ghi database nào có migration; mỗi database chạy bằng user migration riêng (chủ schema), giữ khoá tư vấn của database đó trong lúc chạy; kết quả từng database ghi vào trạng thái của lần deploy; lỗi thì dừng trước khi cập nhật service nào, chạy lại thì bỏ qua database đã xong. Mỗi migration chạy trong giao dịch, trừ lệnh không chạy được trong giao dịch (`CREATE INDEX CONCURRENTLY`), lệnh đó đứng một mình và viết sao cho chạy lại được (`IF NOT EXISTS`).
- CI chạy migration trên DB trống và DB có dữ liệu mẫu, **nâng từ đúng schema của bản đang chạy trên production** (lấy từ manifest của bản phát hành trước), rồi chạy bộ test hợp đồng của **image cũ** trên schema mới để chứng minh quay lui được.
- Seed cho dev: 1 trường, 3 khối, 30 lớp, 10 CLB, 300 học sinh giả, bài viết, tin nhắn.

## 12. Cấu hình PostgreSQL khởi đầu (theo hồ sơ máy, dùng chung máy với các service)

Một cụm PostgreSQL, mỗi service một database và user riêng ở mọi hồ sơ. Chỉ các tham số bộ nhớ và kết nối đổi theo hồ sơ máy (Plan 1 §4.4), đặt trong `ops/env/profile-<m|l>.env`; durability, autovacuum, WAL và sao lưu giống nhau ở mọi hồ sơ; khối dưới là hồ sơ **M** (2 vCPU / 4 GB, thuê ban đầu):

```
# Bộ nhớ (hồ sơ M): dự trù ~680 MB lúc phục vụ tải (Plan 1 §4.4)
shared_buffers = 256MB
effective_cache_size = 1GB     # chỉ là ước lượng cho bộ lập kế hoạch truy vấn, không cấp phát; đặt theo bộ đệm đĩa thực còn lại
work_mem = 2MB                 # mỗi phép sắp xếp/băm; role hay truy vấn nào cần hơn thì đặt riêng, có số đo
hash_mem_multiplier = 2.0
maintenance_work_mem = 64MB    # migration, tạo index; chỉ một việc tại một thời điểm
autovacuum_max_workers = 2
autovacuum_work_mem = 24MB     # không để mặc định (= maintenance_work_mem cho mỗi worker)
max_parallel_workers_per_gather = 0   # truy vấn song song nhân bộ nhớ lên; quy mô này không cần
# Kết nối: theo ngân sách bên dưới
max_connections = 56          # đỉnh dự kiến ~40 kể cả lúc cập nhật lần lượt (bảng bên dưới)
superuser_reserved_connections = 3
idle_in_transaction_session_timeout = 30s
# WAL và sao lưu (RPO ≤ 15 phút, Plan 3 §11)
wal_level = replica
archive_mode = on
archive_command = 'pgbackrest --stanza=main archive-push %p'
archive_timeout = 300          # đẩy WAL ít nhất 5 phút/lần, kể cả lúc ít ghi
max_wal_size = 2GB
# Khác
random_page_cost = 1.1
password_encryption = scram-sha-256
shared_preload_libraries = 'pg_stat_statements'
log_min_duration_statement = 250ms
```
`statement_timeout` đặt theo user của từng service (`ALTER ROLE … SET statement_timeout = '5s'`); user chạy migration không bị giới hạn.

| Tham số | Hồ sơ M · 4 GB | Hồ sơ L · 6 GB |
|---|---|---|
| `shared_buffers` | 256MB | 384MB |
| `effective_cache_size` | 1GB | 2GB |
| `work_mem` | 2MB | 4MB |
| `maintenance_work_mem` | 64MB | 96MB |
| `autovacuum_work_mem` (× 2 worker) | 24MB | 32MB |
| `max_connections` | 56 | 72 |
| Dự trù RAM lúc phục vụ tải (Plan 1 §4.4) | ~680 MB | ~950 MB |

**Ngân sách bộ nhớ của PostgreSQL** (ước tính để đặt cấu hình, số đo thật ở P1 thay thế). Một phiên có thể dùng **nhiều lần** `work_mem` cùng lúc: mỗi phép sắp xếp một lần, mỗi phép băm `work_mem × hash_mem_multiplier`. Vì vậy đỉnh tính theo phiên có một sort và một hash, cộng phần riêng của phiên (~3 MB). Ví dụ hồ sơ M, 20 phiên chạy cùng lúc: 20 × (3 + 2 + 4) = 180 MB. Cộng `shared_buffers` 256 MB, autovacuum 2 × 24 MB, một việc bảo trì 64 MB và tiến trình nền ra ~600–700 MB. Bản trước ghi 30 × (4 + 3) = 210 MB cho phần phiên, thấp hơn thực tế; với cấu hình cũ, đúng công thức phải là 30 × (3 + 4 + 8) = 450 MB. Siết quá tay thì truy vấn tràn ra file tạm và vacuum chậm hơn, nên theo dõi `temp_bytes`, truy vấn chậm, tuổi giao dịch, độ trễ I/O, và chỉ tăng từng tham số khi có số đo.

**Ngân sách kết nối.** Pool nhỏ, mở kết nối khi cần, có thời hạn chờ pool và giới hạn hàng chờ; theo dõi thời gian chờ pool trước khi tăng. Ước tính: 100 request/giây, mỗi request 2 truy vấn, mỗi truy vấn giữ kết nối 25 ms, trung bình chỉ cần ~5 kết nối đang bận; phần còn lại là cho burst và cho từng service.

| Service | M | L |
|---|---|---|
| `content` | 6 | 8 |
| `messaging` | 5 | 6 |
| `community` | 4 | 5 |
| `identity` | 3 | 3 |
| `notification`, `moderation`, `settings` | 2 mỗi service | 2 mỗi service |
| `media` (API và worker) | 2 | 4 |
| `campus` (khi tới giai đoạn của nó) | 2 | 2 |
| **Cộng, mỗi service một bản** (chưa có `campus`) | **26** | **34** |
| Lúc cập nhật lần lượt (bản cũ và bản mới của **một** service cùng chạy; deploy agent kiểm tra còn đủ kết nối trước mỗi service, Plan 3 §9) | thêm 6 | thêm 8 |
| pgBackRest, exporter, migration, quản trị | ~8 | ~10 |
| **Đỉnh dự kiến / `max_connections`** | **~40 / 56** | **~52 / 72** |

`gateway`, `realtime`, `web` không kết nối DB. Tăng `replicas` của service nào thì tính lại pool; chỉ thêm **PgBouncer** (chế độ transaction) khi số kết nối thật hoặc số bản gây áp lực, và khi đó kiểm tra prepared statement cùng các tính năng phụ thuộc phiên. Cảnh báo khi số kết nối vượt 80% `max_connections` kéo dài 5 phút (đỉnh ngắn lúc cập nhật lần lượt đã nằm trong bảng); ba kết nối dành cho superuser không tính vào đỉnh. Staging trên runner GitHub chạy đúng cấu hình PostgreSQL của hồ sơ M (cùng file hồ sơ, Plan 3 §7.4). Sẽ hiệu chỉnh sau kiểm thử tải.

## 13. Dịch vụ đi kèm và chi phí

| Dịch vụ | Chi phí |
|---|---|
| VPS Linux (production, KVM, Ubuntu): **2 vCPU / 4 GB** lúc đầu (hồ sơ M); 4 vCPU / 6 GB (hồ sơ L) nếu bài nghiệm thu toàn trường trên 4 GB không đạt; lập kế hoạch 8 GB khi bật quét ảnh và video (Plan 1 §4.4) | Theo báo giá nhà cung cấp; thường rẻ hơn VPS Windows cùng cấu hình |
| VPS thuê theo giờ (diễn tập khôi phục hằng tháng, diễn tập chuyển máy, bài nghiệm thu tải trước mỗi lần mở rộng phạm vi) | Dưới 0,1 USD mỗi giờ; vài giờ mỗi tháng, thường dưới 1 USD/tháng |
| VPS Windows đang có | Không còn cần; huỷ được, trừ khi anh muốn giữ làm nơi diễn tập (Plan 3 §7.4) |
| Tên miền (dự kiến `lttcfs.xyz`) | ~300.000–400.000đ/năm; năm đầu thường rẻ hơn, xem kỹ **giá gia hạn** trước khi mua |
| Cloudflare Free (DNS, Tunnel, cache, WAF cơ bản) | 0đ |
| Cloudflare Turnstile (chống bot ở form đăng ký, đăng nhập) | 0đ, tối đa 20 widget |
| Cloudflare R2 | 0đ trong 10 GB lưu trữ, 1 triệu thao tác ghi và 10 triệu thao tác đọc mỗi tháng |
| Backblaze B2 (backup) | 0đ trong 10 GB |
| Email (SMTP tên miền hoặc SES/Brevo/Resend) | 0đ – vài nghìn đồng/tháng |
| Giám sát ngoài (UptimeRobot/Better Stack free) | 0đ |
| Grafana Cloud gói miễn phí | 0đ: 10.000 chuỗi metrics, 50 GB log và 50 GB trace mỗi tháng, giữ 14 ngày, 3 người dùng (Plan 3 §10) |
| GitHub (repo public) | 0đ: Actions trên runner chuẩn của GitHub miễn phí cho repo public, image trên GHCR hiện miễn phí, bảo vệ nhánh, CodeQL, secret scanning có sẵn. Không cần GitHub Pro. Nếu chuyển private: gói Free có hạn mức 12 USD/tháng (~2.000 phút), không có bảo vệ nhánh (Plan 3 §9) |
| Tailscale | 0đ |

## 14. Ma trận trường hợp biên

Mỗi dòng là một tình huống dễ bị bỏ sót. Cột "Xử lý" là hành vi bắt buộc; mỗi dòng sẽ thành ít nhất một test (Plan 6).

### 14.1. Tài khoản và đăng nhập
| Tình huống | Xử lý |
|---|---|
| Đăng nhập Google bằng email đã đăng ký bằng mật khẩu | Không tự gộp. Yêu cầu đăng nhập bằng mật khẩu một lần rồi mới liên kết Google (chống chiếm tài khoản qua email trùng) |
| Đổi email | Gửi OTP tới email mới; email cũ nhận thông báo kèm link huỷ trong 48 giờ |
| Đặt lại mật khẩu | Thu hồi mọi phiên khác; gửi thông báo |
| Tắt rồi bật lại xác minh OTP email (`auth.emailOtp`) | Tài khoản tạo trong lúc tắt được đánh dấu "chưa xác minh", bị yêu cầu xác minh ở lần đăng nhập kế tiếp nếu tính năng đang bật |
| Yêu cầu đặt lại mật khẩu nhiều lần | Link cũ hết hiệu lực khi có link mới; rate limit theo email và theo IP; luôn trả cùng một thông báo |
| Tắt `auth.google` khi có người chỉ đăng nhập bằng Google | Trước khi tắt, giao diện báo số tài khoản bị ảnh hưởng và cho gửi email báo trước; những người đó đặt mật khẩu bằng "Quên mật khẩu" (email đã được Google xác minh; email đặt lại mật khẩu cho tài khoản chỉ dùng Google cho đặt mật khẩu lần đầu, Plan 3 §4.1). Đăng nhập bằng Google sau khi trường đã tắt bị từ chối kèm hướng dẫn đó; luôn giữ ít nhất một tài khoản admin hệ thống đăng nhập bằng mật khẩu |
| Khôi phục DB từ bản sao lưu có trước lúc một tài khoản bị xoá | Bản khôi phục không có dòng nhật ký xoá đó, nên trước khi mở lại hệ thống, job đọc nhật ký xoá **trong bucket `ops-erasure` trên B2** (nằm ngoài bản sao lưu): xoá lại tài khoản đã xoá, đặt lại "chờ xoá" cho yêu cầu chưa tới hạn (§15). Test bằng bản sao lưu cũ hơn lần xoá |
| Admin hoặc mod mất thiết bị xác thực hai bước | Dùng mã khôi phục; hết mã thì một admin hệ thống khác gỡ sau khi xác minh trực tiếp ngoài hệ thống, ghi nhật ký kiểm toán; trong lúc chờ, tài khoản chỉ có quyền người dùng thường |
| Đổi handle | Handle cũ bị giữ 30 ngày (tránh người khác chiếm để mạo danh); mention cũ vẫn trỏ đúng người vì lưu theo id |
| Xoá tài khoản | Trạng thái "chờ xoá" 30 ngày (đăng nhập lại để huỷ) → phát `identity.user.erased.v1` → **mỗi service tự xoá/ẩn danh hoá dữ liệu của mình** (bài viết xoá, bình luận thành "Người dùng đã xoá", tin nhắn trong hội thoại của người khác giữ nội dung nhưng ẩn danh người gửi, confession giữ nhưng xoá liên kết tác giả) → mỗi service báo đã xong, có job đối soát; bản đang giữ làm bằng chứng cho hồ sơ còn mở chỉ bị xoá khi hồ sơ đóng (§15) |
| Bị khoá tài khoản khi đang online | Thu hồi phiên ngay (`sessions.revoked_at` + sự kiện, danh sách thu hồi trong RAM của gateway và `realtime`, Plan 3 §4.2), `realtime` đóng kết nối, client về màn hình thông báo |
| Có người dò mật khẩu đúng lúc Valkey khởi động lại hoặc bị đầy | Bộ đếm chống dò nằm trong bảng `auth_throttle` của `identity`, không ở Valkey, nên vẫn bắt Turnstile và chờ tăng dần như thường; giới hạn tần suất chung còn trần trong process. Không đọc được bộ đếm thì đường mật khẩu từ chối, đăng nhập Google vẫn chạy (Plan 3 §4.1, §5.13) |
| Kẻ xấu cố tình nhập sai để khoá tài khoản của người khác | Không khoá cứng tài khoản: vượt ngưỡng chỉ bắt Turnstile và chờ tăng dần có trần; đếm riêng theo nguồn nên nguồn của kẻ xấu bị chặn trước (Plan 3 §4.1) |
| Lách lệnh cấm bằng tài khoản mới | Rate limit tài khoản mới, đánh dấu theo thiết bị/IP băm, mod thấy liên kết nghi vấn (không tự khoá) |
| Đăng nhập trên quá nhiều thiết bị | Giới hạn N phiên; vượt thì phiên cũ nhất bị thu hồi |
| Hai tab cùng làm mới token, hoặc mất response của lần làm mới | Trong cửa sổ ân hạn 30 s, token vừa bị thay vẫn nhận được, server trả lại đúng token hiện tại thay vì xoay thêm (bảng quy tắc ở Plan 3 §4.2); quá cửa sổ thì coi là đánh cắp |

### 14.2. Trường, nhóm, năm học
| Tình huống | Xử lý |
|---|---|
| Lên lớp mỗi năm học | Nhóm lớp gắn năm học; cuối năm, lớp cũ chuyển "lưu trữ" (chỉ đọc), thành viên được mời vào lớp mới; tag "12A1" cập nhật theo năm |
| Ra trường | Tag "Cựu học sinh", rời các nhóm lớp đang hoạt động, giữ tài khoản và bài viết |
| Chuyển trường | Đổi trường chính; rời nhóm trường cũ (bài cũ ở lại); quyền theo trường cũ bị thu hồi ngay |
| Chủ nhóm rời nhóm hoặc xoá tài khoản | Bắt chuyển quyền chủ trước khi rời; nếu tài khoản bị xoá thì quyền chủ chuyển cho quản trị cao nhất, không có thì cho mod trường |
| Xoá nhóm | Ẩn ngay; xoá thật sau 30 ngày; bài viết trong nhóm bị xoá theo; thông báo cho thành viên |
| Xoá một role đang được gán | Thành viên mất các quyền từ role đó ngay; ghi đè quyền tham chiếu role đó bị xoá theo |
| Đổi quyền khi người dùng đang thao tác | Cache quyền (trong process và Valkey) bị xoá theo sự kiện, thường dưới 1 s, chậm nhất 5 s (§4.6); thao tác ghi và đường đọc nhạy cảm kiểm tra lại tại service sở hữu dữ liệu; cache feed và tập khoá người xem của người đó bị xoá cùng lúc; kết nối WebSocket huỷ các đăng ký không còn quyền (Plan 3 §5.6). Test: request kế tiếp, socket đang mở, feed đã cache, Valkey khởi động lại |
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
| Story, bài tự xoá bị báo cáo rồi hết hạn; bài bị báo cáo rồi bị tác giả xoá | Người dùng không thấy nữa; mod đang xử lý hồ sơ vẫn xem được bản giữ làm bằng chứng; hồ sơ đóng thì xoá theo §15 (Plan 3 §5.17) |
| Báo cáo gửi sát giờ hết hạn | Báo cáo chỉ được nhận sau khi service sở hữu nội dung đã gắn giữ bằng chứng (gọi đồng bộ, Plan 3 §5.17); job dọn không bao giờ xoá bản ghi đang được giữ. Nội dung đã bị xoá cứng thì báo cáo vẫn được nhận, ghi "nội dung không còn" |
| Số đếm lệch do gộp ghi | Job đối soát định kỳ đếm lại từ bảng gốc cho bài có hoạt động |
| Phân trang khi có bài bị xoá giữa chừng | Phân trang con trỏ theo id nên không lặp/không sót; bài bị xoá đơn giản không trả về |
| Chỉnh sửa bài | Lưu lịch sử; thông báo đã gửi không đổi nội dung; bài bị báo cáo thì mod xem đúng phiên bản người báo cáo đã thấy (ghim trong `content_holds`) |
| Đăng "với tư cách" trang tổ chức rồi bị rút quyền quản lý | Bài vẫn thuộc trang (`author_account_id`), `actor_user_id` vẫn ghi người đã đăng; người đó không sửa/xoá được nữa, kiểm tra tại thời điểm ghi theo bảng ở §4.2 |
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
| Thời gian đăng chính xác làm lộ tác giả | Hiển thị thời gian làm tròn; API, link, con trỏ, sự kiện realtime và push chỉ mang `public_id` ngẫu nhiên, không mang UUIDv7 (UUIDv7 chứa thời điểm tạo); thời điểm chính xác chỉ có trong DB. Ai đang mở feed vẫn thấy confession xuất hiện lúc nào; trường cần mạnh hơn thì bật đăng sau khoảng ngẫu nhiên (Plan 3 §5.3) |
| Confession và bài thường của cùng một người dùng cùng một ảnh | Hai object khác nhau (không khử trùng lặp), không có gì nối hai bài với nhau |
| Số #CFS khi confession bị xoá | Số không tái sử dụng (lỗ hổng trong dãy số là bình thường) |
| Trường bật "duyệt trước" giữa chừng | Áp dụng cho confession gửi sau thời điểm bật |

### 14.5. Chặn, tắt tiếng, quyền riêng tư
| Tình huống | Xử lý |
|---|---|
| Hai người chặn nhau nhưng cùng một nhóm lớp | Không thấy bài/bình luận của nhau trong nhóm (hiện "Nội dung từ người bạn đã chặn" có thể bấm xem); không mention, không nhắn tin |
| Người bị chặn đang ở trong chat nhóm chung | Vẫn ở nhóm; tin của họ bị thu gọn với người chặn |
| Tài khoản riêng tư | Bài chỉ người theo dõi được duyệt mới xem; đổi từ công khai sang riêng tư không ảnh hưởng bài trong nhóm; người đang theo dõi từ trước vẫn giữ, người mới phải xin theo dõi. Hiệu lực ngay ở API (đường đọc kiểm tra cài đặt riêng tư), rồi mới đổi phạm vi bài cũ, chuyển ảnh và xoá cache CDN (Plan 3 §13.4) |
| Ẩn trạng thái online | Có đi có lại: ẩn của mình thì không thấy của người khác |

### 14.6. Media
| Tình huống | Xử lý |
|---|---|
| Upload xong nhưng không đăng bài | File "mồ côi" bị xoá sau 24 giờ (vòng đời của tiền tố `uploads/` cho file gốc, job đối soát cho bản đã xử lý) |
| Cùng một ảnh được đăng ở nhiều bài | Mỗi bài một object riêng, không khử trùng lặp (Plan 3 §5.11): đổi phạm vi, hết hạn hay xoá một bài không ảnh hưởng bài kia |
| Ảnh HEIC từ iPhone | Client nén lại thành JPEG/WebP trước khi upload; server từ chối định dạng không hỗ trợ với thông báo rõ |
| Ảnh xoay sai | Xoay theo EXIF rồi mới xoá EXIF |
| File giả đuôi | Kiểm tra magic bytes, không tin đuôi file hay `Content-Type` |
| Ảnh bị bộ quét đánh dấu nhầm | Người đăng bấm "Yêu cầu xem xét lại" → vào hàng đợi mod; trong lúc chờ, mức hiện tại giữ nguyên |
| Người đăng tự gỡ đánh dấu nhạy cảm mà bộ quét hoặc mod đã đặt | Không cho phép: người đăng chỉ được nâng mức, không được hạ |
| Bộ quét lỗi hoặc quá tải | Thử lại; sau 3 lần đặt `scan_status = failed`: ảnh bị che với **mọi** người xem, kể cả người đã tắt cảnh báo, kèm "Ảnh chưa được kiểm tra", vào hàng đợi mod (Plan 3 §5.16) |
| Upload file khác với dung lượng đã khai, hoặc upload đè sau khi đã báo xong | R2 từ chối vì dung lượng nằm trong chữ ký; worker kiểm tra lại ETag và dung lượng thật, khác thì bỏ (Plan 3 §5.11) |
| Ảnh "bom giải nén" (file nhỏ, giải mã ra ảnh cực lớn) hoặc video dài, độ phân giải lạ | Từ chối trước khi giải mã: giới hạn megapixel, `ffprobe` kiểm tra thời lượng, độ phân giải, codec; mỗi job có thời hạn (Plan 3 §5.11) |
| Upload lại ảnh đã bị xoá vì vi phạm (kể cả đã đổi kích thước) | Chặn ngay nhờ `media_blocklist` theo hash nội dung và pHash |
| Ảnh nhạy cảm làm avatar hoặc ảnh bìa | Từ chối khi upload nếu bộ quét chấm từ `sensitive` trở lên; nếu lọt qua và bị báo cáo, mod gỡ |
| Ảnh nhạy cảm trong link chia sẻ, trang SEO, push | Không bao giờ dùng làm `og:image`, ảnh thu nhỏ trong push hay thông báo |
| Người dùng tắt cảnh báo, rồi trường khoá `safety.sensitive.warn` ở trạng thái bật | Khoá của trường thắng; lựa chọn của người dùng được giữ nhưng không có hiệu lực, công tắc hiện khoá kèm dòng giải thích; trường gỡ khoá thì lựa chọn cũ có hiệu lực lại |
| Trường tắt `safety.restricted.hideUntilReviewed` | Ảnh `restricted` hiện như `sensitive` với cảnh báo rõ hơn, không bao giờ tự hiện, vẫn vào hàng đợi mod (Plan 3 §5.16) |
| Ảnh công khai đã xoá nhưng còn trong cache của CDN | Xoá cache theo URL ngay sau khi xoá file, có thử lại; ảnh riêng tư không qua cache, và khi bị gỡ thì object đổi khoá nên URL ký đã cấp chết ngay |
| Link ảnh của nhóm lớp (URL ký) bị chép ra ngoài | Ai có link cũng mở được tới khi URL hết hạn (tối đa 1 giờ, và không quá hạn của nội dung); không thu hồi sớm hơn được trừ khi gỡ nội dung |
| Bài đổi phạm vi từ công khai sang riêng | Chuyển file sang `media-private`, xoá cache của URL công khai cũ |
| Ảnh `restricted` trong tin nhắn hoặc ảnh xem một lần | Người nhận thấy "Ảnh đang chờ kiểm duyệt"; ảnh xem một lần không bị tính là đã xem |
| Người xem bấm "Xem ảnh" rồi lướt đi | Lựa chọn chỉ giữ trong phiên xem màn hình đó; quay lại thấy màn che như cũ |
| Kho R2 gần đầy | Cảnh báo ở 80%; StoragePool chuyển file mới sang kho kế tiếp |

### 14.7. Nhắn tin và đồng bộ
| Tình huống | Xử lý |
|---|---|
| Gửi lại tin khi mạng chập chờn | Khoá duy nhất `(sender_id, client_message_id)` trên toàn bảng (bảng chưa phân vùng, §5) → server trả lại tin đã có, không tạo bản trùng, kể cả qua nửa đêm cuối tháng |
| Mở ảnh xem một lần nhưng mất response hoặc ảnh tải lỗi | Trong 60 s sau lần mở đầu, đúng phiên đó xin lại được URL; sau đó hoặc từ thiết bị khác thì không (Plan 3 §5.4) |
| Hai thiết bị cùng đọc | `last_read_seq` chỉ tăng, không giảm; các thiết bị đồng bộ qua `pts` |
| Offline lâu hơn thời gian giữ `user_events` (14 ngày) | Server trả "cần đồng bộ lại toàn bộ"; client tải lại danh sách hội thoại và trang tin mới nhất mỗi hội thoại |
| Thu hồi tin đã được đọc/đã có trong push | Thay nội dung bằng "Tin nhắn đã thu hồi" ở mọi thiết bị; push đã hiện trên máy thì không thu hồi được (nói rõ); bản gốc giữ 30 ngày chỉ để xử lý báo cáo, người nhận vẫn báo cáo được tin đã thu hồi |
| Người nhận muốn báo cáo ảnh xem một lần đã xem | Báo cáo được trong 24 giờ sau khi xem (file còn giữ nhưng không ai lấy lại được URL); quá 24 giờ thì chỉ báo cáo được người gửi |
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
| Migration chạy giữa lúc đang có traffic | Chỉ migration mở rộng (§11); thay đổi khoá bảng lớn chạy ngoài giờ cao điểm, có ghi chú review |
| Migration của database thứ ba lỗi sau khi hai database đầu đã chạy xong | Dừng trước khi cập nhật service nào; hai database đầu chỉ được mở rộng nên bản ứng dụng đang chạy vẫn đúng; sửa rồi chạy lại, bỏ qua database đã xong (§11) |
| Hai lần deploy chạy cùng lúc | Deploy agent giữ khoá file trên máy; mỗi database có khoá tư vấn khi chạy migration |
| Mất volume NATS khi còn sự kiện chưa xử lý | Dựng lại stream, phát lại outbox của 7 ngày, consumer bỏ trùng nhờ `inbox` (Plan 3 §11) |
| Khôi phục PostgreSQL về một thời điểm trong khi NATS còn sự kiện mới hơn | Xoá sạch stream, phát lại từ outbox đã khôi phục, dựng lại projection, xoá cache Valkey trước khi mở traffic (Plan 3 §11) |
| B2 gián đoạn lâu, WAL dồn trong `pg_wal` | Không bỏ WAL; cảnh báo theo độ trễ và dung lượng; vượt ngưỡng thì chuyển chỉ đọc; B2 trở lại thì sao lưu đầy đủ ngay (Plan 3 §11) |
| Giờ máy lệch | `chrony` trên máy chủ; mọi so sánh hết hạn dùng giờ của PostgreSQL |
| Cổng do Docker publish đi vòng qua tường lửa `ufw` | Stack không publish cổng nào ra Internet; CI chặn file stack có `ports:` mở ra ngoài; `verify.sh` quét cổng đang mở sau mỗi lần dựng máy |
| Chuyển máy: hai connector Cloudflare Tunnel cùng chạy nhưng trỏ về hai database khác nhau | Runbook chặn ghi ở máy cũ cả bằng cấu hình lẫn ở tầng database, xác nhận WAL cuối đã lên B2, khôi phục đúng tới đó, **tắt connector máy cũ rồi mới bật connector máy mới**; máy cũ chết hẳn thì đổi token của tunnel trước để nó không nối lại được khi sống lại (Plan 3 §11) |
| Trường hay nhóm muốn bật một tính năng chưa tới giai đoạn (ví dụ quét ảnh khi máy chưa ở hồ sơ L) | Tính năng bị khoá ở cấp hệ thống, giao diện hiện lý do; chỉ admin hệ thống mở khoá, sau khi máy đủ tài nguyên và bài nghiệm thu với tính năng bật đã đạt (Plan 1 §4.4) |
| Deploy giữa chừng thì RAM trống hoặc kết nối DB không đủ cho bản mới của service kế tiếp | Dừng tại service đó, các service đã cập nhật giữ bản mới (mọi bản tương thích ngược), báo anh kèm số đo; không tự chuyển sang `stop-first` (Plan 3 §9) |
| Production đổi schema sau khi bản phát hành đã qua `release-staging` (ví dụ bản sửa khẩn cấp chen vào) | Deploy agent so schema đang chạy với `source_schema` của manifest, khác thì dừng; bản đó phải qua `release-staging` lại (Plan 3 §9) |
| Staging dùng nhầm bí mật của production (gửi email thật, ghi vào bucket thật) | Bí mật tách riêng theo môi trường; staging dùng bucket và tunnel riêng; email ở staging chỉ gửi tới danh sách địa chỉ cho phép |
| Script có ký tự xuống dòng kiểu Windows (CRLF) chạy lỗi trong container Linux | `.gitattributes` ép LF; CI kiểm tra không có file CRLF trong repo |
| VPS Linux tự khởi động lại sau khi cài bản vá | Chỉ trong khung 3–5 giờ sáng Chủ nhật; Swarm tự chạy lại stack; cảnh báo nếu stack chưa khoẻ sau 5 phút |

### 14.9. Cấu hình và tính năng
| Tình huống | Xử lý |
|---|---|
| Hai admin sửa cùng một khoá cùng lúc | Ghi kèm `If-Match` theo version; người lưu sau nhận lỗi 409 kèm giá trị mới nhất để so lại |
| Cấp trên khoá một tính năng khi cấp dưới đã đặt giá trị khác | Giá trị cấp dưới được giữ nhưng không có hiệu lực; giao diện hiện "Đã bị khoá bởi …"; gỡ khoá thì giá trị cũ có hiệu lực lại |
| Nhập file YAML có khoá sai hoặc khoá mà phiên bản này chưa có | Không áp dụng gì; trả danh sách đầy đủ các dòng lỗi |
| Service bản cũ nhận khoá nó chưa biết | Bỏ qua khoá đó, không lỗi |
| Giá trị trong KV không qua được schema của service | Giữ giá trị trước đó, ghi cảnh báo; `settings` đối soát lại |
| `settings` ngừng chạy | Các service đọc giá trị trong RAM, vẫn chạy; chỉ tạm không sửa được |
| NATS mất dữ liệu KV | `settings` dựng lại từ DB khi khởi động và đối soát định kỳ; service chưa tải được cấu hình thì chưa báo sẵn sàng |
| Không đọc được cài đặt quyền riêng tư của một người | Dùng giá trị an toàn: coi là tài khoản riêng tư, ẩn online, chỉ bạn bè nhắn được |
| Đổi khoá "cần khởi động lại" | Hiện "Chờ áp dụng" cho tới lần deploy hoặc khởi động lại kế tiếp |
| Tắt duyệt bài, duyệt thành viên hoặc duyệt confession khi còn mục đang chờ | Mục đang chờ giữ nguyên trong hàng đợi; mod thấy nút "Duyệt tất cả" |
| Người dùng bật tài khoản riêng tư | Có hiệu lực ngay ở API: đường đọc bài của người đó kiểm tra cài đặt riêng tư, giá trị an toàn là riêng tư. Sau đó `content` nghe `settings.value.changed.v1`, đổi phạm vi các bài cũ sang `followers:{id}`, xoá cache feed; `media` chuyển ảnh sang `media-private`, xoá cache CDN; Cài đặt hiện tiến độ tới khi xong. Test: ngay sau khi bật, người lạ gọi API, mở link trực tiếp, đọc feed đã cache đều không thấy bài |
| Watch cấu hình bị đứt đúng lúc admin bật một công tắc khẩn | Khoá an toàn và công tắc khẩn cấp có `maxStaleSeconds`: đứt lâu hơn thì dùng giá trị an toàn; trang quản trị chỉ báo "đã áp dụng" khi mọi bản đã ghi phiên bản mới vào `svcstat` (Plan 3 §13.5) |
| Một lần đồng bộ cấu hình chậm ghi đè giá trị mới hơn | Không xảy ra: ghi KV bằng so-và-đổi, chỉ khi `version` mới lớn hơn; client bỏ qua `version` cũ hơn (Plan 3 §13.5) |
| Staging hoặc lúc diễn tập, DB lỡ có "gửi email" đang bật | `APP_ENV` ép tắt email và push ra ngoài, bất kể giá trị trong DB (Plan 3 §13.4) |
| Admin trường tắt một tính năng an toàn được khuyến nghị bật | Bắt nhập lý do, ghi lịch sử, admin hệ thống nhận thông báo; admin hệ thống có thể khoá lại ở cấp hệ thống |

## 15. Lưu giữ và xoá dữ liệu

Mỗi loại dữ liệu có thời hạn rõ ràng; các con số là config `retention.*` (Plan 3 §13.3). Job dọn chạy hằng ngày, riêng nội dung tạm (story, bài tự xoá, ảnh xem một lần) chạy mỗi phút (Plan 3 §5.4).

| Dữ liệu | Giữ bao lâu | Sau đó |
|---|---|---|
| Bài viết, bình luận người dùng tự xoá; tin nhắn đã thu hồi | Ẩn ngay; giữ 30 ngày để xử lý báo cáo | Xoá cứng |
| Nội dung bị mod gỡ | 180 ngày (để xử lý kháng nghị, xét tái phạm) | Xoá cứng; ảnh vi phạm giữ hash trong `media_blocklist` |
| Story, bài tự xoá, ảnh xem một lần | Đến hạn: story 24 giờ; bài tự xoá theo hạn người đăng chọn (tối đa 7 ngày); ảnh xem một lần 24 giờ sau khi xem, hoặc 7 ngày nếu không mở | Không ai xem được ngay khi hết hạn; bản ghi và file bị xoá thật **trong vòng 2 giờ sau hạn** (chờ 1 giờ cho báo cáo gửi sát giờ, Plan 3 §5.4); vòng đời R2 (2 ngày cho story, 10 ngày cho phần còn lại) làm lưới an toàn |
| Bằng chứng giữ cho hồ sơ kiểm duyệt (bản bị báo cáo, kể cả khi đã hết hạn, bị xoá hay thu hồi) | Đến khi hồ sơ đóng, kể cả khi tác giả xoá tài khoản | Không vi phạm: xoá ngay; có vi phạm: như dòng "Nội dung bị mod gỡ" |
| Liên kết tác giả confession (`anonymous_authorship`) | Bằng thời gian confession tồn tại | Xoá cùng confession; tài khoản bị xoá thì xoá liên kết (§14.1) |
| `user_events` (đồng bộ `pts`) | 14 ngày | Xoá |
| Thông báo trong app | 90 ngày | Xoá |
| Phiên đăng nhập đã hết hạn hoặc bị thu hồi | 30 ngày | Xoá |
| Mã OTP, link đặt lại mật khẩu | Đến khi dùng hoặc hết hạn, thêm 1 ngày | Xoá |
| Báo cáo, hồ sơ xử lý, xử phạt | 1 năm sau khi đóng | Ẩn danh hoá, chỉ giữ số liệu thống kê |
| Nhật ký kiểm toán (xem tác giả ẩn danh, đổi quyền, xử phạt) và lịch sử cấu hình | 2 năm | Xoá |
| Log ứng dụng trên Grafana Cloud | 14 ngày (giới hạn gói miễn phí) | Tự xoá |
| `email_log` | 30 ngày | Xoá; `email_suppressions` giữ lâu dài, chỉ chứa bản băm của email |
| File "Tải dữ liệu của tôi" | 7 ngày | Xoá |
| Tài khoản người dùng yêu cầu xoá | 30 ngày chờ (huỷ được) | Mỗi service xoá hoặc ẩn danh hoá (§14.1); id ghi vào `erasure_log` và bucket `ops-erasure` trên B2 |
| Nhật ký xoá trong bucket `ops-erasure` | Thời gian giữ bản sao lưu dài nhất (3 tháng) + 30 ngày, có khoá chống xoá | Tự hết hạn |
| Dòng outbox đã phát; `inbox` | 7 ngày; 8 ngày | Xoá |
| Bản sao lưu | Theo pgBackRest: 7 ngày, 4 tuần, 3 tháng | Tự hết hạn. Dữ liệu đã xoá còn trong bản sao lưu cũ tối đa 3 tháng; sau mỗi lần khôi phục phải chạy lại việc xoá theo nhật ký trong bucket `ops-erasure` (bản trong DB có thể đã bị tua ngược cùng bản sao lưu) |
