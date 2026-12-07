# Vận hành Campus

1. Dùng manifest đã ký có image Campus, migration Campus, Moderation, Notification
   và Identity. Cần bản Media hiểu phiếu `campus` và các sự kiện ảnh mới. Xác minh
   image PostgreSQL đang chạy có gói PostGIS 3. Campus dùng pool 2 kết nối ở cả M và L.
2. Tạo secret Swarm `campus_export_store` theo
   [hợp đồng kho xuất](data-export.md). Chỉ cấp quyền cần thiết trên tiền tố
   `exports/` trong bucket riêng. Cấu hình các bên xuất hiện có trước khi mở tải ZIP.
3. Chạy `apply-nats <tag>` theo quy trình phát hành để cập nhật ACL, consumer và
   JWKS. Chạy `bash ops/scripts/provision-campus <tag> m|l`. Lệnh cấp DB độc lập, tạo PostGIS trong
   schema riêng, kiểm quyền DB và chạy migration từ image đã ký. Phát hành tag để
   Identity tham gia xuất và xoá Campus theo manifest.
4. Dùng Settings để bật `release.campus` ở trường thí điểm. Gán riêng
   `MANAGE_CAMPUS_DATA` cho quản trị dữ liệu trường và `MODERATE_PLACES` cho
   người duyệt đóng góp. Các thao tác này cần phiên MFA nhân sự. Thiết lập vùng
   nhìn, loại và nhãn qua API.
5. Nhập danh sách bằng `node dist/import-teachers.js <schoolId> <file.json>`
   trong môi trường của Campus đã cấp URL DB qua secret hiện có. Lệnh cập nhật
   theo cặp trường và `externalKey` trong một giao dịch. Xem [mẫu JSON](../../docs/api/campus.md).
6. Kiểm `/health/ready`, phiên trường thí điểm, lọc bản đồ, duyệt thử, nhận thông báo,
   lấy bản xuất của chính chủ và xoá tài khoản thử. Kiểm lag của `campus-events`
   và `campus-user-export`. Không đưa dữ liệu cá nhân hay điểm vị trí vào log khi gỡ lỗi.

Đóng pilot bằng cách tắt `release.campus` ở trường. Giữ service và consumer hoạt
động để tiếp tục xuất, xoá và giữ bằng chứng. Quay lui qua manifest có thể đưa
Campus về 0 replica. Giữ DB và secret để tiếp tục các công việc chờ sau khi khôi
phục bản hỗ trợ Campus.
