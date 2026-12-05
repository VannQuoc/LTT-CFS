# Danh mục biến môi trường

<!-- Sinh tự động từ schema env. -->

## gateway

- `APP_ENV` (bắt buộc) · string · Môi trường triển khai.
- `COMMUNITY_ORIGIN` (tuỳ chọn) · string · Origin HTTP nội bộ của Community.
- `CONTENT_ORIGIN` (tuỳ chọn) · string · Origin HTTP nội bộ của Content.
- `HTTP_HOST` (bắt buộc) · string · Địa chỉ lắng nghe HTTP.
- `HTTP_PORT` (bắt buộc) · integer · Cổng HTTP.
- `IDENTITY_ORIGIN` (bắt buộc) · string · Origin HTTP nội bộ chỉ trỏ đến Identity.
- `LOG_LEVEL` (bắt buộc) · string · Mức log Pino.
- `NATS_CREDS_FILE` (bắt buộc, file bí mật) · string · Credentials JetStream của service.
- `NATS_URL` (bắt buộc) · string · Địa chỉ NATS.
- `OTLP_TRACES_URL` (tuỳ chọn) · string · URL OTLP HTTP nhận trace.
- `PUBLIC_ORIGIN` (bắt buộc) · string · Origin HTTPS của web dùng để kiểm tra refresh.
- `REVOCATION_DURABLE` (bắt buộc) · string · Tên consumer thu hồi dành riêng cho tiến trình này.
- `SERVICE_SIGNING_KEY_FILE` (bắt buộc, file bí mật) · string · Khóa riêng Ed25519 ký token nội bộ của Gateway.
- `SETTINGS_ORIGIN` (tuỳ chọn) · string · Origin HTTP nội bộ của Settings.
- `SHUTDOWN_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa để tắt êm.
- `STARTUP_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa cho một thao tác khởi tạo.
- `TRUSTED_TUNNEL_PEERS` (bắt buộc) · array · IP socket của Tunnel hoặc Caddy đã xác thực Tunnel, phân cách bằng dấu phẩy.
- `VALKEY_PASSWORD_FILE` (tuỳ chọn, file bí mật) · string · Mật khẩu Valkey của service.
- `VALKEY_URL` (bắt buộc) · string · Địa chỉ Valkey.

## sample

- `APP_ENV` (bắt buộc) · string · Môi trường triển khai.
- `CONSUMER_MAX_DELIVER` (bắt buộc) · integer · Số lần tối đa trước khi chuyển sự kiện sang dead letter.
- `CONSUMER_RETRY_MS` (bắt buộc) · integer · Khoảng chờ trước khi thử lại sự kiện lỗi.
- `DATABASE_URL_FILE` (bắt buộc, file bí mật) · string · Chuỗi kết nối tới database và role PostgreSQL riêng của service.
- `DB_POOL_IDLE_TIMEOUT_MS` (bắt buộc) · integer · Thời gian giữ kết nối PostgreSQL rảnh.
- `DB_POOL_MAX` (bắt buộc) · integer · Số kết nối PostgreSQL, gồm listener outbox.
- `DB_POOL_MAX_WAITING` (bắt buộc) · integer · Số lượt chờ kết nối PostgreSQL tối đa.
- `DB_POOL_TIMEOUT_MS` (bắt buộc) · integer · Thời hạn chờ lấy kết nối PostgreSQL.
- `HTTP_HOST` (bắt buộc) · string · Địa chỉ lắng nghe HTTP.
- `HTTP_PORT` (bắt buộc) · integer · Cổng HTTP.
- `LOG_LEVEL` (bắt buộc) · string · Mức log Pino.
- `NATS_CREDS_FILE` (tuỳ chọn, file bí mật) · string · Credentials JetStream của service.
- `NATS_URL` (bắt buộc) · string · Địa chỉ NATS.
- `OPERATOR_TOKEN_FILE` (bắt buộc, file bí mật) · string · Token vận hành P0 dùng qua mạng nội bộ.
- `OTLP_TRACES_URL` (tuỳ chọn) · string · URL OTLP HTTP nhận trace.
- `OUTBOX_BATCH_SIZE` (bắt buộc) · integer · Số sự kiện tối đa trong một lượt relay.
- `OUTBOX_POLL_MS` (bắt buộc) · integer · Khoảng quét lại khi mất LISTEN/NOTIFY.
- `SHUTDOWN_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa để tắt êm.
- `STARTUP_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa cho một thao tác khởi tạo.
- `VALKEY_PASSWORD_FILE` (tuỳ chọn, file bí mật) · string · Mật khẩu Valkey của service.
- `VALKEY_URL` (bắt buộc) · string · Địa chỉ Valkey.
- `WATCH_RETRY_MS` (bắt buộc) · integer · Khoảng chờ giữa các lần mở lại watch NATS KV.

## settings

- `APP_ENV` (bắt buộc) · string · Môi trường triển khai.
- `COMMUNITY_ORIGIN` (tuỳ chọn) · string · Origin HTTP nội bộ của Community.
- `CONSUMER_MAX_DELIVER` (tuỳ chọn) · integer · Số lần thử trước khi chuyển sự kiện lỗi vào hàng đợi riêng.
- `CONSUMER_RETRY_MS` (tuỳ chọn) · integer · Số mili giây chờ thử lại consumer.
- `DATABASE_URL_FILE` (bắt buộc, file bí mật) · string · Chuỗi kết nối tới database và role PostgreSQL riêng của service.
- `DB_POOL_IDLE_TIMEOUT_MS` (bắt buộc) · integer · Thời gian giữ kết nối PostgreSQL rảnh.
- `DB_POOL_MAX` (bắt buộc) · integer · Số kết nối PostgreSQL, gồm listener outbox.
- `DB_POOL_MAX_WAITING` (bắt buộc) · integer · Số lượt chờ kết nối PostgreSQL tối đa.
- `DB_POOL_TIMEOUT_MS` (bắt buộc) · integer · Thời hạn chờ lấy kết nối PostgreSQL.
- `HTTP_HOST` (bắt buộc) · string · Địa chỉ lắng nghe HTTP.
- `HTTP_PORT` (bắt buộc) · integer · Cổng HTTP.
- `IDENTITY_ORIGIN` (tuỳ chọn) · string · Origin HTTP nội bộ của Identity.
- `LOG_LEVEL` (bắt buộc) · string · Mức log Pino.
- `NATS_CREDS_FILE` (tuỳ chọn, file bí mật) · string · Credentials JetStream của service.
- `NATS_URL` (bắt buộc) · string · Địa chỉ NATS.
- `OPERATOR_ID` (bắt buộc) · string · Định danh vận hành P0 trong lịch sử thay đổi.
- `OPERATOR_TOKEN_FILE` (bắt buộc, file bí mật) · string · Token vận hành P0 dùng qua mạng nội bộ.
- `OTLP_TRACES_URL` (tuỳ chọn) · string · URL OTLP HTTP nhận trace.
- `OUTBOX_BATCH_SIZE` (bắt buộc) · integer · Số sự kiện tối đa trong một lượt relay.
- `OUTBOX_POLL_MS` (bắt buộc) · integer · Khoảng quét lại khi mất LISTEN/NOTIFY.
- `SERVICE_SIGNING_KEY_FILE` (bắt buộc, file bí mật) · string · Khoá riêng Ed25519 cho các lệnh gọi nội bộ của Settings.
- `SETTINGS_RECONCILE_MS` (bắt buộc) · integer · Khoảng đối soát lại toàn bộ NATS KV với PostgreSQL.
- `SHUTDOWN_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa để tắt êm.
- `STARTUP_TIMEOUT_MS` (bắt buộc) · integer · Thời gian tối đa cho một thao tác khởi tạo.
- `VALKEY_PASSWORD_FILE` (tuỳ chọn, file bí mật) · string · Mật khẩu Valkey của service.
- `VALKEY_URL` (bắt buộc) · string · Địa chỉ Valkey.
