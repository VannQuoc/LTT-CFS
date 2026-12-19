# API Media — đọc asset theo lô (A3)

```http
GET /api/media/assets?ids=01900000-0000-7000-8000-000000000001,01900000-0000-7000-8000-000000000002
Authorization: Bearer <access_token>
```

```json
{
  "items": [
    {
      "id": "01900000-0000-7000-8000-000000000001",
      "state": "queued",
      "scanStatus": "pending",
      "blurhash": null,
      "variants": []
    }
  ]
}
```

Mỗi item có cùng DTO và quy tắc cấp URL với `GET /api/media/assets/:id`. Cần phiên đăng nhập, cờ `OWN_SESSION`; Gateway chuyển phiên xuống Media, không nhận `ownerId` từ client. Truy vấn một lần theo danh sách UUID, giữ thứ tự đầu vào và bỏ trùng. ID không tồn tại, không có quyền, đã xoá/hết hạn, ảnh xem một lần hoặc file TKB riêng tư đều bị bỏ qua, không có mục báo lỗi riêng để dò tồn tại. Không có mục xem được trả `{"items":[]}` (200).

`ids` bắt buộc, dạng UUID phân cách bằng dấu phẩy; sai định dạng, tham số lạ hoặc vượt `media.api.assetBatchLimit` trả `p1.invalid_request` (400). Khoá platform mặc định 20, giới hạn validation 1–100; có đầy đủ metadata quản trị, áp dụng ngay. Tính giới hạn trước khi bỏ trùng. Không phiên trả 401, mọi phản hồi dùng `Cache-Control: no-store`.
