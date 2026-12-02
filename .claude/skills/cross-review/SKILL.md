---
name: cross-review
description: "Hands finished work to the other model for an independent read-only review (Claude implements and Codex reviews, or the reverse), using the official Codex plugin inside Claude Code or a read-only CLI run, then triages the findings. Use only when explicitly asked to get a cross-model review of a branch, PR or uncommitted diff (review chéo model, nhờ Codex review, nhờ Claude review)."
disable-model-invocation: true
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/cross-review/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# cross-review

Hai model khác nhau có điểm mù khác nhau; review chéo là cổng bắt buộc trước khi chủ dự án review (Plan 6 §4.1). Skill này chỉ chạy khi được gọi rõ ràng vì tốn hạn mức của agent kia.

## Trước khi nhờ review

1. Implementer đã tự kiểm tra (AGENTS.md mục 12) và chạy `handoff-end`; mọi thay đổi đã commit trên nhánh riêng.
2. Ghi base/head: `git rev-parse origin/main HEAD`.

## Claude viết, Codex review

- **Trong Claude Code, dùng plugin chính thức** `openai/codex-plugin-cc` (cài: `docs/process/mcp.md` mục 5):
  - `/codex:review --base main` để review cả nhánh so với `main`; `/codex:review` để review thay đổi chưa commit. Thêm `--background` với diff lớn, xem lại bằng `/codex:status` và `/codex:result`.
  - `/codex:adversarial-review --base main <trọng tâm>` khi muốn Codex phản biện thiết kế, ví dụ `kiểm tra rò danh tính ẩn danh và phân quyền`.
  - Hai lệnh trên chỉ đọc. **Không** dùng `/codex:rescue` để review: lệnh đó có thể sửa code.
  - Để tắt review gate của plugin (`/codex:setup --disable-review-gate`); gate chạy Codex sau mỗi lượt của Claude, dễ thành vòng lặp và tốn hạn mức.
- **Ngoài Claude Code, từ terminal ở gốc repo:**
  - `codex review --base main` (review nhánh hiện tại so với `main`), hoặc `codex review --uncommitted`, hoặc `codex review --commit <sha>`.
  - Muốn review theo checklist của dự án: `codex exec --sandbox read-only "Dùng skill \$review-pr để review nhánh hiện tại so với origin/main"`.
- `codex mcp-server` đã bị gỡ từ Codex 0.154.0; đừng làm theo hướng dẫn cũ dùng lệnh này.

## Codex viết, Claude review

- Mở Claude Code ở một checkout sạch tại SHA head (worktree riêng, xem skill `parallel-worktree`), rồi: `/review-pr` với phạm vi `origin/main...HEAD`. Hoặc giao cho subagent `reviewer` (chỉ đọc, nạp sẵn skill `review-pr`).
- Từ terminal: `claude -p "Dùng skill review-pr để review nhánh hiện tại so với origin/main" --permission-mode plan`.

## Sau khi có kết quả

1. Implementer xử lý từng nhận xét: sửa, hoặc trả lời vì sao không sửa (trỏ DECISIONS/ADR/plan).
2. Ghi tóm tắt vào PR: reviewer là ai, base/head đã review, số nhận xét theo mức, cái nào đã sửa.
3. Tối đa 2 vòng; chưa thống nhất thì đưa chủ dự án quyết (skill `owner-question`).
4. Reviewer không duyệt, không merge thay chủ dự án.
