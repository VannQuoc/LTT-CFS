# ACTIVE_TASK — việc đang làm theo từng nhánh

> Mỗi nhánh đang làm có **một mục** `## <tên-nhánh>`. Agent chỉ sửa mục của nhánh mình, cập nhật mỗi lần `handoff-end`.
> Khi PR chuyển sang chờ review, chuyển nội dung vào mô tả PR và xoá mục. Hai nhánh song song không đụng mục của nhau;
> xung đột khi rebase thì chạy `node tools/agent-kit/ai-docs.mjs resolve`. Định dạng do `ai-docs.mjs check` kiểm tra.
>
> Mẫu (giữ đúng tên trường; Trạng thái là một trong: đang làm, chờ review, bị chặn, tạm dừng; Agent là claude, codex hoặc người):
>
> ```
> ## feat/content/42-tao-bai-viet
> - **Issue**: #42
> - **Agent**: codex
> - **Trạng thái**: đang làm
> - **Mục tiêu**: một câu, lấy từ issue
> - **Tiêu chí xong**: các tiêu chí nghiệm thu chính
> - **Đã xong**: những gì đã chạy được, kèm SHA nếu đã commit
> - **Còn lại**: việc tiếp theo, theo thứ tự
> - **Lệnh tiếp tục**: lệnh chạy được ngay để tiếp tục hoặc kiểm tra
> - **Cập nhật**: 2026-12-02 14:30 +07:00
> ```

## claude/project-thread-xito9a
- **Issue**: yêu cầu P0 của chủ dự án, chưa có issue riêng. PR #6 đã Ready
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Xử lý nhận xét review PR #6 về ràng buộc chéo của `settings`, sự kiện lỗi trong outbox và xác minh tích hợp trước khi Ready.
- **Tiêu chí xong**: API từ chối cặp ngưỡng sai kể cả khi xóa override, rollback hoặc ghi đồng thời. Relay giữ sự kiện lỗi để thử lại và tiếp tục phát sự kiện hợp lệ. Ba suite Testcontainers xanh trên GitHub.
- **Đã xong**: Bản sửa review `4b81f81` đã lên PR. CI qua quality, CodeQL, kit hai hệ điều hành, NATS và outbox PostgreSQL. Suite settings phát hiện trang lịch sử mặc định trả 500. Đã đổi kiểu tham số SQL sang bigint và thêm kiểm thử cursor. Turbo của settings 8/8 và test kiến trúc đạt local.
- **Còn lại**: Xác nhận CI của bản sửa lịch sử, Claude review chéo trên SHA xanh và chủ dự án duyệt/merge. Áp dụng migration `0001` trước khi chạy relay mới trên database đã có migration `0000`.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run build && npx -y pnpm@10.32.1 --filter @ltt/service-kit --filter @ltt/sample --filter @ltt/settings test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-02 18:13 +07:00

## feat/ui/design-system
- **Issue**: T02 trong `docs/tasks/readme.md` (P0, hạng mục Thiết kế), chưa có issue riêng.
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: Token thiết kế theo Plan 2 §3, khung `apps/web` (Next.js 16, Tailwind v4), Storybook với component nền.
- **Tiêu chí xong**: test tương phản đạt; build Next.js và Storybook đạt; component đủ trạng thái, sáng/tối, 390/1280 px; chủ dự án duyệt ảnh chụp bảng tham chiếu và bộ màu thẻ confession.
- **Đã xong**: `packages/design-tokens` (12 test, xác nhận mọi cặp màu Plan 2 §3.1 đạt cam kết); `apps/web` với bảng tham chiếu ở `/`, Button, Input, Avatar (ẩn danh không suy ra người đăng), Skeleton, EmptyState, ErrorState và story; font tự host qua next/font lúc build.
- **Còn lại**: ESLint cho TSX (cần typescript-eslint, chưa có trong danh sách thư viện: hiện lint web chỉ chạy Prettier); thêm component Plan 2 §3.9 (Sheet, Dialog, Toast, Tabs… cần Radix, Vaul, Sonner) cùng màn hình P1; test a11y tự động trong Storybook; bộ màu cfs-1..6 chờ duyệt.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/web storybook` và `npx -y pnpm@10.32.1 --filter @ltt/web dev`.
- **Cập nhật**: 2026-12-02 21:40 +07:00
