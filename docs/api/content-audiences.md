# Phạm vi bài viết (T13b)

`POST /api/content/posts` nhận `body`, `anonymous`, `mediaIds` tùy chọn và đối tượng `audience` tùy chọn.

| `audience.kind`                 | Trường bổ sung                 | Người xem                                                                    |
| ------------------------------- | ------------------------------ | ---------------------------------------------------------------------------- |
| `public` hoặc bỏ qua `audience` |                                | Tài khoản đã đăng nhập                                                       |
| `school`                        | `schoolId`, `spaceId` tùy chọn | Thành viên có quyền xem của trường                                           |
| `group-public`                  | `groupId`, `spaceId` tùy chọn  | Thành viên có quyền xem của nhóm và thành viên của trường chưa tham gia nhóm |
| `group-members`                 | `groupId`, `spaceId` tùy chọn  | Thành viên có quyền xem của nhóm                                             |
| `followers`                     |                                | Người đang theo dõi tài khoản đăng và chủ tài khoản cá nhân                  |

Khi có `spaceId`, người xem cần quyền `VIEW_SPACE` trong không gian đó. Content hỏi Community khi ghi vào trường hoặc nhóm và yêu cầu `VIEW_SPACE`, `POST`, thêm `POST_ANONYMOUS` cho confession và `ATTACH_MEDIA` khi có ảnh. Gateway kiểm sớm theo cache hiện có khi gửi `spaceId`.

`GET /api/content/posts/:id`, feed, bình luận và cảm xúc dùng cùng điều kiện lọc phạm vi và chặn hai chiều. Đường dẫn tới bài ngoài phạm vi trả `404`. Content dùng bản chụp quyền hiện tại của Community cho từng yêu cầu đọc để lần đọc sau thấy ngay việc thu hồi. Consumer `content-audience` lưu tập khoá và danh sách chặn theo phiên bản, bỏ qua sự kiện lặp và sự kiện cũ.

Confession dùng UUID v4 công khai, `author: null` và thời gian làm tròn. UUID v7 của confession nằm trong cơ sở dữ liệu và con trỏ phân trang mã hoá. Confession trong trường hoặc nhóm nhận số `confessionNumber` của trường đó. Confession công khai cần tài khoản thuộc đúng một trường để cấp số. Khi tài khoản thuộc nhiều trường, chọn đích trường hoặc nhóm. Phạm vi `followers` dành cho bài có tên vì phạm vi này gắn với tài khoản đăng.

`commentCount` đếm bình luận đang hiển thị cho người gọi. `commentCount`, `confessionNumber` và `audience` là trường tùy chọn trên wire trong lúc cập nhật cuốn chiếu. Bài cũ giữ phạm vi công khai, và confession cũ giữ nguyên trạng thái chưa cấp số. Xoá bài đã cấp số để lại khoảng trống.

Cấp durable `content-audience` và nạp quyền NATS trước khi chạy Content mới. Cập nhật Community, Gateway và Moderation trước Content để nhận truy vấn quyền và các trường phản hồi bổ sung. Client có bộ kiểm tra DTO cần nhận các trường bổ sung trước khi Content trả chúng. Liên kết confession dùng UUID v7 từ bản cũ sẽ trả `404` sau khi chuyển đổi.
