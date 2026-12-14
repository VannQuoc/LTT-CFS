# Triển khai Messaging (T20)

Chuẩn bị Community để kiểm tra quyền nhắn tin và Media để xử lý ảnh. Gateway kết nối đến Messaging trên mạng nội bộ.

1. Tạo manifest ký chứa image `messaging` và fingerprint migration của Messaging. Bao gồm migration Identity `0020_messaging_exports.sql`.
2. Cấp secret `messaging_export_store` theo cấu hình kho xuất dữ liệu của các service. Cấp quyền ghi entry `exports/<id>/messaging.json` theo hồ sơ môi trường hiện hành.
3. Dùng `apply-nats <tag>` để nạp NKey, khóa ký dịch vụ và durable `messaging-user-erasure`, `messaging-user-export`. Bản cấu hình cũng mở các sự kiện ảnh và hoàn tất xóa/xuất.
4. Từ gói vận hành của bản phát hành, chạy `bash ops/scripts/provision-messaging <tag> m` hoặc hồ sơ `l`. Sau đó dùng luồng deploy manifest chuẩn để Identity nhận `MESSAGING_ENABLED`.
5. Kiểm tra health/readiness, cập nhật cài đặt hệ thống `release.messaging` và dùng tài khoản thử để gửi, đọc, thu hồi và xác nhận ảnh riêng. Xem [API nhắn tin](../../docs/api/messaging.md).

Giữ durable, DB và kho xuất trong thời gian xử lý các hồ sơ xóa hoặc xuất đang chờ. Tắt `release.messaging` để dừng truy cập của người dùng trong khi worker tiếp tục xử lý hồ sơ.
