---
name: handoff-end
description: "Closes a work session cleanly. It runs the relevant checks, updates this branch's ACTIVE_TASK entry, prepends one WORKLOG entry, adds a DECISIONS entry when the design changed, posts the handoff note to the issue and proposes a clean commit. Use before ending a session, when pausing mid-task, before switching agents, or when context is about 60-70% full (kết thúc phiên, bàn giao, chuyển agent, sắp đầy ngữ cảnh)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/handoff-end/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# handoff-end

Mục tiêu: agent sau (Claude hay Codex, có thể trên máy khác hoặc clone mới) tiếp tục được mà không cần hỏi lại.

## Các bước

1. **Xem trạng thái và mẫu entry:**

   ```
   node .agents/skills/handoff-end/scripts/check.mjs --agent codex    # Claude: --agent claude
   ```

   Script in: nhánh, file phiên này đã đổi, `docs/ai` đã cập nhật chưa, kết quả `ai-docs.mjs check`, và khung entry WORKLOG có sẵn giờ Việt Nam và tên nhánh.
2. **Chạy kiểm tra liên quan** tới phần đã đổi (AGENTS.md mục 4 và 12). Ghi lại đúng lệnh và kết quả. Không chạy được thì ghi lý do. Không nới test để cho xanh.
3. **Cập nhật mục của nhánh trong `docs/ai/ACTIVE_TASK.md`**: Trạng thái, Đã xong (kèm SHA nếu đã commit), Còn lại theo thứ tự, Lệnh tiếp tục chạy được ngay, Cập nhật = giờ hiện tại. PR đã chuyển sang chờ review thì chuyển nội dung vào mô tả PR và xoá mục.
4. **Chèn một entry lên đầu `docs/ai/WORKLOG.md`** theo khung script in ra. Ngắn, trạng thái thật: lệnh đã chạy → kết quả. Quá 30 entry thì chạy `node tools/agent-kit/ai-docs.mjs archive`.
5. **Có thay đổi thiết kế có chủ đích** (chỗ agent khác dễ tưởng là lỗi rồi sửa ngược): thêm mục `D-0xx` cuối `docs/ai/DECISIONS.md`, đủ Ngày, Quyết định, Vì sao, Đừng đảo ngược khi, Nguồn. Quyết định kiến trúc lớn thì đề xuất ADR.
6. **Kiểm tra định dạng:** `node tools/agent-kit/ai-docs.mjs check` phải đạt. Có sửa skill thì `node tools/agent-kit/skills.mjs sync` rồi `node tools/agent-kit/check.mjs`.
7. **Ghi chú bàn giao lên issue** (Plan 5 §4.6) khi có issue và được phép đăng: đã làm, chưa làm, quyết định và lý do, giả định chưa kiểm chứng, lệnh để tiếp tục, rủi ro. Mẫu: `docs/process/handoff-template.md`.
8. **Đề xuất commit sạch:** liệt kê file sẽ commit, message theo Conventional Commits (mô tả tiếng Việt), tách commit nếu lẫn nhiều ý. Không commit file bí mật, file tạm. Chỉ commit hoặc push khi người dùng đã cho phép trong phiên này.
9. Báo cho người dùng 2–3 dòng: trạng thái, việc tiếp theo, rủi ro.

## Lỗi hay gặp

- Viết "đã xong" mà không có lệnh kiểm tra và kết quả.
- Sửa mục ACTIVE_TASK của nhánh khác.
- Chèn entry WORKLOG xuống cuối thay vì lên đầu (check sẽ báo).
- Để lại thay đổi chưa commit mà không ghi trong ACTIVE_TASK; agent sau trên clone mới sẽ không thấy chúng.
