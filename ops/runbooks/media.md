# Triển khai Media (T14)

## Chủ dự án chuẩn bị R2 và Cloudflare

- Tạo hai bucket R2. Gắn tên miền CDN vào bucket công khai. Bucket riêng tư dùng URL ký tại điểm cuối S3 và tắt truy cập công khai.
- Áp dụng vòng đời bucket riêng tư theo [lifecycle.json](../r2/lifecycle.json). Cấu hình CORS cho origin ứng dụng và PUT với `Content-Type`, `Content-Length`, `If-None-Match`. Trình duyệt tự đặt `Content-Length` theo blob. Client gửi hai header còn lại.
- Nạp khoá R2 có quyền đọc, ghi, sao chép và xoá trong hai bucket vào `r2_access_key_id` và `r2_secret_access_key`. Nạp token Cloudflare có quyền Cache Purge trên zone của tên miền CDN vào `cloudflare_media_token`. Đặt các tệp trong `/etc/ltt/bootstrap-secrets/` với quyền theo [runbook bootstrap](bootstrap.md).
- Tạo `/etc/ltt/media.env` do root sở hữu với `R2_ENDPOINT`, `MEDIA_PRIVATE_BUCKET`, `MEDIA_PUBLIC_BUCKET`, `MEDIA_PUBLIC_ORIGIN` và `CLOUDFLARE_MEDIA_ZONE`. API và worker dùng chung các giá trị này.
- Khoá `safety.scanner.enabled` ở mức hệ thống thành `false` trước khi mở tải ảnh. Nếu bật quét khi mô hình chưa sẵn sàng, ảnh nhận trạng thái `failed` và bị chặn phát hành. Media-worker kiểm tra MP4 do trình duyệt nén và xử lý ảnh poster qua Sharp. Image hiện tại giữ ngân sách 200 MB theo D-074.
- Kiểm tra cấu hình cache CDN. Khi đổi phạm vi, Media đổi khoá ảnh và xếp lịch xoá bản cũ. Worker thử lại việc xoá object và xoá cache nếu một bước thất bại.

## Phát hành

1. Dùng manifest đã ký có image `media` và fingerprint schema tương ứng. Hai tiến trình dùng cùng digest. `media-worker` chạy một replica và dừng bản cũ trước khi cập nhật hoặc quay lui.
2. Chạy `bash ops/scripts/apply-nats vX.Y.Z` rồi `bash ops/scripts/provision-media vX.Y.Z m|l` với hồ sơ máy tương ứng. Chạy deploy để release agent ghi manifest và bật theo dõi xác nhận xoá Media ở Identity.
3. Kiểm tra cả hai healthcheck. Thử tải ảnh, gắn vào bài, mở URL CDN, xoá bài và kiểm tra URL cũ. Thử báo cáo, xoá bài, đọc bản sao bằng chứng qua hồ sơ và đóng hồ sơ. Theo dõi log `service.backgroundFailed`, tuổi tác vụ và số lần thử lại trong `media_jobs`.
4. Khi quay về bản chưa có Media, release agent đưa cả hai replica về 0 và giữ schema mở rộng. Khi Media được cấp lại, worker tiếp tục các công việc đã ghi.

API lấy phiếu qua `POST /api/media/tickets`, hoàn tất qua `POST /api/media/tickets/:id/complete` và đọc trạng thái qua `GET /api/media/assets/:id`. Gửi ID ảnh `ready` trong trường `mediaIds` khi tạo bài. Dùng bucket riêng cho dữ liệu thử. Các luồng story, chat và ảnh xem một lần cần service nghiệp vụ cung cấp phạm vi người xem và hạn truy cập trước khi mở cho người dùng.
