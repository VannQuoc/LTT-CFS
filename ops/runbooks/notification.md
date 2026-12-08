# Cấp phát Notification

Chọn manifest đã ký chứa `notification` và các bản Community, Moderation, Identity và Gateway tương ứng cùng bản phát hành. Lần đầu, đặt `source_schema.notification` bằng SHA-256 của chuỗi rỗng và thêm `notification` vào `migrations`. Đưa manifest qua staging trên Linux theo [runbook phát hành](release.md).

1. Chạy `ops/scripts/apply-nats vX.Y.Z` theo quyền vận hành hiện có. Script lấy ACL và durable từ tag đã xác minh, tạo NKey và thêm khoá xác minh Notification vào JWKS hiện tại.
2. Chạy `ops/scripts/provision-notification vX.Y.Z m` hoặc dùng hồ sơ `l`. Script tạo DB và role app/migrate riêng, nạp Swarm secrets, migrate bằng image trong manifest, triển khai service và kiểm tra readiness.
3. Chạy phát hành theo manifest. Kiểm tra các API thông báo qua Gateway bằng tài khoản thử. Xác minh consumer `notification-events` xử lý kết quả đóng hồ sơ và Identity nhận xác nhận xoá.
4. Để bật Web Push, đặt `NOTIFICATION_VAPID_CONTACT` là URI liên hệ và `NOTIFICATION_PUSH_ORIGINS` là danh sách origin HTTPS của nhà cung cấp push, cách nhau bằng dấu phẩy, khi triển khai stack. Khoá riêng `notification_vapid_key` được cấp qua Swarm secret. Thử gửi bằng tài khoản chọn nhận push. Dùng Settings để bật/tắt gửi. Staging và drill luôn tắt gửi ra ngoài.

Rollback theo manifest chưa có Notification đưa service về 0 replica và giữ schema mở rộng, ACL và secrets. Đưa Identity về bản tương ứng trong cùng lượt rollback để danh sách bên xác nhận xoá khớp. Lần bật lại lấy fingerprint từ trạng thái thực tế của DB. Không đổi khoá VAPID khi cấp phát lại vì đăng ký hiện có gắn với khoá công khai.

## Phát hành T15b

Manifest gồm Content, Community, Moderation, Notification và Gateway. Khai báo migration cộng thêm cho Content và Notification. Dùng `apply-nats` trên bản phát hành T15b để cấp consumer `notification-activity`, quyền phát theo service và khoá công khai Content trong KV `keys`. Chạy `provision-content` của bản phát hành để nạp Swarm secret `content_signing_key` trước khi nâng image Content. Route kiểm tra cặp người dùng ở Community phải sẵn sàng khi Notification bắt đầu nhận sự kiện Content.

Consumer kết quả báo cáo cũ và consumer hoạt động có durable riêng. Gateway gửi cờ nội bộ để nhận các loại bổ sung. Gateway cũ tiếp tục đọc hộp kết quả báo cáo. Khi quay lui Notification, giữ bảng hoạt động, dấu xoá và durable để bản tiếp theo tiếp tục xử lý. Giữ quyền NATS mới nếu producer mới vẫn còn chạy.
