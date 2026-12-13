# Hồ sơ, liên kết chia sẻ và mã mời đăng ký

## Hồ sơ

`GET /api/community/me/account` đọc hồ sơ của phiên hiện tại. `PUT` cùng đường dẫn cập nhật các trường có mặt trong JSON. Ví dụ:

```json
{
  "displayName": "Minh Anh",
  "bio": "Thành viên câu lạc bộ sách",
  "avatarMediaId": "01900000-0000-7000-8abc-000000000011",
  "bannerMediaId": null,
  "socialLinks": [
    {"platform": "github", "url": "https://github.com/minh-anh", "visible": true}
  ]
}
```

Máy chủ trả 200 cùng hồ sơ đã cập nhật và `handleChangedAt`. Bỏ trường để giữ giá trị cũ. Truyền `null` để gỡ ảnh, hoặc `[]` để xoá danh sách liên kết. Tải ảnh trước với mục đích `avatar` hoặc `cover`. Gateway yêu cầu Media giữ ảnh đã xử lý của chính chủ. URL mạng xã hội dùng HTTPS và phải khớp chính xác tên miền được phép theo từng mạng. Mảng quyết định thứ tự hiển thị. Handle cũ được giữ theo `community.handle.reserveDays`, mặc định 30 ngày.

`GET /api/community/accounts/by-handle/minh_anh` đọc hồ sơ theo quyền của người đang đăng nhập. Cài đặt người dùng `privacy.profileVisibility` hỗ trợ `public`, `school` và `followers`, mặc định là `school`. Quyền cùng trường dựa trên tư cách thành viên đang hoạt động. Hai bên trong quan hệ chặn nhận 404. Hồ sơ của người khác trả `schoolId: null` và lọc liên kết theo `privacy.socialLinksVisibility` cùng cờ `visible`. Các giá trị của quyền xem liên kết là `public`, `signed_in` và `self`.

`GET /api/content/profiles/minh_anh/posts?limit=10` trả bài có tên mà người xem đang có quyền đọc. Dùng `nextCursor` cho trang kế tiếp. Khi hết, `nextCursor` là `null`.

```json
{"items": [], "nextCursor": null}
```

## Liên kết chia sẻ

Gửi `POST /api/community/guest-shares` bằng phiên người dùng. Các dạng yêu cầu:

```json
{"kind": "profile", "id": "01900000-0000-7000-8abc-000000000001"}
```

```json
{"kind": "post", "id": "01900000-0000-7000-8abc-000000000002"}
```

```json
{"kind": "place", "id": "01900000-0000-7000-8abc-000000000003", "schoolId": "01900000-0000-7000-8abc-000000000004"}
```

Với confession, truyền UUIDv4 công khai. Phản hồi 201:

```json
{"token": "KCnOBHD5eJ72FERTg6ix94cPTkFDCw_uGJ7elQsct0A", "expiresAt": "2026-12-18T06:00:00.000Z"}
```

Khách gọi `GET /api/community/guest-shares/{token}` không cần phiên. Phản hồi mang `X-Robots-Tag: noindex` và `Cache-Control: no-store`. Bản xem trước confession gồm nội dung, ID công khai và số confession khi trường bật `confession.publicWeb`. Ví dụ:

```json
{
  "kind": "post",
  "item": {
    "id": "0345dc14-54e6-40b8-9400-647ab5c1e660",
    "body": "Cảm ơn câu lạc bộ đã mở buổi đọc sách.",
    "author": null,
    "confessionNumber": 12
  }
}
```

Hồ sơ công khai trả thêm mảng `posts` theo `web.guest.freeViews`. Địa điểm trả tên, giá, giờ mở cửa và điểm tổng hợp. Chủ liên kết gọi `DELETE /api/community/guest-shares/{token}` để thu hồi. Token hết hạn, đã thu hồi hoặc tài nguyên hết quyền công khai trả 404. `web.guest.shareTtlHours` đặt hạn token. `web.guest.rateLimitPerMin` đặt trần lượt đọc theo IP.

## Mã mời đăng ký

`POST /api/v1/auth/signup-invites` nhận `{"schoolId":"01900000-0000-7000-8abc-000000000004"}`. Gateway kiểm tư cách thành viên trường, Identity kiểm trạng thái tài khoản và email đã xác minh. Phản hồi 201:

```json
{"code": "KCnOBHD5eJ72FERTg6ix94cPTkFDCw_uGJ7elQsct0A", "expiresAt": "2026-12-18T06:00:00.000Z"}
```

Truyền `inviteCode` vào yêu cầu `POST /api/v1/auth/register` cùng các trường đăng ký hiện có. Mã chỉ dùng một lần. Mã hết hạn, sai hoặc đã dùng trả 400 cho yêu cầu đăng ký. Khi tạo thành công, Identity trả 202 và tiếp tục xác minh email. Hạn mã và số mã còn trong kỳ được đặt bằng `auth.signupInvites.ttlHours`, `auth.signupInvites.userQuota` và `auth.signupInvites.schoolQuota`. Cấp hết hạn mức trả 409.

`auth.signupInvites.grantSchoolMembership` mặc định tắt. Khi bật ở thời điểm dùng mã, xác minh email phát sự kiện để Community cấp tư cách thành viên trường. Người mời phải còn là thành viên đang hoạt động của trường lúc xử lý. Sau khi sự kiện đến, `GET /api/community/me/memberships` hiển thị trường mới. Dữ liệu lớp và khối vẫn theo cơ chế hiện hành.

Trước khi bật cờ, áp dụng migration Identity `0019_signup_school_grants.sql`, Community `0013_group_discovery.sql` và cấp consumer NATS `community-signup-school`.
