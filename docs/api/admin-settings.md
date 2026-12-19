# T16a · Cấu hình quản trị

## Đọc registry và cây

`GET /api/admin/settings/platform` cần `SYSTEM_ADMIN` và MFA theo chính sách. `GET /api/admin/settings/school/:id` dùng `MANAGE_SCHOOL_SETTINGS` ở đúng trường. Hai tuyến cũng nhận hậu tố `/registry` qua Gateway, cùng quyền và cùng xử lý. `GET /api/admin/settings/group/:id` dùng `MANAGE_GROUP`.

```http
GET /api/admin/settings/platform/registry
Authorization: Bearer <access-token>
```

Ví dụ một phần phản hồi `200`.

```json
{
  "tree": [
    {
      "category": "email",
      "label": "Email",
      "groups": [
        {
          "group": "webhook",
          "groupLabel": "Webhook",
          "keys": ["email.webhook.toleranceSeconds"]
        }
      ]
    }
  ],
  "items": [
    {
      "key": "email.webhook.toleranceSeconds",
      "section": "email",
      "sectionLabel": "Email",
      "category": "email",
      "group": "webhook",
      "groupLabel": "Webhook",
      "layer": "config",
      "label": "Cửa sổ chữ ký webhook",
      "description": "Sai lệch đồng hồ tối đa của chữ ký Svix.",
      "schema": {
        "type": "integer",
        "minimum": 1,
        "maximum": 300,
        "x-step": 1
      },
      "default": 300,
      "effective": 300,
      "source": "default",
      "scopes": ["platform"],
      "unit": "giây",
      "apply": "live",
      "risk": "high",
      "canEdit": true,
      "lockable": false,
      "readers": ["identity"],
      "missingRequirements": [],
      "version": 0,
      "override": null,
      "lockedBy": null
    }
  ]
}
```

`tree` tham chiếu mục theo `key`. Dùng JSON Schema của mục để hiển thị kiểu, cận, enum và các thuộc tính lồng nhau. `x-step` cho biết bước nhập số, `any` cho số thập phân tự do. `apply` phân biệt thay đổi trực tiếp và cần khởi động lại. `risk` cho biết mức rủi ro. Các trường cây mới là tùy chọn khi cập nhật cuốn chiếu.

## Cập nhật và kiểm tra lịch sử

```http
PUT /api/admin/settings/platform/values/email.webhook.toleranceSeconds
Authorization: Bearer <access-token>
If-Match: "0"
Content-Type: application/json

{"version":0,"mutation":{"action":"set","value":200,"reason":"Giảm cửa sổ xác minh webhook"}}
```

Ví dụ dữ liệu trong phản hồi lưu `200` là `{"version":1,"override":{"value":200,"locked":false}}`. Xem áp dụng bằng GET registry. Phiên bản cũ trả `409` và dữ liệu hiện tại. Giá trị ngoài schema hoặc sai cấp trả `400`. Lấy lịch sử qua `GET /api/admin/settings/platform/history?key=email.webhook.toleranceSeconds`. Mục lịch sử lưu `actorId`, `oldValue`, `override`, thời điểm và lý do.

Giá trị mặc định lấy từ registry. Khi không có khóa cấp trên, giá trị ghi đè ưu tiên từ hệ thống đến trường, nhóm rồi người dùng, trong các cấp mà khóa cho phép. Bản ghi khóa cấp trên thắng cấp dưới. Chế độ staging/drill tiếp tục áp dụng chốt môi trường. Bí mật chỉ có ở cấu hình triển khai.

## Phạm vi quản lý của tôi

```http
GET /api/community/me/management-scopes
Authorization: Bearer <access-token>
```

```json
{
  "schools": [
    {
      "id": "64e7df32-b3d1-4b68-8c4c-b84afd564ebe",
      "type": "school",
      "name": "THPT Lý Tự Trọng",
      "flags": ["VIEW_SPACE", "MODERATE_REPORTS"]
    }
  ],
  "groups": [],
  "accounts": [
    {
      "id": "0993c23a-abc5-4107-8f25-ad9544975322",
      "type": "school_page",
      "name": "Trang trường",
      "role": "editor"
    }
  ],
  "nextCursor": null
}
```

Tuyến dùng `OWN_SESSION` và lấy tài khoản từ token. Trường cần `MANAGE_SCHOOL_SETTINGS` hoặc `MODERATE_REPORTS`. Nhóm cần quyền quản lý nhóm, vai trò hoặc không gian. `flags` là các quyền hiệu lực truy xuất qua Community. `accounts` có thể dùng làm đích `X-Act-As`, thao tác ghi kiểm tra quyền lại ở tuyến đích. Dùng `after` với `nextCursor` cho tới khi nhận `null`, kể cả khi trang hiện tại trống do lọc theo quyền.

Người kiểm duyệt trường có thể nhận trường cùng các cờ kiểm duyệt trong phạm vi quản lý. Mở registry trường cần `MANAGE_SCHOOL_SETTINGS`, mở registry nhóm cần `MANAGE_GROUP` trên một nhóm, và mở registry hệ thống cần `SYSTEM_ADMIN` độc lập. Quyền kiểm duyệt bài và bình luận phục vụ luồng kiểm duyệt.

## Khóa mới

| Khóa                                   | Mặc định                                   | Phạm vi  |
| -------------------------------------- | ------------------------------------------ | -------- |
| `email.senderAddress`                  | `null`, dùng địa chỉ triển khai cũ         | Hệ thống |
| `email.notification.copy`              | Tiêu đề và lời nhắc LTT Confession hiện có | Hệ thống |
| `email.webhook.toleranceSeconds`       | 300 giây                                   | Hệ thống |
| `email.notification.retryMs`           | 1000 ms                                    | Hệ thống |
| `email.notification.pollMs`            | 1000 ms                                    | Hệ thống |
| `email.notification.upstreamTimeoutMs` | 5000 ms                                    | Hệ thống |
| `email.security.bypassSuppression`     | Tắt                                        | Hệ thống |
| `notification.push.vapidTtlSeconds`    | 3600 giây                                  | Hệ thống |
| `notification.push.origins`            | `null`, dùng danh sách triển khai cũ       | Hệ thống |
| `notification.push.contact`            | `null`, dùng liên hệ triển khai cũ         | Hệ thống |
| `notification.push.sendTimeoutMs`      | 5000 ms                                    | Hệ thống |
| `media.worker.sweepBatchSize`          | 100 tài sản                                | Hệ thống |
| `media.worker.expiredGraceMinutes`     | 60 phút                                    | Hệ thống |
| `media.worker.retryMs`                 | 1000 ms                                    | Hệ thống |
| `media.worker.pollMs`                  | 1000 ms                                    | Hệ thống |
| `ops.settings.historyPageSize`         | 25 bản ghi                                 | Hệ thống |
| `ops.settings.reconcileMs`             | 30000 ms                                   | Hệ thống |
| `ops.serviceHttp.timeoutMs`            | 5000 ms                                    | Hệ thống |
| `community.group.spaceNames`           | Công khai, Thành viên, Thông báo           | Hệ thống |
| `community.group.rolePresets`          | Mẫu vai trò hiện tại cho từng loại nhóm    | Hệ thống |

Mẫu vai trò chỉ áp dụng cho nhóm tạo sau khi đổi. Số vai trong mỗi mẫu phải nằm trong `community.role.maxPerGroup`.

Mười bốn khóa `notification.email.<loại>` hiện có thêm giá trị ghi đè ở hệ thống. Mặc định gốc vẫn tắt. Tuỳ chọn cá nhân và hủy nhận một chạm được ưu tiên. Các khóa này không cho khóa giá trị ở cấp hệ thống.

## Rà soát dịch vụ và ngoại lệ

### Bổ sung A1–A3

Các khoá `feed.followingAuthorsLimit`, `media.api.assetBatchLimit` ở platform; các khoá `community.academic.{yearStart,cohortBaseYear,graduatingGrade,gradePrefixes,joinPolicy,classListLimit}` ở platform/school. Tất cả áp dụng trực tiếp, có nhãn/diễn giải tiếng Việt, schema cận/enum và nhóm trong registry chung. Nhóm con `academic` hiển thị “Khối, khoá và lớp”. `privacy.schoolInfoVisibility` là lựa chọn riêng của người dùng; không phải quyền sửa settings của trường. Mặc định và ví dụ xem [Community](community.md#khối-khoá-và-lớp-a2), [feed](content-discovery.md#bảng-tin-đang-theo-dõi-a1), [Media](media.md).

Ngoại lệ mã cố định mới: `LIMIT 1` chọn một trường cho bản ghi học sinh đơn nhất; `LIMIT 2` phát hiện tên lớp không duy nhất (không phải cỡ trang). Các khối 10/11/12 và cận tên lớp trong hợp đồng/DB là bất biến schema; tháng/ngày và số 1 trong công thức năm tốt nghiệp là phép tính lịch. Mốc 1968, khối tốt nghiệp, tiền tố tên lớp, ranh giới năm học và cỡ trang đều đọc từ settings.

| Service      | Điểm cấu hình đã đối chiếu                                                         |
| ------------ | ---------------------------------------------------------------------------------- |
| Content      | Feed, hashtag, tìm kiếm, làm tròn thời điểm ẩn danh, giới hạn bản xem trước        |
| Community    | Hạn liên kết khách, giới hạn vai/thành viên, phân trang nhóm, danh sách host hồ sơ |
| Gateway      | Hạn theo IP/người dùng, cache quyền và hạn chờ proxy                               |
| Identity     | Hạn/quota mã mời, OTP, lưu trữ/xóa, Resend và thư giao dịch                        |
| Notification | Giờ yên lặng, tốc độ/batch, cấu hình đích và hạn Web Push                          |
| Campus       | Thang điểm, bước chấm, làm tròn, độ trễ công bố và giới hạn bản đồ                 |
| Media        | Loại ảnh cho phép, kích thước, đăng ký tải và dọn tài sản                          |
| Moderation   | Hạn lưu bằng chứng, chu kỳ tác vụ và giới hạn hàng đợi                             |
| Settings     | Kích thước tệp nhập, cỡ trang history, phạm vi và kiểm toán                        |
| Sample       | Service mẫu, cấu hình kết nối và hợp đồng bản ghi                                  |

- Thuật toán và kích thước khóa HMAC, SHA-256, ES256, P-256 là ràng buộc chữ ký và kiểm chứng giữa các bên.
- UUID rỗng, cờ quyền bigint, bộ mã trạng thái HTTP, phiên bản hợp đồng, định dạng thời gian và cận số phiên bản DB là bất biến trao đổi/schema.
- Mốc UTC và hệ số quy đổi giờ/phút/ngày định nghĩa đơn vị đã công bố, thay đổi chúng sẽ đổi nghĩa tham số.
- Host nội bộ, kết nối NATS/DB, secret, địa chỉ triển khai và số kết nối bootstrap vẫn thuộc lớp triển khai theo Plan 3 §13.1.
- URL hủy nhận, cách ký token và nút hủy dứt khoát nằm trong mẫu do máy chủ giữ để duy trì RFC 8058. Giới hạn chữ ký VAPID theo [RFC 8292 §2](https://www.rfc-editor.org/rfc/rfc8292.html#section-2).
- Loại và thứ tự của ba không gian bắt buộc là ràng buộc khởi tạo nhóm. Tên hiển thị đọc từ registry.
- Nội dung bắt buộc của thư giao dịch bảo mật giữ khuôn cố định để bảo toàn lời nhắc và liên kết xác thực.

### Rà toàn bộ backend T16b

Các khóa dưới đây dùng cấp hệ thống và áp dụng khi chạy. Cây và registry trả về nhãn, nhóm, kiểu, đơn vị và giới hạn của từng khóa.

| Service      | Khóa                                                                                             | Mặc định                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Identity     | `auth.hash.argon2Cost`                                                                           | 65536 KiB, 3 lượt, 4 luồng. Áp dụng khi tạo bản băm mới.                                               |
| Identity     | `auth.passwordReset.accountMaxRequests`                                                          | 1 yêu cầu mỗi địa chỉ trong `auth.passwordReset.resendSeconds`                                         |
| Identity     | `identity.erasure.scanMultiplier`                                                                | Quét tối đa gấp 2 lần cỡ lô                                                                            |
| Identity     | `email.notification.rateWindowSeconds`                                                           | 3600 giây cho `email.notification.maxPerHour`                                                          |
| Identity     | `email.webhook.maxRecipients`                                                                    | 50 địa chỉ mỗi payload                                                                                 |
| Gateway      | `auth.session.revocationHeartbeatFloorMs`, `auth.session.revocationReconnectMs`                  | Sàn heartbeat 500 ms, chờ kết nối lại 5000 ms                                                          |
| Gateway      | `community.permissions.gatewayRefreshAttempts`, `email.webhook.maxBodyBytes`                     | 2 lần đọc quyền, 65536 byte mỗi webhook                                                                |
| Community    | `community.handle.creationAttempts`                                                              | 5 lần thử cấp handle                                                                                   |
| Campus       | `campus.review.nameBatchSize`, `campus.jobs.batchSize`                                           | 500 tên công khai mỗi yêu cầu, 50 dòng mỗi lô bảo trì                                                  |
| Media        | `media.worker.blurhash`                                                                          | Cạnh ảnh xem trước 32 px, lưới 4 × 3                                                                   |
| Media        | `media.worker.webp`                                                                              | Chất lượng 80, alpha 100, mức nén 4                                                                    |
| Media        | `media.worker.native`                                                                            | 1 luồng, 0 MiB, 0 tệp và 0 mục cache                                                                   |
| Moderation   | `moderation.queue.urgentGuidance`                                                                | Lời nhắc liên hệ nhà trường khi có dấu hiệu tự hại hoặc nguy hiểm tới tính mạng                        |
| Notification | `notification.push.rateWindowSeconds`, `notification.push.batchSize`, `notification.push.pollMs` | 3600 giây cho `notification.push.maxPerHour`, 50 thông báo mỗi lượt, 1000 ms giữa các lượt             |
| Notification | `notification.quietUtcOffsetMinutes`                                                             | 420 phút so với UTC, áp dụng cho email và push                                                         |
| Notification | `notification.group.<loại>`                                                                      | Bật các khóa `comment`, `reply`, `reaction`, `mention`, `follow`. Tắt `friendRequest`, `friendAccept`. |
| Settings     | `ops.settings.importMaxDepth`, `ops.settings.reconcileBatchSize`                                 | 32 lớp YAML, 50 dòng mỗi lô đối soát KV                                                                |

Giá trị hiện hành của cửa sổ push cũng quyết định thời điểm dọn số liệu hạn mức. Khi kéo dài cửa sổ, hệ thống tích lũy dần các lượt mới vào cửa sổ dài hơn. Hạn theo ngày của Identity tính theo ngày UTC.

Đã đối chiếu thêm các giới hạn phân trang, thời gian lưu và cờ của Content, Moderation và service mẫu. Cây `services/` hiện có mười service. Realtime và chat chưa có service riêng.

### Hằng số giữ trong mã

Danh sách có giá trị, số lần dùng và lý do theo từng file nằm trong [danh mục ngoại lệ](../../tools/service-operational-exceptions.json). `test:arch` kiểm tra mọi cây `services/*/src`, gồm service thêm sau, đối với literal số, công tắc dạng chính sách và hạn hoặc thời gian SQL đã nhận diện. Các trường hợp giữ trong mã gồm:

- Kích thước entropy của token, độ dài khóa, nonce, tag, chữ số OTP, bit và mặt nạ TOTP/Base32, offset ZIP và pHash xác định dữ liệu đã phát hoặc đã lưu.
- Cờ quyền bigint, tập quyền rỗng, không gian và trạng thái bắt buộc, định dạng UUID, mã địa chỉ IP, nhóm bắt của regex, kích thước các biến thể Media và con trỏ cố định bảo toàn hợp đồng.
- Phiên bản HTTP/event/schema, mã trạng thái và lỗi nhà cung cấp, giới hạn địa chỉ email và token Turnstile, byte đầu khóa VAPID và cận cứng parser webhook bảo toàn tương thích wire.
- Hệ số giây/phút/giờ/ngày, epoch UTC và tỉ lệ heartbeat dưới ngưỡng mất hiệu lực bảo toàn ý nghĩa thời gian và chặn đọc quyền quá hạn.
- `LIMIT 0` xác minh schema, `LIMIT 1` kiểm tra tồn tại hoặc khóa một việc trong giao dịch, `LIMIT 2` phát hiện bản ghi seed bị trùng.
- Cận INT32, giá trị ban đầu của phiên bản, cột enum, chỉ số, ràng buộc và mặc định trong migration giữ tương thích cơ sở dữ liệu.
- YAML 1.2 tắt alias, merge và tag tuỳ biến để bản xem trước có cách diễn giải duy nhất và tránh khuếch đại dữ liệu.
- Mỗi thông báo quyết định giữ đối tượng và kết quả riêng. Cờ gộp áp dụng cho hoạt động tương tác được liệt kê phía trên.
- Giá trị 0/1 để đếm vòng lặp, cờ trạng thái chưa tải, kết quả kiểm tra và vị trí đối số CLI biểu diễn trạng thái hoặc cấu trúc dữ liệu.
- Realtime giữ mã đóng WebSocket và mã kết quả gửi của uWebSockets.js theo giao thức. Entropy vé, định dạng UUID thông báo và hệ số giây/KiB giữ tương thích với dữ liệu truyền và lưu.

### Biến môi trường triển khai

| Biến                                                                                   | Lý do                                                                                    |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `OUTBOX_BATCH_SIZE`, `OUTBOX_POLL_MS`                                                  | Điều phối hàng đợi phát sự kiện giữa các tiến trình.                                     |
| `CONSUMER_MAX_DELIVER`, `CONSUMER_RETRY_MS`, `WATCH_RETRY_MS`                          | Điều phối lượt gửi lại của consumer NATS và watcher mẫu.                                 |
| `DB_POOL_MAX`, `DB_POOL_MAX_WAITING`, `DB_POOL_TIMEOUT_MS`, `DB_POOL_IDLE_TIMEOUT_MS`  | Tài nguyên và thời hạn kết nối PostgreSQL của từng tiến trình.                           |
| `STARTUP_TIMEOUT_MS`, `SHUTDOWN_TIMEOUT_MS`, `SETTINGS_RECONCILE_MS`                   | Ngân sách vòng đời tiến trình và nhịp dự phòng khi Settings chưa đọc được DB.            |
| `APP_ENV`, `HTTP_HOST`, `HTTP_PORT`, `LOG_LEVEL`, `OTLP_TRACES_URL`                    | Chế độ vận hành, listener và quan sát theo môi trường.                                   |
| `WS_PORT`, `PUBLIC_ORIGIN`                                                             | Cổng WebSocket nội bộ và origin web do hạ tầng quản lý.                                  |
| `*_ORIGIN`, `*_URL`, `NATS_*BUCKET*`, thông số object storage và phạm vi proxy tin cậy | Địa chỉ và cấu trúc tài nguyên dùng để kết nối hạ tầng.                                  |
| `CAMPUS_ENABLED`, `MEDIA_ERASURE_ENABLED`, `CONTENT_MODERATION_RELEASE_ENABLED`        | Đăng ký consumer và bên tham gia xóa/xuất dữ liệu theo topology được cấp lúc triển khai. |
| Giá trị dự phòng địa chỉ gửi và dữ liệu VAPID công khai từ T16a                        | Tương thích cấu hình triển khai cũ cho đến khi có giá trị registry.                      |

CLI tác vụ dùng một kết nối DB trong tiến trình. Khóa mật mã, thông tin đăng nhập, token API và bí mật webhook nằm ở lớp môi trường bí mật.

### Danh sách quy tắc cộng đồng

`moderation.rules` có metadata tại cấp hệ thống và trường. Hệ thống cung cấp chín mục mặc định. Mỗi mục có `id` duy nhất, tiêu đề và mô tả tiếng Việt, `order`, `active`. Giữ nguyên mã khi sửa nội dung hoặc xếp lại. Tắt mục bằng `active: false` để giữ mã cho hồ sơ lịch sử.

```http
PUT /api/admin/settings/school/018f0000-0000-7000-8000-000000000001/values/moderation.rules
Authorization: Bearer <access-token>
If-Match: "0"
Content-Type: application/json

{"version":0,"mutation":{"action":"set","value":[{"id":"spam","title":"Tin rác","description":"Không đăng lặp hoặc quảng cáo gây phiền.","order":0,"active":true}],"reason":"Cập nhật quy tắc của trường","confirmed":true}}
```

Phản hồi `200` gồm `version` mới và `override.value` đã lưu. Danh sách của trường thay toàn bộ cấp hệ thống. Dùng `mutation.action: "delete"` để xóa giá trị ghi đè và kế thừa lại. Quản trị hệ thống chỉnh mặc định qua tuyến tương ứng dưới `/platform/values/moderation.rules`.

```http
GET /api/admin/settings/school/018f0000-0000-7000-8000-000000000001/history?key=moderation.rules
Authorization: Bearer <access-token>
```

```json
{
  "items": [
    {
      "layer": "config",
      "actorId": "018f0000-0000-7000-8000-000000000002",
      "requestId": "018f0000-0000-7000-8000-000000000003",
      "key": "moderation.rules",
      "version": 1,
      "oldValue": null,
      "oldLocked": false,
      "override": {
        "value": [
          {
            "id": "spam",
            "title": "Tin rác",
            "description": "Không đăng lặp hoặc quảng cáo gây phiền.",
            "order": 0,
            "active": true
          }
        ],
        "locked": false
      },
      "reason": "Cập nhật quy tắc của trường",
      "changedAt": "2026-12-14T00:00:00Z"
    }
  ],
  "nextCursor": null
}
```

Quyền ghi và lịch sử dùng cùng scope của Settings. Xem [cách đọc và gửi mã quy tắc](moderation.md#quy-tắc-cộng-đồng).

### Mặc định khám phá nhóm và mã mời vào trường

`community.group.defaultDiscoverability` và `community.group.defaultJoinPolicy` áp dụng khi tạo nhóm. Người quản lý sửa từng nhóm theo [API Community](community.md#khám-phá-và-chính-sách-tham-gia-t16d).

Bật cấp thành viên qua mã mời cho một trường bằng yêu cầu sau. Quản trị hệ thống dùng tuyến tương ứng dưới `/platform/values/` để đặt mặc định.

```http
PUT /api/admin/settings/school/01900000-0000-7000-8abc-000000000004/values/auth.signupInvites.grantSchoolMembership
Authorization: Bearer <access-token>
If-Match: "0"
Content-Type: application/json

{"version":0,"mutation":{"action":"set","value":true,"reason":"Duyệt cấp thành viên qua mã mời","confirmed":true}}
```

```json
{ "version": 1, "override": { "value": true, "locked": false } }
```
