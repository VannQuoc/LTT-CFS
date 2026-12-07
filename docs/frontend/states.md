# Trạng thái chờ, phản hồi khi bấm, lỗi

> Mạng của học sinh hay chậm (4G yếu, wifi trường). Nguyên tắc: **mọi lần bấm phải có phản hồi trong 100 ms**, người dùng luôn biết app đã nhận thao tác hay chưa, và không thể gửi trùng vì bấm lặp. Bản mẫu: `?s=states` (tổng hợp), các nút có thao tác gửi trong mọi màn.

## 1. Mốc thời gian

| Khoá config | Mặc định | Ý nghĩa |
|---|---|---|
| `ui.feedback.pressMs` | 0 | Hiệu ứng nhấn hiện ngay khi chạm (`:active`, scale 0,97) |
| `ui.feedback.spinnerDelayMs` | 300 | Chưa xong sau ngưỡng này mới hiện spinner trong nút, tránh nháy khi mạng nhanh |
| `ui.feedback.slowMs` | 4000 | Quá ngưỡng thì đổi chữ "Đang gửi…" thành "Mạng hơi chậm, vẫn đang gửi…" |
| `ui.feedback.timeoutMs` | 15000 | Quá ngưỡng thì báo lỗi có nút Thử lại; yêu cầu vẫn mang khoá idempotency nên thử lại không tạo bản trùng |
| `ui.skeleton.minMs` | 400 | Skeleton đã hiện thì giữ tối thiểu ngưỡng này, tránh nháy |

## 2. Nút (`Button`)

Bảy trạng thái, có story cho từng cái, sáng và tối:

| Trạng thái | Hình | Hành vi |
|---|---|---|
| `default` | Bình thường | |
| `hover` (chuột) | Nền đậm hơn một bậc token | |
| `pressed` | Lún nhẹ (scale 0,97), đổi nền ngay khi chạm | Phản hồi tức thì, không chờ mạng |
| `pending` | Giữ nguyên **bề rộng**, spinner thay icon, chữ đổi thành động từ đang làm ("Đang đăng…") | `aria-busy="true"`, `aria-disabled="true"`, **chặn bấm lặp**; không dùng `disabled` thật để focus không nhảy |
| `success` | Dấu tích và chữ kết quả ("Đã gửi") trong `ui.feedback.successMs` (800 ms) rồi về mặc định hoặc chuyển màn | Đọc cho trình đọc màn hình qua vùng `aria-live` |
| `error` | Viền và chữ màu lỗi, chữ "Thử lại" | Toast nói rõ lỗi gì; dữ liệu đã nhập giữ nguyên |
| `disabled` | Mờ, con trỏ cấm | Chỉ khi thiếu điều kiện (form chưa hợp lệ, chưa đủ cấp F12); kèm lời giải thích gần nút |

- **R1** Mọi thao tác gửi (đăng bài, gửi confession, bình luận, gửi lưu bút, gửi lời nhắn radio, theo dõi, đăng nhập, lưu cài đặt) dùng `useMutationButton` để tự chuyển trạng thái, không tự viết lại từng nơi.
- **R2** Chống gửi trùng ba lớp: (1) nút `pending` bỏ qua lần bấm tiếp; (2) client gắn `Idempotency-Key` (UUID mỗi lần gửi, giữ nguyên khi thử lại); (3) server khử trùng theo khoá đó (Plan 4, `client_message_id` cho chat).
- **R3** Phím Enter trong form cũng đi qua cùng một cơ chế; nhấn Enter liên tục không tạo nhiều yêu cầu.

## 3. Optimistic UI và hoàn tác

- Cảm xúc, lưu bài, theo dõi, thích trang, bật tắt cài đặt: đổi ngay trên giao diện, gửi nền, lỗi thì hoàn tác kèm toast "Chưa lưu được, thử lại". Số đếm đổi ngay.
- Bấm liên tục cảm xúc (thả rồi bỏ) gộp lại (debounce `ui.reaction.debounceMs`, 400 ms) và chỉ gửi trạng thái cuối.
- Bình luận và tin nhắn: hiện ngay với nhãn mờ "Đang gửi"; lỗi thì nhãn "Chưa gửi được · Thử lại" ngay dưới mục đó (giống tin nhắn).
- Confession, lưu bút, lời nhắn radio **không** optimistic: chuyển sang trạng thái "Đã gửi, đang chờ duyệt" rõ ràng.

## 4. Tải trang và danh sách

| Tình huống | Hiển thị |
|---|---|
| Mở màn lần đầu | **Skeleton đúng hình** của nội dung (thẻ bài, giấy note, hồ sơ, hàng chat); không dùng spinner giữa màn trắng |
| Chuyển route | Thanh tiến trình mảnh ở mép trên (`TopProgress`) sau 150 ms; màn cũ giữ nguyên tới khi màn mới sẵn sàng (Next `loading.tsx` chỉ cho lần đầu) |
| Cuộn tải thêm | 2 thẻ skeleton cuối danh sách; lỗi thì một dòng "Không tải được · Thử lại", không xoá nội dung đã có |
| Kéo để làm mới (390 px) | Vòng tròn ở đỉnh, giữ nội dung cũ |
| Có bài mới khi đang đọc | Nút nổi "3 bài mới" ở đỉnh, không tự đẩy nội dung |
| Ảnh | Nền blurhash rồi mờ dần sang ảnh thật; giữ tỉ lệ khung trước để không nhảy bố cục |
| Rỗng | Minh hoạ nhỏ + câu nói rõ + một hành động ("Chưa có lưu bút nào · Viết cho một người bạn") |
| Lỗi tải | Giữ khung màn, thông báo ngắn, nút Thử lại; lỗi quyền (403) thì nói rõ vì sao và cách vào nhóm |

## 5. Mạng

- **Mạng chậm**: yêu cầu quá `ui.feedback.slowMs` thì hiện dải mảnh "Mạng hơi chậm…" dưới header, tự ẩn khi xong.
- **Mất mạng**: dải "Bạn đang offline · nội dung đã tải vẫn xem được"; các nút gửi chuyển sang "Gửi khi có mạng" cho bình luận và tin nhắn (hàng đợi trong IndexedDB, Plan 2 §10), còn lại ở trạng thái `disabled` có lời giải thích.
- **Có mạng lại**: toast "Đã kết nối lại", gửi hàng đợi theo thứ tự.

## 6. Splash và khởi động

- PWA: splash tối đa `ui.splash.maxMs` (1200 ms); dữ liệu khởi động xong sớm thì vào luôn. Lần sau mở từ cache (stale-while-revalidate), không hiện splash.
- Màn đầu tiên luôn là skeleton của màn đích, không phải splash kéo dài.

## 7. Tiếp cận

- Spinner có `role="status"` và chữ ẩn "Đang tải"; không đọc lặp mỗi giây.
- `prefers-reduced-motion`: skeleton không chạy ánh sáng, spinner đổi thành ba chấm tĩnh nhấp nháy chậm.
- Màu trạng thái luôn đi kèm chữ hoặc icon, không chỉ dựa vào màu.
