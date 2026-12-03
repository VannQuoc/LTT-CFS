# Xác thực ở Gateway

Gateway đăng ký các tuyến trong `identityGatewayRoutes`. Đăng ký, đăng nhập và
refresh dùng token dịch vụ qua `X-Service-Token` tới Identity. Tuyến thiết bị yêu
cầu access token, chuyển tiếp `Authorization` gốc và để Identity kiểm tra quyền
sở hữu phiên.

Gateway kiểm `Origin` của refresh theo `PUBLIC_ORIGIN` và chỉ đọc cookie
`__Secure-rt`. Login và refresh trả access token trong JSON, còn refresh token
được đặt trong cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`.
Identity có thể trả `refreshExpiresAt` để cookie hết hạn cùng phiên.

## Giới hạn tần suất

Các tuyến proxy dùng chung hạn mức IP và người dùng trong Valkey. Gateway lấy
IP từ Tunnel tin cậy, hoặc dùng địa chỉ socket trực tiếp khi thiếu nguồn tin
cậy. Hạn mức người dùng dựa trên access token đã xác thực và áp dụng chung
cho mọi phiên của tài khoản. Khi vượt ngưỡng, Gateway trả 429
`application/problem+json` kèm `Retry-After` theo giây.

Một script Lua kiểm và tính lượt cho cả hai khóa nguyên tử. Trần IP, người
dùng và tổng request của mỗi tiến trình luôn chạy, kể cả khi Valkey mất kết
nối, hết hạn chờ hoặc đuổi khóa. Trần IP và trần tổng chạy trước khi Gateway
đọc body hay xác thực. Các ngưỡng request/giây đọc trực tiếp từ
`ratelimit.gateway.*` qua SettingsClient. `localMaxKeys` và `valkeyTimeoutMs`
được nạp lúc khởi động.

## Cấu hình Swarm

- Cấp khóa ký của Gateway qua `SERVICE_SIGNING_KEY_FILE` và công bố khóa công
  khai trong JWKS `keys/signing`. Dùng cùng issuer `identity` và audience `ltt`
  ở Identity và Gateway. `IDENTITY_ORIGIN` trỏ tới HTTP nội bộ của Identity.
- Cấp `NATS_CREDS_FILE` riêng cho Gateway. Cho phép đọc JWKS
  `$JS.API.DIRECT.GET.KV_keys.$KV.keys.signing`, theo dõi các khóa settings của
  Gateway và đọc consumer thu hồi. Quyền consumer gồm INFO, MSG.NEXT và ACK cho
  đúng durable, cùng quyền inbox của NKey.
- Bootstrap tạo `gateway-revocations-a` và `gateway-revocations-b` trên stream
  `EVENTS`, filter
  `evt.identity.session.revoked.v1`, ACK explicit, max deliver `-1`. Mỗi tiến
  trình chạy đồng thời, kể cả trong cập nhật start-first, cần durable riêng để
  mỗi bộ nhớ thu hồi nhận đủ sự kiện. Agent đổi slot khi đổi digest. Gateway
  nạp snapshot sau khi kiểm tra
  consumer và dùng tra cứu Identity cho thao tác nhạy cảm khi consumer trễ.
- `TRUSTED_TUNNEL_PEERS` là subnet của overlay riêng `ltt_api-proxy` dành cho Caddy và Gateway. Caddy kiểm tra socket từ overlay `ltt_tunnel` trước khi chuyển `/api/*`. Web nằm ở `ltt_edge` và nhận 403 nếu gọi trực tiếp route API trên Caddy.
- Cấp `VALKEY_URL` cho user riêng của Gateway và mật khẩu qua
  `VALKEY_PASSWORD_FILE`. Cấp quyền `EVAL`, `TIME`, `GET`, `SET` cho bộ
  đếm và `INFO` để ioredis kiểm tra kết nối. Giới hạn khóa ở
  `gateway:ratelimit:*`. Kiểm 429 qua Tunnel và trần cục bộ khi Valkey gián
  đoạn trong phiên đấu nối T10.4/T11.12.
- Identity kiểm token dịch vụ theo ma trận, tự kiểm access token trên tuyến thiết bị và phát thu hồi từ outbox. Staging thử đăng ký, đăng nhập, refresh, thiết bị và thu hồi qua Caddy trước khi mở Tunnel production.
