# Tin trường

Các đường dẫn bắt đầu bằng `/api/v1/campus/{schoolId}/news`. Thành viên đọc tin đã công bố qua `GET ?after={id}`. Quản trị Campus dùng phiên MFA với `MANAGE_CAMPUS_DATA` để đăng tin chính thức và xem sức khoẻ nguồn. Người duyệt tin thu thập dùng quyền `MODERATE_PLACES` và phiên MFA.

`GET /public?after={id}` trả cùng danh sách tin đã công bố cho khách khi trường bật `campus.news.publicRead`. Mặc định đường dẫn trả 404.

`POST /official` yêu cầu người gửi quản lý tài khoản chính thức của trường.

```json
{"accountId":"5a6f2630-dac0-4cf7-8319-368ca0187bd1","title":"Lịch họp phụ huynh","summary":"Cuộc họp bắt đầu lúc 08:00 Chủ nhật."}
```

```json
{"id":"66e6b4b1-fd45-4564-8e27-524192a227a7","accountId":"5a6f2630-dac0-4cf7-8319-368ca0187bd1","title":"Lịch họp phụ huynh","summary":"Cuộc họp bắt đầu lúc 08:00 Chủ nhật.","url":null,"publishedAt":"2026-12-14T08:00:00.000Z","source":"official"}
```

`GET /review?after={id}` trả `{"items":[]}` khi hàng đợi trống. `POST /review/{id}` nhận `{"decision":"published"}` hoặc `{"decision":"rejected"}` và trả `{"ok":true}`. `GET /health` trả trạng thái tải theo nguồn và mốc thử, thành công gần nhất.

Đặt nguồn trong khoá cấp trường `campus.news.sources`, ví dụ

```json
[{"id":"website","url":"https://school.example/news","enabled":true,"intervalMinutes":60,"selectors":{"item":".news-card","title":"h2","link":"a","summary":"p","date":"time"}}]
```

Bộ chọn gồm tên thẻ, một lớp hoặc một ID. Bật tính năng tin và trình thu thập trong registry. Cấu hình trường có thể yêu cầu duyệt tin crawl. Campus kiểm tra robots.txt, giới hạn truy cập theo origin, dùng HTTPS với IPv4 công khai cố định cho từng kết nối và bỏ chuyển hướng. Mỗi tin crawl lưu tiêu đề, tóm tắt, URL chuẩn hoá và ngày đăng, chống trùng theo băm URL trong trường.
