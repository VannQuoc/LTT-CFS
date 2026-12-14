# Email thông báo và quyền riêng tư F09

## Cài đặt email

`GET /api/settings/me/preferences` và `PUT /api/settings/me/preferences` dùng access token. Dùng phiên bản từ lần đọc gần nhất và giữ các giá trị muốn tiếp tục ghi đè. Ví dụ body ghi nhận email nhắc tên, tắt email bình luận và đặt giờ yên lặng. Múi giờ mặc định là UTC+7, quản trị viên đổi bằng `notification.quietUtcOffsetMinutes`.

```json
{
  "version": 4,
  "values": {
    "notification.email.mention": true,
    "notification.email.comment": false,
    "notification.quietHours": { "start": 22, "end": 7 },
    "privacy.allowMentions": "friends"
  }
}
```

Phản hồi `200` có `version: 5`, `values` và giá trị hiệu lực trong `effective`. Phiên bản đã thay đổi trả `409` với `current`. Email gửi theo sự kiện, mặc định tắt từng loại. Kênh yêu cầu `email.transport=resend`. Identity tra địa chỉ đã xác minh tại lúc gửi. Notification chỉ giữ mã người nhận, mã gửi, loại, thời điểm và mã bài nếu có để dọn khi bài bị xóa. Thư chứa liên kết `/feed` của ứng dụng và liên kết hủy nhận.

## Webhook

`POST /api/v1/email/resend/webhook` nhận JSON thô và các header `svix-id`, `svix-timestamp`, `svix-signature`. Ví dụ payload rút gọn.

```json
{ "type": "email.bounced", "data": { "to": ["fixture@example.test"] } }
```

Yêu cầu hợp lệ và yêu cầu phát lại đã ghi nhận trả `200 {"ok":true}`. Chữ ký sai hoặc quá hạn trả `400`. Gateway trả `429` khi vượt hạn mức theo IP. Identity lưu HMAC và lý do `bounce` hoặc `complaint`. Khi địa chỉ hiện tại bị chặn, `GET /api/identity/me` thêm `"emailDeliveryIssue": true` cho chủ tài khoản.

## Hủy nhận một chạm

```http
POST /api/v1/email/unsubscribe?token=<token-trong-thu>
Content-Type: application/x-www-form-urlencoded

List-Unsubscribe=One-Click
```

Có thể gửi trường tương đương bằng `multipart/form-data`. POST hợp lệ trả `204`, kể cả khi loại đó đã tắt. Token hết hạn hoặc bị sửa trả `400`. GET chỉ mở trang xác nhận. Tuyến dùng token ký theo người nhận và loại, thời hạn lấy từ `email.unsubscribe.ttlDays`.

## Quyền riêng tư

- `privacy.allowMentions` được Community kiểm tra mỗi lần Content phân giải nhắc tên. `everyone` yêu cầu cùng trường đang hoạt động, `mutuals` yêu cầu theo dõi lẫn nhau, `friends` yêu cầu đã kết bạn, `off` tắt. Chặn hai chiều vẫn được áp dụng.
- Registry kiểm tra kiểu và lưu được `privacy.guestbookFrom`, `privacy.profileVisits`, `privacy.privateBrowsing`, `privacy.showOnLeaderboard`, `privacy.showCohort`, `privacy.showListening` và `privacy.showLevel`. Việc áp dụng chờ lần lượt các luồng lưu bút, lượt ghé, bảng xếp hạng, trường dữ liệu khối/khóa trên hồ sơ, trạng thái nhạc và cấp độ.
