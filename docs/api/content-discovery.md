# T13c · Hashtag, bài đã lưu và tìm kiếm

Mọi tuyến yêu cầu `Authorization: Bearer <access_token>`. Gateway áp dụng giới hạn theo IP và phiên như các tuyến API khác. Phản hồi dùng `Cache-Control: no-store`. Lỗi tham số dùng `p1.invalid_request` (400).

## Bảng tin đang theo dõi (A1)

```http
GET /api/content/feed?scope=following&limit=20
Authorization: Bearer <access_token>
```

```json
{ "items": [], "nextCursor": null }
```

`scope` tuỳ chọn nhận `for_you` hoặc `following`; bỏ qua giữ bảng tin cũ. `following` lấy bài có tên của tài khoản đang theo dõi đã được duyệt và bạn bè, qua một lần lấy tập quan hệ nội bộ từ Community, không truy vấn theo từng bài. Vẫn áp dụng quyền không gian, trạng thái, hạn bài, chặn và tắt tiếng. Bài ẩn danh **luôn bị loại**, kể cả bài của chính mình; không dùng tab này để suy ra tác giả confession. Tài khoản ngừng hoạt động không thuộc tập tác giả. Con trỏ giữ nguyên định dạng, ràng buộc người xem và scope; không chuyển con trỏ giữa hai tab.

`feed.followingAuthorsLimit` (platform, mặc định 10000) giới hạn số tác giả hợp nhất. Vượt giới hạn trả lỗi an toàn thay vì cắt danh sách âm thầm. Không có dữ liệu quan hệ hoặc Community chưa hỗ trợ trường mới thì tab trả rỗng; không thay bằng toàn bộ feed.

## Hashtag

Khi tạo hoặc sửa bài, Content lấy `#` theo sau bởi chữ, số hoặc gạch dưới. Dạng hiển thị giữ lần viết đầu trong bài. Khoá dùng chữ thường và bỏ dấu, gồm cả `đ` → `d`. Thẻ dài quá 128 đơn vị UTF-16 được coi là chữ thường. Content lấy tối đa số khoá khác nhau theo `content.hashtag.maxPerPost` (mặc định 10).

```http
POST /api/content/posts
Content-Type: application/json

{"body":"Ôn tập #Đề_Thi cùng nhau #de_thi","anonymous":false}
```

DTO bài đã có thêm `"hashtags":[{"key":"de_thi","display":"Đề_Thi"}]` khi bài có hashtag. Khi sửa bài, máy chủ cập nhật danh sách theo nội dung mới. Bài có trước migration được lập chỉ mục hashtag ở lần sửa tiếp theo.

```http
GET /api/content/hashtags/de_thi/posts?limit=20
GET /api/content/schools/01900000-0000-7000-8000-000000000001/hashtags/trending
```

Tuyến bài theo hashtag dùng DTO feed `{"items":[],"nextCursor":null}`. Lần đọc tiếp theo gửi lại `cursor` cùng hashtag. Cách sắp xếp, giới hạn trang và quyền đọc giống feed. Tên URL bỏ dấu `#` và được mã hoá URL nếu có dấu tiếng Việt.

Tuyến thịnh hành trả `[{"key":"de_thi","display":"Đề_Thi","count":3}]` cho thành viên có quyền xem trường. Content đếm bài đang xem được và có trường đích đã ghi nhận, gồm bài trong trường, bài nhóm thuộc trường và confession công khai đã gán trường. Đại diện hiển thị là lần viết đầu trong các bài được đếm. Cửa sổ và số kết quả lấy từ `content.hashtag.trendingWindowHours` (168 giờ) và `content.hashtag.trendingLimit` (10). Kết quả có thể khác giữa người xem do quyền đọc và chặn.

## Bài đã lưu

```http
PUT /api/content/posts/01900000-0000-7000-8000-000000000002/saved
GET /api/content/saved-posts?limit=20
DELETE /api/content/posts/01900000-0000-7000-8000-000000000002/saved
```

Lưu và bỏ lưu trả 204. Lưu bài không xem được trả 404. Gọi lưu lại giữ nguyên thời điểm lưu. Tuyến danh sách trả cùng DTO feed, sắp mới lưu trước. Con trỏ chỉ dùng cho tài khoản đã nhận nó. Khi quyền đọc bị thu hồi, bài biến mất khỏi danh sách. Người dùng vẫn có thể bỏ lưu bằng ID đã biết. Khoá `savedPosts` trong bản xuất Content chứa `post_id` công khai và `saved_at` của hành động lưu. Luồng xoá tài khoản dọn các mục của chính người dùng.

### Cờ đã lưu theo người xem

Feed, chi tiết, hashtag, tìm kiếm, bài trên hồ sơ và danh sách đã lưu trả `saved` theo tài khoản của access token. Một bài trong danh sách đã lưu có `saved: true`. Các bản xem trước cho khách bỏ trường này. Trường là tùy chọn để hỗ trợ cập nhật cuốn chiếu.

```http
GET /api/content/posts/01900000-0000-7000-8000-000000000002
Authorization: Bearer <access-token>
```

```json
{
  "id": "01900000-0000-7000-8000-000000000002",
  "body": "Lịch đọc sách tuần này",
  "createdAt": "2026-12-12T12:00:00.000Z",
  "anonymous": false,
  "author": {"id": "0fc99675-7b1b-4cb8-9f5b-f96c61f00344", "displayName": "Lan"},
  "mine": false,
  "saved": true
}
```

## Tìm kiếm

Giao diện có thể gọi song song các tuyến cần dùng. `q` dài tối đa 200 đơn vị UTF-16 và phải có chữ hoặc số. Mỗi tuyến trả một mảng theo thứ hạng, với số kết quả tối đa là `content.search.maxResults` (mặc định 20). Bỏ `limit` để lấy mức tối đa hiện tại. Tìm kiếm hỗ trợ tiếng Việt có dấu, từ khoá không dấu và từ gần đúng.

| Yêu cầu | Ví dụ phản hồi |
| --- | --- |
| `GET /api/community/search/accounts?q=dang%20anh&limit=5` | `[{"id":"01900000-0000-7000-8000-000000000003","handle":"dang.anh","displayName":"Đặng Ánh"}]` |
| `GET /api/community/search/groups?q=nhom%20thu` | `[{"id":"01900000-0000-7000-8000-000000000004","name":"Nhóm thử","schoolId":"01900000-0000-7000-8000-000000000001"}]` |
| `GET /api/content/search/posts?q=tim%20kiem` | `[{"id":"31825bd6-9874-4283-9402-39066e6062f9","body":"Cách tìm kiếm","createdAt":"2026-12-11T06:00:00.000Z","anonymous":true,"author":null,"commentCount":0}]` |
| `GET /api/v1/campus/01900000-0000-7000-8000-000000000001/search/places?q=quan%20gan` | `[{"id":"01900000-0000-7000-8000-000000000005","name":"Quán gần","categoryId":"01900000-0000-7000-8000-000000000006"}]` |

Community tìm theo handle và tên hiển thị của tài khoản đang hoạt động, lọc chặn hai chiều và áp dụng quyền của trang theo phạm vi trường hoặc nhóm. Tài khoản cá nhân có thể tắt `privacy.searchable`. Community xét tối đa `community.search.maxCandidates` ứng viên từ đầu bảng xếp hạng. Tìm nhóm cần tư cách thành viên đang hoạt động và quyền `VIEW_SPACE`. Campus chỉ tìm địa điểm đã duyệt trong trường và yêu cầu quyền xem Campus.

Content tìm trong thân bài và theo khoá hashtag. Mọi kết quả qua bộ lọc audience, không gian và trạng thái như feed. Chặn hai chiều chỉ loại bài có tên theo D-052. Kết quả confession chỉ dùng UUID công khai, giờ đã làm tròn và `author: null`. DTO tìm bài bỏ trường `mine` và `mentions`; dữ liệu tác giả không tham gia so khớp hay xếp hạng.

## Triển khai

Chạy migration Content, Community và Campus trước khi cập nhật ba service, sau đó mở các tuyến Gateway. Các migration tạo `unaccent`, `pg_trgm` và chỉ mục GIN; Campus vẫn cần PostGIS. Khi thay từ điển `unaccent` cần xây lại các chỉ mục tìm kiếm.
