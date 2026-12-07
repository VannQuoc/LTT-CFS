# Thông báo

Các tuyến dưới đây sử dụng access token và chỉ đọc hoặc cập nhật dữ liệu của người trong phiên. Phản hồi có `Cache-Control: no-store`.

| Tuyến | Đầu vào | Kết quả |
| --- | --- | --- |
| `GET /api/v1/notifications` | `cursor` lấy từ `nextCursor`, `limit` tuỳ chọn | `items`, `nextCursor` |
| `GET /api/v1/notifications/unread` | | `count` bản ghi chưa đọc |
| `POST /api/v1/notifications/:id/read` | Body rỗng | `count` bản ghi vừa đổi |
| `POST /api/v1/notifications/read-all` | Body rỗng | `count` bản ghi vừa đổi |
| `GET /api/v1/notifications/push/key` | | `publicKey` P-256 dạng base64url |
| `POST /api/v1/notifications/push/subscribe` | `{ endpoint }` | `count` đăng ký mới |
| `POST /api/v1/notifications/push/unsubscribe` | `{ endpoint }` | `count` đăng ký đã huỷ |

Danh sách sắp xếp theo ID tạo giảm dần, giữ nguyên vị trí khi gộp. Mỗi mục có `id`, `type`, `objectId`, `outcome`, `count`, `updatedAt` và `readAt`. ID không thuộc người dùng trả `count: 0` giống bản ghi đã đọc hoặc không tồn tại. Gộp đúng người nhận, loại và đối tượng, trong cửa sổ cấu hình. Kết quả báo cáo bỏ qua sự kiện cũ hơn bản ghi mới nhất.

`case_outcome` trả kết quả cho từng người đã báo cáo. `objectId` là ID biên nhận của chính người nhận. Moderation cung cấp người nhận cho bản đóng tương ứng qua tuyến SERVICE. Community kiểm tra tài khoản còn hoạt động. Thông báo, payload Web Push và xác nhận xoá không chứa ID bài, tác giả, người xử lý hay lý do kiểm duyệt. Việc xoá bài không ảnh hưởng đến biên nhận kết quả báo cáo.

Web Push gửi POST rỗng với VAPID ES256 [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292.html). Client nhận tín hiệu để tải thông báo bằng phiên của mình. Đăng ký bằng public key của service, chỉ với origin được cấu hình. Thiết lập `notification.push.caseOutcome` qua API Settings, mặc định tắt. Service đọc `uprefs` khi gửi và áp dụng `ops.outboundPush`, giờ yên lặng Việt Nam theo `notification.quietHours` hoặc giá trị mặc định, TTL, giới hạn theo người nhận và cờ chưa đọc. Staging và drill tắt Web Push. Lỗi gửi giữ thông báo trong app.

Các loại hoạt động dưới đây chỉ gửi trong ứng dụng. `outcome` là `null` với các loại hoạt động thông thường. Kết quả kháng nghị dùng `uphold`, `reduce` hoặc `overturn`.

| Loại | Đối tượng | Gộp trong cửa sổ nhận sự kiện |
| --- | --- | --- |
| `comment` | Bài viết | Có |
| `reply` | Bình luận được trả lời trực tiếp | Có |
| `reaction` | Bài viết hoặc bình luận được thả cảm xúc | Có |
| `post_removed` | Bài bị kiểm duyệt gỡ | |
| `follow` | Tài khoản được theo dõi, kể cả yêu cầu theo dõi đang chờ | Có |
| `friend_request`, `friend_accept` | Người gửi hoặc chấp nhận yêu cầu | |
| `join_approved`, `join_rejected` | Nhóm ra quyết định | |
| `appeal_decision` | Hồ sơ mà chính người nhận đã kháng nghị | |

Content xác định người nhận trong phạm vi bài và bình luận đang hỗ trợ, dùng ID công khai của nội dung ẩn danh và kiểm tra quan hệ qua Community. Thông báo hoạt động không lưu người thực hiện. Thời điểm bình luận ẩn danh giữ độ làm tròn của Content. Chặn hai chiều, tắt tiếng từ người nhận, chính mình và tài khoản không còn hoạt động đều bị loại. Thông báo gỡ bài do hệ thống gửi riêng đến chủ bài. Xoá bài dọn các thông báo hoạt động liên quan. Mỗi ID sự kiện chỉ thay đổi hộp thông báo một lần.

Mention còn chờ model Content lưu đích theo ID. Chuỗi `@...` tiếp tục hiển thị như văn bản thường. Email còn chờ đường gửi thực, cấu hình giới hạn và xử lý dội thư hoặc huỷ nhận. Đường mail hiện tại của Identity chỉ ghi sự kiện xem trước. WebSocket, đồng bộ `pts` và chặn push theo màn hình đang mở thuộc P2.

## Nhắc tên

`mention` là thông báo trong app và được gộp theo người nhận và nội dung trong cửa sổ hoạt động hiện có. `objectId` trỏ tới bài viết hoặc bình luận được nhắc. Content kiểm tra quyền xem và hỏi Community về trạng thái người nhận, chặn và tắt tiếng trước khi định tuyến. Sự kiện `content.mention.created.v1` chỉ mang ID tham chiếu trong `payload.id`. Phản hồi thông báo chỉ chứa dữ liệu định tuyến và hiển thị của thông báo. Tuỳ chọn Web Push hiện có áp dụng cho kết quả báo cáo.

Khi triển khai, cập nhật hợp đồng ở Gateway và triển khai tuyến tra cứu Community cùng consumer Notification trước khi bật bản Content phát sự kiện mới.
