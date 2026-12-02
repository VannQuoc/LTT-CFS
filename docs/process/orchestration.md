# Điều phối Claude Code và Codex

> Bổ sung cho Plan 5 §4 (vai, kênh giao tiếp, cổng duyệt, WIP). Tài liệu này nói **cách hai agent làm chung trong repo** mà không giẫm lên nhau.
> Luật tóm tắt nằm ở `AGENTS.md` mục 8; skill thực hiện: `parallel-worktree`, `cross-review`, `spec-first`, `handoff-start`, `handoff-end`.

## 1. Luật cứng

1. **Một working tree, một agent ghi.** Không bao giờ để Claude Code và Codex cùng sửa một thư mục làm việc cùng lúc: hai bên sẽ ghi đè thay đổi chưa commit của nhau và làm hỏng diff. Reviewer chỉ đọc vẫn nên đọc ở checkout sạch tại đúng SHA cần review.
2. **Mọi thứ cần bàn giao đều nằm trong repo hoặc issue.** Không dựa vào trí nhớ của agent hay lịch sử trò chuyện. Thay đổi chưa commit không đi theo khi chuyển máy hay clone mới.
3. **Đổi agent là một lần bàn giao**: agent cũ chạy `handoff-end`, agent mới chạy `handoff-start`, kể cả khi cùng một nhánh trên cùng một máy.
4. **Review luôn chéo model** trước khi chủ dự án review (Plan 6 §4.1).
5. **Agent không tự merge, không tự duyệt, không ký tag** (Plan 5 §4.5).

## 2. Chọn mô hình phối hợp

| Tình huống | Mô hình | Skill |
|---|---|---|
| Hai task độc lập, muốn xong nhanh | Song song bằng git worktree | `parallel-worktree` |
| Một task, muốn bắt điểm mù của một model | Implementer → reviewer khác model | `cross-review`, `review-pr` |
| Task có tiêu chí rõ, dễ bị "lách test" (phân quyền, ẩn danh, tính tiền, đồng bộ) | Spec-first: A viết test fail, B viết code | `spec-first` |
| Một agent bị kẹt (3 lần cùng lỗi) | Bàn giao cho model kia trên cùng nhánh | `handoff-end` → `handoff-start` |

Các mô hình kết hợp được: song song hai worktree, mỗi PR vẫn review chéo; spec-first rồi review chéo.

## 3. Song song bằng git worktree

```
repo chính (main, sạch)          ../ltt-42-tao-bai  (feat/content/42-tao-bai, Codex)
                                 ../ltt-57-man-feed (feat/web/57-man-feed,   Claude)
```

- Tạo, cô lập cổng và DB, ghép lại, dọn: skill `parallel-worktree`.
- Phân công mặc định (Plan 5 §4.1): Codex phần lớn backend; Claude frontend, thiết kế, tài liệu, điều phối. Điều chỉnh theo số đo ở Plan 5 §4.9.
- Không giao hai task cùng sửa một module; vùng chung chỉ một PR mở cùng lúc (Plan 5 §4.8).
- `docs/ai/ACTIVE_TASK.md` mỗi nhánh một mục; `WORKLOG.md` mỗi phiên một entry. Rebase PR thứ hai mà xung đột ở `docs/ai/*` thì `node tools/agent-kit/ai-docs.mjs resolve` (gộp theo mục, giữ đủ entry của hai bên). Đăng ký `node tools/agent-kit/ai-docs.mjs install-driver` một lần thì git tự gộp khi rebase cục bộ. GitHub không chạy merge driver, nên xung đột hiện trên PR phải rebase ở máy.

## 4. Implementer → reviewer khác model

```
Implementer (worktree riêng)               Reviewer (chỉ đọc, checkout sạch tại head)
 code + test → tự kiểm tra (Plan 6 §3)
 handoff-end, commit, PR draft, CI xanh  →  review-pr theo checklist, chạy lại kiểm tra
 sửa từng nhận xét, trả lời              ←  nhận xét có file:dòng, mức, lý do
 (tối đa 2 vòng)                         →  kết luận đạt / cần sửa
 Ready → chủ dự án review và merge
```

- Claude viết, Codex review: trong Claude Code dùng plugin `openai/codex-plugin-cc` (`/codex:review --base main`, `/codex:adversarial-review --base main <trọng tâm>`); ngoài Claude Code dùng `codex review --base main` hoặc `codex exec --sandbox read-only` với skill `$review-pr`.
- Codex viết, Claude review: Claude Code ở checkout sạch, `/review-pr`, hoặc subagent `reviewer`.
- Không dùng `/codex:rescue` để review (có thể sửa code). Để tắt review gate của plugin.
- `codex mcp-server` đã bị gỡ (Codex 0.154.0); plugin dùng `codex app-server`.

## 5. Spec-first, test-first

```
Agent A: issue → test cho mọi tiêu chí (fail đúng lý do) → commit "test(...): spec cho #n" → ghi Spec SHA → handoff-end
Agent B: handoff-start → code tới khi test xanh, không sửa test của spec → verify-tests-unchanged.mjs <spec-sha> → PR
Reviewer: kiểm tra test có kiểm chứng thật tiêu chí không, không chỉ kiểm tra code
```

Test trong spec sai thật thì B dừng và hỏi (skill `owner-question`), không tự sửa. Từ P0, CI đối chiếu test với Spec SHA ghi trong PR.

## 6. Bàn giao khi đổi agent trên cùng nhánh

1. Agent cũ: `handoff-end` (kiểm tra, cập nhật ACTIVE_TASK, chèn WORKLOG, DECISIONS nếu cần, commit nếu được phép, ghi chú lên issue).
2. Đóng phiên agent cũ. Kiểm tra `git status` sạch, hoặc thay đổi chưa commit được ghi rõ trong ACTIVE_TASK.
3. Agent mới mở tại gốc worktree đó: `handoff-start`, tóm tắt 5 dòng, rồi làm.

Hook nhắc tự động (`tools/agent-kit/hooks.mjs`): đầu phiên nạp lời nhắc và mục ACTIVE_TASK của nhánh; cuối lượt đầu tiên có thay đổi code mà docs/ai chưa ghi thì nhắc chạy `handoff-end` một lần mỗi phiên; trước và sau khi nén ngữ cảnh thì nhắc ghi bàn giao. Hook chỉ là lưới an toàn: chạy `handoff-end` chủ động khi ngữ cảnh đầy khoảng 60–70%.

## 7. Khi hai agent bất đồng

Tối đa 2 vòng trên PR. Chưa thống nhất thì reviewer viết tóm tắt hai quan điểm kèm đề xuất cho chủ dự án (skill `owner-question`). Quyết định là quy tắc chung thì ghi vào `docs/ai/DECISIONS.md` hoặc kit.
