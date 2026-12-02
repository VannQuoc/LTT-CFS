# Mẫu ghi chú bàn giao (đăng lên issue, Plan 5 §4.6)

Cùng nội dung với entry `docs/ai/WORKLOG.md` của phiên, đầy đủ hơn một chút. Đăng khi kết thúc phiên, dừng giữa chừng hoặc chuyển agent.

```markdown
### Bàn giao · YYYY-MM-DD HH:MM +07:00 · <claude|codex> · <nhánh>

**Đã làm**
- <thay đổi chính> (commit <sha>)

**Chưa làm**
- <việc còn lại theo thứ tự>

**Quyết định và lý do**
- <quyết định> vì <lý do> (ghi ở DECISIONS D-0xx / ADR nếu là quy tắc lâu dài)

**Giả định chưa kiểm chứng**
- <giả định> — kiểm bằng <cách>

**Kiểm tra**
- `<lệnh>` → <kết quả>
- Không chạy: <lệnh> vì <lý do>

**Lệnh để tiếp tục**
- `<lệnh chạy được ngay>`

**Rủi ro**
- <chỗ dễ sai>
```
