# Lát cắt P1 đầu tiên: feed và trang quản trị

Tài liệu này là hợp đồng tạm giữa nhánh backend `feat/content/t13-feed-admin` và nhánh web `feat/web/t19-redesign`, được viết để hai nhánh làm song song. Kiểu dữ liệu chính thức nằm trong `packages/contracts` khi backend thêm vào. Nếu hai nơi lệch nhau, `packages/contracts` thắng, và người sửa phải cập nhật lại tài liệu này.

Mọi đường dẫn đều đi qua Caddy, rồi tới Gateway với tiền tố `/api`. Xác thực bằng access token như các API của identity hiện có. Lỗi theo dạng lỗi chung của các service hiện có.

## Quy tắc ẩn danh (bất biến)

Bài đăng có `anonymous: true` thì không lộ người đăng ở bất kỳ phản hồi nào, kể cả phản hồi cho quản trị viên, và cả trong log, sự kiện. Lúc đó `author` luôn là `null`. Riêng `mine` vẫn được tính cho chính người đăng, để họ xoá được bài của mình.

## Kiểu dùng chung

```ts
type PostItem = {
  id: string;            // UUID v7
  body: string;          // 1–2000 ký tự sau khi trim; giới hạn là khoá config
  createdAt: string;     // ISO 8601
  anonymous: boolean;
  author: { id: string; displayName: string } | null;
  mine: boolean;
};
type Page<T> = { items: T[]; nextCursor: string | null };
```

## Người dùng đã đăng nhập

| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | `/api/content/feed?cursor=&limit=` | `limit` mặc định 20, tối đa 50 (khoá config) | `Page<PostItem>`, mới nhất trước, chỉ bài `visible` |
| POST | `/api/content/posts` | `{ body: string; anonymous: boolean }` | `201` kèm `PostItem` |
| DELETE | `/api/content/posts/:id` | chỉ chủ bài | `204` |

Phản hồi `GET /api/identity/me` (hoặc endpoint "tôi" hiện có của identity) có thêm trường `systemAdmin: boolean`.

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

- `accent`: `uniform-blue`, `chalk-green`, `lagoon-teal`, `ink-purple`, `courtyard-amber`, `letter-rose`. Nguồn màu sáng và tối là `accentPresets` trong `packages/design-tokens`.
- `font`: `lexend`, `system`, `nunito`, `patrick-hand`, `fraunces`. Lựa chọn áp dụng cho tiêu đề. Thân bài dùng font hệ thống.
