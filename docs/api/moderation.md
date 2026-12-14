# API kiểm duyệt

Gateway công bố các tuyến dưới `/api/v1/moderation`. Mọi tuyến cần access token. Tuyến `/internal/holds` và các tuyến con chỉ nhận token dịch vụ Moderation. Xem [ma trận gọi nội bộ](../architecture/internal-calls.md).

## Báo cáo

| Tuyến | Đầu vào và phản hồi |
|---|---|
| `GET /version?targetType=post&targetId=…` | Trả `version` cho nội dung đang hiển thị. Lấy phiên bản khi hiển thị nội dung để gửi lại lúc báo cáo. |
| `POST /reports` | Nhận `targetType`, UUID công khai `targetId`, `version`, `ruleId` và `note` tùy chọn. Trả biên nhận `{ id }`. Client cũ tiếp tục gửi `reason`. |

Content khoá hàng và ghim bản được báo cáo trước khi Moderation nhận báo cáo đầu tiên. Các báo cáo sau gộp theo đích chuẩn hoá. Cặp người báo cáo và hồ sơ chỉ tính một lần. Lỗi liên service trả lỗi tạm thời, lần gửi lại dùng cùng hồ sơ chờ. Báo cáo nội dung đã bị dọn vẫn nhận với trạng thái thiếu bằng chứng. Phiên bản không hợp lệ trả `moderation.unknown_version`, vượt hạn mức trả `moderation.report_rate_limited`.

T13b lấy phạm vi từ bài viết, kể cả khi báo cáo bình luận. Bài trường vào hàng đợi trường, bài nhóm hoặc không gian nhóm vào hàng đợi nhóm. Bài công khai, bài dành cho người theo dõi và bài cũ có phạm vi `NULL` vào hàng đợi hệ thống. Content kiểm người báo cáo theo tập khoá và quan hệ chặn trước khi trả phiên bản hoặc ghim bằng chứng. Khi đã biết phạm vi nhưng bằng chứng vừa bị dọn, hồ sơ vẫn giữ cấp đã xác định.

## Hàng đợi và hồ sơ

| Tuyến | Hành vi |
|---|---|
| `GET /cases?tier=…&scopeId=…&offset=…` | Sắp theo ưu tiên giảm dần rồi thời điểm mở, trả số báo cáo, thời hạn người nhận, tình trạng quá hạn và hướng dẫn cho ca khẩn. `appeals=true` lấy kháng nghị đang chờ. |
| `POST /cases/:caseId/claim` | Giữ hồ sơ 10 phút theo khóa cấu hình. Người khác nhận sau khi hết hạn. |
| `GET /cases/:caseId/evidence` | Người đang giữ hồ sơ đọc bản đã ghim, nhãn trạng thái và ngữ cảnh. Mỗi lần trả bằng chứng ghi nhật ký trong cùng giao dịch. |
| `GET /cases/:caseId/history` | Người đang xử lý đọc quyết định và tình trạng kháng nghị. |
| `POST /cases/:caseId/actions` | Nhận `operationId`, `kind`, `ruleId` và `note` tùy chọn. `timeout` yêu cầu `durationMinutes`. |
| `POST /cases/:caseId/close` | Nhận `ruleId`, `note` tùy chọn và kết luận `no_violation` hoặc `violation`. Phát sự kiện đóng qua outbox. |

Cấp nhóm dùng `MANAGE_POSTS` hoặc `MANAGE_COMMENTS` theo loại nội dung. Cấp trường dùng `MODERATE_REPORTS`. Quyền theo phạm vi lấy qua Community và xác nhận MFA qua Identity. Cấp hệ thống cần `SYSTEM_ADMIN` và MFA còn mới. Hồ sơ quá hạn xuất hiện trong hàng đợi cấp trên. Lệnh giới hạn hoặc cấm thành viên dùng quyền Community và kiểm lại thứ bậc ở Community.

Các hành động gồm ẩn tạm, gỡ, khôi phục, cảnh cáo, timeout và cấm. Timeout và cấm áp dụng cho tác giả công khai có phạm vi Community. Hồ sơ ẩn danh hoặc chưa có phạm vi vẫn hỗ trợ xử lý nội dung và cảnh cáo. Khi xử phạt thành viên, Community khử trùng theo mã thao tác trong cùng giao dịch áp dụng hình phạt.

## Quy tắc cộng đồng

Biểu mẫu báo cáo đọc theo nội dung đang hiển thị. Hàng đợi đọc bằng `GET /rules?tier=platform` hoặc `GET /rules?tier=school&scopeId=<uuid>` hoặc `tier=group` với quyền cùng hàng đợi. Khi thao tác trên một hồ sơ, dùng `GET /rules?caseId=<uuid>` để lấy đúng danh sách của hồ sơ kể cả khi đã chuyển cấp.

```http
GET /api/v1/moderation/rules?targetType=post&targetId=018f0000-0000-7000-8000-000000000001
Authorization: Bearer <access-token>
```

```json
{"items":[{"id":"spam","title":"Tin rác","description":"Không đăng lặp lại nội dung hoặc quảng cáo gây phiền.","order":0,"active":true}]}
```

```http
POST /api/v1/moderation/reports
Authorization: Bearer <access-token>
Content-Type: application/json

{"targetType":"post","targetId":"018f0000-0000-7000-8000-000000000001","version":3,"ruleId":"spam"}
```

```http
POST /api/v1/moderation/cases/018f0000-0000-7000-8000-000000000002/actions
Authorization: Bearer <access-token>
Content-Type: application/json

{"operationId":"018f0000-0000-7000-8000-000000000003","kind":"warn","ruleId":"spam","note":"Đã gửi cảnh cáo cho bài đăng lặp."}
```

Hai yêu cầu ghi trên trả `200` với `{"id":"<uuid>"}`. Mỗi lượt đọc trả mục đang bật, sắp theo `order` rồi `id`. Trường ghi đè toàn bộ danh sách hệ thống. Nhóm thuộc trường dùng danh sách trường, nội dung cấp hệ thống dùng mặc định hệ thống.

Mã không có trong danh sách hiện hành hoặc đã tắt trả `400 p1.invalid_request`. Khi chọn mã mặc định trùng nhóm phân loại, báo cáo giữ mức ưu tiên sẵn có của nhóm đó. Lịch sử hành động mới trả thêm `ruleId` và giữ nguyên tiêu đề lúc xử lý. Client cũ gửi `rule` và `reason` cho lệnh xử lý, đóng và xét kháng nghị. Quản trị dùng [khóa moderation.rules](admin-settings.md#danh-sách-quy-tắc-cộng-đồng).

## Kháng nghị và dữ liệu

Tác giả bị xử lý có thể đọc quyết định tại `GET /cases/:caseId/decision` và gửi một lần qua `POST /cases/:caseId/appeal` với `body` trong 14 ngày theo cấu hình. Content kiểm tra quyền sở hữu và chỉ trả kết quả đúng/sai. Người từng xử lý vụ việc không được duyệt lại. Cấp trên có thể nhận kháng nghị khi cấp ban đầu không có người xem lại. `POST /cases/:caseId/appeal/decision` nhận kết quả `uphold`, `reduce` hoặc `overturn` và lý do. Có thể giảm số phút timeout, giảm xuống cảnh cáo hoặc huỷ quyết định.

Bản ghim dùng nội dung và số phiên bản, kèm trạng thái hiện tại khi đọc. Bản ghim không chứa liên kết tác giả. Khi bài hết hạn, tác giả xoá nội dung hoặc tài khoản bị xoá, đường đọc công khai ẩn nội dung và giao dịch dọn dữ liệu giữ bản ghim đến khi đóng. Sự kiện đóng xoá bản ghim khi không vi phạm hoặc giữ theo `retention.moderatedContentDays` khi có vi phạm để xét lại. Người xử lý chỉ truy cập bản ghim có vi phạm sau khi nhận kháng nghị đang chờ.

Sự kiện mở và đóng chỉ mang mã hồ sơ, đích, phiên bản hoặc kết luận. Khi xoá tài khoản, Moderation bỏ liên kết người báo cáo và dữ liệu riêng của đơn kháng nghị, giữ hồ sơ và phát xác nhận qua outbox. Inbox xử lý lặp an toàn. Hồ sơ cũ được ẩn danh hoá và nhật ký hết hạn theo registry lưu giữ.

T16b đưa service và durable mới vào stack, cấu hình secret, ACL khi triển khai, quyền vai trò cơ sở dữ liệu và runbook. Hàng đợi ảnh nhạy cảm và sao chép tệp bằng chứng thuộc T14. Thông báo cho người dùng thuộc T15.
