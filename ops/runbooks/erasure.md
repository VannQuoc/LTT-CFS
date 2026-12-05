# Xoá tài khoản xuyên service

## Triển khai trên VPS đang chạy

1. Merge các thay đổi vào `main`. Chọn lần chạy `release-images` xanh của commit phát hành, dùng digest Identity, Content và Community từ artifact và hoàn tất PR manifest theo [runbook phát hành](release.md). Máy cần đã cài Content và Community theo [runbook Content](content.md) và [runbook Community](community.md).
2. Qua SSH Tailscale, dừng timer **trước khi đưa tag đã ký lên origin**. Chờ `ltt-deploy.service` kết thúc và kiểm tra `pending` là `null`.

   ```sh
   sudo systemctl stop ltt-deploy.timer
   sudo systemctl is-active ltt-deploy.service
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   ```

3. Sau khi ký và đưa tag lên origin, mở checkout tin cậy tại tag. Với bản phát hành T11.15c, cấp kho B2 và gắn khoá theo phần dưới. Thay `vX.Y.Z` bằng tag đã ký. Cập nhật agent vận hành và chạy **trước** khi deploy các image mới.

   ```sh
   sudo install -m 0644 ops/deploy/release.py /opt/ltt/ops/deploy/
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/apply-nats vX.Y.Z
   ```

   Script giữ khoá vận hành, xác minh tag và manifest, rồi lấy cấu hình NATS từ chính tag đó. Docker config có tên `ltt_nats_auth_<12 ký tự đầu của SHA-256>`. Script đổi cấu hình một lần, chờ NATS khoẻ rồi áp dụng stream và consumer. Chạy lại cùng tag giữ cấu hình và vị trí đọc JetStream. Nếu deploy image trước khi cập nhật ACL, outbox sẽ thử gửi lại khi quyền publish được cấp. Thứ tự đó làm chậm việc xoá xuyên service và các báo cáo hoàn tất, sự kiện vẫn được giữ trong outbox.

4. Xác minh năm consumer từ T17 qua `nats consumer info`, qua đường dẫn dùng NKey quản trị hiện có.

   ```sh
   sudo --preserve-env=SSH_CONNECTION bash -eu -c '
     ops="$PWD/ops"
     secrets=/etc/ltt/bootstrap-secrets
     source ops/hosts/linux/common.sh
     source ops/scripts/bootstrap-functions.sh
     for consumer in content-user-erasure community-user-erasure settings-user-erasure identity-erasure-completions identity-erasure-ledger; do
       tar -cf - -C "$secrets" nats_admin | nats_batch consumer info EVENTS "$consumer"
     done
   '
   ```

   Content, Community và Settings lọc `evt.identity.user.erased.v1` và đọc từ đầu phần còn giữ của stream. Identity có durable lọc ba subject báo hoàn tất và durable `identity-erasure-ledger` lọc `evt.identity.erasure.logged.v1`. Các durable dùng xác nhận tường minh, tối đa 32 sự kiện chưa xác nhận.
5. Deploy đúng tag, xác minh trạng thái và bật lại timer.

   ```sh
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy vX.Y.Z
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   sudo systemctl start ltt-deploy.timer
   ```

## Cấp kho nhật ký B2

1. Tạo bucket **private** `ltt-ops-erasure-meomeo` (tên bucket B2 là duy nhất toàn cầu; repo đã điền sẵn tên này, đổi tên thì sửa cả `ops/env/production.env`) ở Backblaze B2, bật Object Lock và giữ versioning. Lấy S3 endpoint của bucket, ví dụ `https://s3.us-east-005.backblazeb2.com` với region `us-east-005`. Đặt lifecycle riêng cho `ledger/`: chỉ ẩn object từ lúc đã đủ số ngày giữ bản sao lưu dài nhất cộng 30 ngày và đã qua thời hạn giữ nhật ký cấu hình. Xoá phiên bản đã ẩn sau ít nhất một ngày. Với cấu hình mặc định hiện tại, đặt ẩn sau 120 ngày và xoá sau 1 ngày. Khi tăng hạn giữ nhật ký hoặc bản sao lưu, cập nhật lifecycle trước. [Object Lock](https://help.backblaze.com/hc/en-us/articles/360052973274-Object-Lock-FAQs) · [Lifecycle](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules)
2. Tạo application key riêng chỉ cho bucket này với `listFiles`, `readFiles`, `writeFiles` và `writeFileRetentions`. Dùng key quản trị có `readFileRetentions` để kiểm tra mode và hạn khoá. Bỏ quyền `deleteFiles`, `deleteBuckets` và `bypassGovernance`. [Quyền application key](https://www.backblaze.com/docs/cloud-storage-application-key-capabilities)
3. Repo đã điền sẵn ba giá trị dưới đây trong `ops/env/production.env` (cùng vùng với bucket pgBackRest). Chỉ khi bucket khác vùng hoặc khác tên mới ghi đè trong file root-owned `/etc/ltt/bootstrap.env`.

   ```dotenv
   ERASURE_LEDGER_ENDPOINT=https://s3.us-east-005.backblazeb2.com
   ERASURE_LEDGER_REGION=us-east-005
   ERASURE_LEDGER_BUCKET=ltt-ops-erasure-meomeo
   ```

   Lưu riêng key ID và app key vào hai file root-owned quyền `0600`. Trên VPS đang chạy, giữ timer deploy tắt, chạy lệnh sau qua SSH Tailscale từ checkout tin cậy tại tag. Script lấy khoá vận hành, lưu hai file nguồn trong `/etc/ltt/bootstrap-secrets`, gắn hai Docker secret và cập nhật Identity. Chạy lại với cùng file và cấu hình sẽ không thay task. Với VPS mới, nạp thẳng hai file vào thư mục bootstrap theo [runbook bootstrap](bootstrap.md).

   ```sh
   sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-erasure-ledger /root/erasure-ledger-key-id /root/erasure-ledger-app-key
   ```

4. Áp NATS rồi triển khai image theo phần trên. Sau deploy, dùng chính SDK và cấu hình của Identity để PUT, LIST và GET một object thử. Thay `<identity-container>` bằng container khoẻ tìm qua nhãn `com.docker.swarm.service.name=ltt_identity`.

   ```sh
   sudo docker exec -i <identity-container> node --input-type=module <<'JS'
   import { randomUUID } from 'node:crypto';
   import { ObjectStore } from '@ltt/object-store';
   import { env, readErasureLedgerEnv } from './dist/env.js';
   try {
     const options = readErasureLedgerEnv(env.read());
     if (!options) throw new Error();
     const store = new ObjectStore(options);
     try {
       const key = 'ops-probe/' + randomUUID() + '.json';
       const body = '{"probe":true}';
       const lockUntil = new Date(Date.now() + 86400000);
       await store.putObject(key, body, { contentType: 'application/json', lockUntil });
       const listed = await store.listKeys(key).next();
       if (listed.value !== key || new TextDecoder().decode(await store.getObject(key)) !== body)
         throw new Error();
       console.log(key, lockUntil.toISOString());
     } finally {
       store.close();
     }
   } catch {
     console.error('Kiểm tra ghi và đọc nhật ký B2 thất bại.');
     process.exitCode = 1;
   }
   JS
   ```

   Kiểm tra object vừa in trong B2 bằng tài khoản quản trị, xác nhận phiên bản có mode COMPLIANCE và đúng hạn. Dọn object thử sau khi khoá hết hạn. Giám sát lỗi `erasure.ledgerWriteFailed` và tồn đọng của durable trước khi chạm giới hạn lưu 7 ngày của `EVENTS`. Durable đọc lại phần stream còn giữ khi cài lần đầu. Đối chiếu các thao tác xoá cũ hơn với bản nhật ký JSONL ngoài bản sao lưu nếu có.

## Sau khôi phục bản sao lưu

1. Khôi phục PostgreSQL theo [runbook khôi phục](recovery.md) và giữ Tunnel tắt. Dựng lại NATS và Valkey theo quy trình PITR. Với ca diễn tập dùng dữ liệu tổng hợp, chụp bản sao trước khi tạo yêu cầu rồi tạo ba ca có nhật ký B2: đã xoá, còn chờ và đã huỷ. Chọn lại bản sao cũ đó để khôi phục.
2. Khi Identity trỏ đúng DB vừa khôi phục và đã có cấu hình B2, chạy đối soát trước khi mở lưu lượng.

   ```sh
   sudo docker exec <identity-container> node dist/erasure-reconcile-cli.js --from-ledger
   ```

   Lệnh phải thoát với mã 0. Nếu không đọc được bucket, object sai định dạng hoặc nghi thiếu lịch sử, giữ Tunnel tắt và xác minh mốc nhật ký. Lệnh lấy phiên bản đang hiển thị trong B2. Khi nghi có dấu ẩn hoặc ghi đè, chủ dự án đối chiếu các phiên bản object bằng tài khoản quản trị. Có thể dùng `node dist/erasure-reconcile-cli.js <đường-dẫn-jsonl>` với file nhật ký đã xác minh, sắp theo thời điểm và giới hạn quyền đọc.
3. Chờ outbox của Identity phát sự kiện và job phát lại nhận đủ báo cáo từ Content và Community. Xác minh tài khoản đã xoá không đăng nhập lại được, yêu cầu đang chờ giữ đúng `dueAt` gốc và tài khoản đã huỷ vẫn hoạt động. Kiểm tra durable và báo cáo hoàn tất trước khi mở Tunnel. Ghi mốc khôi phục, kết quả đối soát và thời điểm job hoàn tất vào biên bản diễn tập.
