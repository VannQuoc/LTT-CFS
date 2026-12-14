# Triển khai Realtime

- uWebSockets.js ghim **20.72.0** theo Plan 1 và ADR-0002. Image dịch vụ dùng Debian Trixie. WebSocket lắng nghe cổng 3001 trong mạng `api-proxy`; Caddy nhận `/ws` từ mạng Tunnel và đặt IP từ Cloudflare. HTTP nội bộ dùng cổng 3000.
- Với máy đang chạy, cập nhật hạ tầng từ bản đã duyệt và chạy `apply-nats vX.Y.Z` trước `provision-realtime vX.Y.Z m|l`. Dùng cửa sổ bảo trì khi sửa ACL Valkey. Lệnh cấp NKey, khóa ký, mật khẩu Valkey, cấu hình Caddy và topology 0 replica; deploy theo manifest đã ký sẽ khởi động dịch vụ.
- Manifest có image Realtime riêng. Schema `pts` thuộc Messaging và migration hàng push thuộc Notification. Xác minh các migration trước khi bật `release.realtime`. Chạy `node tools/check-nats.mjs` ở môi trường kiểm thử Docker và kiểm tra cả `realtime-messaging` lẫn `realtime-offline`.
- Khi kiểm tra qua ứng dụng, thử cấp vé và kết nối `/ws`, thu hồi phiên, tải lại sau khi ngắt mạng và gửi tin khi thiết bị người nhận ngoại tuyến. Khi tắt `release.realtime`, phiên đang mở sẽ đóng. Quay lui manifest bỏ Realtime sẽ đưa replica về 0.
- Vé và lease ngắn hạn nằm trong Valkey. Luồng push ngoại tuyến dùng JetStream và khử trùng theo sự kiện. Dữ liệu đồng bộ ở PostgreSQL được dọn theo `retention.userEventDays`.
- Trong registry, giới hạn frame và hàng đợi mỗi socket yêu cầu khởi động lại tiến trình để uWebSockets.js đọc giới hạn mới. Các tham số khác áp dụng khi đọc cấu hình.
