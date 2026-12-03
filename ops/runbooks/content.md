# Đưa Content vào VPS đã chạy v0.1.1

## Chuẩn bị bản phát hành

Chọn bản có đủ bảy digest, gồm `content`, từ workflow `release-images`. PR manifest phải qua `release-staging`. Lần đầu thêm Content, `source_schema.content` là SHA-256 của chuỗi rỗng và `migrations` gồm `content`. Migration thư mục người dùng thuộc Identity và nằm trong cùng bản phát hành.

## Nâng topology qua SSH Tailscale

Thực hiện trong cửa sổ bảo trì. NATS dùng một task với volume riêng và sẽ khởi động lại một lần để nạp ACL mới. Dùng checkout tin cậy của commit đã duyệt trên VPS. Trước khi đẩy tag có chữ ký, tạm dừng timer và chờ deploy đang chạy hoàn tất. Lệnh `status` lấy cùng khoá với deploy và backup.

```sh
sudo systemctl stop ltt-deploy.timer
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
sudo install -o root -g root -m 0644 ops/deploy/deploy.sh ops/deploy/release.py /opt/ltt/ops/deploy/
```

Kiểm tra `pending` là `null`, đẩy tag có chữ ký theo [runbook phát hành](release.md), rồi thay `vX.Y.Z` bằng tag đã ký. VPS hiện tại dùng hồ sơ `m`.

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-content vX.Y.Z m
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy vX.Y.Z
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
sudo systemctl start ltt-deploy.timer
```

`provision-content` xác minh tag, tạo DB và role riêng, nạp ba Swarm secret từ file root mode 0600, cập nhật ACL chỉ đọc cho NKey Content rồi tạo service ở 0 replica. Agent kiểm fingerprint, chạy migration bằng image đã ký và tăng lên 1 replica trước khi cập nhật Gateway. Có thể chạy lại bước chuẩn bị sau khi gián đoạn. Kiểm tra log của agent nếu deploy dừng ở cổng RAM hoặc fingerprint.

Dùng `rollback` trong runbook phát hành khi cần quay về v0.1.1. Content trở về 0 replica. Agent giữ DB, lịch sử migration, secret và ACL mới. Dùng fingerprint thực tế từ `status` cho bản phát hành kế tiếp.

## Cấp và thu quyền quản trị hệ thống

Đăng ký và đăng nhập tài khoản cần cấp quyền. Lấy UUID `id` từ `GET /api/identity/me` của tài khoản đó. Chạy lệnh trên VPS trong phiên SSH Tailscale, từ checkout tin cậy.

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/grant-platform-admin grant UUID
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/grant-platform-admin revoke UUID
```

Thay đổi cờ quyền thu hồi các phiên hiện tại của tài khoản qua outbox. Lệnh chạy lặp với cùng trạng thái và báo lỗi nếu UUID chưa tồn tại. Sau khi cấp, đăng nhập lại, thiết lập TOTP và giữ mã khôi phục trong nơi lưu an toàn. Mọi yêu cầu quản trị cần MFA còn hiệu lực trên phiên đang dùng. Xem [hợp đồng P1](../../docs/api/p1-slice.md) để xác thực lại.
