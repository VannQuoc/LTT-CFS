# Email giao dịch của Identity

`email.transport` mặc định là `log` và chỉ ghi tên loại thư. Chế độ `resend` gửi OTP, thư đặt lại mật khẩu và cảnh báo bảo mật của Identity.

1. Trong Resend, xác minh tên miền gửi, tạo API key chỉ có quyền gửi cho tên miền này và tắt theo dõi lượt mở, lượt bấm. Điền `RESEND_FROM_EMAIL` bằng địa chỉ thuộc tên miền đó trong cấu hình triển khai riêng. Giữ bản cấu hình production trong repo ở giá trị `disabled`.
2. Đặt khoá trong file `identity_resend_api_key` ở `/etc/ltt/bootstrap-secrets` với quyền `0600`. Khi bootstrap máy mới, stack gắn Docker secret vào `RESEND_API_KEY_FILE`. Bootstrap tạo giá trị `disabled` nếu chưa có khoá.
3. Với stack đang chạy, thực hiện trong cửa sổ bảo trì và dùng chung khoá vận hành của deploy agent. Tạo Docker secret từ file và gắn vào Identity ở đường dẫn `/run/secrets/identity_resend_api_key`. Nếu stack đã gắn secret `disabled`, tạo secret với tên mới và giữ đích mount cũ khi cập nhật service. Đặt `RESEND_FROM_EMAIL` trong env của service. Deploy agent giữ các biến và secret hiện có khi đổi image.
4. Hoàn tất trang web `/reset-password` trước khi bật gửi thật. Trang đọc `token` từ fragment, xoá fragment khỏi thanh địa chỉ và gửi token trong body của API xác nhận đặt lại mật khẩu. Với staging, chỉ các địa chỉ trong `email.stagingAllowlist` nhận được thư. Chế độ drill khoá gửi thật.
5. Đổi `email.transport` sang `resend` qua [API cài đặt](../../docs/api/settings.md). Cấu hình `email.sendTimeoutMs`, `email.sendRetries` và `email.sendRetryDelayMs` điều khiển việc thử lại lỗi tạm thời. Theo dõi số lượng log `identity.mail.deliveryFailed`. Khi cần ngừng gửi ra ngoài, trả `email.transport` về `log`.

## Webhook và email thông báo

1. Áp dụng migration Identity `0017_email_delivery` và Notification `0005_email_queue` trước khi đưa image mới vào stack. Triển khai Settings và Identity trước Gateway, sau đó triển khai Notification.
2. Đăng ký URL `https://<tên-miền-app>/api/v1/email/resend/webhook` trong Resend. Chọn `email.bounced` và `email.complained`. Lấy signing secret dạng `whsec_…` từ mục chi tiết webhook. [Xác minh webhook Resend](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests).
3. Đặt signing secret vào file `identity_resend_webhook_secret` trong `/etc/ltt/bootstrap-secrets` (quyền `0600`). Stack đọc qua `RESEND_WEBHOOK_SECRET_FILE`. Trên stack cũ, cấp Docker secret trong cửa sổ bảo trì theo quy trình bước 3 ở trên và gắn vào `/run/secrets/identity_resend_webhook_secret`. Giá trị `disabled` tắt nhận webhook và gửi email thông báo.
4. Thử bằng sự kiện thử nghiệm đã ký, đồng bộ giờ Gateway và Identity. Identity kiểm tra HMAC-SHA256 trên byte gốc với ba header Svix, chấp nhận sai lệch đồng hồ tối đa 5 phút và bỏ qua ID đã xử lý. [Cách xác minh HMAC của Svix](https://docs.svix.com/receiving/verifying-payloads/how-manual).
5. Kiểm tra bản thư thử có chữ ký DKIM bao phủ cả hai header hủy nhận. Giữ tracking link tắt và cấu hình hệ thống quan sát để loại query string của tuyến hủy nhận khỏi access log. Xác nhận hộp thư nhận hỗ trợ one-click trước khi bật kênh. [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html).
6. Đặt `email.dailyCap` theo gói gửi và `email.securityReserve` theo số lượt muốn giữ cho thư bảo mật và OTP. Mỗi lần thử gửi được tính vào mức theo ngày UTC kể cả khi nhà cung cấp không trả xác nhận. Email thông báo mặc định tắt từng loại. Thông báo đủ điều kiện được gửi sau giờ yên lặng nếu còn trong `email.notification.maxAgeHours`.

Identity giữ HMAC địa chỉ theo `AUTH_HASH_KEY`. Giữ nguyên khoá này khi thay API key hoặc webhook secret. Nếu buộc phải đổi khóa HMAC, dùng danh sách chặn ở Resend để đối soát và lập lại mục chặn trước khi bật gửi tiếp. Tài khoản có địa chỉ bị chặn nhận cờ `emailDeliveryIssue` trong `GET /api/identity/me`. Nhắc người dùng cập nhật địa chỉ qua luồng tài khoản khi giao diện hỗ trợ.
