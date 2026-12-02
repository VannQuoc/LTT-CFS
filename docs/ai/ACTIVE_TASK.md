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
- **Issue**: yêu cầu P0 của chủ dự án, chưa có issue riêng. PR #6 đang Draft
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Xử lý nhận xét review PR #6 về ràng buộc chéo của `settings`, sự kiện lỗi trong outbox và xác minh tích hợp trước khi Ready.
- **Tiêu chí xong**: API từ chối cặp ngưỡng sai kể cả khi xóa override, rollback hoặc ghi đồng thời. Relay giữ sự kiện lỗi để thử lại và tiếp tục phát sự kiện hợp lệ. Ba suite Testcontainers xanh trên GitHub.
- **Đã xong**: PostgreSQL đã có trong commit `5bdf7a7`. Đã sửa hai nhận xét review, thêm migration `0001_outbox_retry.sql` và bật CI tích hợp ngay ở Draft. Turbo 24/24 không cache, kiến trúc, contracts 10/10, generator và kit 32/32 đều đạt.
- **Còn lại**: Xác nhận CI của bản sửa trên Draft PR. Máy Windows thiếu container runtime cho cả ba suite. Khi CI xanh, chuyển Ready, Claude review chéo trên SHA mới và chủ dự án duyệt/merge. Áp dụng migration `0001` trước khi chạy relay mới trên database đã có migration `0000`.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run build && npx -y pnpm@10.32.1 --filter @ltt/service-kit --filter @ltt/sample --filter @ltt/settings test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-02 18:06 +07:00
