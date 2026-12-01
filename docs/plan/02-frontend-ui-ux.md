# Plan 2 — Frontend UI/UX

> Trạng thái: BẢN NHÁP **v0.2** · Phụ thuộc: Plan 1 (stack), Plan 4 (nhóm, quyền)
> Thay đổi so với v0.1: chuyển sang **Next.js**; viết lại design system chi tiết; thêm **bộ quy tắc chống "AI slop"**; thêm màn hình nhóm/lớp/CLB, quản lý role; thêm **quy trình duyệt thiết kế** trước khi làm tính năng.
> Phần này dự kiến cần nhiều vòng duyệt. Màu thương hiệu và tên app chưa chốt; mọi chỗ dùng màu nhấn đều đi qua token nên đổi sau không tốn công.

## 1. Định hướng thẩm mỹ

**"Nội dung là trung tâm, khung giao diện im lặng."** Giống cách Threads, Instagram, Telegram làm: khung (thanh điều hướng, nút, đường kẻ) gần như đơn sắc; màu sắc đến từ nội dung (ảnh, thẻ confession, avatar). Màu nhấn duy nhất chỉ dùng cho hành động chính, trạng thái chưa đọc, và vài tín hiệu quan trọng.

Ba tính từ dẫn hướng: **gọn — nhanh — có chủ ý**. Mọi chi tiết (bo góc, bóng, chuyển động, câu chữ) phải có lý do; không có thì bỏ.

### 1.1. Học từ các ứng dụng lớn (mượn mẫu tương tác, không sao chép hình ảnh)

| Lấy từ | Mẫu tương tác |
|---|---|
| Threads / X | Thẻ bài viết dạng luồng, đường nối trả lời, cột nội dung ~600 px, bấm giữ để thả cảm xúc |
| Instagram | Dải story, trình xem story (chạm trái/phải, giữ để dừng, vuốt xuống để đóng), lưới media trên hồ sơ, icon viền ↔ icon đặc khi đang chọn |
| Messenger / Telegram | Bong bóng gom nhóm theo người gửi, trả lời trích dẫn bằng vuốt, trạng thái gửi/đã nhận/đã xem, cuộn lên tải tin cũ mượt |
| Discord | Trang nhóm có tab, danh sách thành viên theo role, trình chỉnh role (màu, thứ tự kéo thả, bật/tắt quyền theo nhóm), huy hiệu |
| Gmail / Linear | Thông báo dạng toast có "Hoàn tác" thay cho hộp thoại xác nhận; phím tắt cho mod trên desktop |

## 2. Bộ quy tắc chống "AI slop" (bắt buộc, dùng làm checklist review UI)

Không được:
1. Dùng **gradient** cho nền, nút, chữ, viền. (Ngoại lệ duy nhất: hiệu ứng skeleton khi tải.)
2. Bo góc lớn đồng loạt cho mọi thứ. Chỉ dùng thang bo góc ở §3.4.
3. Đổ bóng cho thẻ nằm trên mặt phẳng. Phân tách bằng **đường kẻ mảnh** hoặc khoảng trắng; bóng chỉ dành cho lớp nổi (menu, sheet, toast, dialog).
4. Dùng hơn **một họ font**, hoặc trọng lượng chữ ngoài 400/500/600/700.
5. Trộn bộ icon, trộn icon viền và đặc tuỳ tiện, icon lệch kích thước.
6. Hiệu ứng kính mờ (glassmorphism) tràn lan; nền chấm bi, khối màu trang trí, hình minh hoạ 3D chung chung.
7. Chữ thừa: tiêu đề phụ giải thích điều hiển nhiên ("Đây là nơi bạn xem bài viết"), câu khẩu hiệu sáo rỗng, emoji trong nhãn nút/tiêu đề.
8. Căn giữa đoạn văn dài, chữ xám nhạt trên nền xám (thiếu tương phản).
9. Mỗi màn hình một kiểu khoảng cách. Mọi khoảng cách lấy từ thang 4 px.
10. Hộp thoại xác nhận cho hành động hoàn tác được (dùng toast "Hoàn tác").
11. Spinner toàn màn hình. Dùng skeleton có đúng hình dạng nội dung.
12. Chuyển động trang trí không mang thông tin (nảy, lắc, xoay vô cớ).
13. Màu nhấn dùng cho hơn ~10% diện tích màn hình.

Phải:
- Mỗi màn hình có đủ 4 trạng thái: **đang tải, rỗng, lỗi, có dữ liệu**.
- Mỗi component đẹp ở cả **sáng và tối**, ở **390 px và 1280 px**, với **chữ tiếng Việt dài nhất có thể** (tên lớp, tên CLB dài, câu có nhiều dấu).
- Mỗi thay đổi UI kèm ảnh chụp trước/sau trong PR.

## 3. Design system

### 3.1. Màu (token ngữ nghĩa, không dùng mã màu trực tiếp trong component)

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `bg` | #FFFFFF | #0F0F10 | Nền chính |
| `bg-subtle` | #F6F6F7 | #18181A | Nền ô nhập, vùng phụ |
| `bg-elevated` | #FFFFFF | #1E1E21 | Sheet, menu, dialog |
| `fg` | #0F0F10 | #F3F3F4 | Chữ chính |
| `fg-muted` | #6B6B73 | #9A9AA3 | Thời gian, số đếm, chú thích (vẫn đạt AA) |
| `border` | #E6E6E9 | #2A2A2E | Đường kẻ mảnh |
| `accent` | (chờ chốt màu thương hiệu) | | Nút chính, chưa đọc, link |
| `danger` / `success` / `warning` | | | Trạng thái |
| `cfs-1` … `cfs-8` | 8 màu nền đặc cho thẻ confession | phiên bản tối riêng | Mỗi màu đã kiểm tra tương phản với chữ |

Giá trị trên là điểm khởi đầu để làm bản mẫu, sẽ chốt qua vòng duyệt.

### 3.2. Chữ

- **Một họ font**. Hai phương án sẽ được dựng mẫu thật để anh chọn:
  - **A. Be Vietnam Pro** (tự host, biến thể variable, chỉ giữ bộ ký tự Latin + tiếng Việt, ~50 KB): dấu tiếng Việt được thiết kế chuẩn, có bản sắc riêng, hiển thị giống nhau trên mọi máy.
  - **B. Font hệ thống** (SF Pro trên iOS, Roboto trên Android, Segoe UI trên Windows): không phải tải, cảm giác "native" như Instagram/Threads, nhưng mỗi máy hiển thị hơi khác.
  - Đề xuất: **A**, quyết định sau khi xem mẫu.
- Thang cỡ chữ cố định: 12 · 13 · 15 · 17 · 20 · 24 · 28. **Thân bài 15 px** (như Threads), tiêu đề màn hình 20/24.
- Chiều cao dòng ≥ 1,45 cho thân bài: chữ tiếng Việt có dấu chồng (Ở, Ỗ, ặ) dễ bị cắt hoặc chạm dòng trên nếu dòng quá sát.
- Số đếm (like, bình luận) dùng chữ số đều độ rộng (`tabular-nums`) để không nhảy khi thay đổi.

### 3.3. Icon
- **Một bộ duy nhất: Phosphor Icons** (có cặp Regular/Fill đồng bộ, phù hợp mẫu "viền khi thường, đặc khi đang chọn"). Không dùng Lucide/Heroicons song song.
- Kích thước: 24 (thanh điều hướng), 20 (trong nút, thanh công cụ), 16 (thông tin phụ). Nét đồng nhất.
- Icon tự vẽ thêm (ví dụ icon confession) phải vẽ trên cùng lưới và độ dày nét.

### 3.4. Khoảng cách, bo góc, đường kẻ, lớp nổi
- Khoảng cách: thang 4 px (4, 8, 12, 16, 20, 24, 32, 40, 48).
- Bo góc: **6** (ô nhập, nút nhỏ) · **10** (ảnh trong bài, thẻ) · **16** (sheet, dialog) · **tròn** (avatar, nút dạng viên thuốc). Không có giá trị khác.
- Đường kẻ: 1 px `border` (0,5 px trên màn hình mật độ cao).
- Bóng: 2 mức, chỉ cho lớp nổi.

### 3.5. Chuyển động
- Thư viện: **Motion** (motion.dev) cho chuyển động có lò xo; CSS transition cho thay đổi đơn giản.
- Thời lượng: 120 ms (phản hồi nhỏ: đổi màu, nhấn), 200 ms (xuất hiện/biến mất), lò xo cho sheet và toast (mượt, không nảy quá).
- Vi tương tác có nghĩa: tim "bật" nhẹ khi thả cảm xúc, tin nhắn trượt vào khi gửi, story chuyển cảnh, hiệu ứng hiện danh tính trong chat ẩn danh.
- Tôn trọng `prefers-reduced-motion`: thay chuyển động bằng mờ dần.

### 3.6. Lớp nổi: toast, popup, sheet
| Thành phần | Mobile | Desktop | Quy tắc |
|---|---|---|---|
| Toast | Phía dưới, trên thanh điều hướng | Góc dưới/giữa trên | Tối đa 3 xếp chồng, tự ẩn 4 s, có nút hành động ("Hoàn tác", "Xem") |
| Menu ngữ cảnh (⋯) | **Bottom sheet** kéo để đóng | Popover cạnh nút | Hành động nguy hiểm màu `danger`, nằm cuối |
| Dialog | Chỉ cho hành động không hoàn tác được (xoá tài khoản, rời nhóm có dữ liệu) | Như mobile | Nút chính nói rõ hành động ("Xoá bài"), không dùng "OK" |
| Sheet soạn bài | Toàn màn hình trượt lên | Dialog giữa màn hình | Giữ bản nháp khi lỡ tay đóng |

### 3.7. Bố cục
- Mobile: một cột, thanh điều hướng dưới 5 mục, tôn trọng vùng an toàn (tai thỏ, thanh home iOS).
- Desktop: thanh điều hướng dọc trái (72 px thu gọn / 240 px mở rộng) · cột nội dung 600 px · cột phải 320 px (tin trường, nhóm của bạn, gợi ý).
- Điểm ngắt: 640 / 1024 / 1280.

### 3.8. Câu chữ (UX writing tiếng Việt)
- Xưng **"bạn"**, giọng thân thiện nhưng không trẻ con, không lạm dụng dấu chấm than.
- Nhãn nút là **động từ ngắn**: "Đăng", "Gửi", "Tham gia", "Lưu". Không dùng "Xác nhận" chung chung.
- Viết hoa chữ đầu câu, không Viết Hoa Mọi Chữ.
- Thông báo lỗi nói **chuyện gì xảy ra + làm gì tiếp**: "Không gửi được ảnh vì mạng yếu. Thử lại?" — không dùng "Oops!", "Đã xảy ra lỗi".
- Thời gian tương đối: "vừa xong", "5 phút", "3 giờ", "Hôm qua", sau 7 ngày hiện ngày cụ thể.
- Số lớn: 1.234 → "1,2K", 1.200.000 → "1,2M".
- Một **bảng thuật ngữ** cố định (ví dụ: luôn là "bài viết", không lẫn "post/bài đăng"; "cảm xúc" cho reaction; "nhóm" cho lớp/CLB/khối) nằm trong `docs/design/copy.md`, agent bắt buộc tuân theo.

### 3.9. Bộ component
Xây trong **Storybook** trước khi ghép vào màn hình; mỗi component có đủ trạng thái, sáng/tối, test accessibility tự động.

Nền tảng: dùng **Radix UI primitives** (không style, có sẵn accessibility) và tự style bằng token. Không dùng nguyên giao diện mặc định của shadcn/ui, vì đó chính là "vẻ ngoài AI" quen thuộc; có thể tham khảo cấu trúc code của nó.

Danh sách: Button, IconButton, Input, Textarea tự giãn, Avatar (kèm trạng thái ẩn danh, online), RoleBadge, Tag, VerifiedBadge, Card, Sheet, Popover, Dialog, Toast, Tabs, Skeleton, EmptyState, ErrorState, MediaGrid, ImageViewer, ReactionPicker, PostCard, ConfessionCard, CommentThread, Composer, ChatBubble, MessageInput, StoryRing, StoryViewer, GroupHeader, MemberRow, RoleEditor, PermissionToggleList, MapPin, RatingStars, TimetableGrid.

## 4. Quy trình duyệt thiết kế (cổng bắt buộc trước khi làm tính năng)

1. **Bảng tham chiếu**: ảnh chụp có chú thích từ Threads, Instagram, Messenger, Discord, Telegram, ghi rõ mượn mẫu nào và vì sao.
2. **Token v1 + 2 phương án font** dựng thành trang mẫu.
3. **6 màn hình chính dựng bằng code thật** (không phải ảnh tĩnh) ở 390 px và 1280 px, sáng và tối: Feed, Chi tiết bài, Soạn confession, Chat, Trang nhóm lớp, Hồ sơ.
4. Anh duyệt theo từng vòng, góp ý trực tiếp trên bản dựng.
5. **Đóng băng design system v1** → mới bắt đầu làm màn hình tính năng. Thay đổi sau đó đi qua PR riêng có ảnh trước/sau.

## 5. Stack frontend

| Hạng mục | Chọn |
|---|---|
| Framework | **Next.js 16 (App Router)** + React 19 + TypeScript strict |
| Render | Trang công khai: render phía server + cache (ISR). Phần app: Server Component cho khung + dữ liệu đầu, Client Component cho phần tương tác |
| Dữ liệu | Client API sinh từ `packages/contracts`; TanStack Query cho dữ liệu tương tác (feed vô hạn, cập nhật lạc quan) |
| Style | Tailwind CSS v4 với token dạng CSS variables |
| Component | Radix UI primitives, Motion, Phosphor Icons, Vaul (sheet), Sonner (toast, style lại theo token) |
| Form | React Hook Form + Zod (dùng chung schema với backend) |
| Realtime | Client WebSocket tự viết (giao thức Plan 3 §6), tự kết nối lại, đồng bộ phần lỡ |
| Bản đồ | MapLibre GL + PMTiles trên R2 |
| PWA | Manifest, service worker, Web Push |
| Test | Vitest + Testing Library, Storybook, Playwright |

Nguyên tắc: **không dùng Server Actions cho nghiệp vụ** — mọi thao tác đi qua API của `gateway`, để app native sau này dùng lại được.

Ảnh: **không dùng tính năng tối ưu ảnh của Next.js trên server** (tốn CPU của VPS); service `media` đã tạo sẵn các kích thước, Next.js chỉ trỏ tới CDN.

## 6. SEO cơ bản

| Trang | Index Google? | Cách render |
|---|---|---|
| Trang giới thiệu | Có | Tĩnh |
| Tin trường (công khai) | Có | ISR, cập nhật khi có tin mới |
| Quán ăn quanh trường | Có | ISR |
| Trang công khai của CLB (nếu CLB chọn công khai) | Tuỳ chọn | ISR |
| Hồ sơ cá nhân, bài viết, confession | **Không** (mặc định `noindex`) | — |
| Đánh giá giáo viên | **Không** | — |

Có: metadata, Open Graph (ảnh xem trước khi chia sẻ link lên Facebook/Zalo), sitemap, robots.txt, dữ liệu có cấu trúc (schema.org) cho tin và địa điểm.

## 7. Kiến trúc thông tin và điều hướng

Thanh điều hướng dưới (mobile):
```
[ Trang chủ ]  [ Khám phá ]  [ (+) ]  [ Tin nhắn ]  [ Cá nhân ]
```
- **Trang chủ**: dải story → tab `Dành cho bạn · Đang theo dõi · Confession · Trường mình`.
- **Khám phá**: tìm kiếm, **Nhóm** (lớp, khối, CLB), tiện ích (Thời khoá biểu, Giáo viên, Quán ăn, Tin trường).
- **(+)**: Bài viết · Confession · Story — chọn nơi đăng (trang cá nhân, nhóm, trang tổ chức mình quản lý).
- **Tin nhắn**: danh sách chat, yêu cầu tin nhắn, (sau) ghép đôi ẩn danh.
- **Cá nhân**: hồ sơ, nhóm của tôi, cài đặt.

## 8. Danh sách màn hình

Giai đoạn theo Plan 5: **P1** lõi xã hội · **P2** nhắn tin · **P3** story/nội dung tạm · **P4** tiện ích · **P5+** nâng cao.

### 8.1. Tài khoản (P1)
| Màn hình | Nội dung |
|---|---|
| Chào mừng | Giới thiệu ngắn, Tiếp tục với Google, Đăng ký bằng email |
| Đăng ký | Email, mật khẩu, tên hiển thị, ngày sinh, trường; SĐT tuỳ chọn |
| Xác minh email bằng OTP | Chỉ khi bật cấu hình; nhập mã 6 số, gửi lại sau 60 s |
| Onboarding | Avatar, handle, chọn lớp/CLB để tham gia, gợi ý theo dõi |
| Đăng nhập, quên mật khẩu | Giới hạn số lần thử, thông báo chung để chống dò tài khoản |
| Thiết bị đang đăng nhập | Danh sách phiên, đăng xuất từ xa |

### 8.2. Nội dung (P1)
| Màn hình | Nội dung |
|---|---|
| Feed | Cuộn vô hạn, ảo hoá danh sách, "Có bài mới" khi có realtime |
| Thẻ bài viết | Avatar/mặt nạ ẩn danh, tên, huy hiệu, role màu (nếu đăng trong nhóm), nội dung, media, cảm xúc, bình luận, chia sẻ, menu ⋯ |
| Thẻ confession | Nền màu `cfs-*`, số `#CFS1234`, không avatar |
| Chi tiết bài | Bình luận luồng 2 cấp, trả lời, cảm xúc cho bình luận |
| Soạn bài | Văn bản, tối đa 10 ảnh, chọn nơi đăng + phạm vi người xem (Công khai / Trường / Nhóm – công khai / Nhóm – chỉ thành viên / Người theo dõi), hẹn giờ tự xoá (P3) |
| Soạn confession | Ô nhập lớn, chọn trường/nhóm, nhắc quy tắc ngắn gọn |
| Hồ sơ | Ảnh bìa, avatar, tiểu sử, **huy hiệu xác minh**, **tag** (ví dụ "12A1", "Đội tuyển Toán"), tab Bài viết / Trả lời / Media |
| Thông báo | Nhóm theo loại, đánh dấu đã đọc |
| Tìm kiếm | Người, bài viết, nhóm; gõ không dấu vẫn ra kết quả có dấu |

### 8.3. Nhóm: lớp, khối, CLB (P1) — theo mô hình "vào nhóm để xem nội dung riêng"
| Màn hình | Nội dung |
|---|---|
| Danh sách nhóm | Nhóm của tôi, gợi ý (lớp mình, khối mình), tìm nhóm |
| Trang nhóm | Ảnh bìa, tên, loại nhóm, số thành viên, nút **Tham gia / Đã gửi yêu cầu / Đã tham gia** |
| Tab "Công khai" | Feed ai cũng xem được (theo cài đặt nhóm) |
| Tab "Thành viên" 🔒 | Feed **chỉ thành viên** — người ngoài thấy màn hình khoá kèm nút tham gia |
| Tab "Thông báo" | Chỉ role có quyền mới đăng được (ví dụ lớp trưởng, ban chủ nhiệm CLB) |
| Thành viên | Danh sách nhóm theo role (giống Discord), tìm thành viên |
| Giới thiệu | Mô tả, quy định nhóm, quản trị viên |
| Cài đặt nhóm | Thông tin, chính sách tham gia (mở / cần duyệt / mã mời / chỉ học sinh trường), duyệt yêu cầu |
| **Quản lý role** | Danh sách role kéo thả thứ tự, màu, icon; bật/tắt quyền theo nhóm quyền; gán role cho thành viên |
| Quản lý tag | Tạo tag, cho phép thành viên tự gắn hay chỉ quản trị gắn |
| Quyền theo không gian | Ghi đè quyền cho từng tab/không gian (ví dụ: tab Thông báo chỉ role "Ban cán sự" được đăng) |

### 8.4. Trang tổ chức (P1)
Trang của trường, CLB, lớp, trang confession: hồ sơ riêng, bài đăng chính thức, nhiều người quản lý. Người quản lý chuyển "đăng với tư cách" giữa tài khoản cá nhân và trang.

### 8.5. Kiểm duyệt (P1, chỉ mod)
Hàng đợi báo cáo (sắp theo mức độ), xem ngữ cảnh, xử lý (ẩn, xoá, cảnh cáo, hạn chế, khoá), nhật ký hành động, quản lý người dùng/role toàn trường, phím tắt bàn phím.

### 8.6. Tin nhắn (P2)
Danh sách chat (tin cuối, chưa đọc, online, streak 🔥), hộp thoại (đang gõ, trạng thái gửi/đã nhận/đã xem, cảm xúc, trả lời trích dẫn, thu hồi, gửi ảnh), chat nhóm, yêu cầu tin nhắn từ người lạ.

### 8.7. Story và nội dung tạm (P3)
Dải story, trình xem story, tạo story (ảnh/video ≤ 15 s, chữ, sticker, người xem), ai đã xem; ảnh xem một lần trong chat ("Nhấn để xem" → toàn màn hình, đếm ngược → "Đã xem"); hẹn giờ tự xoá khi soạn bài.

### 8.8. Tiện ích học đường (P4)
Thời khoá biểu (chọn lớp, xem tuần/ngày, "tiết tiếp theo", trình xem file gốc, đóng góp + mod duyệt), giáo viên (danh sách, chi tiết, đánh giá ẩn danh/công khai), tin trường, quán ăn (bản đồ + bottom sheet danh sách, lọc, chi tiết, đánh giá, đề xuất quán mới).

### 8.9. Nâng cao (P5+, làm dần)
Ghép đôi ẩn danh (tìm, chat với biệt danh, "Muốn làm quen", hiện danh tính khi cả hai đồng ý), vị trí bạn bè (đồng ý, bản đồ, chọn người xem, chế độ ẩn, thông báo giới hạn trên web), streak.

### 8.10. Cài đặt
Quyền riêng tư (ai nhắn tin, ai xem bài, ẩn trạng thái online), danh sách chặn, thông báo, giao diện sáng/tối, tải dữ liệu của tôi, xoá tài khoản.

## 9. Hiệu năng (ngân sách, CI kiểm tra)

| Chỉ số | Ngân sách |
|---|---|
| JS tải ban đầu trang app (gzip) | ≤ 180 KB |
| LCP (Android tầm trung giả lập, 4G chậm) | ≤ 2,5 s |
| INP | ≤ 200 ms |
| CLS | ≤ 0,1 |
| Lighthouse Performance mobile | ≥ 85 |

Kỹ thuật: tách code theo route, tải lười các phần nặng (bản đồ, trình soạn story), `srcset` + AVIF/WebP + blurhash, **nén ảnh trên máy người dùng trước khi upload**, ảo hoá danh sách, cache app shell bằng service worker.

## 10. Realtime phía client
- Một kết nối WebSocket cho cả app, mở sau khi đăng nhập.
- Nhận: tin nhắn, đang gõ, đã xem, thông báo, online của **những người đang hiển thị trên màn hình** (đăng ký/huỷ theo màn hình — Plan 4 §7), "có bài mới".
- Mất kết nối → kết nối lại với backoff có ngẫu nhiên (tránh hàng trăm client kết nối lại cùng lúc) → gọi API đồng bộ phần lỡ theo số thứ tự sự kiện cuối cùng đã nhận.
- Tin gửi đi hiện ngay (lạc quan) với `client_message_id` để không trùng khi thử lại.
- Tab ẩn → huỷ đăng ký online/đang gõ, chỉ giữ tin nhắn và thông báo.

## 11. Bảo mật phía client
Access token chỉ trong bộ nhớ; refresh token trong cookie `HttpOnly; Secure; SameSite`; CSP chặt; không render HTML từ người dùng; ảnh xem một lần không đi vào cache của service worker.

## 12. Cấu trúc thư mục

```
apps/web/
  app/
    (public)/        # trang có SEO: giới thiệu, tin trường, quán ăn
    (app)/           # phần đăng nhập: feed, nhóm, chat, hồ sơ, cài đặt
    (mod)/           # công cụ kiểm duyệt
  features/          # feed, post, confession, group, chat, story, campus, places, moderation...
    <feature>/ components/ hooks/ api/ model/ __tests__/
  shared/            # ui (design system), lib, hooks dùng chung
packages/
  contracts/         # schema Zod + kiểu dùng chung với backend
  api-client/        # sinh tự động — không sửa tay
  design-tokens/     # nguồn token, sinh CSS variables (web) và theme (React Native)
  realtime-client/   # client WebSocket thuần TypeScript, dùng lại cho app native
```
Quy tắc: `features/A` không import nội bộ `features/B` (ESLint boundaries kiểm tra).

## 13. Câu hỏi mở
- ❓ Màu thương hiệu, tên app, logo: chưa cần chốt; sẽ đưa 2–3 phương án trong vòng duyệt thiết kế.
