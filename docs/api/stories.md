# Story và nội dung tạm

Các tuyến story yêu cầu phiên đăng nhập có quyền `OWN_SESSION`. Quản trị bật `release.stories`; video MP4 cần thêm `release.storyVideo`. Story của tài khoản cá nhân có thời hạn theo `retention.storyHours`. Mọi người xem đăng nhập được phép xem story `everyone`, trừ người bị chặn theo một trong hai chiều. Với `close_friends`, tác giả phải đưa người xem vào danh sách của mình.

## Đăng và xem

Xin phiếu `POST /api/media/tickets` với `{"purpose":"story","bytes":4096,"type":"image/png"}`. Upload lên URL của phiếu, gọi `POST /api/media/tickets/:id/complete` và đợi trạng thái `ready` từ `GET /api/media/assets/:id`.

Với video, trình duyệt nén trước khi tải lên. Tạo MP4 thường (một `moov` và một `mdat`), H.264 8-bit 4:2:0 progressive trong `avc1`, AAC-LC trong `mp4a` nếu có âm thanh. Mã hoá lại khung hình để loại metadata; bỏ tên tuỳ chỉnh, GPS, XMP, `udta`, `meta`, `©xyz`, `loci` và dữ liệu người dùng. Media chỉ kiểm tra, lưu nguyên video hợp lệ. Dùng `video/mp4` và số byte thật khi xin phiếu. Mặc định giới hạn là 12 MiB, 15 giây, cạnh dài 1080 px, 60 fps trung bình và 8.000 kbit/s trung bình. Registry có các khoá `media.upload.maxVideoMB`, `media.upload.maxVideoSeconds`, `media.worker.maxVideoHeight`, `media.worker.maxVideoFps` và `media.worker.videoValidation`.

`GET /api/media/story-video-options` với `Authorization: Bearer <access-token>` trả cấu hình hiện hành từ bộ kiểm tra MP4. Gateway áp dụng cờ của trường khi người xem thuộc đúng một trường. Với nhiều trường hoặc chưa có trường, dùng cấu hình nền tảng. Phản hồi chỉ cache riêng theo phiên trong thời gian ngắn. Ví dụ khi tắt tải video:

```json
{"enabled":false,"maxBytes":12582912,"maxSeconds":15,"maxLongEdge":1080,"maxFps":60,"maxBitrateKbps":8000}
```

Trình duyệt tạo poster riêng và tải ảnh với `purpose: "story"`. Poster qua Sharp như ảnh story thông thường. Khi cả hai mục `ready`, gửi `POST /api/v1/stories` với ví dụ sau.

```json
{"mediaId":"03d7a8f5-7003-4d46-be27-2aacdf5ca490","posterMediaId":"f79c5b08-f77a-402b-8d5e-fab30a06ccf9","audience":"close_friends"}
```

`GET /api/v1/stories/:id/media` trả `{"url":"https://media.example/video","posterUrl":"https://media.example/poster"}` cho video có poster. Hai URL ký theo cùng hạn và quyền đọc story. Mục bị từ chối sau khi kiểm tra có `state: "rejected"`. Phiếu ngoài giới hạn hoặc story thiếu video/poster hợp lệ trả `p1.invalid_request` (400). Giữ nguyên luồng đăng ảnh với một `mediaId`. Bật `release.storyVideo` sau khi client gửi đủ cả video đã nén và poster.

Ví dụ `POST /api/v1/stories`:

```json
{
  "mediaId": "03d7a8f5-7003-4d46-be27-2aacdf5ca490",
  "audience": "close_friends",
  "overlay": {
    "text": "Đi học thôi",
    "style": "handwritten",
    "background": "pill"
  }
}
```

```json
{
  "id": "01900000-0000-7000-8000-000000000004",
  "authorId": "9b01130d-7378-40f0-a74e-d6241fe8e586",
  "mediaId": "03d7a8f5-7003-4d46-be27-2aacdf5ca490",
  "audience": "close_friends",
  "overlay": {
    "text": "Đi học thôi",
    "style": "handwritten",
    "background": "pill"
  },
  "createdAt": "2026-12-14T00:30:00.000Z",
  "expiresAt": "2026-12-15T00:30:00.000Z",
  "seen": false
}
```

`authorId` là mã tài khoản công khai. Kiểu chữ là `normal` (Thường), `rounded` (Tròn), `handwritten` (Viết tay), `highlight` (Nổi bật). Nền chữ là `none`, `pill` hoặc `color`.

Dải và chi tiết story có thể kèm `"author":{"accountId":"9b01130d-7378-40f0-a74e-d6241fe8e586","handle":"mai","displayName":"Mai","avatarMediaId":null}`. Chi tiết có thể kèm `"mediaType":"video"`. Mỗi lượt xem có thể kèm `profile` cùng dạng khi chủ story đọc danh sách. Chủ danh sách bạn thân có thể gửi `{"accountIds":["9b01130d-7378-40f0-a74e-d6241fe8e586"]}` để thay danh sách. Phản hồi đọc có thể kèm mảng `accounts` gồm các hồ sơ cá nhân.

`GET /api/content/post-options` dùng phiên đăng nhập và trả `{"expiryHours":{"hour":1,"day":24,"three_days":72,"week":168},"maxLength":2000,"maxImages":10}`. Cache riêng tư theo phiên. Thiết lập thời hạn cấp trường áp dụng khi xác định được trường của người xem.

Tin ảnh xem một lần có thể kèm `"viewOnceState":"unopened"`, `opened` hoặc `expired`. Mục hết hạn chỉ là dấu trong danh sách trước khi dọn và luôn có `mediaId:null`.

- `GET /api/v1/stories?cursor=<nextCursor>` trả `{"items":[{"authorId":"9b01130d-7378-40f0-a74e-d6241fe8e586","latestAt":"2026-12-14T00:30:00.000Z","unseen":true}],"nextCursor":null}`. `unseen` báo tác giả còn ít nhất một story chưa xem.
- `GET /api/v1/stories/authors/:id` trả `{"items":[…]}` theo thứ tự phát. `GET /api/v1/stories/:id` trả một story. `GET /api/v1/stories/:id/media` trả `{"url":"https://media.example/…"}` hoặc `{"url":null}` trong lúc chưa cấp được URL. Khi hết hạn hoặc thiếu quyền, tuyến trả 404.
- `POST /api/v1/stories/:id/views` nhận `{}` và trả `{}`. Lượt kế tiếp của cùng người xem giữ bản ghi đầu tiên. Chỉ tác giả gọi `GET /api/v1/stories/:id/viewers?cursor=<nextCursor>` để nhận `{"items":[{"userId":"39545dbc-e4b0-4701-94e2-f97c24203f7e","viewedAt":"2026-12-14T00:31:00.000Z"}],"nextCursor":null}`.
- `PUT /api/v1/stories/close-friends` thay danh sách bằng `{"userIds":["39545dbc-e4b0-4701-94e2-f97c24203f7e"]}` và trả `{}`. `GET /api/v1/stories/close-friends` trả danh sách của phiên hiện tại.
- `POST /api/v1/stories/:id/interactions` nhận `{"kind":"reply","clientMessageId":"62ebcf5d-46ca-4e01-bd1b-a29ea0577a74","text":"Đẹp quá!"}` hoặc `{"kind":"reaction","clientMessageId":"62ebcf5d-46ca-4e01-bd1b-a29ea0577a74","reaction":"love"}`. Trả `{"conversationId":"753f9f3c-ab05-4ec0-8793-95a8cf637f16","messageId":"826d65f6-a693-4664-9ddc-d99cd50f9802"}`. Messaging áp dụng chặn và quyền nhắn tin. Giữ nguyên `clientMessageId` khi thử lại.

## Bài tự xoá

Thêm `"expiry":"hour"` vào yêu cầu `POST /api/content/posts` khi tạo. Các giá trị là `hour`, `day`, `three_days`, `week`; registry quy định số giờ. Bài có danh tính có thể trả `"expiresAt":"2026-12-14T01:30:00.000Z"`. Bài ẩn danh giữ quy tắc làm tròn thời gian và ẩn tác giả. Bản sửa bài chỉ nhận nội dung chữ.

Ảnh của nội dung hết hạn nằm trong kho riêng. URL ký giới hạn theo hạn nội dung. Đúng hạn, các tuyến đọc trả kết quả rỗng hoặc 404. Sau thời gian đệm tiếp nhận báo cáo, job xoá bản ghi và file đủ điều kiện. Bản bằng chứng đã ghim nằm trong luồng kiểm duyệt riêng. Story dùng đích báo cáo `{"targetType":"post","targetId":"01900000-0000-7000-8000-000000000004"}`.

## Ảnh xem một lần

Bật `release.viewOnce`. Trong hội thoại trực tiếp đã chấp nhận, dùng phiếu media `view_once` và gửi `{"kind":"image","viewOnce":true,"mediaId":"03d7a8f5-7003-4d46-be27-2aacdf5ca490","clientMessageId":"62ebcf5d-46ca-4e01-bd1b-a29ea0577a74"}` tới tuyến gửi tin. Tin trả `viewOnce:true` và `mediaId:null`.

Người nhận gọi `POST /api/v1/messaging/conversations/:conversationId/messages/:messageId/open-once` với `{}` và nhận `{"url":"https://media.example/…"}`. Lần mở đầu khoá theo phiên. Cùng phiên có thể thử lại trong `messaging.viewOnce.retrySeconds`. URL chịu giới hạn `media.viewOnce.signedSeconds` và các mốc hết hạn. Đích báo cáo ảnh xem một lần dùng `targetType:"message"` và mã tin nhắn. `messaging.viewOnce.reportHours=0` bỏ khoảng giữ thêm cho báo cáo sau cửa sổ thử lại của phiên đầu.
