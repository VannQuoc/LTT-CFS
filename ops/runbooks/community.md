# Đưa Community vào VPS đang chạy

## Chuẩn bị bản phát hành

Merge thay đổi T12.7a vào `main`. Chọn artifact từ workflow `release-images` có digest `community`, rồi đưa manifest qua `release-staging` và ký tag theo [runbook phát hành](release.md). Lần đầu thêm Community, `source_schema.community` là fingerprint SHA-256 của chuỗi rỗng và `migrations` có `community`. Nếu lần triển khai trước đã chạy migration, dùng fingerprint thực tế theo phần quay lui bên dưới.

## Cài và khởi tạo qua Tailscale

1. Từ phiên SSH qua Tailscale, mở checkout tin cậy có T12.7a mà tài khoản `deploy` đọc được. Dừng timer **trước khi tag mới có mặt trên origin**. Chờ lượt deploy đang chạy hoàn tất và kiểm tra `pending` là `null`.

   ```sh
   sudo systemctl stop ltt-deploy.timer
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   ```

2. Máy cần đã triển khai Content và gắn khoá con trỏ. Nếu NATS vẫn ở `ltt_nats_auth`, hoàn tất bản Content trước. Chạy script từ checkout của bản Content đã duyệt có config `ltt_nats_auth_p1`, theo [runbook Content](content.md).
3. Sau khi tag Community đã ký có mặt trên origin, cập nhật agent từ checkout T12.7a rồi chạy provision. Thay `vX.Y.Z` bằng tag đã ký. Dùng `l` cho máy hồ sơ L.

   ```sh
   sudo install -m 0644 ops/deploy/release.py /opt/ltt/ops/deploy/
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-community vX.Y.Z m
   ```

   Script xác minh manifest, giữ khoá vận hành, tạo NKey và ba Swarm secret của Community, rồi tạo DB và xác minh quyền của hai role riêng. Migration chạy bằng digest đã ký và role migrate. NATS chuyển từ `ltt_nats_auth_p1` lên `ltt_nats_auth_p2` cùng hai biến NKey và inbox trong một lần cập nhật. JetStream dùng stream `EVENTS` hiện có. Sau khi NATS khoẻ, script triển khai Community với một replica và chờ healthcheck. Nếu Community đã có, script nạp lại secret còn thiếu và chờ healthcheck.

4. Seed trường và hai trang trong task Community đang khoẻ. Nếu đã xác nhận UUID của người sẽ quản lý cả hai trang, thêm `--owner-user-id UUID` ở lần seed đầu.

   ```sh
   sudo --preserve-env=SSH_CONNECTION bash -eu -c '
     source ops/scripts/swarm-common.sh
     container=$(task_container community)
     test -n "$container"
     docker exec -e NODE_OPTIONS=--max-old-space-size=48 "$container" node dist/seed-cli.js \
       --school-name "THPT Lý Tự Trọng" \
       --school-handle lytutrong --confession-handle lytutrongcfs
   '
   ```

   CLI cấp `official_school_page` và `official_confession_page` với issuer nền tảng. `granted_by` là UUID chủ trang đã truyền hoặc UUID nil `00000000-0000-0000-0000-000000000000`. Cùng tham số cho kết quả “đã có” khi chạy lại. Nếu bỏ qua chủ trang ở lần đầu, lần sau có thể bổ sung chủ cho trang còn trống và giữ nguyên người cấp huy hiệu đã lưu.

5. Để agent ghi nhận bản phát hành rồi bật lại timer. Agent đối chiếu digest và fingerprint đích của Community đã provision trước khi cập nhật các service theo manifest.

   ```sh
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy vX.Y.Z
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   sudo systemctl start ltt-deploy.timer
   ```

## Quay lui

Dùng `rollback` theo [runbook phát hành](release.md). Nếu manifest trước chưa có Community, agent đưa Community về 0 replica và giữ nguyên DB, dữ liệu seed, secret và ACL NATS. Dùng fingerprint thực tế từ `status` cho bản kế tiếp. Khi manifest có fingerprint nguồn đã đúng với DB, agent sẽ kiểm tra và bật lại Community từ 0 replica.
