# API cài đặt

Các tuyến nhận access JWT của Identity qua Gateway. Phản hồi có `Cache-Control: no-store`. Gateway kiểm hợp đồng trước khi chuyển tiếp và kiểm lại dữ liệu trả về. Settings xác minh token của Gateway, JWT và phiên còn hiệu lực. API trả lỗi theo `application/problem+json`.

## Quản trị

| Phạm vi | Đường dẫn gốc | Quyền |
|---|---|---|
| Hệ thống | `/api/admin/settings/platform` | `SYSTEM_ADMIN` và MFA còn hiệu lực |
| Trường | `/api/admin/settings/school/:scopeId` | `MANAGE_SCHOOL_SETTINGS` trong nhóm trường |
| Nhóm | `/api/admin/settings/group/:scopeId` | `MANAGE_GROUP` trong nhóm đích |

- `GET` đường dẫn gốc trả `{ items }`. Mỗi mục gồm tên khoá, nhóm, schema JSON, nhãn, mô tả, mặc định, đơn vị, cách áp dụng, rủi ro, cấp được phép đặt và service đọc. `override` là giá trị tại cấp hiện tại hoặc `{ deleted: true }` nếu kế thừa. `effective`, `source`, `lockedBy` và `canEdit` giải thích trạng thái hiển thị. Cấp trên khoá trước thì giá trị ở cấp dưới bị che. Staging và diễn tập áp dụng các giá trị ép theo registry.
- `PUT /values/:key` nhận `{ version, mutation }`. Dùng `{ action: "set", value, locked? }` để đặt giá trị hoặc đổi khoá. Dùng `{ action: "delete" }` để trở về kế thừa. Dùng `{ action: "rollback", version }` để lấy lại một phiên bản từ lịch sử và ghi thành phiên bản mới. Các khoá rủi ro cao yêu cầu `reason` và `confirmed: true` trong `mutation`. Phản hồi là `{ version, override }`.
- `POST /api/admin/settings/platform/values` nhận `{ changes: [{ key, version, mutation }] }` và trả `{ items }`. Cả lô được kiểm tra trong cùng giao dịch. Có lỗi ở một mục thì toàn bộ lô được hoàn tác, kể cả lịch sử và outbox.
- `GET /api/admin/settings/platform/export` trả `{ yaml }` chứa tài liệu YAML định dạng 1. File ghi các override hệ thống đang lưu, gồm giá trị và trạng thái khoá.
- `GET /history` trả `{ items, nextCursor }`. Bộ lọc tuỳ chọn gồm `cursor`, `limit` (1–100), `key`, `section`, `actorId`, `from` và `to` (ISO 8601). Gửi lại `nextCursor` cùng bộ lọc để lấy trang sau. Bản ghi chứa giá trị và trạng thái khoá trước, giá trị ghi đè sau, người sửa, lý do, ID yêu cầu và thời điểm.
- `GET /api/admin/settings/status` cần quyền hệ thống và MFA mới. Phản hồi gồm `environment` và các bản service còn sống trong `svcstat`. Mỗi bản có `service`, `instance`, `version`, ánh xạ phiên bản đã áp dụng `applied` và trạng thái cấu hình nhà cung cấp `providers` dạng boolean. Service chưa công bố heartbeat sẽ vắng mặt. Phản hồi đã giới hạn trường theo hợp đồng và chỉ đọc dữ liệu công bố trong KV.

Dùng `version: 0` khi chưa từng ghi đè. Dòng đã reset vẫn có phiên bản để chống ghi đè nhầm. Khi gửi thêm header `If-Match`, ví dụ `"3"`, phiên bản trong header phải trùng với phiên bản trong body. Phiên bản đã đổi hoặc cấp trên khoá sẽ trả `409 p1.conflict`. Khi phiên bản đã đổi, lỗi có thêm `current` để so lại. Thiếu quyền trả `403 p1.forbidden`. Admin hệ thống cần MFA mới hơn thì nhận `403 p1.reauth_required`.

## Cài đặt cá nhân

- `GET /api/settings/me/preferences` trả `{ version, values, effective, lockedBy }` của phiên hiện tại. `values` là ghi đè cá nhân. `effective` tính cả mặc định và giá trị kế thừa. Có thể thêm `schoolId` hoặc `groupId` để tính trong không gian mà người dùng là thành viên.
- `PUT /api/settings/me/preferences` nhận `{ version, values }` và thay toàn bộ ghi đè cá nhân. Bỏ khoá khỏi `values` để trở về mặc định hoặc kế thừa. Khi gửi trong ngữ cảnh trường hoặc nhóm, đặt giá trị mới cho khoá đang bị khoá trả `409 p1.conflict`. Cài đặt lưu theo người dùng và có thể có giá trị hiệu lực khác nhau theo không gian. Tuỳ chỉnh giao diện của Identity tiếp tục dùng API riêng.
- Settings đồng bộ một khoá `uprefs` cho mỗi người dùng trước khi trả thành công cho yêu cầu ghi. Nếu KV lỗi, outbox tiếp tục đồng bộ phiên bản đã lưu. Thay đổi cá nhân phát `settings.value.changed.v1` với bucket `uprefs` và ID người dùng sau khi đồng bộ, không đưa giá trị cá nhân vào lịch sử hay sự kiện. Community đọc cài đặt quyền riêng tư theo khoá và coi tài khoản là riêng tư khi đọc thất bại.
- Khi nhận sự kiện xoá tài khoản, Settings xoá dòng cài đặt và dữ liệu của khoá KV, chống tái tạo từ lần đồng bộ trễ và phát `settings.user.erasure.completed.v1` qua outbox. Lịch sử quản trị tiếp tục giữ ID tác nhân.

## Vận hành từ P0

`settings-cli history KEY` vẫn chạy trong container qua loopback với token cũ để bootstrap, smoke test và diễn tập. Với thao tác ghi, dùng JWT của admin hệ thống vừa xác thực MFA và gọi API Gateway ở trên.
