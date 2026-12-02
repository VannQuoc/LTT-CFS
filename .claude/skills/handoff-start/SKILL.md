---
name: handoff-start
description: "Loads the project memory in a fixed order (CONTEXT, this branch's ACTIVE_TASK entry, the 3 newest WORKLOG entries, DECISIONS titles, git status and log) and makes the agent restate the task in 5 lines before coding. Use at the start of every session, after switching agents, or when picking up a branch (bắt đầu phiên, nhận bàn giao, tiếp tục task)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/handoff-start/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# handoff-start

Mục tiêu: agent mới (Claude hay Codex) nắm đúng trạng thái thật của task trước khi sửa bất kỳ file nào.

## Các bước

1. Chạy, từ gốc repo:

   ```
   node .agents/skills/handoff-start/scripts/brief.mjs
   ```

   (Claude có thể chạy `node .claude/skills/handoff-start/scripts/brief.mjs`; hai bản giống nhau.)
   Script in theo đúng thứ tự: `docs/ai/CONTEXT.md` → mục của nhánh hiện tại trong `docs/ai/ACTIVE_TASK.md` → 3 entry mới nhất của `docs/ai/WORKLOG.md` → tiêu đề `docs/ai/DECISIONS.md` → `git status` → `git log -n 5 --stat`. Chỉ output của script vào ngữ cảnh, không cần mở từng file.
2. Có issue thì đọc issue (tiêu chí nghiệm thu, phạm vi, thư mục được sửa). Không có issue thì lấy mục tiêu từ ACTIVE_TASK hoặc yêu cầu của chủ dự án.
3. Sẽ sửa trong thư mục có `AGENTS.md` riêng (service, `apps/web`, `packages/contracts`) thì đọc file đó. Đụng vùng có mục trong DECISIONS thì đọc chi tiết mục đó.
4. Viết tóm tắt **đúng 5 dòng** cho người dùng trước khi làm:
   1. Task là gì, issue nào, nhánh nào.
   2. Đã xong gì (theo WORKLOG/ACTIVE_TASK và git, không theo trí nhớ).
   3. Việc làm ngay bây giờ.
   4. Ràng buộc phải giữ (quyết định trong DECISIONS, ADR, quy tắc bất biến liên quan).
   5. Điểm chưa rõ hoặc rủi ro; nếu chặn việc thì hỏi trước (skill `owner-question`).
5. Nhánh chưa có mục trong ACTIVE_TASK và đây là việc mới: tạo mục theo mẫu ở đầu `docs/ai/ACTIVE_TASK.md` trước khi code.

## Lỗi hay gặp

- Tin vào trí nhớ hoặc tóm tắt phiên trước thay vì git: luôn đối chiếu `git status`, `git log`.
- Đang ở nhầm worktree hoặc nhầm nhánh: dòng đầu output của script ghi nhánh và thư mục; sai thì dừng.
- Working tree có thay đổi chưa commit của agent khác: không ghi đè; hỏi trước (AGENTS.md mục 8).
- Bỏ qua DECISIONS rồi "sửa cho đẹp" một chỗ cố ý: đọc tiêu đề trước khi refactor.
