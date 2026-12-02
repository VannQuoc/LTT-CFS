# Plan 2 — Frontend UI/UX

> Trạng thái: BẢN NHÁP **v0.5** · Phụ thuộc: Plan 1 (stack), Plan 3 §13 (cấu hình ba lớp), Plan 4 (nhóm, quyền)
> v0.2: chuyển sang Next.js; design system chi tiết; quy tắc chống "AI slop"; màn hình nhóm/role; quy trình duyệt thiết kế.
> v0.3: **khôi phục các phần mạnh của v0.1** đã bị rút gọn (nguyên tắc nền, chi tiết từng màn hình, PWA/push/offline, realtime phía client, bảo mật client, đường lên app native); thêm **§4 tách bạch bài viết thường và confession**; tên app chốt là **LTT Confession**; có **bản HTML xem nhanh** màu và font.
> v0.4: **chốt thương hiệu**: màu Xanh đồng phục, **Lexend cho tiêu đề + font hệ thống (San Francisco trên máy Apple) cho thân bài**, đủ sáng và tối, thẻ confession nhiều màu (§3.1, §3.2); thêm **màn cảnh báo ảnh nhạy cảm** kiểu Facebook (§3.10).
> v0.5: thêm **font hiển thị đặc biệt** theo ba vai trò (Tròn, Viết tay, Nổi bật) cho chữ trên story, sticker, tiêu đề đặc biệt và banner (§3.2); chốt giá trị **màu trạng thái** (§3.1); màn hình **quản trị hệ thống** (§8.11) và trang tính năng ở các cấp trường, nhóm, người dùng dựng tự động từ registry (§8.3, §8.4, §8.10); server chỉ render khung app, dữ liệu cá nhân lấy phía client (§5); quên mật khẩu và Turnstile (§8.1); hàng đợi kháng nghị (§8.4); làm mới token giữa nhiều tab và CSP cụ thể (§12).
> v0.5, bổ sung lần 5 (02/12/2026, hạ cấu hình không được hạ chất lượng): bỏ bản xuất tĩnh theo hồ sơ máy của lần 4, web chỉ có một cách render là Next.js standalone ở mọi hồ sơ (§5); ảnh xuất WebP ở mọi hồ sơ (§11).
> v0.5, bổ sung lần 4 (sau review tối ưu cấu hình của Codex CLI): ở hồ sơ máy S web là bản xuất tĩnh, chưa chạy tiến trình Next.js (§5). Đã thay ở lần 5.
> v0.5, bổ sung lần 2 (theo review của Codex CLI): quy tắc màu theo số #CFS (§4.1); chính sách cache và CSP theo route, bỏ nonce vì khung app được cache (§5, §12); cache offline tách theo tài khoản (§10); đăng ký không tự cấp tư cách thành viên trường (§8.1); trang "Người quản trị" không thêm, gỡ admin hệ thống (§8.11).

**Bản xem nhanh màu và font**: [`docs/design/explorations/brand-explorer.html`](../design/explorations/brand-explorer.html). Trang mở sẵn lựa chọn đã chốt (Xanh đồng phục, Lexend + font hệ thống, thẻ nhiều màu); các phương án khác vẫn còn để so sánh. Có thêm mẫu ảnh nhạy cảm trong Trang chủ. Vòng 5 thêm mục **Font hiển thị đặc biệt**: chọn font cho từng vai trò và xem ngay trên khung story, thẻ lời nhắn và banner "Confession của tuần".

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
4. Dùng font ngoài **bộ font đã chốt** ở §3.2 (Lexend cho tiêu đề, font hệ thống cho thân bài, font hiển thị đặc biệt chỉ ở đúng những chỗ được liệt kê); dùng Lexend hay font hiển thị cho đoạn văn dài; dùng font hiển thị quá 2 chỗ trên một màn hình; hoặc trọng lượng ngoài 400/500/600/700 (font hiển thị dùng đúng trọng lượng ghi trong bảng §3.2).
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
| `like` | #C8235E | #FF6B9E | Tim đã thả, số cảm xúc khi chính mình đã thả |
| `danger` | #C42B2B | #FF7B72 | Hành động phá huỷ (xoá, khoá tài khoản), lỗi ô nhập, công tắc khẩn cấp |
| `on-danger` | #FFFFFF | #1A0505 | Chữ trên nền `danger` |
| `success` | #18794A | #46C97F | Chấm online, "Đã lưu", "Đã áp dụng" |
| `warning` | #8F5A00 | #F0B341 | Cảnh báo không chặn: "Chờ áp dụng", giá trị khác mặc định, sắp hết hạn |
| `cfs-1` … `cfs-6` (+ màu chữ đi kèm) | Nền đặc cho thẻ confession, mỗi màu đã kiểm tra tương phản | Phiên bản tối riêng | §4 |

**Màu thương hiệu đã chốt: Xanh đồng phục** (xanh dương của áo đồng phục; tin cậy, quen thuộc). Quy tắc đi kèm:
- Màu nhấn chiếm không quá ~10% diện tích màn hình (§2): chỉ cho hành động chính, trạng thái đang chọn, thông báo chưa đọc. Khung giao diện vẫn gần như đơn sắc; màu đến từ nội dung và thẻ confession.
- **Huy hiệu xác minh dùng luôn `accent-ink`**, không thêm một màu xanh thứ hai gần giống (hai sắc xanh lệch nhau là lỗi nhất quán dễ thấy).
- Cặp màu đã kiểm tra tương phản: chữ trắng trên #2350D8 và chữ #061336 trên #7EA2FF đều đạt AA cho chữ thường; `accent-ink` trên `bg` đạt AA ở cả sáng và tối. Bốn màu trạng thái đạt ít nhất 4,9:1 trên `bg`, `bg-subtle` và `bg-elevated` ở cả hai chế độ; `on-danger` trên `danger` đạt 5,6:1 (sáng) và 7,8:1 (tối). Kiểm tra lại bằng công cụ trong CI khi đóng băng token.
- **Màu trạng thái không bao giờ là tín hiệu duy nhất**: luôn đi kèm icon hoặc chữ, để người khó phân biệt đỏ và xanh lá vẫn hiểu đúng.
- Sáu hướng màu còn lại (Mực tím, Hoa phượng, Bảng xanh, Nắng sân trường, Hồng thư tay, Than chì) vẫn nằm trong bản HTML để tham khảo, không dùng trong sản phẩm.

### 3.2. Chữ
- **Hai font chính, mỗi font một việc** (đã chốt):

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

#### Font hiển thị đặc biệt (vòng 5)

Anh muốn thêm vài font cho tiêu đề và những chỗ cần nổi bật, kiểu chữ chú thích trên ảnh của Locket (dáng tròn, đậm, giống SF Pro Rounded của Apple). Thiết kế theo **vai trò**, mỗi vai trò một token, nên đổi font chỉ là đổi một dòng:

| Vai trò (token) | Đã chốt (02/12/2026) | Phương án khác trong bản HTML | Dùng ở | Không dùng ở |
|---|---|---|---|---|
| **Tròn** (`font-rounded`) | `ui-rounded` (hiện **SF Pro Rounded** trên iPhone, iPad, Mac) → máy khác dùng **Nunito** 800 tự host | M PLUS Rounded 1c, Baloo 2, Quicksand | Chữ trên ảnh story (kiểu chú thích viên thuốc như Locket), sticker | Thẻ confession, nút, ô nhập, số đếm trong giao diện (vẫn là Lexend) |
| **Viết tay** (`font-hand`) | **Patrick Hand** 400 | Itim, Mali, Sriracha, Dancing Script | Kiểu chữ "Viết tay" trong story, lời nhắn trên thiệp sự kiện (20/11, Tết), lưu bút cuối năm nếu sau này làm | Mọi chữ dài hơn 2 dòng |
| **Nổi bật** (`font-feature`) | **Fraunces** 600–700 | Playfair Display, Bricolage Grotesque, Paytone One | Tiêu đề đặc biệt do hệ thống hoặc mod đặt: "Confession của tuần", banner sự kiện, trang giới thiệu, màn hình tổng kết năm học | Tiêu đề màn hình thường (vẫn là Lexend) |

Quy tắc:
- **Tối đa 2 chỗ dùng font hiển thị trên một màn hình**; không bao giờ cho thân bài, bình luận, tin nhắn, nút, ô nhập, thanh điều hướng.
- **Người đăng confession không được chọn font**: một kiểu chữ dùng lặp lại là dấu vết giúp đoán ra tác giả ẩn danh. Thẻ confession luôn dùng font hệ thống; chỉ banner "Confession của tuần" (do mod chọn) dùng font Nổi bật cho dòng tiêu đề, không cho nội dung.
- Cỡ tối thiểu: Tròn và Nổi bật từ 17 px, Viết tay từ 20 px (chữ viết tay có thân chữ thấp); chiều cao dòng ≥ 1,3. Font hiển thị được dùng thêm cỡ lớn ngoài thang: 32 · 40 · 48 (story, banner). Thử dấu chồng (Ở, Ỗ, ặ) ở đúng cỡ dùng trước khi chốt.
- **Tải**: tự host, chỉ bộ ký tự Latin + tiếng Việt, một trọng lượng mỗi font (~25–40 KB mỗi file woff2). Trình duyệt chỉ tải file font khi có chữ dùng tới nó, nên màn hình không có story hay banner không tốn byte nào; chỉ `preload` ở trang có font hiển thị ngay đầu trang (trang giới thiệu). `font-display: swap` kèm font dự phòng đã chỉnh `size-adjust`. Trình duyệt bật tiết kiệm dữ liệu (`Save-Data`) thì không tải font hiển thị.
- **Người dùng tắt được**: Cài đặt > Giao diện > "Dùng font trang trí" (tính năng `display.decorativeFonts`, mặc định bật, Plan 3 §13.4). Tắt thì Nổi bật về Lexend, Tròn và Viết tay về font hệ thống; hữu ích cho người đọc khó với chữ viết tay.
- `ui-rounded` chỉ có trên trình duyệt của Apple (mọi trình duyệt trên iOS đều dùng nhân WebKit nên đều có); máy khác tự rơi xuống Nunito. Giống SF ở trên: không nhúng SF Pro Rounded làm web font vì giấy phép của Apple không cho.
- Tất cả font đề xuất dùng giấy phép SIL Open Font License, tự host miễn phí, đều có dấu tiếng Việt (đã loại Fredoka vì không có tiếng Việt).
- **Đã chốt ngày 02/12/2026** (câu T1 ở README): giữ cả ba vai trò với font ở cột "Đã chốt". Đổi font sau này là đổi token, qua PR có ảnh chụp như các thay đổi UI khác; mọi chỗ dùng font hiển thị vẫn qua review ảnh chụp.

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

Danh sách: Button, IconButton, Input, Textarea tự giãn, Avatar (ẩn danh, online), RoleBadge, Tag, VerifiedBadge, Sheet, Popover, Dialog, Toast, Tabs, SegmentedControl, Skeleton, EmptyState, ErrorState, MediaGrid, ImageViewer, **SensitiveMediaCover**, ReactionPicker, **PostCard**, **ConfessionCard**, CommentThread, **AnonymousCommentThread**, Composer (2 chế độ), ChatBubble, MessageInput, StoryRing, StoryViewer, GroupHeader, MemberRow, RoleEditor, PermissionToggleList, MapPin, RatingStars, TimetableGrid, **StoryTextStyle** (4 kiểu chữ, 3 kiểu nền, §8.6).

**Bộ cho cài đặt và quản trị** (dựng tự động từ registry, Plan 3 §13): SettingSection, **SettingRow** (nhãn, mô tả, điều khiển theo kiểu dữ liệu, đơn vị, khoảng hợp lệ), ScopeBadge ("Theo cài đặt của trường: Bật"), LockBadge ("Trường đã khoá cài đặt này"), DependencyHint (điều kiện còn thiếu), RestartBadge ("Cần khởi động lại" / "Chờ áp dụng"), **DiffDialog** (bảng khác biệt trước khi lưu, ô lý do cho khoá rủi ro cao), HistoryList (lịch sử, nút quay lại), ConfigSearch.

### 3.10. Ảnh nhạy cảm (màn cảnh báo kiểu Facebook)
Thiết kế dữ liệu và các công tắc ở Plan 3 §5.16. Phía giao diện:
- **Mức `sensitive`**: ảnh hiện mờ (dựng từ blurhash, chưa tải ảnh thật), phủ một lớp tối nhẹ, ở giữa có icon `eye-slash`, dòng đậm **"Nội dung nhạy cảm"**, dòng phụ "Ảnh này có thể khiến một số người khó chịu." và nút viền **"Xem ảnh"**. Bấm thì tải ảnh thật; góc ảnh có nút "Ẩn lại". Album nhiều ảnh: một màn che cho cả album.
- **Mức `restricted`**: người khác không thấy ảnh, chỉ thấy dòng "Ảnh đang chờ kiểm duyệt" ở vị trí ảnh. Người đăng thấy ảnh kèm nhãn "Chỉ bạn và người kiểm duyệt thấy ảnh này" và nút "Yêu cầu xem xét lại".
- **Story, ảnh xem một lần, video**: màn cảnh báo toàn khung trước khi phát, cùng câu chữ.
- **Soạn bài**: trong menu của từng ảnh có công tắc "Đánh dấu nội dung nhạy cảm"; nếu bộ quét đánh dấu sau khi đăng, người đăng nhận thông báo kèm lý do và cách yêu cầu xem xét lại.
- **Cài đặt > Nội dung**: công tắc "Cảnh báo trước nội dung nhạy cảm" (bật sẵn), mô tả rõ: tắt thì ảnh nhạy cảm hiện ngay, ảnh đang chờ kiểm duyệt vẫn bị ẩn. Trường đã khoá cài đặt này thì công tắc hiện mờ kèm dòng "Trường đã khoá cài đặt này".
- **Khi trường tắt "Ẩn ảnh khoả thân chờ kiểm duyệt"** (Plan 3 §5.16): ảnh mức `restricted` dùng màn che như `sensitive` nhưng dòng đậm đổi thành **"Ảnh có thể chứa nội dung khoả thân"**; màn che luôn hiện, kể cả với người đã tắt cảnh báo; không bao giờ có ảnh xem trước ở thông báo, link chia sẻ hay trang công khai.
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
| Màu | Không màu riêng | **6 màu luân phiên theo số #CFS** (đã chốt kiểu nhiều màu): màu thứ `(số #CFS mod 6) + 1`, một hàm duy nhất trong `design-tokens` dùng cho cả component thật lẫn bản HTML, nên cùng một confession luôn cùng màu ở mọi nơi; mỗi màu có bản sáng và tối riêng, đã kiểm tra tương phản chữ |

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
| Render | Trang công khai: server render + cache (ISR). Phần app: server chỉ render **khung app không chứa dữ liệu cá nhân** (cache được, kèm skeleton); dữ liệu của người dùng lấy phía client qua `gateway` bằng access token trong bộ nhớ. Next.js chạy `output: 'standalone'` ở mọi hồ sơ máy (Plan 1 §4.4): chỉ một cách render, một bộ test; hồ sơ máy chỉ đổi giới hạn RAM của tiến trình này |
| Dữ liệu | Client API sinh từ `packages/contracts`; TanStack Query (feed vô hạn, cập nhật lạc quan) |
| Trạng thái client | Zustand (ít dùng: phiên, chủ đề, chế độ soạn) |
| Style | Tailwind CSS v4 với token CSS variables |
| Component | Radix UI primitives, Motion, Phosphor Icons, Vaul (sheet), Sonner (toast, style lại) |
| Form | React Hook Form + Zod (chung schema với backend) |
| Realtime | `packages/realtime-client` (WebSocket tự viết, §9) |
| Bản đồ | MapLibre GL + PMTiles trên R2 |
| PWA | Manifest, service worker (Serwist/Workbox), Web Push |
| Test | Vitest + Testing Library, Storybook, Playwright |

Vì sao phần app không render dữ liệu cá nhân trên server: refresh token là cookie chỉ gửi tới `/api/v1/auth` (Plan 3 §4.2), nên server Next.js không có phiên của người dùng. Giữ như vậy thì Next.js không bao giờ cầm token, không cần đường xác thực thứ hai, khung app cache được ở Cloudflare và service worker, còn app native dùng đúng luồng dữ liệu như web. Để bớt một lượt gọi khi mở app, lần làm mới token đầu tiên trả kèm dữ liệu khởi động (thông tin tài khoản, cài đặt cá nhân, số chưa đọc). Riêng thẻ Open Graph (ảnh và mô tả khi chia sẻ link) của bài công khai được server lấy qua API công khai, không cần phiên; bài không công khai và confession chỉ có thẻ chung của LTT Confession.

**Chính sách cache theo loại đường dẫn** (Caddy và gateway đặt header, có test e2e kiểm tra header):

| Loại | Ví dụ | Cache ở Cloudflare | Service worker |
|---|---|---|---|
| File tĩnh có hash trong tên | `/_next/static/*`, font, icon | Lâu dài (`immutable`) | Có |
| Khung app (HTML không chứa dữ liệu cá nhân) | `/`, `/feed`, `/messages` | Ngắn (5 phút), xoá cache khi deploy | Có |
| Trang công khai có SEO | bài công khai, trang trường | ISR, theo thời gian làm mới của trang | Không |
| Làm mới token, dữ liệu khởi động | `/api/v1/auth/*` | **Không** (`no-store`) | Không |
| API có dữ liệu riêng | còn lại của `/api/v1` | **Không** (`private, no-store`) | Không (dữ liệu offline nằm trong IndexedDB, §10) |
| Ảnh riêng tư (URL ký) | tên miền của bucket riêng tư | Không | Không |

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
| Đăng ký | Email, mật khẩu, tên hiển thị, ngày sinh, trường (tự khai: dùng để gợi ý, chưa cho xem nội dung "chỉ trong trường"; vào trường bằng link mời hoặc được mod trường duyệt, Plan 4 §3); SĐT tuỳ chọn; Turnstile chạy ngầm, chỉ hiện ô kiểm tra khi Cloudflare nghi ngờ. Tạm đóng khi admin tắt `auth.registration` (hiện lý do, không hiện form) |
| Xác minh email bằng OTP | Chỉ khi bật tính năng `auth.emailOtp`; mã 6 số, nút gửi lại mở sau thời gian chờ trong config (mặc định 60 s) |
| Onboarding | Avatar, handle, chọn lớp/CLB để tham gia, gợi ý theo dõi (lớp, CLB, tài khoản trường, trang confession) |
| Đăng nhập | Giới hạn số lần thử; sau vài lần sai thì thêm Turnstile, rồi chờ tăng dần (hiện thời gian còn phải chờ), không khoá cứng tài khoản (Plan 3 §4.1); thông báo chung "Email hoặc mật khẩu không đúng" để chống dò tài khoản. Nút Google ẩn khi trường tắt `auth.google` |
| Quên mật khẩu | Nhập email → luôn hiện "Nếu email này có tài khoản, bạn sẽ nhận được link đặt lại mật khẩu" → mở link (dùng một lần, hết hạn sau 30 phút) → đặt mật khẩu mới → mọi thiết bị khác bị đăng xuất, có email báo vừa đổi mật khẩu (Plan 3 §4.1) |
| Thiết bị đang đăng nhập | Danh sách phiên, đăng xuất từ xa |
| Bảo mật tài khoản | Bật passkey hoặc ứng dụng xác thực, xem và tải mã khôi phục; bắt buộc với admin và mod, người chưa bật thấy thanh nhắc và chưa vào được trang quản trị, kiểm duyệt (Plan 3 §4.1) |

### 8.2. Nội dung (P1)
| Màn hình | Nội dung |
|---|---|
| Feed | Cuộn vô hạn, ảo hoá danh sách; nút "Có bài mới" thay vì tự chèn (tránh nhảy nội dung) |
| Thẻ bài viết | Avatar, tên, nhãn loại tài khoản (✓ Trường, CLB, Lớp), role màu nếu đăng trong nhóm, nội dung, media (ảnh nhạy cảm có màn che, §3.10), cảm xúc, bình luận, chia sẻ, menu ⋯ (báo cáo, ẩn, chặn) |
| Thẻ confession | §4.1 |
| Chi tiết bài | Bình luận luồng 2 cấp như Threads, trả lời, cảm xúc cho bình luận |
| Chi tiết confession | Như trên, thêm công tắc "Bình luận ẩn danh", biệt danh cố định, nhãn "Tác giả" |
| Soạn bài | Văn bản, tối đa 10 ảnh (mỗi ảnh có công tắc "Đánh dấu nội dung nhạy cảm"), gắn thẻ, chọn nơi đăng + phạm vi (Công khai / Trường / Nhóm công khai / Nhóm chỉ thành viên / Người theo dõi), hẹn giờ tự xoá (P3: 1 giờ, 24 giờ, 3 ngày hoặc 7 ngày, chỉ đặt lúc đăng), xem trước |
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
| Cài đặt nhóm | Thông tin nhóm; **tính năng của nhóm** dựng từ registry (Plan 3 §13.4): duyệt thành viên mới, link mời, chỉ học sinh trường, duyệt bài trước khi hiện, cho đăng ẩn danh; công tắc nào trường đã khoá thì hiện mờ kèm lý do; duyệt yêu cầu tham gia |
| Quản lý role | Kéo thả thứ tự, màu, icon; bật/tắt quyền theo nhóm quyền; gán role |
| Quản lý tag | Tạo tag, cho tự gắn hay chỉ quản trị gắn |
| Quyền theo không gian | Ghi đè quyền cho từng tab |

### 8.4. Kiểm duyệt (P1, chỉ mod)
- Hàng đợi **hồ sơ** (nhiều báo cáo về cùng một nội dung gộp thành một hồ sơ) sắp theo mức ưu tiên rồi thời gian chờ; xem ngữ cảnh (bài gốc, bình luận xung quanh, lịch sử vi phạm); nội dung đã hết hạn, bị tác giả xoá hay thu hồi vẫn hiện bản giữ làm bằng chứng, có nhãn trạng thái hiện tại (Plan 3 §5.17); nhận hồ sơ thì hồ sơ được giữ cho mình 10 phút để hai mod không làm trùng. Báo cáo tự hại hoặc nguy hiểm tới tính mạng nằm đầu hàng đợi, kèm hướng dẫn xử lý (Plan 3 §5.17).
- Xử lý theo bậc: ẩn, xoá, cảnh cáo, hạn chế tính năng, khoá tạm, khoá vĩnh viễn; mỗi hành động có lý do.
- Hàng đợi đóng góp (TKB, quán ăn); hàng đợi confession (nếu trường bật duyệt trước); **hàng đợi ảnh nhạy cảm** (ảnh `restricted` do bộ quét chặn, yêu cầu xem xét lại của người đăng): xác nhận, hạ mức, hoặc xoá.
- **Hàng đợi kháng nghị**: yêu cầu xem xét lại của người bị xử lý; người đã quyết định lần đầu không thấy nút xử lý kháng nghị đó (người xem lại phải là người khác); kết quả: giữ nguyên, giảm mức, huỷ.
- **Cài đặt trường** (admin trường, cờ `MANAGE_SCHOOL_SETTINGS`): trang tính năng và config cấp trường dựng từ registry, gồm duyệt confession trước, bộ quét ảnh và ngưỡng, ẩn ảnh khoả thân chờ kiểm duyệt, khoá cảnh báo nội dung nhạy cảm, đăng ký tài khoản mới, đăng nhập Google, OTP email, đăng ẩn danh trong nhóm. Mỗi công tắc hiện giá trị kế thừa từ hệ thống, khoá của hệ thống nếu có, và cho admin trường khoá lại với cấp nhóm, người dùng (Plan 3 §5.16, §13).
- Quản lý người dùng, role toàn trường, tài khoản tổ chức.
- Nhật ký hành động (chỉ đọc); xem danh tính ẩn danh (chỉ quyền đặc biệt, bắt nhập lý do).
- Phím tắt bàn phím trên desktop.

### 8.5. Tin nhắn (P2)
| Màn hình | Nội dung |
|---|---|
| Danh sách chat | Ảnh, tin cuối, thời gian, chưa đọc, online, streak (khi bật) |
| Hộp thoại | Bong bóng gom theo người gửi, đang gõ, đã gửi/đã nhận/đã xem, cảm xúc, vuốt để trả lời trích dẫn, thu hồi, gửi ảnh |
| Ảnh xem một lần (P3) | Ô mờ "Nhấn để xem" → toàn màn hình, đếm ngược, không có nút tải → "Đã xem"; vẫn báo cáo được trong 24 giờ sau khi xem |
| Chat nhóm | Tên nhóm, thành viên, quản trị nhóm |
| Yêu cầu tin nhắn | Tin từ người lạ vào hộp riêng: chấp nhận / từ chối / báo cáo |

### 8.6. Story (P3)
| Màn hình | Nội dung |
|---|---|
| Dải story | Vòng tròn avatar, viền màu nhấn nếu chưa xem, xám nếu đã xem |
| Trình xem story | Toàn màn hình, chạm trái/phải, giữ để dừng, vuốt xuống để đóng, trả lời bằng tin nhắn |
| Tạo story | Chụp/chọn ảnh hoặc video ≤ 15 s; chữ với **4 kiểu**: Thường (font hệ thống), Tròn, Viết tay, Nổi bật (§3.2) và 3 kiểu nền chữ: không nền, viên thuốc mờ (như chú thích của Locket), nền màu; sticker; người xem (Mọi người / Bạn thân). Người đã tắt font trang trí vẫn thấy story của người khác bằng font thay thế |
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
Trang Cài đặt **dựng từ các khoá tính năng cấp người dùng** trong registry (Plan 3 §13.4), nên thêm một cài đặt mới chỉ là thêm một khoá. Các mục:
- **Quyền riêng tư**: tài khoản riêng tư, ai nhắn tin cho tôi, hiện trạng thái online, tắt confession ở luồng chung.
- **Nội dung**: cảnh báo trước nội dung nhạy cảm (§3.10), từ khoá ẩn.
- **Thông báo**: push và email theo từng loại; email bảo mật (đổi mật khẩu, đăng nhập lạ) luôn gửi, không có công tắc.
- **Giao diện**: sáng, tối, theo máy; **dùng font trang trí** (§3.2).
- **Tài khoản**: thiết bị đang đăng nhập, đổi mật khẩu, tải dữ liệu của tôi (Plan 3 §5.18), xoá tài khoản.
- Danh sách chặn; trung tâm an toàn (quy tắc cộng đồng, cách báo cáo, cách kháng nghị).

Đổi là lưu ngay, có toast "Hoàn tác". Công tắc bị trường khoá hiện mờ kèm "Trường đã khoá cài đặt này"; công tắc thiếu điều kiện hiện lý do (ví dụ email chưa xác minh thì chưa bật được email thông báo).

### 8.11. Quản trị hệ thống (P1, chỉ admin hệ thống)
Thiết kế dữ liệu và luồng ghi ở Plan 3 §13. Ưu tiên desktop 1280 px nhưng vẫn dùng được ở 390 px. Quyền kiểm tra chính thức ở service `settings` (gateway chỉ kiểm tra sớm, Plan 3 §4.2); giao diện chỉ ẩn menu, không phải lớp bảo vệ.

| Màn hình | Nội dung |
|---|---|
| Config | Cột trái là các mục (Tài khoản, Bài viết, Bảng tin, Media, Kiểm duyệt, Thông báo, Email, Tin nhắn, Realtime, Giới hạn tần suất, Lưu giữ dữ liệu, Vận hành, Tiện ích học đường). Mỗi khoá một `SettingRow`: nhãn, mô tả, giá trị, mặc định, đơn vị, khoảng hợp lệ, nhãn "Áp dụng ngay" hoặc "Cần khởi động lại". Tìm theo tên hoặc mô tả; lọc "Đã chỉnh khác mặc định". Sửa nhiều khoá rồi lưu một lần qua `DiffDialog` (bảng khác biệt, ô lý do) |
| Tính năng hệ thống | Công tắc cấp hệ thống theo mục, nút khoá cho cấp dưới. **Công tắc khẩn cấp** (chế độ chỉ đọc, tạm dừng upload, tạm dừng đăng ký, tạm dừng email và push) nằm riêng ở đầu trang, dùng màu `danger` và luôn hỏi lại trước khi bật |
| Tình trạng hệ thống | Phiên bản từng service, môi trường đang chạy, "Đã áp dụng cấu hình ở 9/9 service", nhà cung cấp nào đã cấu hình hay còn thiếu (email, Turnstile, R2, push). Không bao giờ hiện giá trị biến môi trường |
| Lịch sử thay đổi | Ai, lúc nào, khoá nào, giá trị cũ và mới, lý do; lọc theo mục, người, thời gian; quay về giá trị cũ bằng một nút (cũng qua `DiffDialog`) |
| Xuất/nhập | Tải file YAML cấu hình hiện tại; nhập file → bảng khác biệt → áp dụng tất cả hoặc không áp dụng gì |
| Người quản trị | Danh sách admin hệ thống (chỉ xem; cấp và gỡ bằng công cụ vận hành trên máy chủ, không có API), admin trường và mod (thêm, gỡ bằng cách gán role trong nhóm `school`) (Plan 4 §4.4) |

Câu chữ và trạng thái: `warning` cho "Chờ áp dụng" và giá trị khác mặc định; khoá rủi ro cao mở dialog bắt nhập lý do (§3.6) và bắt xác thực lại nếu lần cuối đã quá 15 phút; lưu xong hiện toast "Đã lưu. Áp dụng ở 9/9 service" khi mọi service đã nhận, hoặc "Đã lưu. Đang chờ 2 service" kèm tên service.

## 9. Realtime phía client
- Một kết nối WebSocket cho cả app, mở sau khi đăng nhập.
- Nhận: tin nhắn, đang gõ, đã xem, thông báo, online của **người đang hiển thị trên màn hình** (đăng ký/huỷ theo màn hình — Plan 4 §7), "có bài mới".
- Mất kết nối → kết nối lại với backoff có ngẫu nhiên → gọi `/sync?since=pts` lấy phần lỡ. Không tin rằng realtime không bao giờ mất tin.
- Tin gửi đi hiện ngay (lạc quan): đang gửi → đã gửi → lỗi (nút thử lại); mỗi tin có `client_message_id` để không trùng.
- Tab ẩn → huỷ đăng ký online/đang gõ, chỉ giữ tin nhắn và thông báo.

## 10. PWA, thông báo đẩy, offline
- Manifest, icon, splash; hướng dẫn "Thêm vào màn hình chính" riêng cho iOS (bắt buộc để nhận push trên iOS 16.4+).
- Web Push: tin nhắn, trả lời, confession được phản hồi, tin trường quan trọng; người dùng chọn loại muốn nhận (khoá `notification.push.<loại>`, §8.10). Push của confession không chứa định danh.
- Offline: xem lại feed/chat đã cache, bản nháp lưu cục bộ (tách theo chế độ), hàng đợi gửi khi có mạng lại. Dữ liệu offline nằm trong IndexedDB, **tách theo id tài khoản**; đăng xuất hoặc đổi tài khoản thì xoá phần của tài khoản cũ (kể cả bản nháp và hàng đợi gửi), để người dùng sau trên cùng máy không thấy gì của người trước. Ảnh xem một lần và ảnh nhạy cảm không bao giờ vào cache.
- Service worker chỉ cache khung app và file tĩnh (bảng ở §5) để mở lại tức thì; không cache response của API.

## 11. Hiệu năng (ngân sách, CI kiểm tra)

| Chỉ số | Ngân sách |
|---|---|
| JS tải ban đầu trang app (gzip) | ≤ 180 KB |
| LCP (Android tầm trung giả lập, 4G chậm) | ≤ 2,5 s |
| INP | ≤ 200 ms |
| CLS | ≤ 0,1 |
| Lighthouse Performance mobile | ≥ 85 |
| Font tải ban đầu trang app | ≤ 70 KB (Lexend 3 trọng lượng); font hiển thị chỉ tải ở màn hình dùng tới (§3.2) |

Kỹ thuật: tách code theo route; tải lười phần nặng (bản đồ, trình soạn story, trình xem PDF); `srcset` 320/720/1080 dạng WebP + blurhash (một định dạng ở mọi hồ sơ máy, Plan 3 §5.11); **nén ảnh trên máy người dùng trước khi upload** (giảm 70–90%); ảo hoá danh sách dài.

## 12. Bảo mật phía client
- Access token chỉ trong bộ nhớ (không `localStorage`); refresh token là cookie `__Secure-rt` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`, Plan 3 §4.2).
- **Nhiều tab**: refresh token xoay vòng mỗi lần dùng; trong cửa sổ ân hạn 30 s, token vừa bị thay vẫn được nhận và server trả lại đúng token hiện tại; ngoài cửa sổ thì bị coi là đánh cắp và thu hồi cả phiên (bảng quy tắc ở Plan 3 §4.2). Để không phụ thuộc vào cửa sổ đó, chỉ một tab được làm mới tại một thời điểm (**Web Locks API**), token mới gửi sang các tab khác qua **BroadcastChannel**.
- Token không bao giờ nằm trên URL, kể cả WebSocket (gửi trong khung đầu tiên sau khi kết nối, Plan 3 §5.6).
- **CSP** chặt, không có script quảng cáo hay theo dõi. Không dùng nonce: nonce phải đổi theo từng request, buộc Next.js render động mọi trang, trong khi khung app được cache ở Cloudflare và service worker (§5). Thay vào đó `script-src 'self'` cộng **hash** của các script nội tuyến, sinh lúc build (tính năng SRI của Next.js, kiểm tra ở P0 với bản Next.js thực tế; chưa ổn định thì loại bỏ script nội tuyến). Chỉ mở cho: Turnstile (`script-src` và `frame-src` `challenges.cloudflare.com`); ảnh và video từ tên miền media công khai và tên miền URL ký của bucket riêng tư, `blob:` cho ảnh xem trước khi upload, `data:` cho ảnh mờ dựng từ blurhash; `connect-src` tới gateway, WebSocket, URL upload của R2 và điểm nhận lỗi của Grafana Faro.
- Không render HTML từ người dùng; nội dung là văn bản thuần + định dạng an toàn (link, mention, hashtag) phân tích phía client.
- Ảnh xem một lần: không vào cache của service worker, tắt menu chuột phải/kéo thả, URL ký sống 30 giây (không chống được chụp màn hình — nói rõ với người dùng).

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
    (mod)/           # công cụ kiểm duyệt, cài đặt trường
    (admin)/         # quản trị hệ thống: config, tính năng, tình trạng, lịch sử (§8.11)
  features/          # feed, post, confession, group, chat, story, campus, places, moderation, settings...
    <feature>/ components/ hooks/ api/ model/ __tests__/
  shared/            # ui (design system), lib, hooks
packages/
  contracts/  api-client/  design-tokens/  realtime-client/  validation/
```
Quy tắc: `features/A` không import nội bộ `features/B` (ESLint boundaries); `features/post` và `features/confession` tách riêng (§4.4).

## 15. Quy trình duyệt thiết kế (cổng trước khi làm màn hình)
1. **Bản HTML xem nhanh** màu/font → **đã chốt ngày 02/12/2026**: Xanh đồng phục, Lexend + font hệ thống, sáng và tối, thẻ confession nhiều màu. Font hiển thị đặc biệt (vòng 5) **đã chốt cùng ngày**: Tròn `ui-rounded`/Nunito, Viết tay Patrick Hand, Nổi bật Fraunces (§3.2).
2. Bảng tham chiếu có chú thích từ Threads, Instagram, Messenger, Discord, Telegram.
3. **6 màn hình chính dựng bằng code thật** ở 390 px và 1280 px, sáng và tối: Feed, Chi tiết confession, Soạn bài (2 chế độ), Chat, Trang nhóm lớp, Hồ sơ.
4. Duyệt nhiều vòng, góp ý trực tiếp trên bản dựng.
5. **Đóng băng design system v1** → mới làm màn hình tính năng. Thay đổi sau đó qua PR riêng có ảnh trước/sau.
6. Logo: làm sau khi chốt màu và font (wordmark "LTT Confession" dùng tạm như trong bản HTML).
