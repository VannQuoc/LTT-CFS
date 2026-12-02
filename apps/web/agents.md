# apps/web

- Theo Plan 2: token từ `@ltt/design-tokens` (không mã màu trực tiếp), font theo vai trò §3.2, một bộ icon Phosphor, checklist chống "AI slop" §2.
- Component nền ở `shared/ui`, mỗi component có story đủ trạng thái, sáng/tối, 390 px và 1280 px.
- Không Server Actions cho nghiệp vụ; dữ liệu cá nhân lấy phía client qua `gateway` (Plan 2 §5).
- `features/A` không import nội bộ `features/B`; `features/post` và `features/confession` tách riêng (§4.4, §14).
