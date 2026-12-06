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

Danh sách sắp xếp theo ID tạo giảm dần, giữ nguyên vị trí khi gộp. Mỗi mục có `id`, `type`, `objectId`, `outcome`, `count`, `updatedAt` và `readAt`. ID không thuộc người dùng trả `count: 0` giống bản ghi đã đọc hoặc không tồn tại. Gộp đúng người nhận, loại và đối tượng, trong cửa sổ cấu hình. Bỏ qua sự kiện cũ hơn bản ghi mới nhất.

`case_outcome` trả kết quả cho từng người đã báo cáo. `objectId` là ID biên nhận của chính người nhận. Moderation cung cấp người nhận cho bản đóng tương ứng qua tuyến SERVICE. Community kiểm tra tài khoản còn hoạt động. Thông báo, payload Web Push và xác nhận xoá không chứa ID bài, tác giả, người xử lý hay lý do kiểm duyệt. Việc xoá bài không ảnh hưởng đến biên nhận kết quả báo cáo.

Web Push gửi POST rỗng với VAPID ES256 [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292.html). Client nhận tín hiệu để tải thông báo bằng phiên của mình. Đăng ký bằng public key của service, chỉ với origin được cấu hình. Thiết lập `notification.push.caseOutcome` qua API Settings, mặc định tắt. Service đọc `uprefs` khi gửi và áp dụng `ops.outboundPush`, giờ yên lặng Việt Nam theo `notification.quietHours` hoặc giá trị mặc định, TTL, giới hạn theo người nhận và cờ chưa đọc. Staging và drill tắt Web Push. Lỗi gửi giữ thông báo trong app.

T15b cần sự kiện chuyên biệt từ Content cho bình luận, trả lời, cảm xúc, mention và xoá bài, từ Community cho theo dõi, bạn bè và quyết định tham gia, từ Moderation cho quyết định kháng nghị và thông báo gửi riêng đến người bị xử lý. Khi có sự kiện liên quan nội dung, cần xác minh phạm vi truy cập và quyền xem tài khoản riêng tư tại service sở hữu, kèm lọc chặn hai chiều và tắt tiếng từ phía người nhận. WebSocket, đồng bộ `pts` và chặn push theo màn hình đang mở theo P2. Email, xử lý dội thư và huỷ nhận cũng cần lát cắt tiếp theo.
