# Xuất dữ liệu cá nhân

Gọi qua Gateway bằng `Authorization: Bearer <access-token>`. Cả ba tuyến dùng quyền `OWN_SESSION` và trả `Cache-Control: no-store`.

| Phương thức | Đường dẫn | Kết quả |
|---|---|---|
| POST | `/api/identity/me/exports` | `200` và trạng thái bản xuất. Gửi body rỗng hoặc `{}`. |
| GET | `/api/identity/me/exports` | `200` và trạng thái bản còn hạn của chủ phiên. |
| GET | `/api/identity/me/exports/:id/download` | `302` với `Location` là URL ký của file ZIP. |

Phản hồi trạng thái gồm `id`, `status` (`pending` hoặc `ready`) và `expiresAt` (ISO 8601 UTC). Khi đang thu thập, `expiresAt` là hạn hoàn tất. Khi sẵn sàng, đó là hạn tải. Gửi lặp trong thời gian bản xuất còn hiệu lực trả về cùng ID. Mặc định mỗi tài khoản tạo được một bản mỗi 7 ngày. Khi chưa hết giới hạn và bản trước đã bị dọn, POST trả `429 p1.export_rate_limited`.

Tải yêu cầu đúng chủ sở hữu và phiên đăng nhập chưa quá 15 phút theo cấu hình. Hết thời gian xác thực trả `403 p1.reauth_required`. Không tìm thấy bản, bản thuộc tài khoản khác, còn đang xử lý hoặc đã hết hạn trả `404 p1.not_found`. URL ký sống tối đa 60 giây và dùng được bởi người có URL trong khoảng đó. Khi thiếu phiên hợp lệ trả `401 p1.invalid_session`. Khi dịch vụ xuất chưa được cấu hình trả `503 p1.unavailable`.

ZIP gồm JSON của Identity, Content, Community, Settings, Moderation, Notification và Media. Bài và bình luận tự đăng ẩn danh được đánh dấu `anonymous: true` và dùng ID công khai. Phần Media chứa thông tin tệp do người dùng tải lên. Yêu cầu xoá tài khoản làm mất quyền tải ngay và công việc dọn dẹp xoá các object liên quan. Thư báo hoàn tất chỉ dẫn đến Cài đặt.
