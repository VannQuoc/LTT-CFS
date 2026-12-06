# Tương tác và khả năng tiếp cận

## 1. Cảm xúc

- Chạm: thả "thích". Nhấn giữ `ui.reaction.longPressMs` (mặc định 350 ms) hoặc rê chuột 500 ms: mở bảng cảm xúc; kéo ngón tới cảm xúc rồi thả để chọn.
- Bàn phím: Enter thả thích; Shift+Enter hoặc phím mũi tên lên mở bảng, mũi tên trái/phải chọn, Enter xác nhận, Esc đóng.
- Bản mẫu dùng chung `prototypes/design-lab/shared/rx.js` làm tham chiếu hành vi.

## 2. Sheet và hộp thoại

- Mở sheet đẩy một mục lịch sử (nút Back của điện thoại đóng sheet). Focus vào phần tử đầu, trả focus về nút mở khi đóng.
- Sheet chồng tối đa 2 lớp (ví dụ soạn bài → bộ chọn GIF).

## 3. Chuyển acc

- Chọn acc trong `AccountSwitcher` → cập nhật ngữ cảnh đóng vai trong `sessionStorage`, làm mới dữ liệu đang hiện, toast "Đang dùng <acc>".
- Mất quyền giữa chừng (403 có mã lỗi tương ứng): về acc cá nhân, toast giải thích.

## 4. Optimistic UI

- Áp cho: cảm xúc, theo dõi, thích trang, lưu bài, cài đặt bật tắt, tham gia sự kiện. Lỗi thì hoàn tác và toast.
- Không áp cho: gửi confession, gửi lưu bút, gửi lời nhắn radio (cần trạng thái chờ duyệt rõ ràng).

## 5. Soạn bài

- Gõ `#` hoặc `@` mở gợi ý ngay dưới con trỏ; mũi tên chọn, Enter chèn, Esc đóng. Trong confession, `@` không mở gợi ý và nút `@` bị tắt có tooltip giải thích.
- Nháp tự lưu cục bộ theo loại bài; confession nháp chỉ lưu trên máy.

## 6. Chia sẻ

- `ShareSheet`: Đăng lên story, Đăng thành bài, Sao chép link, chia sẻ hệ thống (`navigator.share` khi có). Chỉ hiện mục được phép theo quy tắc của nội dung (ví dụ F06.R6).

## 7. Tiếp cận

- Vùng chạm ≥ 44 px; focus ring rõ ở cả hai chế độ.
- Mọi icon-only button có `aria-label` tiếng Việt.
- Ảnh, GIF, sticker có `alt`; GIF tự chạy dừng được và không tự chạy khi `prefers-reduced-motion`.
- Tab và chip là `role="tablist"`/`radiogroup` đúng chuẩn; đếm ngược đọc cho trình đọc màn hình theo phút, không theo giây.
- Kiểm tra bằng Playwright MCP: 390 và 1280 px, sáng và tối, thử bàn phím (AGENTS.md §10).
