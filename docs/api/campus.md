# API Campus

Các tuyến dùng tiền tố `/api/v1/campus/:schoolId`, token truy cập và tư cách thành
viên của đúng trường. `release.campus` mặc định tắt. Khi mở cho một trường, có thể
tắt riêng `campus.teachers.enabled`, `campus.places.enabled` hoặc `campus.saved.enabled`.
Yêu cầu đến trường khác hoặc mục riêng của người khác trả 404. Mọi lỗi dùng
`application/problem+json`.

| Phương thức và đường dẫn | Dữ liệu |
|---|---|
| `GET /teachers` | Lọc tên hoặc môn qua `name`, `subject`, phân trang `after` bằng ID cuối. Trả số đánh giá, trung bình chung và theo từng tiêu chí. Hỗ trợ `ETag` và `If-None-Match`. |
| `GET /teachers/:id` | Thêm `criteria`, `scoreMin`, `scoreMax`, `reviews`, `myReview`. `after` phân trang đánh giá theo ID công khai. |
| `POST /teachers`, `PUT /teachers/:id` | `{name, subject}`, quyền `MANAGE_CAMPUS_DATA`. |
| `PUT /teachers/:id/my-review` | `{anonymous, scores, body}`. Cần `COMMENT`, cộng `POST_ANONYMOUS` nếu ẩn danh. Một đánh giá mỗi giáo viên và người dùng. Lần sửa giữ ID và chế độ ẩn danh ban đầu. |
| `GET /map`, `PUT /map/viewport` | Đọc cấu hình bản đồ, ghi vùng nhìn mặc định theo `west,south,east,north`. Ghi cần `MANAGE_CAMPUS_DATA`. |
| `POST /map/categories`, `PUT/DELETE /map/categories/:id` | Quản lý `{name,iconKey,colourToken}`. Từ chối xoá loại đang dùng. |
| `POST /map/labels`, `PUT/DELETE /map/labels/:id` | Quản lý `{label,shape}`. `shape` là `{type:"point",point:{lng,lat}}` hoặc `{type:"polygon",points:[{lng,lat},…]}`. |
| `POST /places/search` | Kết hợp `bounds`, `near:{lng,lat,meters}`, `categoryId`, `minPrice`, `maxPrice`, `minRating`, `after`. Lọc theo khoảng giá giao với khoảng yêu cầu. Trả `ETag` của kết quả và `Cache-Control: no-store`. |
| `GET /places/:id`, `GET /places/:id/photos` | Chi tiết quán và trang đánh giá. Tuyến ảnh cấp URL ngắn hạn qua Media cho thành viên trường. |
| `PUT /places/:id/my-review` | `{rating,body}`, cần `COMMENT`. |
| `POST /contributions` | `{placeId?,draft}` chứa toàn bộ đề xuất. `draft` gồm `categoryId,name,location:{lng,lat},priceMin,priceMax,hours,mediaIds`. Cần `POST` và `ATTACH_MEDIA` nếu có ảnh. |
| `GET /contributions`, `PUT /contributions/:id/decision` | Liệt kê chờ duyệt với `after`. Gửi `{outcome:"approved"\|"rejected"}`. Cần `MODERATE_PLACES`. |
| `GET /saved`, `POST /saved` | Liệt kê hoặc tạo danh sách riêng `{name}`. |
| `GET/PUT/DELETE /saved/:id` | Đọc với `after`, đổi tên hoặc xoá danh sách. |
| `POST /saved/:id/items`, `PUT/DELETE /saved/:id/items/:itemId` | Nhận `{type:"teacher"\|"place",targetId,note?}` hoặc `{type:"pin",label,coordinates,note?}`. Chỉ chủ sở hữu. |

Điểm `near` chỉ nằm trong thân truy vấn và được dùng một lần để lọc SQL. Ghép nhiều
bộ lọc bằng điều kiện AND. Ảnh mới dùng phiếu Media có `purpose: "campus"`, gửi ID
các ảnh sẵn sàng của chính người đề xuất. Với bản chỉnh sửa, các trường gửi lên thay
thế dữ liệu hiện tại khi duyệt, bao gồm bộ ảnh. Thông báo duyệt và từ chối có mã
`place_approved`, `place_rejected`. Payload nội bộ chỉ chứa các ID liên quan.

Đánh giá ẩn danh chỉ dùng ID công khai UUIDv4, thời gian làm tròn, và không có
`authorId`. Máy chủ giữ định danh thật trong bảng riêng. Cờ
`campus.review.randomDelay` cho phép trì hoãn công bố đánh giá mới. Mục `myReview`
cho người viết thấy bài của họ, kể cả khi chờ công bố. Gửi báo cáo qua Moderation
với `targetType: "teacher_review"`, ID công khai và `version`. Bằng chứng ghim
nội dung phiên bản báo cáo, không gồm tác giả.

`PUT /teachers/:id/my-review` mặc định `anonymous: true` khi bỏ trường này. Chọn rõ `anonymous: false` để công khai tên. Mỗi đánh giá trả `mine` theo phiên và chỉ có `reviewerDisplayName` khi đánh giá đã chọn công khai và Community còn tên hiển thị của thành viên đang hoạt động trong trường. Khi tên công khai không có sẵn, giao diện dùng nhãn chung. Trường `mine` có thể thiếu khi cập nhật cuốn chiếu. Ví dụ một đánh giá trả về từ `GET /teachers/:id`.

```json
{"id":"77bbcf47-a747-47f9-89af-f628c324346a","version":1,"anonymous":true,
 "scores":{"clarity":4},"body":"Giải thích dễ hiểu","publishedAt":"2026-12-12T12:00:00.000Z","mine":false}
```

`GET /map` trả `basemap` đang hoạt động của trường hoặc mặc định từ config `campus.map.basemap`. `tilesUrl` là URL HTTPS tới file PMTiles của vùng quanh trường, `assetsUrl` là thư mục chứa `fonts/{fontstack}/{range}.pbf` và `sprites/v4/{light,dark}`, `maxZoom` là mức phóng tối đa và `focusZoom` là mức zoom khi mở bản đồ vào một điểm. Hai URL rỗng nghĩa là chưa có nền bản đồ, web chỉ hiện danh sách và ô nhập toạ độ. Vùng giới hạn kéo bản đồ đọc từ header của file PMTiles. Xem [runbook](../../ops/runbooks/basemap.md) và [API quản trị nền](basemap-admin.md).

```json
{"basemap":{"tilesUrl":"https://media.example/basemap/ltt-20261214/tiles.pmtiles",
 "assetsUrl":"https://media.example/basemap/ltt-20261214","maxZoom":19,"focusZoom":17}}
```

Nền bản đồ còn tạo được ngay trong trang quản trị (quyền `MANAGE_CAMPUS_DATA`, có kiểm MFA nhân sự như các tuyến quản trị khác). `GET /map/basemaps` liệt kê bản dựng mới nhất trước. `POST /map/basemaps` nhận `{bounds, maxZoom}` (zoom 10 đến 15, không vượt `campus.map.build.maxZoom`, số ô từ zoom 0 không vượt `maxTiles`, nếu vượt trả 400) và trả bản dựng `queued`; mỗi trường chỉ có một bản đang chờ hoặc đang chạy, bản thứ hai trả 409. Tiến trình nền của Campus lấy bản dựng Protomaps mới nhất trong `lookbackDays` ngày, cắt vùng, ghi PMTiles v3, lấy font và sprite theo cấu hình rồi tải lên bucket công khai bằng URL PUT do Media cấp (`/internal/v1/media/basemap/uploads`, chỉ Campus gọi), ở `basemap/<schoolId>/<buildId>/`. `failure` là mã: `source_unavailable`, `source_unsupported`, `too_many_tiles`, `empty_area`, `assets_unavailable`, `upload_failed`, `timeout`, `internal`. `PUT /map/basemap` với `{buildId}` bật một bản `ready` (404 nếu chưa xong), `{buildId: null}` tắt. Khi có bản đang bật, `GET /map` dùng `tilesUrl` và `assetsUrl` của bản đó thay cho giá trị trong `campus.map.basemap` (vẫn giữ `maxZoom`, `focusZoom` của cấu hình). `DELETE /map/basemaps/:id` xoá file trên bucket rồi xoá bản dựng; bản đang bật hoặc đang chạy trả 409. Sau mỗi bản xong, Campus dọn bản cũ không bật vượt `keepBuilds`.

```json
{"id":"0193b2c0-7d1e-7000-8000-000000000001","bounds":{"west":105.756,"south":10.007,"east":105.811,"north":10.061},
 "maxZoom":15,"status":"ready","failure":null,"tileCount":1240,"bytes":3400000,
 "source":"https://build.protomaps.com/20261213.pmtiles","createdAt":"2026-12-14T06:29:00.000Z",
 "finishedAt":"2026-12-14T06:29:41.000Z","active":true,
 "tilesUrl":"https://media.example/basemap/<schoolId>/<buildId>/tiles.pmtiles",
 "assetsUrl":"https://media.example/basemap/<schoolId>/<buildId>"}
```

`GET /map` và `GET /places/:id` thêm `scoreScale`. `min` và `max` lấy từ `campus.review.scale`, các trường còn lại lấy từ `campus.places.ratingPolicy`. Điểm gửi là số nguyên cách `min` một bội của `step`. Điểm tổng là tổng điểm chia số đánh giá, làm tròn nửa lên tới `decimals` chữ số thập phân. Khi ít hơn `minReviewCount`, `rating` là `null` và quán không khớp bộ lọc `minRating`. Quy tắc này áp dụng cho chi tiết, tìm kiếm và xem trước. Ví dụ phần điểm trong phản hồi chi tiết.

```json
{"rating":4.33,"reviewCount":3,"scoreScale":{"min":1,"max":5,"step":1,
 "aggregate":"arithmetic_mean","rounding":"half_up","decimals":2,"minReviewCount":1}}
```

Triển khai Gateway trước Content và Campus để bộ đọc DTO chấp nhận các trường mới. Triển khai Community trước Campus để tên đã chọn công khai có thể phân giải.

Tệp nhập giáo viên là mảng JSON UTF-8
`[{"externalKey":"math-001","name":"Nguyễn Văn An","subject":"Toán"}]`.
Lệnh và quyền vận hành xem [Campus](../../ops/runbooks/campus.md).
