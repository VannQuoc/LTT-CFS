# F01 · Tài khoản: đăng ký, khối và khoá, chuyển acc

> Trạng thái: đề xuất · Giai đoạn: P1 (bổ sung vào T11, T12, T18) · Service chủ: identity (thông tin xác thực), community (hồ sơ, khoá, người quản lý) · Bản mẫu: `?s=auth`, sheet "Chuyển acc" ở `?s=menu` · Plan liên quan: Plan 2 §8.1, `docs/api/community.md`

## 1. Mục tiêu

Đăng ký nhanh bằng Google hoặc tên đăng nhập + email + mật khẩu, không dính tới tài khoản của trường. Biết người dùng học khối, khoá nào để gợi ý lớp và bạn bè. Người quản lý acc lớp, CLB chuyển qua lại không cần đăng xuất.

## 2. Luồng

1. Chào mừng → "Tiếp tục với Google" hoặc form.
2. Form đăng ký: tên đăng nhập (kiểm tra còn trống khi gõ), email, **khối** (10, 11, 12 hoặc Cựu học sinh), **khoá** (tự điền theo khối; cựu học sinh chọn trong danh sách), mật khẩu (thước độ mạnh), đồng ý quy tắc cộng đồng. Turnstile như Plan 2 §8.1.
3. Google: sau khi xác thực, hỏi tên đăng nhập và khối ở bước onboarding (Google không cho biết khối).
4. Onboarding (Plan 2 §8.1): avatar, gợi ý nhóm lớp theo khối, gợi ý theo dõi.

## 3. Quy tắc

- **R1** Tên đăng nhập là `handle` của Community: 3–30 ký tự, chữ thường ASCII, số, dấu chấm, gạch dưới (đã có ở `docs/api/community.md`). Form đăng ký dùng đúng luật này, không đặt luật riêng.
- **R2** Lưu **năm tốt nghiệp** (`graduationYear`), không lưu khối hay số K. Khối và K tính khi hiển thị:
  - `K = graduationYear − community.school.cohortBaseYear` (mặc định 1968 cho Lý Tự Trọng, nên tốt nghiệp 2027 là K59).
  - `khối = 12 − (graduationYear − năm kết thúc năm học hiện tại)`; ngoài 10–12 thì là cựu học sinh (hoặc chưa vào trường).
  - Năm kết thúc năm học lấy từ `campus.schoolYear.endDate` (config theo trường). Sang năm học mới, khối tự tăng mà không cần sửa dữ liệu.
- **R3** Khối và khoá là **tự khai**, chỉ dùng cho gợi ý, tìm kiếm, nhãn trên hồ sơ. Quyền xem nội dung trong trường, lớp vẫn theo tư cách thành viên nhóm (Plan 4 §3). Hồ sơ hiện nhãn "đã xác minh khoá" chỉ khi người đó là thành viên đã được duyệt của nhóm khối hoặc lớp tương ứng.
- **R4** Danh sách khoá cho cựu học sinh: từ `cohortOf(12) − 1` lùi về `community.school.oldestCohort` (config).
- **R5** Đổi khoá sau khi đăng ký: cho phép trong Cài đặt > Tài khoản, tối đa `community.profile.cohortChangeLimit` lần (mặc định 2), có nhật ký. Lý do: tránh giả làm khối khác để vào gợi ý.
- **R6** Đăng ký trùng email trả phản hồi chung (T11.2), form không tiết lộ email đã có tài khoản.

## 4. Chuyển acc (acc lớp, CLB, trường)

- **R7** Danh sách acc lấy từ quan hệ người quản lý (`accounts/:id/managers`, T12). Mỗi dòng: tên, loại, vai của tôi, số việc chờ (thông báo, bài chờ duyệt).
- **R8** Chuyển acc là đổi **ngữ cảnh đóng vai** phía client: mọi request sau đó gửi `X-Act-As: <accountId>`; gateway và service kiểm tra quyền như đã thiết kế (T10.8). Không cấp phiên mới, không chia sẻ mật khẩu.
- **R9** Khi đang đóng vai, mọi màn có thanh nhắc "Đang dùng <acc> với vai <vai>" và nút "Về acc của tôi". Soạn bài hiện rõ "Đăng với <acc>".
- **R10** Confession không bao giờ gửi kèm `X-Act-As` của acc tổ chức (trang confession là ngoại lệ có năng lực riêng, `docs/api/community.md`).
- **R11** Ngữ cảnh đóng vai lưu ở `sessionStorage` theo tab, hết khi đóng tab; bị thu hồi quyền quản lý thì client nhận 403, tự về acc cá nhân và báo.

## 5. Dữ liệu

| Dữ liệu | Service | Ghi chú |
|---|---|---|
| Email, mật khẩu, liên kết Google | identity | Đã có (T11) |
| `handle`, `displayName`, `schoolId` | community | Đã có |
| `graduationYear` (số nguyên, có thể null) | community | **Mới**: cột trên tài khoản cá nhân; additive, không phá contract |
| Nhật ký đổi khoá | community | Mới, giữ theo `community.profile.auditRetentionDays` |

## 6. Khoá config và tính năng

| Khoá | Loại | Mặc định | Cấp |
|---|---|---|---|
| `community.school.cohortBaseYear` | số | 1968 | trường |
| `community.school.oldestCohort` | số | 40 | trường |
| `campus.schoolYear.endDate` | ngày | 2027-05-31 | trường |
| `community.profile.cohortChangeLimit` | số | 2 | hệ thống |
| `auth.registration`, `auth.google` | tính năng | có sẵn | hệ thống, trường |

## 7. Câu hỏi mở

Q02 (có bắt buộc chọn khối không), Q03 (xác minh khoá).
