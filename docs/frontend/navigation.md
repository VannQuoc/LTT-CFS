# Điều hướng và khung app

## 1. Thanh điều hướng chính

| Mục | Route | Ghi chú |
|---|---|---|
| Trang chủ | `/feed` | Tab trên URL: `?tab=for-you|following|school` |
| Khám phá | `/explore` | Tiện ích trường: TKB, thầy cô, quán ăn, lưu bút, radio, bảng xếp hạng, Khoảnh khắc |
| **+** | (sheet) | Sheet "Tạo": bài viết, confession, story, Khoảnh khắc, lưu bút. Không có route riêng; mở `/compose?type=` |
| Tin nhắn | `/messages` | |
| Tôi | `/me` | Menu kiểu Facebook (mục 4) |

- **390 px**: thanh dưới 5 mục, nút + ở giữa nổi bật nhưng phẳng (không bóng).
- **≥ 1024 px**: thanh trái (logo, 5 mục có chữ, nút "Đăng" thay +), cột giữa nội dung tối đa 640 px, cột phải 320 px (thẻ radio, đang hot tuần này, gợi ý theo dõi). 1440 px là cỡ tham chiếu.

## 2. Route

Định danh tiếng Anh (D-025), chữ hiển thị tiếng Việt.

| Route | Màn | Nhóm route Next |
|---|---|---|
| `/` | Trang giới thiệu khi chưa đăng nhập, chuyển tới `/feed` khi đã đăng nhập (F11 §1a) | `(public)` |
| `/login`, `/register`, `/onboarding` | Đăng nhập, đăng ký, onboarding | `(public)` |
| `/feed`, `/explore`, `/messages`, `/messages/[id]` | Chính | `(app)/(social)` |
| `/compose` | Soạn bài (`?type=post|confession|story`) | `(app)/(social)` |
| `/p/[id]`, `/cfs/[school]/[number]` | Bài, confession theo số; khách xem được nếu công khai (F11) | `(public)` dựng server, phần tương tác nạp khi có phiên |
| `/tag/[tag]` | Hashtag | `(app)/(social)` |
| `/u/[handle]` | Trang cá nhân; khách xem được nếu công khai (F11) | `(public)` dựng server, phần tương tác nạp khi có phiên |
| `/me` | Menu Tôi | `(app)/(social)` |
| `/guestbook`, `/guestbook/write` | Lưu bút | `(app)/(social)` |
| `/radio`, `/radio/[episode]` | Radio | `(app)/(social)` |
| `/leaderboard`, `/achievements` | Xếp hạng, thành tựu | `(app)/(social)` |
| `/timetable`, `/teachers`, `/food`, `/moments` | Tiện ích (Plan 2 §8.5–§8.7) | `(app)/(social)` |
| `/settings/<group>` | Cài đặt (F09 mục 2) | `(app)/(social)` |
| `/manage`, `/manage/<area>` | Mục Quản lý (F10) | `(app)/manage` |
| `/admin/...` | Quản trị hệ thống (đã có) | `(app)/admin` |

`/settings/appearance` và `/settings/devices` đã có trong code: giữ đường dẫn, gộp vào nhóm `display` và `security` khi làm lại.

## 3. Khách chưa đăng nhập

Trang công khai (F11) dùng khung tối giản: header có logo LTT CFS và hai nút Đăng nhập, Đăng ký; không có thanh điều hướng chính. Toast mời và sheet mời theo F11.R5–R6; đăng nhập xong quay về đúng URL (`?next=`, chỉ nhận đường dẫn nội bộ).

## 3a. Đóng vai acc tổ chức

Khi đang đóng vai (F01.R8–R11): thanh nhắc mảnh dưới header ở mọi màn, có nút "Về acc của tôi". Avatar ở thanh điều hướng đổi thành avatar acc đang dùng, có viền báo hiệu.

## 4. Mục Tôi (`/me`)

Thứ tự cố định, ít tầng:

1. Thẻ hồ sơ của tôi → `/u/[handle]`.
2. Danh sách acc chuyển nhanh (acc cá nhân + acc tôi quản lý, số việc chờ), nút "Xem tất cả".
3. Lưới lối tắt: Lưu bút, Radio, Thành tựu, Bảng xếp hạng, TKB, Đã lưu, Khoảnh khắc, Bạn bè.
4. Khối **Quản lý** (chỉ khi có vai) → `/manage`.
5. Cài đặt và quyền riêng tư, Trợ giúp, Đăng xuất.
