# AGENTS.md — Campus

Chỉ đọc và ghi DB của Campus. Kiểm quyền thành viên theo trường qua Community.
Bảng tác giả đánh giá chỉ phục vụ kiểm quyền, xoá tài khoản, xuất của chính chủ và
hiển thị đánh giá công khai. Đánh giá ẩn danh ra khỏi service bằng UUIDv4 và thời
gian làm tròn. Điểm truy vấn khoảng cách đi trong thân yêu cầu, không ghi vào DB
hoặc log. Ảnh dùng hợp đồng với Media, giấy phép tải ảnh phát hành sau kiểm quyền trường.
