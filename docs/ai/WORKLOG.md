# WORKLOG — nhật ký phiên làm việc

> Mỗi phiên một entry, **mới nhất ở trên cùng**, tối đa 30 entry (cũ hơn thì `node tools/agent-kit/ai-docs.mjs archive` dời sang `docs/ai/worklog/YYYY-MM.md`).
> Ghi trạng thái thật, ngắn: đã chạy lệnh gì, kết quả gì, còn gì. Không kể lể quá trình. `handoff-end` chèn entry; `ai-docs.mjs check` kiểm tra định dạng.
>
> Mẫu (giờ Việt Nam; agent là claude, codex hoặc người):
>
> ```
> ## 2026-12-02 14:30 +07:00 · codex · feat/content/42-tao-bai-viet
> - **Task**: #42 tạo bài viết (một dòng)
> - **Đã làm**: những thay đổi chính, SHA nếu đã commit
> - **Kiểm tra**: lệnh đã chạy → kết quả; bước bỏ qua và lý do
> - **Quyết định**: (nếu có) quyết định mới và nơi ghi (DECISIONS D-0xx, ADR)
> - **Tiếp theo**: việc kế tiếp và lệnh để bắt đầu
> - **Rủi ro**: (nếu có) giả định chưa kiểm chứng, chỗ dễ sai
> ```

## 2026-12-02 15:05 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: ghi chốt câu T1 (font hiển thị); dọn ACTIVE_TASK sau khi PR #2 merge
- **Đã làm**: chủ dự án giữ đề xuất: Tròn `ui-rounded`/Nunito, Viết tay Patrick Hand, Nổi bật Fraunces; cập nhật README, Plan 2 §3.2 và §15, ra-soat-v0.5; xoá mục ACTIVE_TASK của nhánh vì PR #2 (kit v1.0) đã merge
- **Kiểm tra**: `node tools/agent-kit/check.mjs` → Kit đạt
- **Tiếp theo**: chủ dự án đổi nhánh mặc định của repo sang `main`; chuẩn bị P0

## 2026-12-02 14:35 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: thử chéo kit trên máy Windows của chủ dự án; sửa góp ý Codex review PR #2
- **Đã làm**: lệnh hook và MCP của Codex tìm gốc repo qua `node -e` (lib/bootstrap.mjs, check.mjs kiểm tra); Postgres MCP chỉ nhận role `agent_ro`/`agent_ro_<tên>`; doctor hết cảnh báo DEP0190 trên Node 26; test merge driver ép LF
- **Kiểm tra**: Windows: doctor, check, 28/28 test đạt; `codex exec` ở gốc thấy AGENTS.md, skill, hook, Context7, Playwright; ở `docs/` hook và Playwright hỏng (đã tái hiện lỗi MODULE_NOT_FOUND); đoạn bootstrap chạy được ở cmd, PowerShell 5.1, Git Bash; Claude nạp 9 skill, hook SessionStart thành công. Linux: check đạt, 30/30 test
- **Tiếp theo**: CI của PR #2; trả lời 2 góp ý của Codex trên PR; chủ dự án cài uv, Serena, đặt CONTEXT7_API_KEY
- **Rủi ro**: Codex không in lỗi của hook nên shell chạy hook trên Windows chưa xác định; bootstrap không phụ thuộc shell nên không ảnh hưởng

## 2026-12-02 14:01 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: hoàn thiện AI Agent Kit, mở PR
- **Đã làm**: 9 skill, docs/process, test cho script; hook Stop bỏ qua file đã bẩn sẵn trước phiên (so dấu vân tay nội dung); cập nhật Plan 7 §7, Plan 6 §2
- **Kiểm tra**: `node tools/agent-kit/check.mjs` → Kit đạt; `node --test "tools/agent-kit/test/*.test.mjs"` → 28/28; `claude -p` lồng nhau: SessionStart nạp ngữ cảnh, Stop chặn một lần rồi cho dừng; Serena 2.1.0 và Playwright MCP 0.0.86 bắt tay initialize; Postgres từ chối URI không phải localhost. Chưa thử trên Windows
- **Tiếp theo**: CI ubuntu + windows; thử chéo trên máy chủ dự án qua `node tools/agent-kit/doctor.mjs`
- **Rủi ro**: hook của Codex và PostCompact chưa thử thật; Codex cần chủ dự án trust thư mục trước

## 2026-12-02 13:50 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: đóng gói AI Agent Kit (Plan 7) cho Claude Code và Codex
- **Đã làm**: đối chiếu yêu cầu của chủ dự án với tài liệu hiện hành; Codex 0.172.0 phản biện thiết kế D1–D12 trên máy chủ dự án (docs/plan/reviews/codex-cli-agent-kit.md); viết tools/agent-kit, cấu hình MCP, hook, vai, AGENTS.md, CLAUDE.md, docs/ai
- **Kiểm tra**: chưa chạy check (đang viết skill)
- **Quyết định**: D-001, D-002, D-003 trong DECISIONS.md; Beads hoãn tới P1 (D-007, chủ dự án chọn)
- **Tiếp theo**: viết 9 skill và docs/process, test cho script, cập nhật Plan 7, mở PR
- **Rủi ro**: hook của Codex và định dạng PostCompact chưa thử trên Windows
