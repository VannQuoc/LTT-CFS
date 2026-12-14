# Quản trị bản đồ trường

Các đường dẫn bắt đầu bằng `/api/v1/campus/{schoolId}/map`, yêu cầu `MANAGE_CAMPUS_DATA` và phiên MFA. Bản đồ công khai tiếp tục dùng GET /map.

1. `POST /basemaps` nhận vùng và mức zoom theo [API Campus](campus.md). Campus tạo PMTiles v3, xác minh header và đưa tệp lên bucket công khai qua URL Media ký.
2. `GET /basemaps` trả các bản dựng. `PUT /basemap` với `{"buildId":"66e6b4b1-fd45-4564-8e27-524192a227a7"}` kích hoạt bản `ready` của chính trường và trả `{"ok":true}`. Gửi `{"buildId":null}` để quay về nền mặc định.
3. Đọc `GET /audit?before={id}` để xem các lần kích hoạt. Mỗi mục `basemap.activate` hoặc `basemap.reset` có `previousBuildId` và `buildId`. Quay lui bằng cách gửi ID cũ còn giữ vào `PUT /basemap`. Tác vụ dọn tự động giữ bản dùng ngay trước lần đổi gần nhất.

Giới hạn mỗi tệp qua `media.basemap.maxFileMB`. Các bản đã công bố có đường dẫn công khai theo phiên bản để CDN lưu đệm.

`POST /places`, `PUT /places/{id}` và `DELETE /places/{id}` tạo, sửa và lưu trữ quán trong trường. Tạo và sửa dùng cấu trúc đề xuất quán trong tài liệu Campus, trả `{"id":"66e6b4b1-fd45-4564-8e27-524192a227a7"}`. Xoá trả `{"ok":true}`. Các thao tác danh mục, vùng, nhãn và vùng nhìn tiếp tục dùng các đường dẫn quản trị trong [Campus](campus.md). `GET /audit?before={id}` trả `items` với `id`, `actorId`, `targetId`, `action` và `createdAt` cho từng thay đổi.
