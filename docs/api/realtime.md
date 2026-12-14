# Kết nối thời gian thực v1

Gateway cấp vé cho tài khoản đang đăng nhập có quyền `OWN_SESSION`. Gọi `POST /api/v1/realtime/tickets` với `Authorization: Bearer <access-token>` và body `{}`. Phản hồi có `Cache-Control: no-store`.

```json
{
  "ticket": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "expiresAt": "2026-12-14T09:00:15.000Z"
}
```

Mở `wss://<origin-web>/ws` với Origin của ứng dụng. Gửi vé một lần trong frame xác thực, trong thời hạn do `realtime.session.ticketSeconds` quy định.

```json
{
  "t": "auth",
  "d": { "ticket": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }
}
```

```json
{ "t": "auth.ok", "d": { "expiresAt": "2026-12-14T09:15:00.000Z" } }
```

- `auth.expiring` báo sắp hết hạn access token. Làm mới access token qua Identity và xin vé mới cho cùng phiên, rồi gửi lại `auth`.
- `auth.required` báo đã tạm ngừng chuyển cập nhật. Vé mới phải đến trước khi hết thời gian gia hạn. Mã đóng `4401` áp dụng khi vé không hợp lệ hoặc hết thời hạn. Mã `4403` áp dụng khi phiên bị thu hồi hoặc vé đổi người dùng hay phiên.
- Khi nhận mã `1013`, kết nối lại có tăng dần thời gian chờ và gọi đồng bộ. `ping` của ứng dụng nhận `pong`. WebSocket cũng dùng ping/pong chuẩn để kiểm tra kết nối.

## Tin nhắn và đồng bộ

Mỗi tài khoản có một dãy `pts` riêng. Khử trùng theo `pts`. Khi có khoảng trống hoặc vừa kết nối lại, gọi `GET /api/v1/realtime/sync?since=21` với access token. Frame và trang đồng bộ chỉ mang định danh, số thứ tự và biên nhận. Đọc tin bằng HTTP theo quyền hội thoại.

```json
{
  "t": "msg.new",
  "pts": 22,
  "d": {
    "conversationId": "37b70bce-27d4-4d6a-841e-dbabb6bd8264",
    "messageId": "b7f62769-f440-40f8-8a2b-85cf03159772",
    "seq": 3
  }
}
```

```json
{
  "items": [
    {
      "type": "msg.new",
      "pts": 22,
      "conversationId": "37b70bce-27d4-4d6a-841e-dbabb6bd8264",
      "messageId": "b7f62769-f440-40f8-8a2b-85cf03159772",
      "seq": 3
    }
  ],
  "pts": 22,
  "more": false,
  "reset": false
}
```

`msg.recalled` dùng cùng định danh tin. `receipt` có `userId`, `delivered`, `seen` theo dãy `seq` hội thoại. `conversation` báo tải lại bản tóm tắt hội thoại. Khi `more=true`, tiếp tục với `since=pts` trả về. Khi `reset=true`, tải lại hội thoại và dùng `pts` trả về làm mốc mới. Ghi mốc cùng trạng thái đã áp dụng ở client. Khi các frame đến trong lúc tải lại, giữ lại rồi kiểm tra khoảng trống trước khi áp dụng.

## Hiện diện và đang gõ

Thay danh sách theo dõi khi đổi màn hình. Server trả các chuyển trạng thái theo lô cho bạn bè đủ điều kiện, theo `privacy.showOnline` và quan hệ chặn. Dùng mảng rỗng để huỷ theo dõi.

```json
{
  "t": "presence.subscribe",
  "d": { "userIds": ["d03be388-3e96-49a8-97be-aa2b6b5ea682"] }
}
```

```json
{
  "t": "presence",
  "d": {
    "items": [
      { "userId": "d03be388-3e96-49a8-97be-aa2b6b5ea682", "online": true }
    ]
  }
}
```

```json
{
  "t": "conversation.watch",
  "d": { "conversationId": "37b70bce-27d4-4d6a-841e-dbabb6bd8264" }
}
```

```json
{
  "t": "typing",
  "d": {
    "conversationId": "37b70bce-27d4-4d6a-841e-dbabb6bd8264",
    "active": true
  }
}
```

Người đang xem cùng hội thoại nhận frame `typing` với thêm `ttlMs`. Gửi `conversationId: null` khi rời màn hình. Chỉ gửi `typing` theo nhịp cấu hình của server.

Nếu người nhận có mặt khi kiểm tra lease chung, Realtime chuyển frame trực tiếp. Với người ngoại tuyến, Notification áp dụng quyền nhận, chặn, tắt tiếng, biên nhận, lựa chọn `notification.push.message`, giờ yên lặng và hạn mức push. Nội dung tin và danh tính tác giả bài ẩn danh vắng mặt trong frame, sự kiện push và log.
