# Thời khoá biểu

Các đường dẫn dưới đây bắt đầu bằng `/api/v1/campus/{schoolId}/timetable`. Thành viên lớp đọc lịch và gửi đề xuất. Người có quyền kiểm duyệt Campus (`MODERATE_PLACES`) ở trường duyệt đề xuất bằng phiên đã xác thực MFA.

## Gửi lịch

`GET /template` trả tên sáu cột của trường. `POST /classes/{classId}/contributions` nhận lưới hoặc CSV UTF-8 xuất từ Excel.

```json
{"effectiveFrom":"2026-12-21","lessons":[{"day":1,"period":1,"subject":"Toán","start":"07:00","end":"07:45","room":"A1"}]}
```

Dạng CSV dùng cùng đường dẫn với body sau.

```json
{"effectiveFrom":"2026-12-21","csv":"Thứ,Tiết,Môn,Bắt đầu,Kết thúc,Phòng\n1,1,Toán,07:00,07:45,A1"}
```

Phản hồi gồm `id`, `classId`, `effectiveFrom`, `lessons`, `status: "pending"` và `hasOriginal`. Ngày 1 là thứ Hai. Mỗi tiết có giờ bắt đầu trước giờ kết thúc và các tiết trong cùng ngày không được chồng giờ. Mẫu, dấu phân cách, kích thước và số tiết cấu hình qua registry.

## Duyệt và đọc lịch

`GET /contributions?after={id}` đọc hàng đợi Campus dành cho thời khoá biểu. `POST /contributions/{id}/decision` nhận `{"decision":"approved"}` hoặc `{"decision":"rejected"}` và trả đề xuất với trạng thái mới. Ngày hiệu lực xác định phiên bản áp dụng theo múi giờ Việt Nam. Thông báo khi công bố chỉ mang định danh trường, lớp, phiên bản và người nhận.

`GET /me?date=2026-12-21` trả `items` theo lớp của người dùng. `GET /classes/{classId}?date=2026-12-21` trả một lịch, ví dụ `{"version":null,"today":[],"next":null}`. Khi có lịch, `version` chứa `id`, `classId`, `effectiveFrom`, `lessons`; `next` chứa `date` và `lesson`. `GET /classes/{classId}/versions?before=2026-12-21` đọc lịch sử.

`GET /versions/{id}/original` kiểm quyền đọc lớp và trả HTTP 303 với `Location` là URL ký ngắn hạn. `GET /contributions/{id}/original` phục vụ người duyệt. Media lưu bản CSV trong kho riêng và trả dưới dạng tệp đính kèm.
