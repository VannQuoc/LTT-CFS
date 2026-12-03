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

## Điều kiện đấu nối staging

- Cấp khóa ký của Gateway qua `SERVICE_SIGNING_KEY_FILE` và công bố khóa công
  khai trong JWKS `keys/signing`. Dùng cùng issuer `identity` và audience `ltt`
  ở Identity và Gateway. `IDENTITY_ORIGIN` trỏ tới HTTP nội bộ của Identity.
- Cấp `NATS_CREDS_FILE` riêng cho Gateway. Cho phép đọc JWKS
  `$JS.API.DIRECT.GET.KV_keys.$KV.keys.signing`, theo dõi các khóa settings của
  Gateway và đọc consumer thu hồi. Quyền consumer gồm INFO, MSG.NEXT và ACK cho
  đúng durable, cùng quyền inbox của NKey.
- Operator tạo pull consumer bền trên stream `EVENTS` trước khi Gateway khởi
  động. Đặt tên `gateway-revocations-<định danh>`, filter
  `evt.identity.session.revoked.v1`, ACK explicit, max deliver `-1`. Mỗi tiến
  trình chạy đồng thời, kể cả trong cập nhật start-first, cần durable riêng để
  mỗi bộ nhớ thu hồi nhận đủ sự kiện. Gateway nạp snapshot sau khi kiểm tra
  consumer và dùng tra cứu Identity cho thao tác nhạy cảm khi consumer trễ.
- `TRUSTED_TUNNEL_PEERS` chứa địa chỉ socket của Tunnel hoặc Caddy chỉ chuyển
  `CF-Connecting-IP` đến từ Tunnel. Nếu đi qua Caddy, biên Caddy phải kiểm tra
  đường vào từ Tunnel trước khi bảo toàn header. Không đưa subnet app hoặc
  địa chỉ proxy nhận lưu lượng trực tiếp vào danh sách tin cậy.
- Cấp `VALKEY_URL` cho user riêng của Gateway và mật khẩu qua
  `VALKEY_PASSWORD_FILE`. Cấp quyền `EVAL`, `TIME`, `GET`, `SET` cho bộ
  đếm và `INFO` để ioredis kiểm tra kết nối. Giới hạn khóa ở
  `gateway:ratelimit:*`. Kiểm 429 qua Tunnel và trần cục bộ khi Valkey gián
  đoạn trong phiên đấu nối T10.4/T11.12.
- T11.12 nối các handler của Identity và outbox phát sự kiện thu hồi. Dùng
  staging để kiểm luồng qua Tunnel và kiểm rollout có hai tiến trình chạy
  đồng thời trước khi bật tuyến công khai.
