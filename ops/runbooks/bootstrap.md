# Dựng VPS và bootstrap P0

Dùng Ubuntu Server 24.04 hoặc 26.04 trên VPS KVM x86-64. Chuẩn bị console của nhà cung cấp để kiểm tra tài khoản quản trị và truy cập lại nếu SSH gặp lỗi. Chạy từ checkout tin cậy mà chỉ quản trị viên kiểm soát. Hồ sơ mặc định là M.

## Dựng máy và kiểm tra SSH

1. Qua console, chạy `sudo bash ops/hosts/linux/bootstrap.sh ADMIN PUBLIC_KEY_FILE`. Nếu đã chuẩn bị ổ ext4 riêng, truyền UUID làm đối số cuối. Với máy có dữ liệu Docker, lên lịch di chuyển dữ liệu trước khi đổi ổ.
2. Dùng `sudo passwd ADMIN` từ console để tài khoản mới dùng được sudo. Đăng nhập máy vào tailnet bằng `sudo tailscale up`. Cấp quyền kết nối từ thiết bị quản trị tới TCP 22 theo ACL tailnet.
3. Mở phiên SSH mới bằng khoá của ADMIN tới IP Tailscale của VPS và giữ console mở. Từ phiên mới, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/hosts/linux/bootstrap.sh ADMIN PUBLIC_KEY_FILE` với cùng UUID nếu có. Sau khi xác nhận, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/hosts/linux/verify.sh`.
4. Kiểm tra từ một máy ngoài tailnet rằng TCP 22 không truy cập được. Giữ tường lửa của nhà cung cấp giới hạn inbound theo Plan 3 §7.3. Nếu VPS đã vào một Swarm dùng địa chỉ public hoặc có UFW rule tuỳ chỉnh, xử lý ở console trước khi tiếp tục.

## Đầu vào production

Nhập các file dưới `/etc/ltt/` từ trình quản lý mật khẩu. Thư mục `bootstrap-secrets/` thuộc root, mode 0700, mỗi file bí mật mode 0600. Sử dụng đúng cùng dữ liệu khi chạy lại. Xử lý xoay secret theo phiên bản trong bước B.

- `allowed_signers.input` gồm một dòng `principal keytype base64`. Lấy fingerprint SHA256 ở thiết bị tin cậy để đối chiếu lúc chạy.
- `bootstrap.env` chứa `RELEASE_TAG`, `NATS_ADMIN_PUB`, `NATS_SAMPLE_PUB`, `NATS_SETTINGS_PUB`, `OPERATOR_ID`. Dùng định dạng `KEY=value` và UUID cho operator. Bootstrap lấy digest từ tag SSH đã xác minh. Cài user deploy và repo chỉ đọc trước khi chạy. [Runbook phát hành](release.md)
- **Cần hỏi** chủ dự án chốt PostgreSQL 18 hay 19 trước khi nạp dữ liệu thật theo Plan 5 P0. Image bước A dùng PostgreSQL 18.1 với PostGIS và pgBackRest.
- `public-keys.json` là JWKS công khai với `kid` riêng cho khoá JWT và khoá ký của mỗi service.
- `pg_admin`, `sample_database`, `sample_migrate`, `settings_database`, `settings_migrate`, `valkey_sample`, `valkey_settings` mỗi file chứa một mật khẩu độc lập dạng 64 ký tự hex thường. Bootstrap sinh URL DB và ACL Valkey từ chúng.
- `nats_admin`, `nats_sample`, `nats_settings` là ba NKey seed người dùng riêng, khớp các NKey công khai trong `bootstrap.env`. Chỉ admin được quản trị JetStream. Service dùng NKey qua `NATS_CREDS_FILE` và có inbox riêng.
- `operator_token` dùng cho CLI P0, tối thiểu 32 ký tự. `tunnel_token` lấy từ Cloudflare Tunnel của tên miền thử nghiệm, origin `http://caddy:8080`. Caddy phục vụ `/healthz` và để các API nội bộ trên mạng ứng dụng.
- `jwt_signing_key`, `sample_signing_key`, `settings_signing_key` là khoá riêng khớp JWKS. `r2_access_key_id` và `r2_secret_access_key` cấp cho bucket media. `b2_key_id` và `b2_application_key` cấp cho bucket backup. `backup_cipher_pass` mã hoá bản sao lưu. `repo_cipher_pass` dành cho quy trình khôi phục của bước C.

Từ phiên SSH qua Tailscale, chạy:

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/bootstrap-production ADMIN PUBLIC_KEY_FILE SHA256:FINGERPRINT m
```

Truyền UUID ổ dữ liệu làm đối số cuối nếu dùng ổ riêng. Script giữ khoá `/var/lib/ltt/operation.lock` và ghi trạng thái từng bước trong `/var/lib/ltt/bootstrap-state.json`. Các service chạy ở bước 4 giới hạn ở PostgreSQL, NATS và Valkey. Bước 8 chạy migration trong image service bằng role PostgreSQL riêng. Sau bước 10, agent ghi bản phát hành đã ký khi app khoẻ với Tunnel tắt. Bước 13 gọi API settings từ phiên SSH qua Tailscale và xác nhận diễn tập khôi phục.

### Điểm nối bước C

- `/etc/ltt/backup-bootstrap` cần thiết ở bước 5. Hook cấu hình WAL/pgBackRest, tạo stanza `main`, sao lưu full đầu tiên và kiểm tra WAL đã lên B2 trước khi trả mã 0. Bootstrap kiểm tra lại `archive_mode` và `pgbackrest --stanza=main check` trong container PostgreSQL.
- `/etc/ltt/restore-drill` cần thiết ở bước 13. Hook phục hồi trong môi trường cô lập, ghi bằng chứng và chỉ trả mã 0 khi smoke test khôi phục đạt.
- Hook phải thuộc root, có quyền thực thi và được gọi dưới khoá vận hành do bootstrap giữ. Tại bước A, thiếu hook sẽ dừng ở đúng bước. Việc bật Tunnel thuộc bước 14.

## Gọi settings trong P0

Từ phiên SSH qua Tailscale, chạy:

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/settings-cli history auth.passwordPolicy.minLength
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/settings-cli put auth.passwordPolicy.minLength 0 mutation.json
```

Số sau tên khoá là phiên bản hiện tại để gửi trong `If-Match`. File JSON tuân theo hợp đồng `settingsMutation`. Token nằm trong container settings. Xoá token vận hành P0 khi identity và gateway tiếp quản.

## Tài liệu cú pháp đã đối chiếu

- Docker Compose v3, overlay và cập nhật Swarm, tra Context7 Docker 29.10 (dữ liệu hiện hành). [Docker Stack](https://docs.docker.com/engine/swarm/stack-deploy/)
- JetStream, xác thực NKey và `nkeyAuthenticator`, tra thêm Context7 nats.js 3.5.0. [NATS authentication](https://docs.nats.io/learn/security/authentication-basics)
- Caddyfile, cấu hình Alloy và `--token-file`. [Caddy](https://caddyserver.com/docs/caddyfile/options) · [Alloy](https://grafana.com/docs/alloy/latest/set-up/install/docker/) · [Cloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/)
