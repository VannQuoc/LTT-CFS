# Mẫu issue task (Plan 5 §4.7)

```markdown
## Bối cảnh
<vì sao cần, trỏ tới plan/RFC đã duyệt (đường dẫn + mục)>

## Phạm vi
- Làm: <liệt kê>
- Không làm: <liệt kê, để agent không lan sang việc khác>
- Thư mục được sửa: <ví dụ services/content/src/modules/posts/, packages/contracts/src/content/>

## Hợp đồng liên quan
<DTO, sự kiện, mã lỗi trong packages/contracts; "không" nếu không có>

## Hành vi
- Given <trạng thái> When <hành động> Then <kết quả>
- Lỗi: Given … When … Then <mã lỗi, thông báo>
- Trường hợp biên (Plan 4 §14): <rỗng, quá dài, trùng, đồng thời, bị chặn, hết hạn…>

## Quyền
<cờ quyền cần, ở không gian nào; ai được, ai không>

## Hiệu năng
<ngân sách p95, truy vấn dự kiến, index cần, phân trang; "không đổi" nếu không áp dụng>

## Tiêu chí nghiệm thu
- [ ] <test cụ thể: unit/integration/E2E, tên hành vi>
- [ ] <ảnh chụp 390/1280 sáng/tối nếu có UI>
- [ ] <số đo p95 nếu chạm đường nóng>

## Tài liệu cần đọc
- <docs/plan/0x-….md §y>
- <services/<svc>/AGENTS.md>
- <ADR-00zz>

## Phụ thuộc
<chờ #n; hoặc "không">
```
