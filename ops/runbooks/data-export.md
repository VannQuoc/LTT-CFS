# Vận hành bản xuất dữ liệu cá nhân

## Kho riêng tư và cấu hình

- Dùng kho `media-private` theo Plan 4 §9.3. Dành tiền tố `exports/` cho tác vụ này và chặn phân phối qua CDN. Mỗi yêu cầu có tiền tố `exports/<id>/` trong đó ID là UUID của lần xuất.
- Tạo credential riêng cho Identity và từng service Content, Community, Settings, Moderation, Notification, Media. Identity cần đọc và xoá dưới `exports/`, ghi ZIP và dấu huỷ. Mỗi participant cần ghi và xoá riêng file JSON theo tên service, đọc metadata dấu `cancelled` và huỷ lượt tải nhiều phần của mình. Cấp đúng các quyền đọc, ghi, xoá và multipart cần thiết. Với nhà cung cấp hỗ trợ IAM theo mẫu khoá, giới hạn thêm theo tên file của service. Xác minh quyền xoá phiên bản cũ nếu bucket có versioning hoặc dùng lifecycle theo tiền tố để xoá phiên bản cũ trong thời hạn lưu.
- Khi thử quyền của participant, kiểm tra `HEAD` dấu huỷ có sẵn trả 200 và dấu chưa tồn tại trả 404. Cấp quyền liệt kê cần thiết theo cơ chế của nhà cung cấp nếu kho trả 403 cho object chưa tồn tại.
- Cấp cho mỗi Swarm service một secret JSON với các trường `endpoint`, `region`, `bucket`, `accessKeyId`, `secretAccessKey`. Mount secret vào `/run/secrets/export_store` và đặt `EXPORT_STORE_FILE=/run/secrets/export_store` trong cấu hình triển khai của service. Dùng endpoint S3 HTTPS cho địa chỉ có thể mở từ trình duyệt. Cấu hình này chỉ dùng ở Media API. Giữ mount và biến trong định nghĩa triển khai khi áp lại stack, cập nhật secret bằng tên có phiên bản.
- Áp dụng cấu hình NATS và chạy migration Identity trước khi bật. Bật sáu participant trước, sau đó mới cấp secret cho Identity. Có thể thử bằng kênh `email.transport=log`. Giữ export tắt trong drill phục hồi bằng cách bỏ cấu hình secret để dữ liệu phục hồi không thao tác kho xuất thật.

## Vòng đời và xử lý sự cố

- `identity.export.requestDays` mặc định 7 ngày. `identity.export.collectionHours` mặc định 24 giờ. `retention.dataExportDays` tính từ lúc dựng ZIP và mặc định 7 ngày. `identity.export.reauthMinutes` và `identity.export.signedUrlSeconds` mặc định 15 phút và 60 giây.
- Theo dõi hàng đợi của các durable `<service>-user-export` và `identity-export-completions`. Consumer thử lại lỗi lưu trữ cho đến khi hết hạn thu thập. Khôi phục kết nối kho hoặc quyền credential trước khi phát lại sự kiện. Theo dõi backlog và lỗi nền của Identity, không in payload, địa chỉ email hoặc URL ký khi chẩn đoán.
- Identity ghi dấu `cancelled` rồi xoá ZIP và các phần JSON khi hết hạn hoặc khi tài khoản chờ xoá hay bị xoá. Hạn lifecycle dự phòng cho `exports/` phải dài hơn tổng hạn thu thập tối đa thực tế và hạn giữ ZIP, ví dụ 9 ngày với mặc định. Áp dụng xoá dấu huỷ, bản cũ và tải multipart bỏ dở theo tiền tố. Kiểm lại lifecycle trước khi tăng thời hạn trong registry.
- Nếu cần tạm dừng, ngừng tiếp nhận yêu cầu mới ở Gateway và giữ worker Identity cùng quyền xoá để dọn các phiên còn hạn. Khi khôi phục, xác minh một tài khoản thử tải được bản của mình, tài khoản khác nhận 404 và sau xoá tài khoản URL vừa cấp không còn tải được sau khi worker dọn object.

Xem [API xuất dữ liệu](../../docs/api/data-export.md).
