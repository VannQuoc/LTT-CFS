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
  "tree": [{"category":"email","label":"Email","groups":[
    {"group":"webhook","groupLabel":"Webhook","keys":["email.webhook.toleranceSeconds"]}
  ]}],
  "items": [{
    "key":"email.webhook.toleranceSeconds","section":"email","sectionLabel":"Email",
    "category":"email","group":"webhook","groupLabel":"Webhook","layer":"config",
    "label":"Cửa sổ chữ ký webhook","description":"Sai lệch đồng hồ tối đa của chữ ký Svix.",
    "schema":{"type":"integer","minimum":1,"maximum":300,"x-step":1},
    "default":300,"effective":300,"source":"default","scopes":["platform"],
    "unit":"giây","apply":"live","risk":"high","canEdit":true,"lockable":false,
    "readers":["identity"],"missingRequirements":[],"version":0,"override":null,"lockedBy":null
  }]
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
  "schools":[{"id":"64e7df32-b3d1-4b68-8c4c-b84afd564ebe","type":"school",
    "name":"THPT Lý Tự Trọng","flags":["VIEW_SPACE","MODERATE_REPORTS"]}],
  "groups":[],
  "accounts":[{"id":"0993c23a-abc5-4107-8f25-ad9544975322","type":"school_page",
    "name":"Trang trường","role":"editor"}],
  "nextCursor":null
}
```

Tuyến dùng `OWN_SESSION` và lấy tài khoản từ token. Trường cần `MANAGE_SCHOOL_SETTINGS` hoặc `MODERATE_REPORTS`. Nhóm cần quyền quản lý nhóm, vai trò hoặc không gian. `flags` là các quyền hiệu lực truy xuất qua Community. `accounts` có thể dùng làm đích `X-Act-As`, thao tác ghi kiểm tra quyền lại ở tuyến đích. Dùng `after` với `nextCursor` cho tới khi nhận `null`, kể cả khi trang hiện tại trống do lọc theo quyền.

## Khóa mới

| Khóa | Mặc định | Phạm vi |
|---|---|---|
| `email.senderAddress` | `null`, dùng địa chỉ triển khai cũ | Hệ thống |
| `email.notification.copy` | Tiêu đề và lời nhắc LTT Confession hiện có | Hệ thống |
| `email.webhook.toleranceSeconds` | 300 giây | Hệ thống |
| `email.notification.retryMs` | 1000 ms | Hệ thống |
| `email.notification.pollMs` | 1000 ms | Hệ thống |
| `email.notification.upstreamTimeoutMs` | 5000 ms | Hệ thống |
| `email.security.bypassSuppression` | Tắt | Hệ thống |
| `notification.push.vapidTtlSeconds` | 3600 giây | Hệ thống |
| `notification.push.origins` | `null`, dùng danh sách triển khai cũ | Hệ thống |
| `notification.push.contact` | `null`, dùng liên hệ triển khai cũ | Hệ thống |
| `notification.push.sendTimeoutMs` | 5000 ms | Hệ thống |
| `media.worker.sweepBatchSize` | 100 tài sản | Hệ thống |
| `media.worker.expiredGraceMinutes` | 60 phút | Hệ thống |
| `media.worker.retryMs` | 1000 ms | Hệ thống |
| `media.worker.pollMs` | 1000 ms | Hệ thống |
| `ops.settings.historyPageSize` | 25 bản ghi | Hệ thống |
| `ops.settings.reconcileMs` | 30000 ms | Hệ thống |
| `ops.serviceHttp.timeoutMs` | 5000 ms | Hệ thống |
| `community.group.spaceNames` | Công khai, Thành viên, Thông báo | Hệ thống |
| `community.group.rolePresets` | Mẫu vai trò hiện tại cho từng loại nhóm | Hệ thống |

Mẫu vai trò chỉ áp dụng cho nhóm tạo sau khi đổi. Số vai trong mỗi mẫu phải nằm trong `community.role.maxPerGroup`.

Mười bốn khóa `notification.email.<loại>` hiện có thêm giá trị ghi đè ở hệ thống. Mặc định gốc vẫn tắt. Tuỳ chọn cá nhân và hủy nhận một chạm được ưu tiên. Các khóa này không cho khóa giá trị ở cấp hệ thống.

## Rà soát dịch vụ và ngoại lệ

| Service | Điểm cấu hình đã đối chiếu |
|---|---|
| Content | Feed, hashtag, tìm kiếm, làm tròn thời điểm ẩn danh, giới hạn bản xem trước |
| Community | Hạn liên kết khách, giới hạn vai/thành viên, phân trang nhóm, danh sách host hồ sơ |
| Gateway | Hạn theo IP/người dùng, cache quyền và hạn chờ proxy |
| Identity | Hạn/quota mã mời, OTP, lưu trữ/xóa, Resend và thư giao dịch |
| Notification | Giờ yên lặng, tốc độ/batch, cấu hình đích và hạn Web Push |
| Campus | Thang điểm, bước chấm, làm tròn, độ trễ công bố và giới hạn bản đồ |
| Media | Loại ảnh cho phép, kích thước, đăng ký tải và dọn tài sản |
| Moderation | Hạn lưu bằng chứng, chu kỳ tác vụ và giới hạn hàng đợi |
| Settings | Kích thước tệp nhập, cỡ trang history, phạm vi và kiểm toán |
| Sample | Service mẫu, cấu hình kết nối và hợp đồng bản ghi |

- Thuật toán và kích thước khóa HMAC, SHA-256, ES256, P-256 là ràng buộc chữ ký và kiểm chứng giữa các bên.
- UUID rỗng, cờ quyền bigint, bộ mã trạng thái HTTP, phiên bản hợp đồng, định dạng thời gian và cận số phiên bản DB là bất biến trao đổi/schema.
- Mốc UTC và hệ số quy đổi giờ/phút/ngày định nghĩa đơn vị đã công bố, thay đổi chúng sẽ đổi nghĩa tham số.
- Host nội bộ, kết nối NATS/DB, secret, địa chỉ triển khai và số kết nối bootstrap vẫn thuộc lớp triển khai theo Plan 3 §13.1.
- URL hủy nhận, cách ký token và nút hủy dứt khoát nằm trong mẫu do máy chủ giữ để duy trì RFC 8058. Giới hạn chữ ký VAPID theo [RFC 8292 §2](https://www.rfc-editor.org/rfc/rfc8292.html#section-2).
- Loại và thứ tự của ba không gian bắt buộc là ràng buộc khởi tạo nhóm. Tên hiển thị đọc từ registry.
- Nội dung bắt buộc của thư giao dịch bảo mật giữ khuôn cố định để bảo toàn lời nhắc và liên kết xác thực.
