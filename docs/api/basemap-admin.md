# Quản trị bản đồ trường

Các đường dẫn bắt đầu bằng `/api/v1/campus/{schoolId}/map`, yêu cầu `MANAGE_CAMPUS_DATA` và phiên MFA. Bản đồ công khai tiếp tục dùng GET /map.

1. `POST /basemaps/uploads` với `{"bytes":1250000}` nhận `id`, `url`, `expiresAt` và `headers`. PUT file PMTiles v3 (MVT) nguyên vẹn vào URL tạm với đúng header trả về.
2. `POST /basemaps/uploads/{id}/complete` với `{"assetsUrl":"https://maps.example/assets","maxZoom":15,"focusZoom":14}` kiểm tra header và kích thước, sao chép đối tượng đã xác minh sang đường dẫn phiên bản.
3. `PUT /basemaps/{id}/active` với body `{}` kích hoạt phiên bản. Phản hồi gồm `id`, `active`, `createdAt`, `basemap` với các URL và mức zoom. Dùng `GET /basemaps?before={id}` để tìm lại bản cũ rồi kích hoạt bằng cùng đường dẫn. `PUT /basemaps/default` với `{}` quay về nền mặc định trong registry.

Cấu hình dung lượng qua `campus.map.maxBasemapMB`. Media đối chiếu ETag giữa đọc header và sao chép. Các bản đã công bố có đường dẫn công khai theo phiên bản để CDN lưu đệm.

`POST /places`, `PUT /places/{id}` và `DELETE /places/{id}` tạo, sửa và lưu trữ quán trong trường. Tạo và sửa dùng cấu trúc đề xuất quán trong tài liệu Campus, trả `{"id":"66e6b4b1-fd45-4564-8e27-524192a227a7"}`. Xoá trả `{"ok":true}`. Các thao tác danh mục, vùng, nhãn và vùng nhìn tiếp tục dùng các đường dẫn quản trị trong [Campus](campus.md). `GET /audit?before={id}` trả `items` với `id`, `actorId`, `targetId`, `action` và `createdAt` cho từng thay đổi.
