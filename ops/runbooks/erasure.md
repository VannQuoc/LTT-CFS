# Xoá tài khoản xuyên service

## Triển khai trên VPS đang chạy

1. Merge T11.15b vào `main`. Chọn lần chạy `release-images` xanh của commit đó, dùng digest Identity, Content và Community từ artifact và hoàn tất PR manifest theo [runbook phát hành](release.md). Máy cần đã cài Content và Community theo [runbook Content](content.md) và [runbook Community](community.md).
2. Qua SSH Tailscale, dừng timer **trước khi đưa tag đã ký lên origin**. Chờ `ltt-deploy.service` kết thúc và kiểm tra `pending` là `null`.

   ```sh
   sudo systemctl stop ltt-deploy.timer
   sudo systemctl is-active ltt-deploy.service
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   ```

3. Sau khi ký và đưa tag lên origin, mở checkout tin cậy chứa T11.15b. Thay `vX.Y.Z` bằng tag đã ký. Cập nhật agent vận hành và chạy **trước** khi deploy các image mới.

   ```sh
   sudo install -m 0644 ops/deploy/release.py /opt/ltt/ops/deploy/
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/apply-nats vX.Y.Z
   ```

   Script giữ khoá vận hành, xác minh tag và manifest, rồi lấy cấu hình NATS từ chính tag đó. Docker config có tên `ltt_nats_auth_<12 ký tự đầu của SHA-256>`. Script đổi cấu hình một lần, chờ NATS khoẻ rồi áp dụng stream và consumer. Chạy lại cùng tag giữ cấu hình và vị trí đọc JetStream. Nếu deploy image trước khi cập nhật ACL, outbox sẽ thử gửi lại khi quyền publish được cấp. Thứ tự đó làm chậm việc xoá xuyên service và các báo cáo hoàn tất, sự kiện vẫn được giữ trong outbox.

4. Xác minh ba consumer mới qua `nats consumer info`, qua đường dẫn dùng NKey quản trị hiện có.

   ```sh
   sudo --preserve-env=SSH_CONNECTION bash -eu -c '
     ops="$PWD/ops"
     secrets=/etc/ltt/bootstrap-secrets
     source ops/hosts/linux/common.sh
     source ops/scripts/bootstrap-functions.sh
     for consumer in content-user-erasure community-user-erasure identity-erasure-completions; do
       tar -cf - -C "$secrets" nats_admin | nats_batch consumer info EVENTS "$consumer"
     done
   '
   ```

   Content và Community lọc `evt.identity.user.erased.v1` và đọc từ đầu phần còn giữ của stream. Identity lọc hai subject báo hoàn tất. Cả ba dùng xác nhận tường minh, tối đa 32 sự kiện chưa xác nhận.
5. Deploy đúng tag, xác minh trạng thái và bật lại timer.

   ```sh
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy vX.Y.Z
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   sudo systemctl start ltt-deploy.timer
   ```

## Sau khôi phục bản sao lưu

1. Giữ lưu lượng người dùng đóng theo [runbook khôi phục](recovery.md).
2. Đến khi hoàn tất T11.15c, dùng file nhật ký JSONL bên ngoài bản sao lưu làm đầu vào cho [`erasure-reconcile-cli`](../../services/identity/src/erasure-reconcile-cli.ts). Chạy `node dist/erasure-reconcile-cli.js <đường-dẫn-jsonl>` trong môi trường Identity đã cấu hình DB khôi phục. Giới hạn quyền đọc file vì nhật ký có ID tài khoản.
3. Bảo đảm NATS có ACL và ba consumer ở trên, rồi khởi động ba service. Sau đối soát, Identity phát sự kiện xoá qua outbox. Job phát lại tiếp tục xử lý các tài khoản còn thiếu báo cáo Content hoặc Community theo `identity.erasure.completionRetryMinutes`. Kiểm tra các consumer và phần báo cáo hoàn tất trước khi mở lại lưu lượng.
