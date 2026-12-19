# Lát cắt P1 đầu tiên: feed và trang quản trị

Tài liệu này là hợp đồng tạm giữa nhánh backend `feat/content/t13-feed-admin` và nhánh web `feat/web/t19-redesign`, được viết để hai nhánh làm song song. Kiểu dữ liệu chính thức nằm trong `packages/contracts` khi backend thêm vào. Nếu hai nơi lệch nhau, `packages/contracts` thắng, và người sửa phải cập nhật lại tài liệu này.

Mọi đường dẫn đều đi qua Caddy, rồi tới Gateway với tiền tố `/api`. Xác thực bằng access token như các API của identity hiện có. Lỗi theo dạng lỗi chung của các service hiện có.

## Bổ sung đăng ký khối/lớp (A2)

```http
POST /api/v1/auth/register
Content-Type: application/json

{"email":"hoc-sinh@example.test","password":"<mật khẩu>","displayName":"Học sinh","birthDate":"2010-01-15","schoolName":"THPT Lý Tự Trọng","grade":10,"className":"10A1"}
```

Giữ phản hồi đăng ký và quy tắc chống dò tài khoản hiện có. Ba trường thêm đều tuỳ chọn: `grade` chỉ nhận 10/11/12, gửi `classId` (UUID) hoặc `className`, không đồng thời cả hai. Đăng ký không tự xác minh tư cách trường. Identity giữ lựa chọn đến khi email được xác minh rồi phát `identity.student.verified.v1` qua outbox; Community ghi lựa chọn và xử lý sau khi có tư cách trường theo luồng hiện có. Thứ tự sự kiện xác minh và cấp trường không ảnh hưởng kết quả.

```http
GET /api/identity/me
Authorization: Bearer <access_token>
```

Ngoài các trường hiện có, Gateway có thể bổ sung `"grade":10,"cohort":"K61","class":{"id":"01900000-0000-7000-8000-000000000002","name":"10A1"}`. Các trường là **tuỳ chọn**, nhận null khi chưa có; trong lúc triển khai lệch phiên bản hoặc Community không sẵn sàng có thể vắng mặt. Frontend cần cho phép tải lại sau xác minh/duyệt lớp (đồng bộ sự kiện). Xem [API Community](community.md#khối-khoá-và-lớp-a2) để đổi lớp, liệt kê lớp và quy tắc riêng tư.

## Quy tắc ẩn danh (bất biến)

Bài đăng có `anonymous: true` thì không lộ người đăng ở bất kỳ phản hồi nào, kể cả phản hồi cho quản trị viên, và cả trong log, sự kiện. Lúc đó `author` luôn là `null`. Riêng `mine` vẫn được tính cho chính người đăng, để họ xoá được bài của mình.

## Kiểu dùng chung

```ts
type PostItem = {
  id: string;            // UUID v4 cho confession, UUID v7 cho bài có tên
  body: string;          // 1–2000 ký tự sau khi trim; giới hạn là khoá config
  createdAt: string;     // ISO 8601
  anonymous: boolean;
  author: { id: string; displayName: string } | null;
  mine: boolean;
};
type Page<T> = { items: T[]; nextCursor: string | null };
```

Từ C1b, bài ẩn danh dùng `public_id` là UUID v4 ngẫu nhiên trên API. Xem [phạm vi bài viết và số #CFS](content-audiences.md).
`createdAt` của bài ẩn danh được làm tròn xuống theo khoá `content.confession.roundingMinutes` (mặc định 60 phút).
`nextCursor` là chuỗi mờ được mã hoá bằng khoá máy chủ nên client không đọc được và chỉ dùng được cho danh sách và bộ lọc đã tạo ra nó.

## Người dùng đã đăng nhập

| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | `/api/content/feed?cursor=&limit=` | `limit` mặc định 20, tối đa 50 (khoá config) | `Page<PostItem>`, mới nhất trước, chỉ bài `visible` |
| POST | `/api/content/posts` | `{ body: string; anonymous: boolean; mediaIds?; audience? }` | `201` kèm `PostItem` |
| GET | `/api/content/posts/:id` | ID công khai và quyền xem bài | `200` kèm `PostItem` hoặc `404` |
| PATCH | `/api/content/posts/:id` | `{ body: string }`, chủ bài cá nhân hoặc người quản lý trang qua `X-Act-As` | `204` |
| DELETE | `/api/content/posts/:id` | chủ bài cá nhân hoặc người có quyền quản lý bài của trang qua `X-Act-As` | `204` |

Khi tắt `content.confession.enabled`, yêu cầu `POST` tạo bài ẩn danh trả `403 p1.forbidden`.

Gửi `X-Act-As: <accountId>` với UUID của trang trường hoặc trang nhóm để tạo, sửa hoặc xoá bài của trang. Gateway trả 400 khi UUID sai, tuyến chưa hỗ trợ hoặc yêu cầu dùng danh tính trang với bài ẩn danh. Gateway hoặc Content trả `403 gateway.act_as_forbidden` khi Community không xác nhận vai trò. Owner, admin và editor đều đăng bài được. Owner và admin sửa, xoá được mọi bài của trang. Editor chỉ sửa, xoá được bài do chính mình đăng. Yêu cầu sửa hoặc xoá bài ngoài phạm vi trả `404 p1.not_found`.

Content kiểm tra vai trò trước mỗi lần ghi và dùng tên hiển thị do Community cung cấp. `PostItem.author` chứa ID và tên trang theo hợp đồng hiện có. ID người thao tác chỉ dùng nội bộ. Gateway tạo header nội bộ `X-Acting-Account-Id` từ giá trị đã xác minh và loại bỏ bản client gửi.

Phản hồi `GET /api/identity/me` (hoặc endpoint "tôi" hiện có của identity) có thêm trường `systemAdmin: boolean`.

Khi triển khai, áp dụng migration và nâng Community, Content trước khi bật Gateway hỗ trợ đóng vai. Gateway dùng tuyến nội bộ riêng khi xoá bài của trang để phiên bản Content cũ trả lỗi an toàn.

## Xoá tài khoản

Cả ba phương thức dùng access token của chính người dùng tại `/api/identity/me/erasure`, không nhận tham số truy vấn và trả `Cache-Control: no-store`. POST và DELETE chấp nhận thân trống hoặc `{}`.

| Phương thức | Kết quả |
|---|---|
| GET | `200` với `{ status: 'none', dueAt: null }` hoặc `{ status: 'pending', dueAt }`. `dueAt` là hạn xoá theo ISO 8601. |
| POST | `200` với trạng thái chờ và hạn xoá. Yêu cầu đầu tiên thu hồi tất cả phiên, kể cả phiên gửi yêu cầu. Gửi lại bằng một phiên hợp lệ khi đang chờ sẽ nhận cùng hạn xoá. |
| DELETE | `200` với `{ status: 'none', dueAt: null }` sau khi huỷ. Tài khoản chưa yêu cầu xoá trả `404 p1.not_found`. |

POST yêu cầu phiên đăng nhập mới trong `identity.erasure.reauthMinutes` (mặc định 15 phút). Phiên cũ trả `403 p1.reauth_required`. Tài khoản còn quyền quản trị hệ thống trả `409 p1.conflict` cho đến khi quyền được thu hồi qua CLI.

Thời gian chờ lấy từ `retention.accountErasureDelayDays` (mặc định 30 ngày). Trong thời gian chờ, người dùng đăng nhập lại, gọi GET để kiểm tra hạn và gọi DELETE để huỷ. Nếu quên mật khẩu trong thời gian chờ, người dùng có thể đặt lại mật khẩu để đăng nhập. Đến hạn, Identity xoá dữ liệu định danh và gửi sự kiện `identity.user.erased.v1` qua outbox. Sau khi tài khoản đã xoá, yêu cầu đặt lại mật khẩu trả cùng phản hồi như với email không tồn tại và không gửi thư.

## Quản trị hệ thống (quyền `system_admin`, cần xác thực lại như T11.11 nếu identity đã có)

| Phương thức | Đường dẫn | Ra |
|---|---|---|
| GET | `/api/admin/stats` | `{ users: number; posts: number; postsToday: number; hiddenPosts: number }` |
| GET | `/api/admin/posts?cursor=&status=visible\|hidden` | `Page<PostItem & { status: 'visible' \| 'hidden' }>` |
| POST | `/api/admin/posts/:id/hide` | `204` |
| POST | `/api/admin/posts/:id/restore` | `204` |
| GET | `/api/admin/users?cursor=&q=` | `Page<{ id: string; displayName: string; email: string; createdAt: string; systemAdmin: boolean; disabled: boolean }>` |
| POST | `/api/admin/users/:id/revoke-sessions` | `204` |

`/api/admin/stats` gom số liệu từ content và identity qua HTTP nội bộ hoặc hợp đồng, không đọc DB của service khác.

Quyền quản trị đầu tiên được cấp bằng lệnh vận hành chạy qua SSH Tailscale (T11.13), không có API công khai nào cấp được quyền này.

## Chi tiết tích hợp

- Gateway kiểm cờ hiện tại và MFA theo phiên với Identity trước mỗi yêu cầu quản trị. Thiếu quyền trả `403 p1.forbidden`. Phiên có quyền cần thiết lập MFA hoặc xác thực lại nhận `403 p1.reauth_required`.
- Các tuyến MFA nhận cùng access token. Gọi `POST /api/v1/auth/mfa/totp/start` để lấy `{ secret, periodSeconds, digits }`, rồi `POST /api/v1/auth/mfa/totp/confirm` với `{ code }` để lấy `{ recoveryCodes }`. Gọi `POST /api/v1/auth/mfa/verify` với `{ kind: 'totp' | 'recovery', code }` để xác thực phiên đang dùng. Thành công trả `204`.
- Feed dùng `feed.pageSize` và `feed.maxPageSize`. Bỏ `status` để xem cả hai trạng thái ở danh sách quản trị. `postsToday` đếm từ đầu ngày theo giờ Việt Nam và gồm cả bài đã ẩn.
- Tên hiển thị của bài công khai đăng bằng tài khoản cá nhân lấy từ Identity tại lúc tạo. Các tài khoản cũ chưa có tên hiển thị dùng “Thành viên”, và `createdAt` của họ ghi thời điểm migration vì dữ liệu cũ chưa lưu ngày đăng ký.

## Bình luận

| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | `/api/content/posts/:id/comments` | `cursor`, `limit` tuỳ chọn | `Page<CommentItem>` cấp 1 |
| POST | `/api/content/posts/:id/comments` | `{ body: string; anonymous: boolean; parentId?: string }` | `201` kèm `CommentItem` |
| GET | `/api/content/comments/:id/replies` | `cursor`, `limit` tuỳ chọn | `Page<CommentItem>` cấp 2 |
| PATCH | `/api/content/comments/:id` | `{ body: string }`, chỉ chủ bình luận | `204` |
| DELETE | `/api/content/comments/:id` | chỉ chủ bình luận | `204` |
| POST | `/api/admin/comments/:id/hide` | quản trị hệ thống, phiên đã xác thực MFA | `204` |
| POST | `/api/admin/comments/:id/restore` | quản trị hệ thống, phiên đã xác thực MFA | `204` |

```ts
type CommentItem = {
  id: string;
  postId: string;
  parentId: string | null;
  replyToId: string | null;
  body: string;
  createdAt: string;
  anonymous: boolean;
  author: PostItem['author'];
  anonymousLabel: { kind: 'post_author' } | { kind: 'alias'; number: number } | null;
  mine: boolean;
  removed: boolean;
  replyCount: number;
};
```

- Bình luận có hai cấp. Trả lời một bình luận cấp 2 vẫn nằm ở cấp 2, cùng `parentId` và có `replyToId` trỏ tới bình luận được trả lời.
- Chỉ confession cho phép bình luận ẩn danh. Tác giả confession luôn hiện “Tác giả” trong luồng của mình. Người dùng khác chọn ẩn danh sẽ nhận bí danh “Ẩn danh N” cố định theo từng confession. `author` là `null` cho bình luận ẩn danh. ID bình luận ẩn danh là UUID v4, ID bình luận có tên là UUID v7. Thời gian bình luận ẩn danh làm tròn xuống theo `content.confession.roundingMinutes`.
- Hai danh sách sắp xếp từ cũ đến mới. `content.comment.pageSize` mặc định là 20, `content.comment.maxPageSize` mặc định là 50. Con trỏ được mã hoá và gắn với luồng sinh ra nó. `replyCount` chỉ đếm trả lời đang hiển thị.
- Xoá bình luận gỡ nội dung và giữ chỗ ở cấp 1 nếu còn trả lời hiển thị. Hàng giữ chỗ có `removed: true`, nội dung rỗng, `author` và `anonymousLabel` bằng `null`, `mine: false`. Bình luận ẩn qua kiểm duyệt không xuất hiện trong danh sách.
- `400 p1.invalid_request` khi ID hoặc con trỏ sai, vượt giới hạn, nội dung trống hoặc yêu cầu ẩn danh trên bài công khai. `404 p1.not_found` khi bài không còn hiển thị, bình luận cha không hợp lệ, người gọi không sở hữu bình luận cần xoá hoặc bình luận cần xoá hay kiểm duyệt đã bị gỡ.

## Cảm xúc

| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| PUT | `/api/content/posts/:id/reaction` | `{ kind: string }` | `200` kèm `ReactionSummary` |
| DELETE | `/api/content/posts/:id/reaction` | | `200` kèm `ReactionSummary` |
| PUT | `/api/content/comments/:id/reaction` | `{ kind: string }` | `200` kèm `ReactionSummary` |
| DELETE | `/api/content/comments/:id/reaction` | | `200` kèm `ReactionSummary` |
| GET | `/api/content/reactions` | `posts`, `comments` là danh sách ID cách nhau bằng dấu phẩy. Cần ít nhất một danh sách. | `200` kèm `{ items: ReactionSummary[] }` |

```ts
type ReactionSummary = {
  target: 'post' | 'comment';
  id: string;
  counts: Record<string, number>;
  total: number;
  mine: string | null;
};
```

- Cần đăng nhập. Mỗi người có một cảm xúc trên mỗi đối tượng. Đổi loại cập nhật cảm xúc đang có. Gửi lại cùng loại hoặc xoá lặp đều thành công nếu đối tượng vẫn hiển thị.
- ID phản hồi là ID đã gửi. Bình luận ẩn danh chỉ nhận UUID v4 công khai. Thả hoặc xoá cảm xúc trên đối tượng không còn hiển thị trả `404 p1.not_found`. Bình luận cũng cần có bài cha đang hiển thị.
- `counts` chỉ có các loại được phép hiện tại với số lượng dương. `total` là tổng các số đếm này. `mine` là loại của người đọc hoặc `null` nếu chưa thả hoặc loại đó đã bị gỡ khỏi `content.reaction.kinds`.
- Tổng số ID tối đa mỗi lô là `content.reaction.maxBatch` (mặc định 50). Bỏ qua ID không tìm thấy hoặc không xem được. Trả bài viết trước, bình luận sau, theo thứ tự trong từng danh sách.
- `400 p1.invalid_request` khi yêu cầu dùng loại cảm xúc ngoài cấu hình, ID sai định dạng, danh sách có đoạn trống hoặc ID trùng, hoặc vượt giới hạn.

## Tuỳ chọn giao diện theo tài khoản

| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | `/api/identity/me/preferences` | | `{ appearance: Appearance }`, giá trị mặc định nếu chưa từng lưu |
| PUT | `/api/identity/me/preferences` | `{ appearance: Appearance }` | `200` kèm giá trị đã lưu |

```ts
type Appearance = {
  mode: 'light' | 'dark' | 'system';   // mặc định 'light'
  accent: string;                      // id preset trong design-tokens, mặc định 'uniform-blue'
  font: string;                        // id font, mặc định 'lexend'
  textSize: 'sm' | 'md' | 'lg';        // mặc định 'md'
};
```

Server kiểm `accent` và `font` theo danh sách id cho phép (khoá config), sai thì trả `400`. Dữ liệu này không nhạy cảm.

Hai khoá là `display.appearance.allowedAccents` và `display.appearance.allowedFonts`. Danh sách khởi điểm khớp với web: màu `uniform-blue`, `chalk-green`, `lagoon-teal`, `ink-purple`, `courtyard-amber`, `letter-rose` (nguồn màu là `accentPresets` trong `packages/design-tokens`); font `lexend`, `system`, `nunito`, `patrick-hand`, `fraunces` (áp dụng cho tiêu đề, thân bài dùng font hệ thống). `PUT` thay toàn bộ lựa chọn giao diện. Khi một preset bị rút khỏi danh sách cho phép, `GET` vẫn trả giá trị đã lưu và `PUT` kiểm theo danh sách hiện tại.

### Nội dung sau khi xoá tài khoản

Content xoá bài công khai của người dùng và giữ nội dung ẩn danh sau khi gỡ liên kết tác giả. Bình luận công khai còn lại hiển thị «Người dùng đã xoá», có `author.id` là UUID nil `00000000-0000-0000-0000-000000000000` và `mine` là `false`. ID này không dẫn tới hồ sơ. Tra cứu hồ sơ cá nhân đã xoá trả 404. Khi có tính năng mention, mention tới hồ sơ đã xoá hiển thị dưới dạng văn bản thường và không tạo thông báo.

## Nhắc tên trong bài viết và bình luận

Content phân giải tối đa `content.mention.maxPerItem` handle cá nhân khác nhau theo thứ tự xuất hiện (mặc định 10). Dạng `@handle` không phân biệt hoa thường. Phần vượt giới hạn, nhắc chính mình, tài khoản bị chặn hoặc đã xoá và `@everyone` giữ nguyên dưới dạng văn bản. Khi sửa, chỉ tài khoản mới được nhắc nhận thông báo.

Phản hồi tạo và danh sách chỉ có `mentions` khi còn mục hiển thị. Mỗi mục gồm `id` của tài khoản, `handle` hiện tại, `displayName` và `tokens` là các handle gốc đã chuẩn hoá (bỏ `@`, viết thường) để nhận diện trong `body`. Đổi handle giữ liên kết với cùng tài khoản. Content kiểm tra chặn giữa người được nhắc với tác giả và người xem. Bài hoặc bình luận ẩn danh vẫn trả `author: null`.
