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

## claude/project-thread-c65wjo
- **Issue**: chưa có (yêu cầu trực tiếp của chủ dự án: đóng gói AI Agent Kit, Plan 7)
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: bộ kit cho Claude Code và Codex cùng làm: luật, skill dùng chung, MCP, bộ nhớ docs/ai, hook, mô hình phối hợp
- **Tiêu chí xong**: `node tools/agent-kit/check.mjs` và test của kit xanh trên Linux và Windows; cả hai agent đọc được luật, skill, MCP, hook trên máy chủ dự án; Plan 7 cập nhật
- **Đã xong**: script tools/agent-kit và 28 test; 9 skill; cấu hình MCP, hook, vai; AGENTS.md, CLAUDE.md, docs/process, docs/ai; Plan 7 §7; trên Linux đã thử Claude nạp skill, hook SessionStart và Stop (chặn đúng một lần, bỏ file bẩn sẵn), Serena và Playwright MCP bắt tay được
- **Còn lại**: CI xanh trên ubuntu và windows; thử chéo trên máy Windows của chủ dự án (Codex trust, `$handoff-start`, MCP, hook; Claude đọc CLAUDE.md, skill, hook; doctor); chủ dự án review PR
- **Lệnh tiếp tục**: `node tools/agent-kit/doctor.mjs && node tools/agent-kit/check.mjs && node --test "tools/agent-kit/test/*.test.mjs"`
- **Cập nhật**: 2026-12-02 14:01 +07:00
