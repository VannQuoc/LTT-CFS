# Email giao dịch của Identity

`email.transport` mặc định là `log` và chỉ ghi tên loại thư. Chế độ `resend` gửi OTP, thư đặt lại mật khẩu và cảnh báo bảo mật của Identity.

1. Trong Resend, xác minh tên miền gửi, tạo API key chỉ có quyền gửi cho tên miền này và tắt theo dõi lượt mở, lượt bấm. Điền `RESEND_FROM_EMAIL` bằng địa chỉ thuộc tên miền đó trong cấu hình triển khai riêng. Giữ bản cấu hình production trong repo ở giá trị `disabled`.
2. Đặt khoá trong file `identity_resend_api_key` ở `/etc/ltt/bootstrap-secrets` với quyền `0600`. Khi bootstrap máy mới, stack gắn Docker secret vào `RESEND_API_KEY_FILE`. Bootstrap tạo giá trị `disabled` nếu chưa có khoá.
3. Với stack đang chạy, thực hiện trong cửa sổ bảo trì và dùng chung khoá vận hành của deploy agent. Tạo Docker secret từ file và gắn vào Identity ở đường dẫn `/run/secrets/identity_resend_api_key`. Nếu stack đã gắn secret `disabled`, tạo secret với tên mới và giữ đích mount cũ khi cập nhật service. Đặt `RESEND_FROM_EMAIL` trong env của service. Deploy agent giữ các biến và secret hiện có khi đổi image.
4. Hoàn tất trang web `/reset-password` trước khi bật gửi thật. Trang đọc `token` từ fragment, xoá fragment khỏi thanh địa chỉ và gửi token trong body của API xác nhận đặt lại mật khẩu. Với staging, chỉ các địa chỉ trong `email.stagingAllowlist` nhận được thư. Chế độ drill khoá gửi thật.
5. Đổi `email.transport` sang `resend` qua [API cài đặt](../../docs/api/settings.md). Cấu hình `email.sendTimeoutMs`, `email.sendRetries` và `email.sendRetryDelayMs` điều khiển việc thử lại lỗi tạm thời. Theo dõi số lượng log `identity.mail.deliveryFailed`. Khi cần ngừng gửi ra ngoài, trả `email.transport` về `log`.

Webhook thư dội và báo thư rác, sổ chặn địa chỉ và huỷ nhận email thuộc T15b của Notification theo Plan 3 §5.12 và Plan 4 §5. Hoàn tất T15b trước khi nghiệm thu luồng xử lý thư dội toàn hệ thống.
