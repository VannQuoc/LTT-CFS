# Plan 2 — Frontend UI/UX

> Trạng thái: BẢN NHÁP **v0.4** · Phụ thuộc: Plan 1 (stack), Plan 4 (nhóm, quyền)
> v0.2: chuyển sang Next.js; design system chi tiết; quy tắc chống "AI slop"; màn hình nhóm/role; quy trình duyệt thiết kế.
> v0.3: **khôi phục các phần mạnh của v0.1** đã bị rút gọn (nguyên tắc nền, chi tiết từng màn hình, PWA/push/offline, realtime phía client, bảo mật client, đường lên app native); thêm **§4 tách bạch bài viết thường và confession**; tên app chốt là **LTT Confession**; có **bản HTML xem nhanh** màu và font.
> v0.4: **chốt thương hiệu**: màu Xanh đồng phục, **Lexend cho tiêu đề + font hệ thống (San Francisco trên máy Apple) cho thân bài**, đủ sáng và tối, thẻ confession nhiều màu (§3.1, §3.2); thêm **màn cảnh báo ảnh nhạy cảm** kiểu Facebook (§3.10).

**Bản xem nhanh màu và font**: [`docs/design/explorations/brand-explorer.html`](../design/explorations/brand-explorer.html). Trang mở sẵn lựa chọn đã chốt (Xanh đồng phục, Lexend + font hệ thống, thẻ nhiều màu); các phương án khác vẫn còn để so sánh. Có thêm mẫu ảnh nhạy cảm trong Trang chủ.

## 1. Nguyên tắc nền

1. **Mobile-first, dùng được bằng một tay**: >90% học sinh dùng điện thoại. Thao tác chính nằm trong vùng ngón cái (thanh điều hướng dưới, nút đăng). Desktop là bản mở rộng của mobile (2–3 cột), không phải ngược lại.
2. **Nhanh trên máy yếu và 4G chập chờn**: chuẩn đo là Android tầm trung/thấp, không phải iPhone đời mới.
3. **Quen thuộc**: học sinh đã quen Threads, Instagram, Messenger. Dùng lại mẫu tương tác quen (vuốt story, nhấn giữ để thả cảm xúc, kéo xuống để làm mới), không sáng tạo cử chỉ mới.
4. **Confession là bản sắc**: confession phải nổi bật và **không bao giờ bị nhầm với bài viết thường** (§4).
5. **An toàn hiện diện rõ**: nút báo cáo/chặn luôn dễ tìm; trạng thái ẩn danh luôn hiển thị rõ khi đang soạn hoặc đang chat ẩn danh.
6. **Tiếng Việt là mặc định**, chuẩn bị sẵn i18n.
7. **Truy cập được**: tương phản WCAG AA, cỡ chữ theo cài đặt hệ thống, nhãn cho trình đọc màn hình, vùng chạm ≥ 44×44 px.
8. **Nội dung là trung tâm, khung giao diện im lặng**: khung gần như đơn sắc; màu đến từ nội dung (ảnh, thẻ confession, avatar). Màu nhấn chỉ dùng cho hành động chính, trạng thái chưa đọc và vài tín hiệu quan trọng. Ba tính từ dẫn hướng: **gọn, nhanh, có chủ ý**.

### 1.1. Học từ các ứng dụng lớn (mượn mẫu tương tác, không sao chép hình ảnh)

| Lấy từ | Mẫu tương tác |
|---|---|
| Threads / X | Thẻ bài viết dạng luồng, đường nối trả lời, cột nội dung ~600 px, nhấn giữ để thả cảm xúc |
| Instagram | Dải story, trình xem story (chạm trái/phải, giữ để dừng, vuốt xuống để đóng), lưới media trên hồ sơ, icon viền khi thường và đặc khi đang chọn |
| Messenger / Telegram | Bong bóng gom theo người gửi, vuốt để trả lời trích dẫn, trạng thái gửi/đã nhận/đã xem, cuộn lên tải tin cũ mượt |
| Discord | Trang nhóm có tab, thành viên theo role, trình chỉnh role (màu, kéo thả thứ tự, bật/tắt quyền), huy hiệu |
| Reddit / trang confession truyền thống | Số thứ tự `#CFS`, bình luận ẩn danh có biệt danh cố định trong một luồng |
| Gmail / Linear | Toast có "Hoàn tác" thay cho hộp thoại xác nhận; phím tắt cho mod trên desktop |

## 2. Quy tắc chống "AI slop" (checklist review UI bắt buộc)

Không được:
1. Dùng **gradient** cho nền, nút, chữ, viền (ngoại lệ duy nhất: skeleton khi tải).
2. Bo góc lớn đồng loạt. Chỉ dùng thang bo góc ở §3.4.
3. Đổ bóng cho thẻ nằm trên mặt phẳng. Phân tách bằng **đường kẻ mảnh** hoặc khoảng trắng; bóng chỉ cho lớp nổi (menu, sheet, toast, dialog).
4. Dùng font ngoài **hai font đã chốt** (Lexend cho tiêu đề, font hệ thống cho thân bài), dùng Lexend cho đoạn văn dài, hoặc trọng lượng ngoài 400/500/600/700.
5. Trộn bộ icon, trộn icon viền/đặc tuỳ tiện, icon lệch kích thước.
6. Kính mờ tràn lan, nền chấm bi, khối màu trang trí, hình minh hoạ 3D chung chung.
7. Chữ thừa: tiêu đề phụ giải thích điều hiển nhiên, khẩu hiệu sáo rỗng, emoji trong nhãn nút/tiêu đề, nhãn VIẾT HOA TOÀN BỘ.
8. Căn giữa đoạn văn dài; chữ xám nhạt trên nền xám.
9. Khoảng cách tuỳ hứng. Mọi khoảng cách lấy từ thang 4 px.
10. Hộp thoại xác nhận cho hành động hoàn tác được (dùng toast "Hoàn tác").
11. Spinner toàn màn hình (dùng skeleton đúng hình dạng nội dung).
12. Chuyển động trang trí không mang thông tin.
13. Màu nhấn chiếm hơn ~10% diện tích màn hình.

Phải:
- Mỗi màn hình có đủ 4 trạng thái: **đang tải, rỗng, lỗi, có dữ liệu**.
- Mỗi component đúng ở **sáng và tối**, **390 px và 1280 px**, với **chữ tiếng Việt dài nhất có thể**.
- Mỗi thay đổi UI kèm ảnh chụp trước/sau trong PR.

## 3. Design system

### 3.1. Màu (token ngữ nghĩa, component không dùng mã màu trực tiếp)

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `bg` | #FFFFFF | #101012 | Nền chính |
| `bg-subtle` | #F4F4F6 | #1A1A1D | Ô nhập, vùng phụ, bong bóng tin nhận |
| `bg-elevated` | #FFFFFF | #1F1F23 | Sheet, menu, dialog |
| `fg` | #121214 | #F1F1F3 | Chữ chính |
| `fg-muted` | #686873 | #9B9BA5 | Thời gian, số đếm, chú thích (vẫn đạt AA) |
| `border` | #E4E4E8 | #2B2B30 | Đường kẻ mảnh |
| `accent` | #2350D8 | #7EA2FF | Nền nút chính, vòng story chưa xem, chấm thông báo, bong bóng tin gửi đi |
| `accent-ink` | #1F47C2 | #9BB7FF | Chữ và icon màu nhấn trên nền thường (link, nút phụ, streak, huy hiệu xác minh) |
| `on-accent` | #FFFFFF | #061336 | Chữ trên nền `accent` |
| `like`, `danger`, `success`, `warning` | | | Trạng thái |
| `cfs-1` … `cfs-6` (+ màu chữ đi kèm) | Nền đặc cho thẻ confession, mỗi màu đã kiểm tra tương phản | Phiên bản tối riêng | §4 |

**Màu thương hiệu đã chốt: Xanh đồng phục** (xanh dương của áo đồng phục; tin cậy, quen thuộc). Quy tắc đi kèm:
- Màu nhấn chiếm không quá ~10% diện tích màn hình (§2): chỉ cho hành động chính, trạng thái đang chọn, thông báo chưa đọc. Khung giao diện vẫn gần như đơn sắc; màu đến từ nội dung và thẻ confession.
- **Huy hiệu xác minh dùng luôn `accent-ink`**, không thêm một màu xanh thứ hai gần giống (hai sắc xanh lệch nhau là lỗi nhất quán dễ thấy).
- Cặp màu đã kiểm tra tương phản: chữ trắng trên #2350D8 và chữ #061336 trên #7EA2FF đều đạt AA cho chữ thường; `accent-ink` trên `bg` đạt AA ở cả sáng và tối. Kiểm tra lại bằng công cụ trong CI khi đóng băng token.
- Sáu hướng màu còn lại (Mực tím, Hoa phượng, Bảng xanh, Nắng sân trường, Hồng thư tay, Than chì) vẫn nằm trong bản HTML để tham khảo, không dùng trong sản phẩm.

### 3.2. Chữ
- **Hai font, mỗi font một việc** (đã chốt):

| Font | Dùng cho | Không dùng cho |
|---|---|---|
| **Lexend** (tự host) | Wordmark "LTT Confession", tiêu đề màn hình và mục, số #CFS, số lớn (thống kê, streak) | Đoạn văn dài: thân bài, bình luận, tin nhắn, ô nhập |
| **Font hệ thống** | Mọi chữ còn lại: thân bài, bình luận, tin nhắn, nút, ô nhập, nhãn | Wordmark |

- **Font hệ thống** khai báo: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif`. Kết quả: **San Francisco trên iPhone, iPad, Mac**; Roboto trên Android; Segoe UI trên Windows. Cả ba có đủ dấu tiếng Việt và không tốn byte tải về.
- **Vì sao không nhúng thẳng San Francisco**: giấy phép của Apple chỉ cho dùng SF trên nền tảng của Apple, không cho nhúng làm web font trên trang web. Khai báo ở trên là cách hợp lệ duy nhất để người dùng iPhone/Mac thấy SF. Hệ quả: máy Android và Windows thấy font hệ thống của máy đó, hình dạng hơi khác. Nếu sau này muốn mọi máy giống hệt nhau, thay thân bài bằng **Inter** (dáng gần SF, tự host ~50–80 KB) chỉ bằng cách đổi một token.
- **Lexend tự host**: chỉ bộ ký tự Latin + tiếng Việt, trọng lượng 500/600/700 (~40–60 KB), `font-display: swap` kèm font dự phòng đã chỉnh `size-adjust` để chữ không nhảy khi font tải xong. Không gọi Google Fonts lúc chạy. Lexend rộng hơn font hệ thống, nên tiêu đề dài nhất bằng tiếng Việt phải được thử ở 390 px.
- Thang cỡ chữ: 12 · 13 · 15 · 17 · 20 · 24 · 28. **Thân bài 15 px** (như Threads).
- Chiều cao dòng ≥ 1,45 cho thân bài vì dấu chồng tiếng Việt (Ở, Ỗ, ặ) dễ bị cắt hoặc chạm dòng trên.
- Số đếm dùng `tabular-nums` để không nhảy khi thay đổi.

### 3.3. Icon
- **Một bộ duy nhất: Phosphor Icons**, cặp Regular/Fill đồng bộ (viền khi thường, đặc khi đang chọn). Không trộn Lucide/Heroicons.
- Kích thước: 24 (điều hướng), 20 (trong nút, thanh công cụ), 16 (thông tin phụ).
- Icon tự vẽ thêm phải vẽ trên cùng lưới 256 và cùng độ dày nét.

### 3.4. Khoảng cách, bo góc, đường kẻ, lớp nổi
- Khoảng cách: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- Bo góc: **6** (ô nhập, nút nhỏ) · **10** (ảnh, thẻ file) · **12** (thẻ confession) · **16** (sheet, dialog) · **tròn** (avatar, nút viên thuốc).
- Đường kẻ 1 px `border`. Bóng: 2 mức, chỉ cho lớp nổi.

### 3.5. Chuyển động
- **Motion** cho chuyển động lò xo; CSS transition cho thay đổi đơn giản.
- 120 ms (phản hồi nhỏ), 200 ms (xuất hiện/biến mất), lò xo cho sheet và toast.
- Vi tương tác có nghĩa: tim bật nhẹ khi thả cảm xúc, tin nhắn trượt vào khi gửi, chuyển cảnh story, khung soạn đổi màu khi chuyển sang chế độ confession, hiệu ứng hiện danh tính trong chat ẩn danh.
- Tôn trọng `prefers-reduced-motion`.

### 3.6. Lớp nổi
| Thành phần | Mobile | Desktop | Quy tắc |
|---|---|---|---|
| Toast | Trên thanh điều hướng | Góc dưới | Tối đa 3, tự ẩn 4 s, có hành động ("Hoàn tác", "Xem") |
| Menu ngữ cảnh (⋯) | Bottom sheet kéo để đóng | Popover | Hành động nguy hiểm màu `danger`, nằm cuối |
| Dialog | Chỉ cho việc không hoàn tác được | Như mobile | Nút nói rõ hành động ("Xoá bài"), không dùng "OK" |
| Sheet soạn bài | Toàn màn hình trượt lên | Dialog giữa | Giữ bản nháp khi lỡ đóng |

### 3.7. Bố cục
- Mobile: một cột, thanh điều hướng dưới 5 mục, tôn trọng vùng an toàn (tai thỏ, thanh home iOS).
- Desktop: thanh điều hướng dọc trái (72/240 px) · cột nội dung 600 px · cột phải 320 px (tin trường, nhóm của bạn).
- Điểm ngắt: 640 / 1024 / 1280.

### 3.8. Câu chữ (UX writing)
- Xưng **"bạn"**, thân thiện nhưng không trẻ con, không lạm dụng dấu chấm than.
- Nhãn nút là **động từ ngắn** và giữ nguyên tên suốt luồng: nút "Gửi confession" → toast "Đã gửi confession".
- Viết hoa chữ đầu câu, không Viết Hoa Mọi Chữ.
- Lỗi nói **chuyện gì xảy ra + làm gì tiếp**: "Không gửi được ảnh vì mạng yếu. Thử lại?"
- Thời gian: "vừa xong", "5 phút", "3 giờ", "Hôm qua", sau 7 ngày hiện ngày.
- Số lớn: "1,2K", "1,2M".
- **Bảng thuật ngữ cố định** trong `docs/design/copy.md` (luôn "bài viết", "cảm xúc", "nhóm", "confession"; không lẫn "post", "bài đăng").

### 3.9. Bộ component
Xây trong **Storybook** trước khi ghép màn hình; đủ trạng thái, sáng/tối, test a11y tự động. Nền: **Radix UI primitives** tự style bằng token (không dùng nguyên giao diện mặc định của shadcn/ui).

Danh sách: Button, IconButton, Input, Textarea tự giãn, Avatar (ẩn danh, online), RoleBadge, Tag, VerifiedBadge, Sheet, Popover, Dialog, Toast, Tabs, SegmentedControl, Skeleton, EmptyState, ErrorState, MediaGrid, ImageViewer, **SensitiveMediaCover**, ReactionPicker, **PostCard**, **ConfessionCard**, CommentThread, **AnonymousCommentThread**, Composer (2 chế độ), ChatBubble, MessageInput, StoryRing, StoryViewer, GroupHeader, MemberRow, RoleEditor, PermissionToggleList, MapPin, RatingStars, TimetableGrid.

### 3.10. Ảnh nhạy cảm (màn cảnh báo kiểu Facebook)
Thiết kế dữ liệu và các công tắc ở Plan 3 §5.16. Phía giao diện:
- **Mức `sensitive`**: ảnh hiện mờ (dựng từ blurhash, chưa tải ảnh thật), phủ một lớp tối nhẹ, ở giữa có icon `eye-slash`, dòng đậm **"Nội dung nhạy cảm"**, dòng phụ "Ảnh này có thể khiến một số người khó chịu." và nút viền **"Xem ảnh"**. Bấm thì tải ảnh thật; góc ảnh có nút "Ẩn lại". Album nhiều ảnh: một màn che cho cả album.
- **Mức `restricted`**: người khác không thấy ảnh, chỉ thấy dòng "Ảnh đang chờ kiểm duyệt" ở vị trí ảnh. Người đăng thấy ảnh kèm nhãn "Chỉ bạn và người kiểm duyệt thấy ảnh này" và nút "Yêu cầu xem xét lại".
- **Story, ảnh xem một lần, video**: màn cảnh báo toàn khung trước khi phát, cùng câu chữ.
- **Soạn bài**: trong menu của từng ảnh có công tắc "Đánh dấu nội dung nhạy cảm"; nếu bộ quét đánh dấu sau khi đăng, người đăng nhận thông báo kèm lý do và cách yêu cầu xem xét lại.
- **Cài đặt > Nội dung**: công tắc "Cảnh báo trước nội dung nhạy cảm" (bật sẵn), mô tả rõ: tắt thì ảnh nhạy cảm hiện ngay, ảnh đang chờ kiểm duyệt vẫn bị ẩn.
- Thẻ confession dùng cùng màn che; màu chữ của màn che không đổi theo màu thẻ để luôn đọc được.
- Không bao giờ hiện ảnh nhạy cảm trong ảnh xem trước của thông báo, ảnh chia sẻ link, avatar.

## 4. Tách bạch bài viết thường và confession

Mục tiêu: người dùng **nhìn một giây là biết** đâu là confession, và **không thể** lỡ đăng confession dưới tên thật hay đăng bài thường thành ẩn danh. Đây cũng là ranh giới trong code.

### 4.1. Nhận diện trên giao diện (minh hoạ trong bản HTML)
| Khía cạnh | Bài viết thường | Confession |
|---|---|---|
| Hình dạng | Không nền, ngăn bằng đường kẻ mảnh, sát lề | **Thẻ nền màu đặc**, bo 12 px, thụt vào hai bên |
| Danh tính | Avatar, tên, tag lớp, huy hiệu | **Không avatar người**; biểu tượng mặt nạ + số **#CFS 1284** |
| Nguồn | Trang cá nhân / nhóm / trang tổ chức | Trang confession của trường |
| Bình luận | Hiện tên thật | Có thể bình luận ẩn danh; mỗi người giữ **một biệt danh cố định trong luồng** ("Ẩn danh 1", "Ẩn danh 2"); người đăng confession hiện là "Tác giả" |
| Màu | Không màu riêng | **6 màu luân phiên theo số #CFS** (đã chốt kiểu nhiều màu); mỗi màu có bản sáng và tối riêng, đã kiểm tra tương phản chữ |

### 4.2. Nơi xuất hiện
- **Tab Confession** riêng trong Trang chủ (chỉ confession) với nút "Viết confession".
- **Luồng "Dành cho bạn"** trộn cả hai; người dùng tắt được confession ở luồng chung trong cài đặt.
- Tab "Đang theo dõi" chỉ có bài của người/nhóm đang theo dõi (confession chỉ hiện nếu theo dõi trang confession).
- Hồ sơ cá nhân **không bao giờ** hiện confession của người đó (kể cả với chính họ, confession của mình nằm ở mục riêng "Confession của tôi", chỉ mình thấy).

### 4.3. Luồng soạn bài chống nhầm
- Nút (+) mở bảng chọn **Bài viết · Confession · Story**; trong khung soạn có **segmented control** đổi chế độ.
- Chế độ confession: **cả khung soạn đổi sang màu confession**, dòng nhắc "Danh tính của bạn được ẩn…", ô "Gửi tới: LTT Confession", nút đổi thành **"Gửi confession"**.
- Chuyển chế độ khi đã có nội dung → giữ nội dung nhưng hiện toast nhắc "Đã chuyển sang bài viết thường, bài sẽ hiện tên bạn".
- Bản nháp lưu riêng theo chế độ, không trộn.
- Sau khi gửi: toast "Đã gửi confession #CFS 1285" + nút "Xem". Nếu trường bật duyệt trước: "Confession đang chờ duyệt".

### 4.4. Ranh giới trong code (để không chồng chéo, không lỗi)
- Component riêng: `PostCard` và `ConfessionCard` không dùng chung props tác giả; `ConfessionCard` **không nhận** dữ liệu tác giả.
- API riêng: `/confessions` và `/posts`; DTO confession không có trường tác giả (kiểu dữ liệu không cho phép, không chỉ là "không gửi").
- Phía backend: `PostKind = confession` có handler riêng (Plan 3 §5.3); bảng `anonymous_authorship` tách riêng.
- Test bất biến (Plan 6): duyệt toàn bộ JSON, sự kiện realtime và push của confession, không được chứa định danh người đăng.

## 5. Stack frontend

| Hạng mục | Chọn |
|---|---|
| Framework | **Next.js 16 (App Router)** + React 19 + TypeScript strict |
| Render | Trang công khai: server render + cache (ISR). Phần app: Server Component cho khung + dữ liệu đầu, Client Component cho tương tác |
| Dữ liệu | Client API sinh từ `packages/contracts`; TanStack Query (feed vô hạn, cập nhật lạc quan) |
| Trạng thái client | Zustand (ít dùng: phiên, chủ đề, chế độ soạn) |
| Style | Tailwind CSS v4 với token CSS variables |
| Component | Radix UI primitives, Motion, Phosphor Icons, Vaul (sheet), Sonner (toast, style lại) |
| Form | React Hook Form + Zod (chung schema với backend) |
| Realtime | `packages/realtime-client` (WebSocket tự viết, §9) |
| Bản đồ | MapLibre GL + PMTiles trên R2 |
| PWA | Manifest, service worker (Serwist/Workbox), Web Push |
| Test | Vitest + Testing Library, Storybook, Playwright |

Nguyên tắc: **không dùng Server Actions cho nghiệp vụ**; mọi thao tác qua API của `gateway` để app native dùng lại được. **Không dùng tối ưu ảnh của Next.js trên server** (tốn CPU); `media` đã tạo sẵn các kích thước.

## 6. SEO cơ bản

| Trang | Index? | Render |
|---|---|---|
| Giới thiệu LTT Confession | Có | Tĩnh |
| Tin trường công khai | Có | ISR |
| Quán ăn quanh trường | Có | ISR |
| Trang công khai của CLB (nếu chọn) | Tuỳ chọn | ISR |
| Hồ sơ, bài viết, confession, đánh giá giáo viên | **Không** (`noindex`) | — |

Có metadata, Open Graph (ảnh xem trước khi chia sẻ lên Facebook/Zalo), sitemap, robots.txt, schema.org cho tin và địa điểm.

## 7. Kiến trúc thông tin

Thanh điều hướng dưới (mobile):
```
[ Trang chủ ]  [ Khám phá ]  [ (+) ]  [ Tin nhắn ]  [ Cá nhân ]
```
- **Trang chủ**: dải story → tab `Dành cho bạn | Đang theo dõi | Confession | Trường`.
- **Khám phá**: tìm kiếm, **Nhóm** (lớp, khối, CLB), tiện ích (Thời khoá biểu, Giáo viên, Quán ăn, Tin trường).
- **(+)**: Bài viết · Confession · Story; chọn nơi đăng (trang cá nhân, nhóm, trang tổ chức mình quản lý).
- **Tin nhắn**: danh sách chat, yêu cầu tin nhắn, (sau) ghép đôi ẩn danh.
- **Cá nhân**: hồ sơ, nhóm của tôi, confession của tôi, cài đặt.

Desktop: thanh điều hướng thành cột trái; cột phải hiện tin trường, nhóm của bạn, gợi ý.

## 8. Danh sách màn hình

Giai đoạn theo Plan 5: **P1** lõi xã hội · **P2** nhắn tin · **P3** story/nội dung tạm · **P4** tiện ích · **P5+** nâng cao.

### 8.1. Tài khoản (P1)
| Màn hình | Nội dung |
|---|---|
| Chào mừng | Giới thiệu ngắn, "Tiếp tục với Google", "Đăng ký bằng email" |
| Đăng ký | Email, mật khẩu, tên hiển thị, ngày sinh, trường; SĐT tuỳ chọn |
| Xác minh email bằng OTP | Chỉ khi bật cấu hình; mã 6 số, gửi lại sau 60 s |
| Onboarding | Avatar, handle, chọn lớp/CLB để tham gia, gợi ý theo dõi (lớp, CLB, tài khoản trường, trang confession) |
| Đăng nhập / Quên mật khẩu | Giới hạn số lần thử, thông báo chung để chống dò tài khoản |
| Thiết bị đang đăng nhập | Danh sách phiên, đăng xuất từ xa |

### 8.2. Nội dung (P1)
| Màn hình | Nội dung |
|---|---|
| Feed | Cuộn vô hạn, ảo hoá danh sách; nút "Có bài mới" thay vì tự chèn (tránh nhảy nội dung) |
| Thẻ bài viết | Avatar, tên, nhãn loại tài khoản (✓ Trường, CLB, Lớp), role màu nếu đăng trong nhóm, nội dung, media (ảnh nhạy cảm có màn che, §3.10), cảm xúc, bình luận, chia sẻ, menu ⋯ (báo cáo, ẩn, chặn) |
| Thẻ confession | §4.1 |
| Chi tiết bài | Bình luận luồng 2 cấp như Threads, trả lời, cảm xúc cho bình luận |
| Chi tiết confession | Như trên, thêm công tắc "Bình luận ẩn danh", biệt danh cố định, nhãn "Tác giả" |
| Soạn bài | Văn bản, tối đa 10 ảnh (mỗi ảnh có công tắc "Đánh dấu nội dung nhạy cảm"), gắn thẻ, chọn nơi đăng + phạm vi (Công khai / Trường / Nhóm công khai / Nhóm chỉ thành viên / Người theo dõi), hẹn giờ tự xoá (P3), xem trước |
| Soạn confession | §4.3 |
| Hồ sơ | Ảnh bìa, avatar, tiểu sử, huy hiệu, tag ("12A1", "Đội tuyển Toán"), tab Bài viết / Trả lời / Media |
| Trang tổ chức | Hồ sơ trường/CLB/lớp/trang confession: bài chính thức, nhiều người quản lý, "đăng với tư cách" |
| Thông báo | Nhóm theo loại, đánh dấu đã đọc |
| Tìm kiếm | Người, bài viết, nhóm, quán ăn; gõ không dấu vẫn ra kết quả có dấu |

### 8.3. Nhóm: lớp, khối, CLB (P1)
| Màn hình | Nội dung |
|---|---|
| Danh sách nhóm | Nhóm của tôi, gợi ý (lớp mình, khối mình), tìm nhóm |
| Trang nhóm | Ảnh bìa, tên, loại nhóm, số thành viên, nút **Tham gia / Đã gửi yêu cầu / Đã tham gia** |
| Tab "Công khai" | Feed ai cũng xem được (theo cài đặt nhóm) |
| Tab "Thành viên" (khoá) | Feed **chỉ thành viên**; người ngoài thấy màn hình khoá + nút tham gia |
| Tab "Thông báo" | Chỉ role có quyền mới đăng |
| Thành viên | Nhóm theo role (như Discord), tìm thành viên |
| Giới thiệu | Mô tả, quy định nhóm, quản trị viên |
| Cài đặt nhóm | Thông tin, chính sách tham gia (mở / duyệt / mã mời / chỉ học sinh trường), duyệt yêu cầu |
| Quản lý role | Kéo thả thứ tự, màu, icon; bật/tắt quyền theo nhóm quyền; gán role |
| Quản lý tag | Tạo tag, cho tự gắn hay chỉ quản trị gắn |
| Quyền theo không gian | Ghi đè quyền cho từng tab |

### 8.4. Kiểm duyệt (P1, chỉ mod)
- Hàng đợi báo cáo sắp theo mức độ, xem ngữ cảnh (bài gốc, bình luận xung quanh, lịch sử vi phạm).
- Xử lý theo bậc: ẩn, xoá, cảnh cáo, hạn chế tính năng, khoá tạm, khoá vĩnh viễn; mỗi hành động có lý do.
- Hàng đợi đóng góp (TKB, quán ăn); hàng đợi confession (nếu trường bật duyệt trước); **hàng đợi ảnh nhạy cảm** (ảnh `restricted` do bộ quét chặn, yêu cầu xem xét lại của người đăng): xác nhận, hạ mức, hoặc xoá.
- Cài đặt trường: bật/tắt bộ quét tự động, ngưỡng, có cho người dùng tắt cảnh báo hay không (Plan 3 §5.16).
- Quản lý người dùng, role toàn trường, tài khoản tổ chức.
- Nhật ký hành động (chỉ đọc); xem danh tính ẩn danh (chỉ quyền đặc biệt, bắt nhập lý do).
- Phím tắt bàn phím trên desktop.

### 8.5. Tin nhắn (P2)
| Màn hình | Nội dung |
|---|---|
| Danh sách chat | Ảnh, tin cuối, thời gian, chưa đọc, online, streak (khi bật) |
| Hộp thoại | Bong bóng gom theo người gửi, đang gõ, đã gửi/đã nhận/đã xem, cảm xúc, vuốt để trả lời trích dẫn, thu hồi, gửi ảnh |
| Ảnh xem một lần (P3) | Ô mờ "Nhấn để xem" → toàn màn hình, đếm ngược, không có nút tải → "Đã xem" |
| Chat nhóm | Tên nhóm, thành viên, quản trị nhóm |
| Yêu cầu tin nhắn | Tin từ người lạ vào hộp riêng: chấp nhận / từ chối / báo cáo |

### 8.6. Story (P3)
| Màn hình | Nội dung |
|---|---|
| Dải story | Vòng tròn avatar, viền màu nhấn nếu chưa xem, xám nếu đã xem |
| Trình xem story | Toàn màn hình, chạm trái/phải, giữ để dừng, vuốt xuống để đóng, trả lời bằng tin nhắn |
| Tạo story | Chụp/chọn ảnh hoặc video ≤ 15 s, chữ, sticker, người xem (Mọi người / Bạn thân) |
| Ai đã xem | Chỉ chủ story thấy |

### 8.7. Tiện ích học đường (P4)
| Màn hình | Nội dung |
|---|---|
| Thời khoá biểu | Chọn lớp → tuần (lưới) hoặc ngày (danh sách), "Tiết tiếp theo" nổi bật; nếu chỉ có file gốc thì hiện trình xem file |
| Đóng góp TKB | Upload Word/PDF/Excel/ảnh hoặc nhập lưới → chờ mod duyệt |
| Giáo viên | Tìm theo tên/môn, điểm trung bình, số đánh giá |
| Chi tiết giáo viên | Điểm theo tiêu chí, danh sách đánh giá, "Viết đánh giá" (ẩn danh hoặc công khai) |
| Tin trường | Bài từ tài khoản trường + tin crawl (ghi nguồn, link gốc) |
| Quán ăn — bản đồ | Bản đồ quanh trường, ghim theo loại, lọc giá/điểm/khoảng cách, bottom sheet danh sách |
| Chi tiết quán | Ảnh, giá, giờ mở cửa, điểm, đánh giá, chỉ đường (mở Google Maps/Apple Maps) |
| Đề xuất quán mới | Ghim vị trí, thông tin → mod duyệt |

### 8.8. Ghép đôi ẩn danh (P5+)
| Màn hình | Nội dung |
|---|---|
| Giới thiệu & quy tắc | Ẩn danh, chỉ trong trường, cách báo cáo |
| Tìm người | Sở thích tuỳ chọn, "Tìm bạn", trạng thái chờ, huỷ |
| Chat ẩn danh | Biệt danh + avatar ngẫu nhiên; thanh trên có **"Muốn làm quen"**, **Kết thúc**, **Báo cáo**; nền hội thoại khác chat thường để luôn biết đang ẩn danh |
| Hiện danh tính | Một bên bấm "Muốn làm quen" → bên kia nhận lời mời; **cả hai đồng ý** mới hiện hồ sơ và chuyển thành chat thường; có hiệu ứng hiện danh tính |
| Kết thúc | Đánh giá nhanh cuộc trò chuyện; không ghép lại với người đã báo cáo |

### 8.9. Vị trí bạn bè (P5+)
| Màn hình | Nội dung |
|---|---|
| Giới thiệu & đồng ý | Chia sẻ gì, với ai, bao lâu; công tắc bật rõ ràng |
| Bản đồ bạn bè | Avatar trên bản đồ, "cập nhật X phút trước" |
| Cài đặt chia sẻ | Người được xem, độ chính xác (chính xác / khu vực ~1 km), chế độ ẩn, tự tắt sau N giờ |
| Giới hạn trên web | Thông báo rõ: chỉ cập nhật khi đang mở app |

### 8.10. Cài đặt và an toàn
Quyền riêng tư (ai nhắn tin, ai xem bài, ẩn online, tắt confession ở luồng chung), **nội dung** (cảnh báo trước nội dung nhạy cảm, §3.10), danh sách chặn, từ khoá ẩn, thông báo theo loại, giao diện sáng/tối, tải dữ liệu của tôi, xoá tài khoản, trung tâm an toàn (quy tắc cộng đồng, cách báo cáo).

## 9. Realtime phía client
- Một kết nối WebSocket cho cả app, mở sau khi đăng nhập.
- Nhận: tin nhắn, đang gõ, đã xem, thông báo, online của **người đang hiển thị trên màn hình** (đăng ký/huỷ theo màn hình — Plan 4 §7), "có bài mới".
- Mất kết nối → kết nối lại với backoff có ngẫu nhiên → gọi `/sync?since=pts` lấy phần lỡ. Không tin rằng realtime không bao giờ mất tin.
- Tin gửi đi hiện ngay (lạc quan): đang gửi → đã gửi → lỗi (nút thử lại); mỗi tin có `client_message_id` để không trùng.
- Tab ẩn → huỷ đăng ký online/đang gõ, chỉ giữ tin nhắn và thông báo.

## 10. PWA, thông báo đẩy, offline
- Manifest, icon, splash; hướng dẫn "Thêm vào màn hình chính" riêng cho iOS (bắt buộc để nhận push trên iOS 16.4+).
- Web Push: tin nhắn, trả lời, confession được phản hồi, tin trường quan trọng; người dùng chọn loại muốn nhận. Push của confession không chứa định danh.
- Offline: xem lại feed/chat đã cache, bản nháp lưu cục bộ (tách theo chế độ), hàng đợi gửi khi có mạng lại.
- Service worker cache app shell để mở lại tức thì.

## 11. Hiệu năng (ngân sách, CI kiểm tra)

| Chỉ số | Ngân sách |
|---|---|
| JS tải ban đầu trang app (gzip) | ≤ 180 KB |
| LCP (Android tầm trung giả lập, 4G chậm) | ≤ 2,5 s |
| INP | ≤ 200 ms |
| CLS | ≤ 0,1 |
| Lighthouse Performance mobile | ≥ 85 |

Kỹ thuật: tách code theo route; tải lười phần nặng (bản đồ, trình soạn story, trình xem PDF); `srcset` 320/720/1080 + AVIF/WebP + blurhash; **nén ảnh trên máy người dùng trước khi upload** (giảm 70–90%); ảo hoá danh sách dài.

## 12. Bảo mật phía client
- Access token chỉ trong bộ nhớ; refresh token trong cookie `HttpOnly; Secure; SameSite`.
- CSP chặt, không script bên thứ ba ngoài thứ cần thiết.
- Không render HTML từ người dùng; nội dung là văn bản thuần + định dạng an toàn (link, mention, hashtag) phân tích phía client.
- Ảnh xem một lần: không vào cache của service worker, tắt menu chuột phải/kéo thả, URL hết hạn sau vài giây (không chống được chụp màn hình — nói rõ với người dùng).

## 13. Đường lên app native
- `packages/contracts`, `api-client`, `design-tokens`, `realtime-client`, `validation` viết để dùng chung web và React Native ngay từ đầu.
- Logic client (định dạng thời gian, phân tích mention, tính biệt danh hiển thị) là TypeScript thuần, không phụ thuộc DOM.
- App native mang lại: vị trí chạy nền, push ổn định, phát hiện chụp màn hình cho ảnh xem một lần, camera tốt hơn cho story.

## 14. Cấu trúc thư mục

```
apps/web/
  app/
    (public)/        # trang có SEO
    (app)/           # feed, nhóm, chat, hồ sơ, cài đặt
    (mod)/           # công cụ kiểm duyệt
  features/          # feed, post, confession, group, chat, story, campus, places, moderation...
    <feature>/ components/ hooks/ api/ model/ __tests__/
  shared/            # ui (design system), lib, hooks
packages/
  contracts/  api-client/  design-tokens/  realtime-client/  validation/
```
Quy tắc: `features/A` không import nội bộ `features/B` (ESLint boundaries); `features/post` và `features/confession` tách riêng (§4.4).

## 15. Quy trình duyệt thiết kế (cổng trước khi làm màn hình)
1. **Bản HTML xem nhanh** màu/font → **đã chốt ngày 02/12/2026**: Xanh đồng phục, Lexend + font hệ thống, sáng và tối, thẻ confession nhiều màu.
2. Bảng tham chiếu có chú thích từ Threads, Instagram, Messenger, Discord, Telegram.
3. **6 màn hình chính dựng bằng code thật** ở 390 px và 1280 px, sáng và tối: Feed, Chi tiết confession, Soạn bài (2 chế độ), Chat, Trang nhóm lớp, Hồ sơ.
4. Duyệt nhiều vòng, góp ý trực tiếp trên bản dựng.
5. **Đóng băng design system v1** → mới làm màn hình tính năng. Thay đổi sau đó qua PR riêng có ảnh trước/sau.
6. Logo: làm sau khi chốt màu và font (wordmark "LTT Confession" dùng tạm như trong bản HTML).
