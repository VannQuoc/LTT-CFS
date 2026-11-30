# Plan 2 — Frontend UI/UX

> Trạng thái: BẢN NHÁP v0.1 · Phụ thuộc: Plan 1 (stack), Plan 4 (mô hình dữ liệu)

## 1. Nguyên tắc thiết kế

1. **Mobile-first, một tay**: >90% học sinh dùng điện thoại. Mọi thao tác chính nằm trong vùng ngón cái (thanh điều hướng dưới, nút đăng nổi). Desktop là bản mở rộng của mobile (bố cục 2–3 cột), không phải ngược lại.
2. **Nhanh trên máy yếu và mạng 4G chập chờn**: điện thoại Android tầm trung/thấp là chuẩn để đo, không phải iPhone đời mới.
3. **Quen thuộc**: học sinh đã quen Threads, Instagram, Messenger. Dùng lại các mẫu tương tác quen thuộc (vuốt story, nhấn giữ để react, kéo xuống để làm mới) thay vì sáng tạo cử chỉ mới.
4. **Có bản sắc riêng**: confession là trung tâm, nên giao diện confession phải nổi bật (thẻ màu, số thứ tự `#CFS1234` như các trang confession truyền thống).
5. **An toàn hiện diện rõ**: nút báo cáo/chặn luôn ở chỗ dễ tìm; trạng thái ẩn danh luôn được hiển thị rõ ("Bạn đang đăng ẩn danh").
6. **Tiếng Việt là mặc định**, chuẩn bị sẵn i18n.
7. **Truy cập được (accessibility)**: tương phản WCAG AA, cỡ chữ theo cài đặt hệ thống, có nhãn cho trình đọc màn hình, vùng chạm ≥ 44×44 px.

## 2. Stack frontend

| Hạng mục | Chọn | Ghi chú |
|---|---|---|
| Framework | React 19 + TypeScript (strict) + Vite | SPA tĩnh, IIS/Cloudflare phục vụ |
| Router | TanStack Router | Định tuyến có kiểu, tải trước dữ liệu theo route |
| Dữ liệu server | TanStack Query | Cache, phân trang vô hạn, cập nhật lạc quan (optimistic) |
| Trạng thái client | Zustand (ít dùng) | Chỉ cho trạng thái UI toàn cục (chủ đề, phiên) |
| Client API | **Sinh tự động từ OpenAPI** của backend (`packages/api-client`) | Không viết tay kiểu dữ liệu API |
| Realtime | `@microsoft/signalr` | Tự kết nối lại, fallback |
| Style | Tailwind CSS v4 + design token (CSS variables) | Token dùng lại cho app native |
| Component nền | Radix UI primitives (không style) | Accessibility có sẵn, ta tự style |
| Form | React Hook Form + Zod | Schema validate dùng chung |
| Bản đồ | MapLibre GL JS | Vector tiles từ R2 |
| PWA | vite-plugin-pwa (Workbox) | Cài lên màn hình chính, cache offline, Web Push |
| Test | Vitest + Testing Library, Playwright (E2E), Storybook (component) | Xem Plan 6 |

## 3. Kiến trúc thông tin và điều hướng

Thanh điều hướng dưới (mobile), 5 mục:

```
[ Trang chủ ]  [ Khám phá ]  [ (+) Đăng ]  [ Tin nhắn ]  [ Cá nhân ]
```

- **Trang chủ**: dải story trên cùng → tab `Dành cho bạn | Đang theo dõi | Confession | Trường mình`.
- **Khám phá**: tìm kiếm, tiện ích học đường (Thời khoá biểu, Giáo viên, Quán ăn, Tin trường), CLB/lớp/khối.
- **(+) Đăng**: bảng chọn — Bài viết · Confession · Story · Đánh giá.
- **Tin nhắn**: danh sách chat, tab "Ghép đôi ẩn danh", yêu cầu tin nhắn.
- **Cá nhân**: hồ sơ, cài đặt, quyền riêng tư, vị trí bạn bè.

Desktop: thanh điều hướng chuyển sang cột trái; cột phải hiển thị tin trường, sự kiện, gợi ý.

## 4. Danh sách màn hình

Ký hiệu giai đoạn theo Plan 5: **P1** = MVP … **P6** = sau cùng.

### 4.1. Tài khoản và khởi đầu (P0–P1)
| Màn hình | Nội dung chính |
|---|---|
| Chào mừng | Giới thiệu ngắn, Đăng ký / Đăng nhập |
| Đăng ký | Email (hoặc SĐT khi bật Q3), mật khẩu, ngày sinh, chọn trường, đồng ý điều khoản + chính sách quyền riêng tư |
| Đồng ý của phụ huynh | Nếu dưới 16 tuổi hoặc theo yêu cầu pháp lý: nhập email phụ huynh → phụ huynh xác nhận |
| Xác minh học sinh | Chọn lớp, nhập mã mời của lớp/trường, hoặc gửi ảnh thẻ học sinh cho mod duyệt (ảnh xoá sau khi duyệt) |
| Onboarding | Chọn ảnh đại diện, tên hiển thị, gợi ý theo dõi (lớp, CLB, tài khoản trường) |
| Đăng nhập / Quên mật khẩu | Có giới hạn số lần thử, thông báo chung chung để chống dò tài khoản |

### 4.2. Nội dung (P1)
| Màn hình | Nội dung chính |
|---|---|
| Feed | Danh sách bài cuộn vô hạn, ảo hoá danh sách (chỉ render phần đang thấy) |
| Thẻ bài viết | Avatar (hoặc mặt nạ ẩn danh), tên, nhãn loại tài khoản (✓ Trường, CLB, Lớp), nội dung, ảnh, react, bình luận, chia sẻ, menu ⋯ (báo cáo, ẩn, chặn) |
| Thẻ confession | Màu nền riêng, mã `#CFS1234`, không có avatar, trạng thái "đã duyệt" |
| Chi tiết bài | Bình luận dạng luồng 2 cấp (như Threads), trả lời, react bình luận |
| Soạn bài | Văn bản, tối đa 10 ảnh, gắn thẻ, chọn phạm vi (Công khai trong trường / Bạn bè / Không gian chung), **hẹn giờ tự xoá** (P3), xem trước |
| Soạn confession | Ô nhập lớn, nhắc nhở quy tắc, cảnh báo nếu nội dung chứa tên riêng/số điện thoại, trạng thái "chờ duyệt" sau khi gửi |
| Hồ sơ | Ảnh bìa, avatar, tiểu sử, nhãn lớp/CLB, tab Bài viết / Trả lời / Media |
| Trang tổ chức | Hồ sơ CLB/lớp/khối/trường: thành viên, quản trị viên, bài đăng chính thức |
| Thông báo | Nhóm theo loại, đánh dấu đã đọc |
| Tìm kiếm | Người, bài viết, CLB, quán ăn; gõ không dấu vẫn ra kết quả có dấu |

### 4.3. Story (P3)
| Màn hình | Nội dung chính |
|---|---|
| Dải story | Vòng tròn avatar, viền màu nếu chưa xem |
| Trình xem story | Toàn màn hình, chạm trái/phải để chuyển, nhấn giữ để dừng, vuốt xuống để đóng, trả lời bằng tin nhắn |
| Tạo story | Chụp/chọn ảnh hoặc video ngắn (≤ 15 giây), thêm chữ/sticker, chọn người xem (Mọi người / Bạn thân) |
| Ai đã xem | Chỉ chủ story thấy |

### 4.4. Tin nhắn (P2)
| Màn hình | Nội dung chính |
|---|---|
| Danh sách chat | Ảnh, tin cuối, thời gian, chưa đọc, **biểu tượng streak 🔥 + số ngày** |
| Hộp thoại | Bong bóng, đang gõ, đã xem, gửi ảnh, react tin nhắn, trả lời trích dẫn, thu hồi |
| Ảnh xem một lần | Hiện dạng ô mờ "Nhấn để xem"; khi xem: toàn màn hình, đếm ngược, không có nút tải; sau khi đóng hiện "Đã xem" |
| Chat nhóm | Tên nhóm, thành viên, quản trị nhóm |
| Yêu cầu tin nhắn | Tin từ người lạ vào hộp riêng, chấp nhận/từ chối/báo cáo |

### 4.5. Ghép đôi ẩn danh (P5)
| Màn hình | Nội dung chính |
|---|---|
| Giới thiệu & quy tắc | Giải thích rõ: ẩn danh, chỉ học sinh đã xác minh của trường, cách báo cáo |
| Tìm người | Chọn sở thích (tuỳ chọn), nút "Tìm bạn", hoạt ảnh chờ, huỷ |
| Chat ẩn danh | Biệt danh + avatar ngẫu nhiên, thanh trên có nút **"Muốn làm quen"**, **Kết thúc**, **Báo cáo** |
| Hiện danh tính | Khi một bên bấm "Muốn làm quen": bên kia thấy lời mời; chỉ khi **cả hai đồng ý** mới hiện hồ sơ và chuyển thành chat thường. Hiệu ứng hiện danh tính |
| Kết thúc | Đánh giá nhanh cuộc trò chuyện (để phát hiện người xấu), không cho ghép lại cùng người nếu bị báo cáo |

### 4.6. Tiện ích học đường (P4)
| Màn hình | Nội dung chính |
|---|---|
| Thời khoá biểu | Chọn lớp → xem theo tuần (dạng lưới) hoặc theo ngày (dạng danh sách), "Tiết tiếp theo" nổi bật. Nếu chỉ có file gốc (PDF/ảnh) → hiện trình xem file |
| Đóng góp TKB | Upload file Word/PDF/Excel/ảnh hoặc nhập lưới tay → chờ mod duyệt |
| Danh sách giáo viên | Tìm theo tên/môn, điểm trung bình, số đánh giá |
| Chi tiết giáo viên | Điểm theo tiêu chí (dễ hiểu, nhiệt tình, công bằng…), danh sách đánh giá, nút "Viết đánh giá" (chọn ẩn danh/công khai) |
| Tin trường | Bài từ tài khoản trường + tin crawl từ website trường (ghi nguồn, link gốc) |
| Quán ăn — bản đồ | Bản đồ quanh trường, ghim theo loại (cơm, trà sữa, ăn vặt…), lọc theo giá/điểm/khoảng cách, bottom sheet danh sách |
| Chi tiết quán | Ảnh, giá tham khảo, giờ mở cửa, điểm, đánh giá, chỉ đường (mở Google Maps/Apple Maps) |
| Đề xuất quán mới | Ghim vị trí, thông tin → mod duyệt |

### 4.7. Vị trí bạn bè (P6)
| Màn hình | Nội dung chính |
|---|---|
| Giới thiệu & đồng ý | Giải thích dữ liệu nào được chia sẻ, với ai, bao lâu; công tắc bật rõ ràng |
| Bản đồ bạn bè | Avatar bạn bè trên bản đồ, "cập nhật X phút trước", pin (nếu có) |
| Cài đặt chia sẻ | Chọn người được xem, độ chính xác (chính xác / khu vực ~1 km), **chế độ ẩn**, tự tắt sau N giờ |
| Giới hạn trên web | Thông báo rõ: vị trí chỉ cập nhật khi đang mở app (web không chạy nền) |

### 4.8. Cài đặt và an toàn (P1, bổ sung dần)
- Quyền riêng tư (ai được nhắn tin, ai xem bài, tài khoản riêng tư).
- Danh sách chặn, từ khoá ẩn.
- Tải xuống dữ liệu của tôi, Xoá tài khoản.
- Trung tâm an toàn: quy tắc cộng đồng, cách báo cáo, đường dây hỗ trợ 111.

### 4.9. Màn hình kiểm duyệt (P1, chỉ mod/admin)
- Hàng đợi confession chờ duyệt (duyệt/từ chối/sửa nhẹ có ghi chú).
- Hàng đợi báo cáo (theo mức độ ưu tiên), xem ngữ cảnh, xử phạt theo bậc.
- Hàng đợi đóng góp (TKB, quán ăn, xác minh học sinh).
- Quản lý người dùng, vai trò, tài khoản tổ chức.
- Nhật ký hành động của mod (chỉ đọc).
- Phím tắt bàn phím cho mod dùng trên desktop.

## 5. Design system

### 5.1. Token
- **Màu**: bảng màu chính (thương hiệu trường, chốt sau), trung tính 50–950, ngữ nghĩa (thành công, cảnh báo, nguy hiểm, thông tin), màu riêng cho thẻ confession (6–8 màu pastel). Có **chế độ tối** ngay từ đầu (học sinh dùng nhiều buổi tối).
- **Chữ**: font hỗ trợ tiếng Việt đầy đủ dấu (Be Vietnam Pro hoặc Inter), thang cỡ chữ 12/14/16/18/20/24/30; tự host font (không gọi Google Fonts lúc chạy để tiết kiệm request).
- **Khoảng cách**: thang 4 px. **Bo góc**: 6/12/20/full. **Đổ bóng**: 3 mức.
- **Chuyển động**: 150–250 ms, tôn trọng `prefers-reduced-motion`.
- Token được định nghĩa trong một file nguồn (JSON) và sinh ra CSS variables cho web, sau này sinh ra theme cho React Native.

### 5.2. Bộ component (được làm trong Storybook trước khi ghép vào màn hình)
Button, IconButton, Input, Textarea (tự giãn), Avatar (kèm trạng thái ẩn danh), Badge loại tài khoản, Card, Sheet (bottom sheet), Dialog, Toast, Tabs, Skeleton, EmptyState, ErrorState, MediaGrid, ImageViewer, ReactionPicker, CommentThread, ChatBubble, StoryRing, MapPin, RatingStars, TimetableGrid.

Mỗi component có đủ: trạng thái loading/rỗng/lỗi, chế độ sáng/tối, test accessibility tự động.

## 6. Hiệu năng (ngân sách bắt buộc, CI kiểm tra)

| Chỉ số | Ngân sách |
|---|---|
| JS tải ban đầu (gzip) | ≤ 170 KB |
| LCP trên Moto G Power giả lập, 4G chậm | ≤ 2,5 s |
| INP | ≤ 200 ms |
| CLS | ≤ 0,1 |
| Lighthouse Performance (mobile) | ≥ 85 |

Kỹ thuật:
- Tách code theo route; các tính năng nặng (bản đồ, trình soạn story, trình xem PDF) chỉ tải khi mở.
- Ảnh: `srcset` nhiều kích thước (320/720/1080), WebP/AVIF, lazy-load, placeholder mờ (blurhash) để không giật bố cục.
- **Nén ảnh trên máy người dùng trước khi upload** (giảm 70–90% dung lượng, tiết kiệm băng thông upload cho cả học sinh và hệ thống).
- Ảo hoá danh sách dài (feed, chat).
- Cache bằng service worker: vỏ app (app shell) tải tức thì khi mở lại.

## 7. Realtime phía client

- Một kết nối SignalR duy nhất cho toàn app, mở sau khi đăng nhập.
- Sự kiện nhận: tin nhắn mới, đang gõ, đã xem, thông báo mới, bài mới trong feed (chỉ hiện nút "Có bài mới", không tự chèn để tránh nhảy nội dung), trạng thái ghép đôi, vị trí bạn bè.
- Tự kết nối lại với backoff; khi kết nối lại thì **đồng bộ phần bị lỡ** bằng API (dựa trên con trỏ tin nhắn cuối), không tin rằng realtime không bao giờ mất tin.
- Tin nhắn gửi đi hiện ngay (optimistic) với trạng thái đang gửi → đã gửi → lỗi (nút thử lại). Mỗi tin có `client_message_id` để không bị gửi trùng.
- Tab trình duyệt ẩn → giảm tần suất sự kiện không quan trọng (đang gõ, vị trí).

## 8. PWA và thông báo đẩy

- Manifest, icon, splash; hướng dẫn "Thêm vào màn hình chính" riêng cho iOS (bắt buộc để nhận push trên iOS).
- Web Push: tin nhắn, có người trả lời, confession được duyệt, tin trường quan trọng. Người dùng chọn loại thông báo muốn nhận.
- Offline: xem lại feed/chat đã cache, bản nháp bài viết lưu cục bộ, hàng đợi gửi khi có mạng lại.

## 9. Bảo mật phía client

- Token truy cập chỉ giữ trong bộ nhớ; refresh token trong cookie `HttpOnly; Secure; SameSite=Strict`.
- Content Security Policy chặt, không có script bên thứ ba ngoài những thứ cần thiết.
- Không render HTML từ người dùng; nội dung bài viết là văn bản thuần + định dạng an toàn (link, mention, hashtag) được phân tích phía client.
- Ảnh xem một lần: không đưa URL vào cache của service worker, tắt menu chuột phải/kéo thả, URL hết hạn sau vài giây (giới hạn: không chống được chụp màn hình).

## 10. Đường lên app native (sau P6)

- `packages/api-client`, `packages/design-tokens`, `packages/validation` (schema Zod) được viết để dùng chung giữa web và React Native ngay từ đầu.
- Logic nghiệp vụ phía client (định dạng thời gian, tính streak hiển thị, phân tích mention) đặt trong package thuần TypeScript, không phụ thuộc DOM.
- App native mang lại: vị trí chạy nền thật sự, push ổn định, phát hiện chụp màn hình cho ảnh xem một lần, camera tốt hơn cho story.

## 11. Cấu trúc thư mục web

```
apps/web/
  src/
    app/            # khởi tạo, router, providers
    routes/         # mỗi route một thư mục (màn hình)
    features/       # theo tính năng: feed, confession, chat, stories, campus, places, location, moderation
      <feature>/
        components/ hooks/ api/ model/ __tests__/
    shared/         # ui (design system), lib, hooks dùng chung
packages/
  api-client/       # sinh từ OpenAPI — không sửa tay
  design-tokens/
  validation/
```

Quy tắc: `features/A` không import trực tiếp nội bộ `features/B` (kiểm tra bằng ESLint boundaries).

## 12. Câu hỏi mở cho UI/UX
- ❓ Màu thương hiệu, logo, tên hiển thị chính thức của app?
- ❓ Có cần giao diện riêng cho giáo viên/phụ huynh không, hay chỉ học sinh + mod?
