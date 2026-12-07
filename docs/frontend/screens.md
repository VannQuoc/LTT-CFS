# Bảng màn

> Mỗi dòng là một màn. "Bản mẫu" là `?s=<id>` của concept `cfs`. Mọi màn phải có đủ 4 trạng thái theo [states.md](states.md): **đang tải** (skeleton đúng hình), **rỗng** (câu chữ + hành động), **lỗi** (thử lại), **có dữ liệu**; và chụp 390/1440 px, sáng/tối.

| Bản mẫu | Route | Tính năng | Giai đoạn | Dữ liệu chính | Ghi chú riêng |
|---|---|---|---|---|---|
| `splash` | (màn mở app PWA) | overview | P1 | — | Chạm để vào landing hoặc bảng tin |
| `landing` | `/` (chưa đăng nhập) | F11 §1a | P1 | content, community (số liệu, confession hot) | Index được; dựng tĩnh; 8 khối theo F11 §1a |
| `auth` | `/login`, `/register` | F01 | P1 | identity, community | Chọn khối, khoá tự điền; cựu HS chọn khoá |
| — | `/onboarding` | F01 | P1 | community | Avatar, nhóm lớp gợi ý theo khối |
| `home` | `/feed` | F02, F03 | P1 | content | Tab trên URL; note confession xen kẽ |
| `compose` | `/compose` | F02, F03, F05 | P1 (+ F05 sau) | content, media | Chế độ confession: font cố định, `@` tắt |
| `post` | `/p/[id]` | F02 | P1 | content | Bình luận có GIF, sticker khi bật F05 |
| `explore` | `/explore` | overview | P1 | nhiều | Lối vào tiện ích; thẻ radio, xếp hạng |
| `tkb` | `/timetable` | Plan 2 §8.5 | P2 | campus | |
| `teachers` | `/teachers` | Plan 2 §8.6 | P2 | campus | |
| `food` | `/food` | Plan 2 §8.7 | P3 | campus | |
| `moments` | `/moments` | Plan 5 | P3 | content, media | |
| `guestbook` | `/guestbook` | F06 | P5+ | content | Tab `?tab=received|sent` |
| `gbwrite` | `/guestbook/write?to=` | F06 | P5+ | content, community | Gửi ngay / Cuối khoá |
| `radio` | `/radio` | F07 | P5+ | campus, media | Skin tối riêng; đếm ngược tới số kế |
| `leaderboard` | `/leaderboard`, `/achievements` | F08 | P5+ | content, community | Tab hạng mục và khoảng trên URL |
| `chat`, `dm` | `/messages`, `/messages/[id]` | Plan 5 | P2 | chat | |
| `menu` | `/me` | F09.R5, F01 | P1 | community | Chuyển acc, khối Quản lý |
| `profile` | `/u/[handle]` | F04, F12 | P1 (+ RFC) | community, content | Chủ trang và người khác xem khác nhau; nút logo mạng xã hội; cấp độ |
| `customize` | `/settings/profile` | F04 | RFC | community, media | Theme, widget kéo thả |
| `settings` | `/settings` | F09 | P1 | settings | Danh sách nhóm, ô tìm |
| `privacy` | `/settings/privacy` | F09 | P1 | settings | Dựng từ registry |
| `mod` | `/manage` | F10 | P1 | moderation, community | Thẻ lọc theo quyền |
| `states` | (không có route, chỉ là trang tổng hợp trong Storybook) | states.md | P1 | — | Mẫu cho mọi trạng thái chờ, lỗi, rỗng |
| `public` | `/u/[handle]`, `/p/[id]`, `/cfs/[school]/[number]` khi chưa đăng nhập | F11 | P1 | content, community | Khung khách, toast mời, sheet mời khi bấm tương tác |

## Trạng thái đặc biệt cần thiết kế riêng

- **Đang đóng vai** acc tổ chức: thanh nhắc ở mọi màn (navigation.md mục 3a).
- **Chưa vào nhóm trường**: bảng tin tab Tin trường và confession hiện lời mời "Vào nhóm trường" thay vì nội dung.
- **Tính năng tắt** (khoá tính năng off): ẩn lối vào, route trả màn "Tính năng chưa mở" chứ không 404.
- **Lưu bút niêm phong**: thẻ khoá, ngày mở, không lộ người viết.
- **Radio**: trước giờ phát (đếm ngược), đang công chiếu, nghe lại.
