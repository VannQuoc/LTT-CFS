# API nhắn tin

Gateway công bố `/api/v1/messaging`. Các tuyến dưới đây yêu cầu access token của chính người dùng. Bật `release.messaging` sau khi cấp service và migration. Phản hồi có `Cache-Control: no-store`.

Registry quản lý cỡ nhóm, tiêu đề, trang kết quả, hạn tắt tiếng và số tin trong yêu cầu qua `messaging.conversation.limits`. `messaging.receipt.flush` quản lý khoảng gộp, nhịp quét và cỡ lô. `messaging.message.maxLength`, `messaging.message.recallMinutes` và `messaging.retention.pollMinutes` đặt giới hạn nội dung, thời hạn thu hồi và chu kỳ dọn.

## Hội thoại và yêu cầu nhắn tin

```http
POST /api/v1/messaging/conversations
Authorization: Bearer <access-token>
Content-Type: application/json

{"type":"direct","accountId":"01900000-0000-7000-8000-000000000004"}
```

```json
{
  "id": "01900000-0000-7000-8000-000000000002",
  "type": "direct",
  "title": null,
  "peerId": "01900000-0000-7000-8000-000000000001",
  "updatedAt": "2026-12-14T00:00:00Z",
  "lastSeq": 0,
  "delivered": 0,
  "seen": 0,
  "unread": 0,
  "archived": false,
  "mutedUntil": null,
  "state": "outgoing"
}
```

Tạo nhóm bằng `{"type":"group","title":"Nhóm học","userIds":["01900000-0000-7000-8000-000000000001"]}`. Bạn bè vào ngay. Người lạ được vào hộp yêu cầu nếu `privacy.dmFrom` cho phép. Người nhận của chat 1-1 đọc được tin mở đầu. Lời mời nhóm chưa được nhận chỉ cho xem thông tin lời mời. `POST /conversations/:id/request` nhận `{"accept":true}` hoặc `{"accept":false}` và trả `{}`. Từ chối do quyền riêng tư và chặn dùng chung `403 p1.forbidden`.

`GET /conversations?limit=20&archived=false` trả `{"items":[],"nextCursor":null}` khi rỗng. Gửi lại `nextCursor` ở tham số `cursor` để đọc trang tiếp. `PATCH /conversations/:id` nhận `{"archived":true,"mutedUntil":"2026-12-15T00:00:00Z"}`. Dùng `mutedUntil:null` để bật tiếng. Thao tác trả `{}`. `POST /conversations/:id/leave` dừng nhận tin mới, giữ lịch sử đến lúc rời và trả `{}`.

## Gửi, đọc và thu hồi

```http
POST /api/v1/messaging/conversations/01900000-0000-7000-8000-000000000002/messages
Authorization: Bearer <access-token>
Content-Type: application/json

{"kind":"text","clientMessageId":"6d18cd47-dc9d-4361-bbbc-cde9ac092d3a","text":"Chào bạn"}
```

```json
{
  "id": "58f34572-1a0d-8f86-8bfa-2e22b7ee0970",
  "conversationId": "01900000-0000-7000-8000-000000000002",
  "seq": 1,
  "senderId": "01900000-0000-7000-8000-000000000003",
  "kind": "text",
  "text": "Chào bạn",
  "mediaId": null,
  "createdAt": "2026-12-14T00:00:01Z"
}
```

Giữ nguyên `clientMessageId` khi gửi lại. Server trả bản ghi cũ cùng `seq`. `GET /conversations/:id/messages?before=42&limit=20` đọc cũ hơn theo thứ tự giảm. `after=42` đọc mới hơn theo thứ tự tăng. Dùng `nextSeq` với cùng chiều. Người gửi dùng `POST /conversations/:id/messages/:messageId/recall` trong khoảng `messaging.message.recallMinutes`. Phản hồi trả tin với `kind:"recalled"`, `text:null` và `mediaId:null`. Bản lưu để xử lý báo cáo giữ theo `retention.withdrawnContentDays`.

Để gửi ảnh, gọi `POST /api/media/tickets` với `{"purpose":"message","bytes":4096,"type":"image/png"}`, tải lên theo URL và header trả về, rồi gọi `POST /api/media/tickets/:id/complete`. Khi ảnh sẵn sàng, gửi `{"kind":"image","clientMessageId":"6d18cd47-dc9d-4361-bbbc-cde9ac092d3a","mediaId":"01900000-0000-7000-8000-000000000004"}`. `GET /conversations/:id/messages/:messageId/image` trả `{"url":"https://media.example/…"}` khi còn quyền và ảnh đạt trạng thái hiển thị. Media chuyển ảnh thu hồi sang khóa riêng mới khi nhận sự kiện. URL đã cấp trước đó hết hiệu lực khi thao tác Media hoàn tất hoặc URL hết hạn.

Ảnh xem một lần có thể trả thêm `"viewOnceState":"unopened"`, `"opened"` hoặc `"expired"` theo người xem. Ví dụ sau khi hết hạn, tin trả `{"viewOnceState":"expired","mediaId":null,"text":null}` cùng các trường định danh. Client dùng trạng thái để hiển thị nút mở hoặc nhãn đã mở/hết hạn.

## Hồ sơ trong hội thoại

Khi mở chat từ hồ sơ, dùng `accountId` cho chat 1-1 hoặc `accountIds` cho nhóm, ví dụ `{"type":"group","title":"Nhóm học","accountIds":["01900000-0000-7000-8000-000000000004"]}`. Client cũ vẫn dùng được `userId` và `userIds`.

`GET /conversations/:conversationId` và danh sách có thể kèm `peer` cho chat 1-1, `members` cho nhóm và `participants` để đối chiếu `senderId`. Ví dụ giá trị của một mục trong map:

```json
{
  "01900000-0000-7000-8000-000000000001": {
    "accountId": "01900000-0000-7000-8000-000000000004",
    "handle": "bob",
    "displayName": "Bob",
    "avatarMediaId": null
  }
}
```

Map chỉ có các tài khoản cá nhân đang hoạt động trong hội thoại mà người xem được phép nhận diện. Hồ sơ công khai tiếp tục dùng các trường hiện hành.

## Biên nhận và sự kiện

`POST /conversations/:id/receipts` nhận `{"delivered":42,"seen":40}` và trả `{}`. Gửi lại số lớn nhất đã biết khi kết nối lại để bù biên nhận đang chờ ghi nếu replica khởi động lại. Mỗi replica giữ trị lớn nhất theo hội thoại và người dùng, rồi ghi theo nhịp gộp. PostgreSQL giữ biên nhận không giảm qua các replica. Người gửi đọc số đã ghi qua `GET /conversations/:id/receipts`, ví dụ `{"items":[{"userId":"01900000-0000-7000-8000-000000000001","seen":40,"delivered":42}]}`.

Outbox phát sự kiện tin mới, thu hồi, biên nhận và thay đổi hội thoại với định danh và số thứ tự. Realtime dùng tuyến SERVICE `GET /internal/v1/messaging/notification-recipients?messageId=…` để tra người nhận hiện có quyền, chưa nhận và còn bật âm báo. Xem [API Realtime](realtime.md) để kết nối WebSocket và đồng bộ `pts`.
