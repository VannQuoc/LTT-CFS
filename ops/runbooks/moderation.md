# Đưa Moderation vào VPS đang chạy

## Chuẩn bị bản phát hành

Chọn artifact `release-manifest` có digest `moderation`. Đưa manifest qua staging và ký tag theo [runbook phát hành](release.md). Lần cài đầu, `source_schema.moderation` là fingerprint SHA-256 của chuỗi rỗng và `migrations` có `moderation`. Nếu DB đã được migrate, lấy fingerprint thực tế từ `status` cho bản kế tiếp.

## Cài qua Tailscale

1. Xác nhận Content và Community đang khoẻ. Mở checkout tin cậy của bản T16b mà tài khoản `deploy` đọc được. Dừng timer **trước khi công bố tag trên origin**, chờ lượt deploy đang chạy hoàn tất và kiểm tra `pending` là `null`.

   ```sh
   sudo systemctl stop ltt-deploy.timer
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   ```

2. Sau khi tag đã ký có mặt trên origin, cập nhật deploy agent và áp cấu hình NATS từ chính tag đó. Bước này cấp ACL cho Moderation, tạo durable consumer cho Moderation và Content, rồi bổ sung khoá ký công khai Moderation vào JWKS hiện tại trong KV `keys`.

   ```sh
   sudo install -m 0644 ops/deploy/release.py /opt/ltt/ops/deploy/
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/apply-nats vX.Y.Z
   ```

3. Bật consumer giải phóng bằng chứng trên Content đang chạy nếu chưa bật. Chờ lệnh hoàn tất trước khi cấp phát Moderation.

   ```sh
   sudo docker service update --detach=false \
     --env-add CONTENT_MODERATION_RELEASE_ENABLED=true ltt_content
   ```

4. Cấp phát Moderation. Dùng `l` cho máy hồ sơ L. Lệnh xác minh manifest, giữ khoá vận hành và kiểm tra NATS đã nhận ACL của Moderation. Sau đó lệnh cài Swarm secrets, cấp DB và hai role riêng, chạy migration từ digest đã ký, dựng một replica và chờ healthcheck. Nếu service đã tồn tại, lệnh bổ sung secret còn thiếu và chỉ chờ healthcheck khi service có replica.

   ```sh
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-moderation vX.Y.Z m
   ```

5. Để agent ghi nhận bản phát hành, kiểm tra trạng thái rồi bật lại timer.

   ```sh
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy vX.Y.Z
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   sudo systemctl start ltt-deploy.timer
   ```

## Quay lui

Dùng `rollback` theo [runbook phát hành](release.md). Khi manifest đích chưa có Moderation, agent đưa service về 0 replica. DB, secrets và ACL được giữ để dùng lại. Lấy `source_schema.moderation` từ `status` cho tag kế tiếp. Sau khi xác minh fingerprint nguồn, agent sẽ bật lại service từ 0 replica.
