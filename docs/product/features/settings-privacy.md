# F09 · Cài đặt và quyền riêng tư

> Trạng thái: đề xuất · Giai đoạn: P1 · Service chủ: settings (registry khoá và giá trị theo người dùng), community (giá trị quyền riêng tư dùng khi kiểm tra quyền) · Bản mẫu: `?s=settings`, `?s=privacy`, `?s=menu` · Plan liên quan: Plan 2 §8.10, Plan 3 §13

## 1. Mục tiêu

Cài đặt chia nhóm rõ ràng kiểu Facebook, ít tầng, tìm được. Mọi mục dựng từ registry khoá cài đặt người dùng, không viết tay từng màn.

## 2. Nhóm cài đặt (route `/settings/<group>`)

| Nhóm | Route | Nội dung |
|---|---|---|
| Tài khoản | `account` | Tên hiển thị, `@handle`, email, mật khẩu, liên kết Google, khối và khoá (F01.R5), tải dữ liệu, xoá tài khoản |
| Trang cá nhân | `profile` | Theme, widget, đại từ, trạng thái (F04) |
| Quyền riêng tư | `privacy` | Ai xem bài, ai nhắn tin, ai gắn thẻ, ai viết lưu bút, lượt khách ghé, duyệt kín, hiện trên bảng xếp hạng, trạng thái hoạt động |
| Thông báo | `notifications` | Theo loại thông báo trong registry, đẩy và trong app, giờ yên lặng |
| Bảo mật | `security` | Phiên đăng nhập, thiết bị, 2FA (khi có) |
| Hiển thị | `display` | Sáng/tối/theo máy, cỡ chữ, giảm chuyển động |
| Đã chặn | `blocked` | Danh sách chặn |
| Trợ giúp | `help` | Quy tắc cộng đồng, báo lỗi, giới thiệu |

## 3. Khoá quyền riêng tư mới

| Khoá | Giá trị | Mặc định |
|---|---|---|
| `privacy.allowMentions` | everyone / mutuals / friends / off | everyone (trong trường) |
| `privacy.guestbookFrom` | everyone / mutuals / friends / off | everyone |
| `privacy.profileVisits` | off / on | off |
| `privacy.privateBrowsing` | off / on | off |
| `privacy.showOnLeaderboard` | on / off | on |
| `privacy.showCohort` | everyone / school / off | school |
| `privacy.showListening` | on / off | on |
| `privacy.profileVisibility` | public / school / followers | school (F11) |
| `privacy.socialLinksVisibility` | everyone / signed-in / followers | everyone |
| `privacy.showLevel` | on / off | on (F12) |

## 4. Quy tắc

- **R1** Mỗi khoá khai báo trong registry settings (tên, loại, mặc định, nhóm, mô tả tiếng Việt). Thêm cài đặt = thêm mục registry, màn tự dựng.
- **R2** Thay đổi lưu ngay (optimistic), lỗi thì hoàn tác và báo.
- **R3** Service cần giá trị (community khi kiểm tra quyền gắn thẻ, lưu bút) đọc qua contract hoặc cache sự kiện `settings.user.changed.v1`, không đọc DB settings.
- **R4** Ô tìm kiếm trong cài đặt tìm theo tên và mô tả khoá.
- **R5** Mục Tôi (menu) theo kiểu Facebook: đầu là thẻ hồ sơ và danh sách acc chuyển nhanh (F01), rồi lối tắt, rồi khối "Quản lý" (F10) nếu có vai, rồi Cài đặt, Trợ giúp, Đăng xuất.
