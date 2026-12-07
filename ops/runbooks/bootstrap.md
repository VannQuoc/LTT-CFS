# Dựng VPS và bootstrap P0

Dùng Ubuntu Server 24.04 hoặc 26.04 trên VPS KVM x86-64. Chuẩn bị console của nhà cung cấp để kiểm tra tài khoản quản trị và truy cập lại nếu SSH gặp lỗi. Chạy từ checkout tin cậy mà chỉ quản trị viên kiểm soát. Hồ sơ mặc định là M.

## Dựng máy và kiểm tra SSH

1. Qua console, chạy `sudo bash ops/hosts/linux/bootstrap.sh ADMIN PUBLIC_KEY_FILE`. Nếu đã chuẩn bị ổ ext4 riêng, truyền UUID làm đối số cuối. Với máy có dữ liệu Docker, lên lịch di chuyển dữ liệu trước khi đổi ổ. Script kiểm tra dung lượng ổ gốc theo khoá HOST_MIN_DISK_GB của hồ sơ máy (M: 35 GB, L: 75 GB); máy hồ sơ L chạy với LTT_PROFILE=l (ví dụ sudo LTT_PROFILE=l bash ...).
2. Dùng `sudo passwd ADMIN` từ console để tài khoản mới dùng được sudo. Đăng nhập máy vào tailnet bằng `sudo tailscale up`. Cấp quyền kết nối từ thiết bị quản trị tới TCP 22 theo ACL tailnet.
3. Mở phiên SSH mới bằng khoá của ADMIN tới IP Tailscale của VPS và giữ console mở. Từ phiên mới, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/hosts/linux/bootstrap.sh ADMIN PUBLIC_KEY_FILE` với cùng UUID nếu có. Sau khi xác nhận, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/hosts/linux/verify.sh`.
4. Kiểm tra từ một máy ngoài tailnet rằng TCP 22 không truy cập được. Giữ tường lửa của nhà cung cấp giới hạn inbound theo Plan 3 §7.3. Nếu VPS đã vào một Swarm dùng địa chỉ public hoặc có UFW rule tuỳ chỉnh, xử lý ở console trước khi tiếp tục.

## Đầu vào production

Nhập các file dưới `/etc/ltt/` từ trình quản lý mật khẩu. Thư mục `bootstrap-secrets/` thuộc root, mode 0700, mỗi file bí mật mode 0600. Sử dụng đúng cùng dữ liệu khi chạy lại. Xử lý xoay secret theo phiên bản trong bước B.

- `allowed_signers.input` gồm một dòng `principal keytype base64`. Lấy fingerprint SHA256 ở thiết bị tin cậy để đối chiếu lúc chạy.
- `bootstrap.env` chứa `RELEASE_TAG` và `OPERATOR_ID` theo định dạng `KEY=value`, với UUID cho operator. Bootstrap lấy digest từ tag SSH đã xác minh. Cài user deploy và repo chỉ đọc trước khi chạy. [Runbook phát hành](release.md)
- PostgreSQL dùng major 18. Image của manifest gồm PostgreSQL, PostGIS và pgBackRest.
- Nạp `tunnel_token`, `b2_key_id`, `b2_application_key`, `grafana_otlp_auth` và `telegram_bot_token` vào `bootstrap-secrets/`. Cách dễ nhất: từ máy quản trị chạy `node ops/scripts/load-secrets.mjs ltt-vps-ts`, dán từng giá trị (nhập ẩn); script tự tạo thư mục, đặt quyền và tự đổi token Grafana thành dạng `base64(instance_id:token)`. Grafana dùng chuỗi `base64(instance_id:access_policy_token)`, có thể kèm tiền tố `Basic `. Quyền token gồm ghi metrics, logs và traces. `r2_access_key_id` và `r2_secret_access_key` có thể thiếu ở P0.
- Cloudflare Tunnel dùng origin `http://caddy:8080`. Caddy nhận `/api/*` qua overlay riêng `ltt_tunnel` và chuyển sang Gateway qua `ltt_api-proxy`. Gateway chỉ tin `CF-Connecting-IP` từ overlay proxy. Giữ hai overlay dành riêng cho các service đã khai báo. Caddy phục vụ `/healthz` và chuyển trang web qua `ltt_edge`. `PUBLIC_ORIGIN` phải khớp chính xác origin HTTPS của trình duyệt. Cấu hình bucket, endpoint B2 và Grafana nằm trong `ops/env/production.env`.
- Bootstrap tự sinh các mật khẩu DB và Valkey, token vận hành P0, seed NATS riêng, khoá ký Ed25519 và JWKS công khai, `backup_cipher_pass` và `repo_cipher_pass`. File nội bộ đã có được tái sử dụng và không in giá trị. Nếu dùng `bootstrap.env` cũ có các dòng `NATS_*_PUB`, các khoá công khai phải khớp seed. Bootstrap cũng sinh `gateway_signing_key`, `jwt_signing_key`, `identity_auth_hash_key`, `identity_refresh_encryption_key` và `identity_mfa_encryption_key`. Ba khoá Identity dùng base64url 32 byte. Lưu bản ngoại tuyến của các khoá cùng `backup_cipher_pass` và `repo_cipher_pass`. Khi chạy `recover`, nạp lại ba khoá Identity của dữ liệu đã sao lưu. Bootstrap cũng sinh `content_cursor_key` dạng base64url 32 byte.
- Identity production cần hai file `erasure_ledger_key_id` và `erasure_ledger_app_key` trong `/etc/ltt/bootstrap-secrets`, cùng `ERASURE_LEDGER_ENDPOINT`, `ERASURE_LEDGER_REGION` và `ERASURE_LEDGER_BUCKET` trong `bootstrap.env`. Xem [cấp bucket và khoá nhật ký xoá](erasure.md#cấp-kho-nhật-ký-b2). Chế độ `drill` với dữ liệu tổng hợp dùng bucket và khoá riêng.
- Đăng ký mặc định bật. Google và Turnstile mặc định tắt. Khi chuẩn bị bật nhà cung cấp, nạp `identity_turnstile` hoặc `identity_google_client_secret` qua Docker secret. Google cần thêm `GOOGLE_CLIENT_ID` và `GOOGLE_REDIRECT_URI` trong `bootstrap.env`. Hoàn tất callback web và nguồn policy trường trước khi bật Google. Bootstrap dùng giá trị `disabled` cho secret nhà cung cấp chưa nạp. Email mặc định dùng `log`. Xem [runbook email Identity](identity-email.md) để cấp khoá Resend và địa chỉ gửi.

Từ phiên SSH qua Tailscale, chạy:

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/bootstrap-production ADMIN PUBLIC_KEY_FILE SHA256:FINGERPRINT m
```

Truyền UUID ổ dữ liệu làm đối số thứ năm nếu dùng ổ riêng. Script giữ khoá `/var/lib/ltt/operation.lock` và ghi trạng thái từng bước trong `/var/lib/ltt/bootstrap-state.json`. Bước 4 chỉ chạy PostgreSQL, NATS và Valkey. Bước 5 tạo stanza `main`, sao lưu full đầu tiên và chạy `ltt-pgbackrest check` để xác nhận WAL lên B2. Bước 8 chạy migration trong image service bằng role PostgreSQL riêng. Bootstrap bật Content và Community khi manifest có image tương ứng. Bước 11 seed trường và hai trang chính thức nếu Community có mặt. Sau đó, agent ghi bản phát hành đã ký khi app khoẻ với Tunnel tắt. Bước 13 gọi API settings từ phiên SSH qua Tailscale, sau đó bootstrap bật timer sao lưu và quan sát.

### Diễn tập ban đầu đang tạm hoãn

Khi chủ dự án tiếp tục diễn tập, dùng đối số thứ bảy `--restore-drill` sau `m '' fresh` (hoặc thay `''` bằng UUID ổ dữ liệu). Chỉ dùng trên bootstrap ban đầu với dữ liệu tổng hợp. Script ghi bước `13-restore` riêng để có thể chạy sau smoke test. Xem [runbook khôi phục](recovery.md).

## Kiểm tra Settings sau bootstrap

Từ phiên SSH qua Tailscale, chạy `settings-cli history auth.passwordPolicy.minLength` theo quyền vận hành trên máy chủ. Token chỉ dùng cho đường đọc lịch sử qua loopback trong container. Dùng access JWT và MFA hiện hành cho thao tác ghi qua Gateway. [API cài đặt](../../docs/api/settings.md)

Trên cụm đã bootstrap trước T17, dùng quy trình [cập nhật NATS](erasure.md) và xác minh Docker secret `settings_signing_key` đã tồn tại. Trước khi deploy, gắn secret vào service Settings và đặt `SERVICE_SIGNING_KEY_FILE=/run/secrets/settings_signing_key`. Deploy agent cập nhật image và không tự gắn secret vào service đang chạy. Bản bootstrap mới làm bước này qua stack.

## Tài liệu cú pháp đã đối chiếu

- Docker Compose v3, overlay và cập nhật Swarm, tra Context7 Docker 29.10 (dữ liệu hiện hành). [Docker Stack](https://docs.docker.com/engine/swarm/stack-deploy/)
- JetStream, xác thực NKey và `nkeyAuthenticator`, tra thêm Context7 nats.js 3.5.0. [NATS authentication](https://docs.nats.io/learn/security/authentication-basics)
- Caddyfile, cấu hình Alloy và `--token-file`. [Caddy](https://caddyserver.com/docs/caddyfile/options) · [Alloy](https://grafana.com/docs/alloy/latest/set-up/install/docker/) · [Cloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/)
