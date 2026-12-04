# API Community · T12.2

Các tuyến nội bộ nhận `X-Service-Token` của Gateway và `Authorization: Bearer <access-token>`. Phản hồi có `Cache-Control: no-store`. Gateway kiểm tra quyền quản trị hệ thống và MFA trước khi gọi tuyến `SYSTEM_ADMIN`. Các đường dẫn công khai trong bảng dự kiến mở ở T12.7.

| Phương thức | Đường dẫn Gateway | Đường dẫn nội bộ | Quyền | Kết quả |
|---|---|---|---|---|
| GET | `/api/community/me/account` | `/internal/v1/community/me/account` | `OWN_SESSION` | 200, hồ sơ của tôi |
| PUT | `/api/community/me/account` | `/internal/v1/community/me/account` | `OWN_SESSION` | 200, hồ sơ đã cập nhật |
| GET | `/api/community/accounts/by-handle/:handle` | `/internal/v1/community/accounts/by-handle/:handle` | `OWN_SESSION` | 200, tài khoản đang hoạt động |
| GET | `/api/community/accounts/:id/managers` | `/internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | 200, danh sách người quản lý |
| POST | `/api/community/accounts/:id/managers` | `/internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | 204 |
| PUT | `/api/community/accounts/:id/managers/:userId` | `/internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | 204 |
| DELETE | `/api/community/accounts/:id/managers/:userId` | `/internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | 204 |
| POST | `/api/community/accounts/:id/owner` | `/internal/v1/community/accounts/:id/owner` | `OWN_SESSION` | 204 |
| POST | `/api/admin/community/accounts` | `/internal/v1/admin/community/accounts` | `SYSTEM_ADMIN` | 201, trang vừa tạo |

## Tài khoản và hồ sơ

- DTO tài khoản gồm `id` (UUIDv7), `type`, `handle`, `displayName`, `bio` và `schoolId` (UUID hoặc `null`). Hai tuyến hồ sơ cá nhân trả thêm `handleChangedAt` (ISO 8601 có múi giờ hoặc `null`).
- Lần đầu gọi GET hồ sơ tự tạo tài khoản cá nhân. Handle ban đầu có tiền tố `u` và 10 ký tự base32 chữ thường ngẫu nhiên. Tên hiển thị ban đầu dùng handle. PUT nhận ít nhất một trường trong `handle`, `displayName`, `bio`, `schoolId` và trả 404 nếu tài khoản chưa được tạo.
- Handle dài 3–30 ký tự, dùng chữ thường ASCII, chữ số, dấu chấm hoặc gạch dưới. Ký tự đầu và cuối phải là chữ hoặc số. Hai dấu chấm liền nhau bị từ chối. Tuyến tra cứu cắt khoảng trắng hai đầu và chuyển về chữ thường.
- Handle đang dùng, dành riêng hoặc được giữ cho tài khoản khác trả `p1.conflict` (409). Khi đổi tên, handle cũ được giữ trong `community.handle.reserveDays` ngày, mặc định 30. Chủ cũ có thể lấy lại ngay. Tra tên cũ trả 404. Liên kết mention lưu theo ID vẫn trỏ cùng tài khoản.
- Độ dài tên và giới thiệu khi sửa hồ sơ do `community.profile.displayNameMaxLength` và `community.profile.bioMaxLength` quy định. Trường tự khai phục vụ gợi ý. Quyền thành viên và quyền xem vẫn phụ thuộc vào dữ liệu nhóm và phân quyền. Có thể xoá khai báo trường bằng `schoolId: null`. Avatar thuộc T14.

| Năng lực | `personal` | `school_page` | `group_page` | `confession_page` |
|---|---|---|---|---|
| Đăng nhập trực tiếp | Có | — | — | — |
| Tham gia nhóm | Có | — | — | — |
| Nhận tin nhắn | Có | Hộp thư chung | Có | — |
| Đăng tin chính thức | — | Có | — | — |
| Đăng ẩn danh thay mặt trang | — | — | — | Có |
| Có người theo dõi | Có | Có | Có | Có |
| Tìm kiếm | Theo cài đặt | Luôn bật | Luôn bật | Luôn bật |

## Trang tổ chức và người quản lý

- Tạo trang nhận `type` (`school_page`, `group_page` hoặc `confession_page`), `handle`, `displayName`, `ownerUserId` cùng các trường tùy chọn `bio`, `schoolId` và `groupId`. `schoolId` phải là nhóm trường, `groupId` phải là nhóm tồn tại. Trang được tạo cùng chủ trang trong một giao dịch. Trang dùng quyền của người quản lý và không có mật khẩu riêng.
- Danh sách trả `{ items: [{ userId, role, addedAt }] }`. Các ID người quản lý phải là UUID. Community chưa xác minh các ID này với Identity.
- Thêm người quản lý nhận `{ userId, role }`. Đổi vai trò nhận `{ role }`. Cả hai chỉ nhận vai trò `admin` hoặc `editor`. Chủ trang có thể thêm, gỡ và đổi vai trò của quản trị viên hoặc biên tập viên. Quản trị viên chỉ có thể thêm và gỡ biên tập viên. Mọi quản trị viên và biên tập viên có thể tự rời. Thêm trùng hoặc vượt `community.account.maxManagers` trả 409. Giới hạn mặc định là 20 và tính cả chủ trang.
- Chuyển quyền nhận `{ userId }` của người quản lý hiện tại. Người nhận trở thành `owner`, chủ cũ trở thành `admin`. Chỉ chủ trang có thể chuyển quyền. Chuyển cho chính mình giữ nguyên vai trò. Chủ trang tự rời trước khi chuyển quyền nhận 409.
- Người ngoài và truy cập tuyến quản lý trên tài khoản cá nhân nhận `p1.not_found` (404). Người quản lý thiếu quyền nhận `p1.forbidden` (403). Token thiếu hoặc sai nhận 401. DTO, tham số hoặc nhóm tham chiếu sai nhận 400. Phản hồi lỗi dùng `application/problem+json`.

| Thao tác trên trang | `owner` | `admin` | `editor` |
|---|---|---|---|
| Đăng bài và sửa/xoá bài mình đăng | Có | Có | Có |
| Sửa/xoá bài do người khác đăng | Có | Có | — |
| Đọc/trả lời hộp thư và sửa hồ sơ trang | Có | Có | — |
| Quản lý người quản lý | Có, trừ chủ trang | Thêm/gỡ biên tập viên | — |
| Chuyển quyền và xoá trang | Có | — | — |

T12.2 cung cấp bộ tính quyền cho các thao tác trong bảng. Các tuyến của task này phục vụ hồ sơ cá nhân, tạo trang và quản lý vai trò trên trang.
