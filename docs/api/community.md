# API Community

## Khối, khoá và lớp (A2)

Danh sách tối thiểu cho form đăng ký không cần đăng nhập, chỉ trường/lớp đang hoạt động, không có thành viên hay chủ nhóm:

```http
GET /api/community/schools/01900000-0000-7000-8000-000000000001/classes
```

```json
{
  "items": [
    {
      "id": "01900000-0000-7000-8000-000000000002",
      "name": "10A1",
      "grade": 10
    }
  ],
  "nextCursor": null
}
```

Trang sau gửi `?cursor=<nextCursor>`. Tên không nhận diện được khối trả `grade:null`; không đoán khối khác. Trường không tồn tại/ngừng hoạt động trả danh sách rỗng.

Đọc/đổi thông tin của chính mình dùng `OWN_SESSION`; không nhận `userId` từ client:

```http
GET /api/community/me/academic
Authorization: Bearer <access_token>

PUT /api/community/me/academic
Authorization: Bearer <access_token>
Content-Type: application/json

{"schoolId":"01900000-0000-7000-8000-000000000001","grade":10,"classId":"01900000-0000-7000-8000-000000000002"}
```

```json
{
  "grade": 10,
  "cohort": "K61",
  "class": null,
  "pendingClassId": "01900000-0000-7000-8000-000000000002"
}
```

PUT nhận **một** trong `classId`/`className`; `grade` tuỳ chọn, nếu gửi phải khớp khối của lớp. Chỉ thành viên trường đang hoạt động, không bị cấm/tạm hạn chế, được đổi lớp. Lớp phải cùng trường, đang hoạt động và tên xác định duy nhất. Sai lớp/khối trả `p1.invalid_request` (400); không có tư cách trường hay lớp chỉ-mời trả `p1.forbidden` (403). Không tự bỏ tư cách cấm trong lớp. GET trả cùng ba trường `grade`, `cohort`, `class`, không có `pendingClassId`.

Chính sách mặc định là chờ duyệt: dùng hàng chờ tham gia nhóm hiện có, moderator có `APPROVE_JOIN_REQUESTS` duyệt. `pendingClassId` khác null báo đang chờ; lớp hiện tại chỉ đổi khi thực sự gia nhập. Khi được duyệt, gỡ tư cách lớp cũ do luồng này chọn (không gỡ vai trò chủ lớp), ghi lớp mới. Tự vào chỉ khi `community.academic.joinPolicy=automatic` **và** lớp có `joinPolicy=open`; lớp yêu cầu duyệt vẫn phải duyệt. Không sửa chính sách của lớp. Đổi lựa chọn huỷ yêu cầu lớp cũ còn chờ; vẫn áp dụng `community.join.rejectionLimit` và `community.join.cooldownDays`, vượt giới hạn trả `p1.conflict` (409).

Các trường học sinh thêm tuỳ chọn vào hồ sơ bản thân và `/api/identity/me`. Người khác chỉ nhận thông tin khi `privacy.schoolInfoVisibility` cho phép (`self` mặc định, `school`, `public`), sau kiểm tra quyền xem hồ sơ/chặn. `privacy.showCohort` hiện có vẫn giới hạn thêm khối/khoá (`off` không trả hai trường này); lớp chỉ theo khoá mới. Bài ẩn danh không được gắn thông tin này.

| Khoá settings                        | Phạm vi          | Mặc định / tác dụng                                      |
| ------------------------------------ | ---------------- | -------------------------------------------------------- |
| `community.academic.yearStart`       | platform, school | `{month:9,day:1}`; ranh giới theo giờ Việt Nam           |
| `community.academic.cohortBaseYear`  | platform, school | `1968`; trừ khỏi năm tốt nghiệp                          |
| `community.academic.graduatingGrade` | platform, school | `12`; khối tốt nghiệp                                    |
| `community.academic.gradePrefixes`   | platform, school | `{"10":["10"],"11":["11"],"12":["12"]}`; tiền tố tên lớp |
| `community.academic.joinPolicy`      | platform, school | `approval`; hoặc `automatic`                             |
| `community.academic.classListLimit`  | platform, school | `100`; số lớp mỗi trang                                  |
| `privacy.schoolInfoVisibility`       | user             | `self`; chọn quyền riêng tư trong settings               |

Mọi khoá có metadata registry cho cây cài đặt. Khoá tính bằng `K(năm bắt đầu năm học + khối tốt nghiệp − khối hiện tại + 1 − năm gốc)`, ví dụ khối 10 năm học 2026–2027 là K61. Khoá đã tính được giữ khi cùng khối/trường, không tự đổi vào đầu năm; đổi khối/lớp mới tính lại. Dữ liệu và lựa chọn lớp có trong bản xuất, bị xoá khi xoá tài khoản; sự kiện xác minh đến muộn không khôi phục dữ liệu.

## Trường và nhóm của tôi

`GET /api/community/me/memberships` yêu cầu access token và cờ `OWN_SESSION`. Gateway và Community lấy người xem từ phiên. Trang kế tiếp dùng `?after=<nextCursor>`, kích thước lấy từ `community.group.pageSize`. Ví dụ phản hồi `200`.

```json
{
  "items": [{
    "id": "01900000-0000-7000-8000-000000000003",
    "type": "club",
    "name": "Câu lạc bộ sách",
    "roleNames": ["Thành viên"],
    "canPost": true,
    "canPostAnonymously": false
  }],
  "nextCursor": null
}
```

`roleNames` liệt kê vai đã gán trực tiếp. Quyền đăng tính theo vai hiện hành, vai mặc định và thời hạn hạn chế ở cấp nhóm. Đích đăng trong một không gian cụ thể tiếp tục kiểm tra quyền ghi đè của không gian tại lúc đăng. Trang bỏ nhóm lưu trữ hoặc tư cách đã bị cấm/xóa.

Các tuyến trong bảng đã được mở qua Gateway ở T12.7b. Gửi `Authorization: Bearer <access-token>`. Gateway chuyển tiếp bearer cùng `X-Service-Token`, kiểm tra quyền quản trị hệ thống và MFA trước khi gọi tuyến `SYSTEM_ADMIN` và đặt `Cache-Control: no-store` trên phản hồi. Các tuyến `SERVICE` chỉ dùng nội bộ.

Danh sách đường dẫn công khai theo `communityPaths` và `communityRoutes` trong Contracts.

| Phương thức | Đường dẫn Gateway | Quyền |
|---|---|---|
| PUT | `/api/community/accounts/:id/follow` | `OWN_SESSION` |
| DELETE | `/api/community/accounts/:id/follow` | `OWN_SESSION` |
| GET | `/api/community/accounts/:id/followers` | `OWN_SESSION` |
| GET | `/api/community/accounts/:id/following` | `OWN_SESSION` |
| GET | `/api/community/accounts/:id/counts` | `OWN_SESSION` |
| GET | `/api/community/me/follow-requests` | `OWN_SESSION` |
| POST | `/api/community/me/follow-requests/:userId/approve` | `OWN_SESSION` |
| DELETE | `/api/community/me/follow-requests/:userId` | `OWN_SESSION` |
| DELETE | `/api/community/me/followers/:userId` | `OWN_SESSION` |
| PUT | `/api/community/accounts/:id/friend` | `OWN_SESSION` |
| DELETE | `/api/community/accounts/:id/friend` | `OWN_SESSION` |
| GET | `/api/community/me/friend-requests` | `OWN_SESSION` |
| GET | `/api/community/me/friends` | `OWN_SESSION` |
| PUT | `/api/community/accounts/:id/block` | `OWN_SESSION` |
| DELETE | `/api/community/accounts/:id/block` | `OWN_SESSION` |
| GET | `/api/community/me/blocks` | `OWN_SESSION` |
| PUT | `/api/community/accounts/:id/mute` | `OWN_SESSION` |
| DELETE | `/api/community/accounts/:id/mute` | `OWN_SESSION` |
| GET | `/api/community/me/mutes` | `OWN_SESSION` |
| GET | `/api/community/relations` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/roles` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/roles` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/roles/:roleId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/roles/:roleId` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/role-order` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/members/:userId/roles/:roleId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/members/:userId/roles/:roleId` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/members` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/members/:userId` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/bans/:userId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/bans/:userId` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/bans` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/members/:userId/timeout` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/members/:userId/timeout` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/spaces` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/spaces/:spaceId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/spaces/:spaceId` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/spaces/:spaceId/overwrites` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/tags` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/tags` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/tags/:tagId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/tags/:tagId` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/members/:userId/tags/:tagId` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/members/:userId/tags/:tagId` | `OWN_SESSION` |
| GET | `/api/community/accounts/:id/badges` | `OWN_SESSION` |
| PUT | `/api/community/groups/:id/badges/:accountId/:kind` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/badges/:accountId/:kind` | `OWN_SESSION` |
| PUT | `/api/admin/community/accounts/:id/badges/:kind` | `SYSTEM_ADMIN` |
| DELETE | `/api/admin/community/accounts/:id/badges/:kind` | `SYSTEM_ADMIN` |
| GET | `/api/community/groups/:id/audit-log` | `OWN_SESSION` |
| POST | `/api/admin/community/schools` | `SYSTEM_ADMIN` |
| POST | `/api/community/groups` | `OWN_SESSION` |
| GET | `/api/community/groups/:id` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/spaces` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/join` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/membership` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/join-request` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/join-requests` | `OWN_SESSION` |
| POST | `/api/community/join-requests/:id/approve` | `OWN_SESSION` |
| POST | `/api/community/join-requests/:id/reject` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/invites` | `OWN_SESSION` |
| GET | `/api/community/groups/:id/invites` | `OWN_SESSION` |
| DELETE | `/api/community/groups/:id/invites/:inviteId` | `OWN_SESSION` |
| POST | `/api/community/invites/:code/accept` | `OWN_SESSION` |
| POST | `/api/community/groups/:id/owner` | `OWN_SESSION` |
| GET | `/api/community/me/account` | `OWN_SESSION` |
| PUT | `/api/community/me/account` | `OWN_SESSION` |
| GET | `/api/community/accounts/by-handle/:handle` | `OWN_SESSION` |
| GET | `/api/community/accounts/:id/managers` | `OWN_SESSION` |
| POST | `/api/community/accounts/:id/managers` | `OWN_SESSION` |
| PUT | `/api/community/accounts/:id/managers/:userId` | `OWN_SESSION` |
| DELETE | `/api/community/accounts/:id/managers/:userId` | `OWN_SESSION` |
| POST | `/api/community/accounts/:id/owner` | `OWN_SESSION` |
| POST | `/api/admin/community/accounts` | `SYSTEM_ADMIN` |

## Tài khoản và hồ sơ

Xem [hồ sơ cơ bản, liên kết chia sẻ và mã mời đăng ký](profiles-and-guest.md) để biết trường ảnh, liên kết và quy tắc đọc hồ sơ F04a.

| Phương thức | Đường dẫn Gateway | Đường dẫn nội bộ | Quyền | Kết quả |
|---|---|---|---|---|
| GET | `/api/community/me/account` | `/internal/v1/community/me/account` | `OWN_SESSION` | 200, hồ sơ của tôi |
| PUT | `/api/community/me/account` | `/internal/v1/community/me/account` | `OWN_SESSION` | 200, hồ sơ đã cập nhật |
| GET | `/api/community/accounts/by-handle/:handle` | `/internal/v1/community/accounts/by-handle/:handle` | `OWN_SESSION` | 200, tài khoản đang hoạt động |
| GET | `/api/community/accounts/:id/managers` | `/internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | 200, danh sách người quản lý |
| POST | `/api/community/accounts/:id/managers` | `/internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | 204 |
| PUT | `/api/community/accounts/:id/managers/:userId` | `/internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | 204 |
| DELETE | `/api/community/accounts/:id/managers/:userId` | `/internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | 204 |
| POST | `/api/community/accounts/:id/owner` | `/internal/v1/community/accounts/:id/owner` | `OWN_SESSION` | 204 |
| POST | `/api/admin/community/accounts` | `/internal/v1/admin/community/accounts` | `SYSTEM_ADMIN` | 201, trang vừa tạo |

- DTO tài khoản gồm `id` (UUIDv7), `type`, `handle`, `displayName`, `bio` và `schoolId` (UUID hoặc `null`). Hai tuyến hồ sơ cá nhân trả thêm `handleChangedAt` (ISO 8601 có múi giờ hoặc `null`).
- Lần đầu gọi GET hồ sơ tự tạo tài khoản cá nhân. Handle ban đầu có tiền tố `u` và 10 ký tự base32 chữ thường ngẫu nhiên. Tên hiển thị ban đầu dùng handle. PUT nhận ít nhất một trường hồ sơ và trả 404 nếu tài khoản chưa được tạo.
- Handle dài 3–30 ký tự, dùng chữ thường ASCII, chữ số, dấu chấm hoặc gạch dưới. Ký tự đầu và cuối phải là chữ hoặc số. Hai dấu chấm liền nhau bị từ chối. Tuyến tra cứu cắt khoảng trắng hai đầu và chuyển về chữ thường.
- Handle đang dùng, dành riêng hoặc được giữ cho tài khoản khác trả `p1.conflict` (409). Khi đổi tên, handle cũ được giữ trong `community.handle.reserveDays` ngày, mặc định 30. Chủ cũ có thể lấy lại ngay. Tra tên cũ trả 404. Liên kết mention lưu theo ID vẫn trỏ cùng tài khoản.
- Độ dài tên và giới thiệu khi sửa hồ sơ do `community.profile.displayNameMaxLength` và `community.profile.bioMaxLength` quy định. Trường tự khai phục vụ gợi ý. Quyền thành viên và quyền xem vẫn phụ thuộc vào dữ liệu nhóm và phân quyền. Có thể xoá khai báo trường bằng `schoolId: null`.

| Năng lực | `personal` | `school_page` | `group_page` | `confession_page` |
|---|---|---|---|---|
| Đăng nhập trực tiếp | Có | — | — | — |
| Tham gia nhóm | Có | — | — | — |
| Nhận tin nhắn | Có | Hộp thư chung | Có | — |
| Đăng tin chính thức | — | Có | — | — |
| Đăng ẩn danh thay mặt trang | — | — | — | Có |
| Có người theo dõi | Có | Có | Có | Có |
| Tìm kiếm | Theo cài đặt | Luôn bật | Luôn bật | Luôn bật |

## Trang tổ chức và người quản lý

- Tạo trang nhận `type` (`school_page`, `group_page` hoặc `confession_page`), `handle`, `displayName`, `ownerUserId` cùng các trường tùy chọn `bio`, `schoolId` và `groupId`. `schoolId` phải là nhóm trường, `groupId` phải là nhóm tồn tại. Trang được tạo cùng chủ trang trong một giao dịch. Trang dùng quyền của người quản lý và không có mật khẩu riêng.
- Danh sách trả `{ items: [{ userId, role, addedAt }] }`. Các ID người quản lý phải là UUID. Community chưa xác minh các ID này với Identity.
- Thêm người quản lý nhận `{ userId, role }`. Đổi vai trò nhận `{ role }`. Cả hai chỉ nhận vai trò `admin` hoặc `editor`. Chủ trang có thể thêm, gỡ và đổi vai trò của quản trị viên hoặc biên tập viên. Quản trị viên chỉ có thể thêm và gỡ biên tập viên. Mọi quản trị viên và biên tập viên có thể tự rời. Thêm trùng hoặc vượt `community.account.maxManagers` trả 409. Giới hạn mặc định là 20 và tính cả chủ trang.
- Chuyển quyền nhận `{ userId }` của người quản lý hiện tại. Người nhận trở thành `owner`, chủ cũ trở thành `admin`. Chỉ chủ trang có thể chuyển quyền. Chuyển cho chính mình giữ nguyên vai trò. Chủ trang tự rời trước khi chuyển quyền nhận 409.
- Người ngoài và truy cập tuyến quản lý trên tài khoản cá nhân nhận `p1.not_found` (404). Người quản lý thiếu quyền nhận `p1.forbidden` (403). Token thiếu hoặc sai nhận 401. DTO, tham số hoặc nhóm tham chiếu sai nhận 400. Phản hồi lỗi dùng `application/problem+json`.

| Thao tác trên trang | `owner` | `admin` | `editor` |
|---|---|---|---|
| Đăng bài và sửa/xoá bài mình đăng | Có | Có | Có |
| Sửa/xoá bài do người khác đăng | Có | Có | — |
| Đọc/trả lời hộp thư và sửa hồ sơ trang | Có | Có | — |
| Quản lý người quản lý | Có, trừ chủ trang | Thêm/gỡ biên tập viên | — |
| Chuyển quyền và xoá trang | Có | — | — |

T12.2 cung cấp bộ tính quyền cho các thao tác trong bảng. Các tuyến của task này phục vụ hồ sơ cá nhân, tạo trang và quản lý vai trò trên trang.

## Nhóm, tham gia và mời

Các đường dẫn bên dưới dùng tiền tố `/api` khi gọi Gateway và `/internal/v1` khi gọi Community nội bộ.

| Tuyến nội bộ sau tiền tố | Quyền trong nhóm hoặc trên hệ thống | Thành công |
|---|---|---|
| `POST /admin/community/schools` | `SYSTEM_ADMIN` | 201, nhóm trường |
| `POST /community/groups` | `MANAGE_CHILD_GROUPS` tại nhóm trường của nhóm cha | 201, nhóm mới |
| `GET /community/groups/:id` | Phiên người dùng | 200, nhóm và tư cách thành viên của mình |
| `GET /community/groups/:id/spaces` | Phiên người dùng | 200, các không gian và quyền tương ứng |
| `POST /community/groups/:id/join` | Tài khoản có năng lực tham gia | 200, `{ status: 'member' \| 'pending' }` |
| `DELETE /community/groups/:id/membership` | Thành viên tự rời | 204 |
| `DELETE /community/groups/:id/join-request` | Người gửi tự huỷ đơn chờ | 204 |
| `GET /community/groups/:id/join-requests` | `APPROVE_JOIN_REQUESTS` | 200, `{ items, nextCursor }` |
| `POST /community/join-requests/:id/approve` | `APPROVE_JOIN_REQUESTS` | 204 |
| `POST /community/join-requests/:id/reject` | `APPROVE_JOIN_REQUESTS` | 204 |
| `POST /community/groups/:id/invites` | `INVITE_MEMBERS` và bật mã mời | 201, lời mời kèm mã |
| `GET /community/groups/:id/invites` | `INVITE_MEMBERS` | 200, lời mời còn dùng được |
| `DELETE /community/groups/:id/invites/:inviteId` | Người tạo lời mời hoặc `MANAGE_GROUP` | 204 |
| `POST /community/invites/:code/accept` | Tài khoản có năng lực tham gia và mã hợp lệ | 200, `{ status: 'member' }` |
| `POST /community/groups/:id/owner` | Chủ nhóm | 204 |

- Tạo nhóm con nhận `type`, `parentId`, `name`, cùng `academicYear` và `ownerUserId` tuỳ chọn. Năm học dành cho nhóm lớp và gồm hai năm liên tiếp. Chủ nhóm con mặc định là người tạo và có tư cách thành viên ngay. Tạo trường nhận `name` và `ownerUserId` tuỳ chọn, mặc định để trống.
- Mỗi nhóm mới có ba không gian theo thứ tự Công khai, Thành viên, Thông báo. Vai trò mặc định tùy loại nhóm. Chỉ các vai trò được cấp quyền đăng thông báo và các trường hợp bỏ qua ghi đè trong D-035 mới có thể đăng bài hoặc tạo bình chọn tại đó. Quyền trong DTO là chuỗi thập phân. Quyền cấp nhóm trả `'0'` khi người gọi chưa là thành viên. Quyền từng không gian vẫn thể hiện quyền quản lý kế thừa.
- `group.join.requireApproval` chọn luồng tham gia trực tiếp hoặc nộp đơn cho nhóm con. Thành viên trường vào qua duyệt đơn hoặc mã mời. `group.join.schoolOnly` yêu cầu tư cách thành viên đang hoạt động tại trường đối với nhóm con, kể cả khi dùng mã mời. Hồ sơ tự khai trường không cấp tư cách thành viên.
- Danh sách đơn chờ nhận `cursor` là ID đơn cuối và `limit` từ 1 đến 100. Giới hạn mặc định từ `community.group.pageSize`. Sau 3 lần bị từ chối trong 7 ngày theo cấu hình mặc định, nộp đơn tiếp trả 409. Đơn chờ được giữ nguyên khi gọi tham gia lặp.
- Tạo lời mời nhận `maxUses` và `expiresInHours` tuỳ chọn với giới hạn từ cấu hình. Community chỉ lưu SHA-256 và trả mã 12 ký tự một lần. Tuyến nhận mã chuyển chữ hoa về chữ thường. Mã dùng được bỏ qua yêu cầu duyệt, tăng lượt dùng khi tạo tư cách thành viên và huỷ đơn chờ của người nhận. Thành viên hiện tại dùng mã còn hiệu lực không làm tăng lượt.
- Mã sai, đã hết hạn, hết lượt, bị thu hồi hoặc thuộc nhóm lưu trữ đều trả cùng lỗi `p1.not_found` (404). Người bị cấm hoặc không đáp ứng `schoolOnly` nhận cùng lỗi khi dùng mã. Tuyến quản lý đơn dùng 404 cho người ngoài và 403 cho thành viên thiếu quyền.
- Nhóm lưu trữ chỉ đọc. Chủ nhóm phải chuyển quyền trước khi rời. Tuyến chuyển quyền nhận `{ userId }` của thành viên đang hoạt động và không bị giới hạn thời gian.

### Khám phá và chính sách tham gia (T16d)

Người có `MANAGE_GROUP` sửa chính sách qua tuyến nhóm. Mặc định nhóm mới lấy từ `community.group.defaultDiscoverability` (ẩn) và `community.group.defaultJoinPolicy` (duyệt đơn). Nhóm cũ vẫn ẩn trong khám phá và dùng chính sách tham gia hiện có đến khi được cập nhật.

```http
PATCH /api/community/groups/01900000-0000-7000-8abc-000000000005/discovery
Authorization: Bearer <access-token>
Content-Type: application/json

{"discoverability":"discoverable","joinPolicy":"request_approval"}
```

Phản hồi `200` là DTO nhóm với hai trường vừa lưu. `GET /api/community/search/groups?q=robot` trả nhóm tìm thấy cho người đã đăng nhập. `GET /api/community/groups/discover?schoolId=01900000-0000-7000-8abc-000000000004&limit=10` chỉ trả nhóm bật khám phá trong các trường người xem đang là thành viên. Có thể bỏ `schoolId` để đọc tất cả trường của mình. Kết quả chỉ có dữ liệu công khai của nhóm:

```json
[{"id":"01900000-0000-7000-8abc-000000000005","name":"Câu lạc bộ Robot","schoolId":"01900000-0000-7000-8abc-000000000004","joinPolicy":"request_approval"}]
```

Tuyến `POST /api/community/groups/:id/join` trả `{"status":"member"}` khi vào thẳng theo `open`, hoặc `{"status":"pending"}` theo `request_approval`. Với `invite_only`, dùng luồng nhận mã mời của nhóm. Người có `APPROVE_JOIN_REQUESTS` đọc và duyệt đơn qua các tuyến hiện có. Điều kiện thành viên trường, lệnh cấm và quyền đọc nội dung áp dụng ở các tuyến tương ứng.

## Role, ghi đè, thành viên, tag, huy hiệu, nhật ký

Các đường dẫn trong bảng dùng tiền tố `/api/community/groups/:id` khi gọi Gateway.

| Tuyến | Quyền | Thành công |
|---|---|---|
| `GET /roles`, `GET /tags` | Thành viên đang hoạt động | 200, `{ items }` |
| `POST /roles`, `PUT /roles/:roleId` | `MANAGE_ROLES` | 201 khi tạo, 200 khi sửa |
| `DELETE /roles/:roleId`, `PUT /role-order` | `MANAGE_ROLES` | 204 |
| `PUT` / `DELETE /members/:userId/roles/:roleId` | `MANAGE_ROLES` và thứ bậc | 204 |
| `GET /members` | Thành viên đang hoạt động | 200, `{ items, nextCursor }` |
| `DELETE /members/:userId` | `KICK_MEMBERS` và thứ bậc | 204 |
| `PUT` / `DELETE /bans/:userId`, `GET /bans` | `BAN_MEMBERS` | 204 khi ghi, 200 và `{ items, nextCursor }` khi đọc |
| `PUT` / `DELETE /members/:userId/timeout` | `TIMEOUT_MEMBERS` và thứ bậc | 204 |
| `POST /spaces`, `PUT` / `DELETE /spaces/:spaceId` | `MANAGE_SPACES` | 201 khi tạo, 200 khi sửa, 204 khi xoá |
| `GET /spaces/:spaceId/overwrites` | `MANAGE_ROLES` tại không gian | 200, `{ items }` |
| `PUT` / `DELETE /spaces/:spaceId/overwrites/:targetType/:targetId` | `MANAGE_ROLES` tại không gian và thứ bậc | 204 |
| `POST /tags`, `PUT` / `DELETE /tags/:tagId` | `MANAGE_TAGS` | 201 khi tạo, 200 khi sửa, 204 khi xoá |
| `PUT` / `DELETE /members/:userId/tags/:tagId` | `MANAGE_TAGS` hoặc chính thành viên với tag tự chọn | 204 |
| `PUT` / `DELETE /badges/:accountId/:kind` | `GRANT_BADGES` tại nhóm trường của trang | 204 |
| `GET /audit-log` | `VIEW_AUDIT_LOG` | 200, `{ items, nextCursor }` |

- Role dùng `name`, `color` và chuỗi quyền `permissions`. Khi chủ nhóm tạo role, role mới đứng trên cùng. Người được phân quyền tạo ở vị trí role cao nhất của mình, đẩy các vị trí từ đó trở lên một bậc. `{ roleIds }` khi sắp xếp chứa toàn bộ role có thể sắp xếp, từ dưới lên. `@everyone` giữ vị trí 0, chỉ chủ nhóm hoặc quản trị viên được sửa quyền và màu. Xoá role dọn quyền đã gán, ghi đè liên quan và dồn các vị trí còn lại.
- Thành viên chỉ quản lý người có role cao nhất thấp hơn mình. Chủ nhóm được quản lý các thành viên khác. Các thao tác đuổi, cấm hoặc hạn chế tương tác áp dụng cho người khác. Đuổi xoá tư cách thành viên. Cấm lưu trạng thái `banned`, xoá role và tag đã gán, xoá timeout và huỷ đơn tham gia đang chờ. Có thể cấm trước khi người đó tham gia. Gỡ cấm xoá hàng cấm.
- Thân yêu cầu timeout nhận `{ minutes }` từ 1 đến `community.moderation.maxTimeoutMinutes`, mặc định 40.320 phút. Danh sách thành viên chỉ có thành viên đang hoạt động. `timeoutUntil` là `null` với người xem thiếu `TIMEOUT_MEMBERS`. Danh sách thành viên và danh sách cấm sắp theo UUID người dùng tăng dần, dùng UUID cuối trang làm `cursor`.
- Không gian tạo thêm dùng `kind: 'custom'`. Khi cập nhật, `position` là chỉ số bắt đầu từ 0 và các không gian còn lại dịch vị trí. Ba loại mặc định được giữ lại. Ghi đè dùng mục tiêu `role` hoặc `member` và hai chuỗi quyền `allow`, `deny` không trùng bit. Cả hai mặt nạ đều phải nằm trong quyền người thao tác có thể cấp tại không gian. Việc đổi ghi đè không được làm tăng quyền của chính người thao tác.
- Tag có `name` và `selfAssignable`. Tag và huy hiệu chỉ hiển thị thông tin nhận diện. Trường chỉ cấp hoặc thu hồi huy hiệu `official_group_page` do trường cấp cho trang có `group_id` thuộc trường. Nền tảng dùng `PUT` / `DELETE /internal/v1/admin/community/accounts/:id/badges/:kind` với `SYSTEM_ADMIN` cho cả ba loại. Tài khoản trang giữ tối đa một huy hiệu mỗi loại. `GET /internal/v1/community/accounts/:id/badges` yêu cầu phiên và trả `{ items }` với loại huy hiệu, nguồn cấp và thời điểm cấp.
- Nhật ký sắp theo ID giảm dần. Mỗi thay đổi thuộc diện ghi nhật ký kèm một mục trong cùng giao dịch. Chi tiết chỉ gồm ID, chuỗi quyền và số. Gán hoặc gỡ lặp mà không đổi trạng thái trả thành công và giữ nguyên nhật ký. Tự gán hoặc tự gỡ tag và thao tác huy hiệu cấp nền tảng nằm ngoài nhật ký nhóm. Các danh sách phân trang nhận `limit` từ 1 đến 100. Mặc định lấy theo `community.member.pageSize` hoặc `community.audit.pageSize`.
- `p1.not_found` (404) áp dụng cho tài nguyên ngoài phạm vi hoặc người gọi không phải thành viên đang hoạt động khi tuyến yêu cầu tư cách thành viên. `p1.forbidden` (403) áp dụng khi thiếu quyền hoặc thứ bậc. `p1.conflict` (409) áp dụng khi đạt giới hạn, thao tác bị chặn đối với chủ nhóm, nhóm đã lưu trữ hoặc tài nguyên mặc định được bảo vệ. Timeout vượt giới hạn cấu hình trả `p1.invalid_request` (400).

## Theo dõi, bạn bè, chặn, tắt tiếng

Các đường dẫn trong bảng dùng tiền tố `/api/community` và quyền `OWN_SESSION`.

| Tuyến | Thành công |
|---|---|
| `PUT /accounts/:id/follow` | 200, `{ status }` với `active` hoặc `pending` |
| `DELETE /accounts/:id/follow` | 204, gỡ lượt theo dõi hoặc hủy yêu cầu |
| `GET /accounts/:id/followers`, `GET /accounts/:id/following` | 200, trang tài khoản |
| `GET /accounts/:id/counts` | 200, `{ followers, following }` |
| `GET /me/follow-requests` | 200, trang yêu cầu đến |
| `POST /me/follow-requests/:userId/approve`, `DELETE /me/follow-requests/:userId` | 204, duyệt hoặc từ chối yêu cầu đến |
| `DELETE /me/followers/:userId` | 204, gỡ người theo dõi đã duyệt |
| `PUT /accounts/:id/friend` | 200, `{ status }` với `outgoing` hoặc `friends` |
| `DELETE /accounts/:id/friend` | 204, hủy yêu cầu, từ chối hoặc hủy kết bạn |
| `GET /me/friend-requests`, `GET /me/friends` | 200, trang yêu cầu đến hoặc bạn bè |
| `PUT` / `DELETE /accounts/:id/block`, `GET /me/blocks` | 204 khi ghi, 200 và trang tài khoản đã chặn khi đọc |
| `PUT` / `DELETE /accounts/:id/mute`, `GET /me/mutes` | 204 khi ghi, 200 và trang tài khoản đã tắt tiếng khi đọc |
| `GET /relations?accounts=…` | 200, `{ items }` |

- Chủ tài khoản cá nhân riêng tư duyệt lượt theo dõi mới. Lượt đang hoạt động được giữ khi bật riêng tư. Community xử lý như tài khoản riêng tư nếu không đọc được `privacy.privateAccount`. Trang luôn nhận lượt theo dõi trực tiếp. Hai yêu cầu kết bạn ngược chiều tự tạo một tình bạn.
- Chặn chỉ áp dụng giữa hai người dùng. Khi chặn, Community gỡ lượt theo dõi, tình bạn và yêu cầu giữa hai người trong cùng giao dịch. Theo dõi, kết bạn hoặc mở hồ sơ qua lượt chặn trả `p1.not_found` (404). Tắt tiếng áp dụng cho mọi loại tài khoản và giữ nguyên quan hệ theo dõi.
- Chỉ chủ tài khoản và người theo dõi đã được duyệt xem được danh sách theo dõi của tài khoản cá nhân riêng tư. Hai bên trong quan hệ chặn nhận 404 khi mở danh sách theo dõi của nhau. Các trang tài khoản lọc chặn hai chiều theo người xem. Mục `/me/blocks` hiển thị các tài khoản mà chính người xem đã chặn để họ có thể gỡ chặn. Mục yêu cầu chỉ hiển thị yêu cầu đến của người xem.
- Trang trả `{ items, nextCursor }`, mỗi mục gồm `id`, `type`, `handle`, `displayName`. Gửi lại `nextCursor` làm `cursor` của trang tiếp theo. `limit` nhận từ 1 đến 100, mặc định theo `community.relation.pageSize`. Số đếm tính lượt theo dõi đang hoạt động khi đọc. `following` của trang luôn bằng 0.
- Đọc lô nhận danh sách UUID tài khoản phân cách bằng dấu phẩy, không trùng và có tối đa `community.relation.maxBatch` mục trong giới hạn hợp đồng 100. Kết quả giữ thứ tự, bỏ tài khoản không tồn tại hoặc không hoạt động. Mỗi mục gồm `accountId`, `following`, `followsMe`, `friend`, `blocked`, `muted`. `followsMe` chỉ báo lượt theo dõi đã hoạt động. `blocked` chỉ báo chặn do người xem thực hiện.
- Tự nhắm chính tài khoản cá nhân hoặc kết bạn, chặn trang trả `p1.invalid_request` (400). Đạt giới hạn theo dõi, bạn bè, chặn hoặc tắt tiếng trả `p1.conflict` (409). Gọi lặp thao tác đã áp dụng giữ nguyên trạng thái.

## Sự kiện và truy vấn cho service khác

Consumer cập nhật cache quyền và khoá người xem thuộc task Gateway tiếp theo. Xử lý `X-Act-As` thuộc task đăng bài với tư cách trang ở Content.

Các tuyến `SERVICE` dưới đây nhận `x-service-token` của `gateway` hoặc `content`. Settings được gọi tuyến quyền. Bên gọi truyền `userId` trực tiếp trong query. Phản hồi mang `Cache-Control: no-store`.

| Tuyến | Query | Thành công |
|---|---|---|
| `GET /internal/v1/community/permissions` | `userId`, `groupId`, `spaceId` và `includeScope=true` tuỳ chọn | `{ permissions, member }` và `scope: { type, schoolId }` khi yêu cầu. Quyền là chuỗi thập phân. `member` báo tư cách thành viên đang hoạt động trong chính nhóm được hỏi. |
| `GET /internal/v1/community/manager-permission` | `userId`, `accountId` | `{ manager: { role, displayName } \| null }`. Chỉ trả vai trò cho trang tổ chức đang hoạt động có hỗ trợ đóng vai. |
| `GET /internal/v1/community/audience-keys` | `userId` | `{ keys }`. Tập khoá đã sắp xếp và bỏ trùng. |

Truy vấn quyền trả `p1.not_found` (404) nếu thiếu nhóm hoặc không gian yêu cầu không thuộc nhóm. Tập khoá luôn có `public`. Thành viên đang hoạt động nhận `school:{schoolId}` cho mỗi nhóm trường và hai khoá `group:{groupId}:public`, `group:{groupId}:members` cho mỗi nhóm khác. Lượt theo dõi đang hoạt động thêm `followers:{accountId}`. Content dùng khoá trường để bao phủ không gian công khai trong trường. Nếu tập khoá vượt 5.000 mục, tuyến trả `p1.unavailable` (503).

| Subject | `entity_id` và bộ đếm `version` | Payload |
|---|---|---|
| `community.permissions.changed.v1` | ID nhóm, tăng theo nhóm | `{ groupId, schoolId, userIds }` với tối đa 500 UUID mỗi sự kiện. |
| `community.manager.changed.v1` | ID tài khoản, phiên bản lấy từ bộ đếm chung | `{ accountId, userId }`. |
| `community.audience.changed.v1` | ID người dùng, tăng theo người dùng | `{ userId }`. |

Trigger ghi sự kiện vào outbox cùng giao dịch thay đổi dữ liệu. Sự kiện quyền theo người gồm thay đổi tư cách thành viên, timeout, vai trò được gán hoặc ghi đè cho thành viên. Mảng `userIds` rỗng biểu thị phạm vi toàn nhóm và nhóm con khi thay đổi vai trò, không gian, ghi đè vai trò, chủ nhóm, trạng thái hoặc nhóm cha. Xoá nhóm phát một sự kiện toàn nhóm. Sự kiện khoá người xem phát khi thêm hoặc xoá thành viên, đổi trạng thái thành viên, kích hoạt hoặc xoá lượt theo dõi đang hoạt động, và chặn hoặc bỏ chặn. Thay đổi chặn phát cho cả hai người.

Consumer xoá cache trong tiến trình và các khoá Valkey `perm`, `aud`, `feed:{user}:first` cho người được liệt kê hoặc cho toàn nhóm và các nhóm con khi `userIds` rỗng. Sự kiện khoá người xem áp dụng cho `userId` trong payload. Consumer theo dõi phiên bản theo subject và thực thể, bỏ qua `version` nhỏ hơn hoặc bằng phiên bản đã xử lý. Nếu phiên bản quyền nhảy cóc, xoá cache cho toàn nhóm và nhóm con để bao phủ cả các lô đến muộn. Cache trong tiến trình giữ tối đa 5 giây. Thao tác ghi và đọc nhạy cảm hỏi lại Community nếu cache này cũ hơn 1 giây. Community tính trực tiếp khi nhận yêu cầu theo D-040.

Gateway giữ kết quả tra quyền theo nhóm và không gian cho các tuyến ghi đè quyền, cùng kết quả vai trò theo cặp người dùng và tài khoản cho các tuyến đóng vai. Hai loại kết quả nằm trong bộ nhớ Gateway với hạn cấu hình `community.permissions.gatewayTtlMs` (tối đa 5 giây). Trigger phát sự kiện quyền tài khoản khi thêm, đổi vai trò, xoá người quản lý hoặc đổi trạng thái trang. Mỗi Gateway nhận sự kiện trực tiếp để xoá mục tương ứng. Community kiểm tra lại quyền trước khi ghi đè và Content hỏi lại Community trước mỗi lần ghi bài của trang.

## Sau khi xoá tài khoản

Tra cứu hồ sơ theo handle cũ trả 404 cho đến khi tài khoản khác đăng ký handle đó. Trong Content, bình luận công khai còn lại hiển thị «Người dùng đã xoá». Community tự chuyển quyền chủ nhóm cho thành viên có vai trò quản trị đủ điều kiện, hoặc cho chủ nhóm trường. Nếu thiếu người thay thế, chủ nhóm để trống. Trang nâng quản lý còn lại được thêm sớm nhất, ưu tiên UUID nhỏ nhất khi cùng thời điểm. Trang có thể còn nguyên với danh sách quản lý trống. Các tuyến chuyển chủ hiện có yêu cầu chủ hiện tại, nên quản trị viên hệ thống chưa có tuyến để gán lại chủ cho nhóm hoặc trang trống.

## Tra cứu nhắc tên

`POST /internal/v1/community/mentions/lookup` chỉ nhận token SERVICE của Content. Body gồm `entries` (tối đa 500) với `key`, `actorId` và `target: { handle }` hoặc `target: { accountId }`, kèm `viewerId` nếu cần lọc lượt chặn của người xem. Kết quả trả `key`, `id`, `userId`, `handle` hiện tại và `displayName` cho tài khoản cá nhân còn hoạt động và đủ điều kiện. Kiểm tra nhận thông báo dùng tuyến `notification-recipient` hiện có để áp dụng cả lượt chặn hai chiều và tắt tiếng.
