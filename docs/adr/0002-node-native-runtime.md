# ADR-0002 · Node.js và module native trên Linux

**Trạng thái:** Đề xuất (chờ chủ dự án duyệt trong PR nửa hai của P0).

Plan 5 P0 yêu cầu thử Node 26 trên Debian Bookworm/glibc trước khi chốt runtime. Workflow `ops` build và chạy `ops/images/native-smoke.dockerfile` trên GitHub Actions Linux x86-64. Các phụ thuộc thử nghiệm chỉ nằm trong image smoke.

| Thành phần thử | Phiên bản | Phép thử |
|---|---|---|
| Node.js / Debian | 26.4.0 / Trixie slim (glibc 2.41) | Runtime cùng nền với image service |
| uWebSockets.js | 20.72.0 | Mở listener và gọi HTTP |
| sharp | 0.34.5 | Sinh PNG và đọc metadata |
| argon2 | 0.44.0 | Băm và xác minh |
| ONNX Runtime | 1.23.2 | Chạy mô hình Identity với CPU |

## Kết quả

- Lượt CI đầu (02/12/2026, commit `8257a98`, [job native](https://github.com/VannQuoc/LTT-CFS/actions/runs/46925265911/job/143618133376)) trên `node:26.4.0-bookworm-slim`: build image đạt, chạy smoke lỗi.
- Nguyên nhân: binary Linux x64 của uWebSockets.js 20.72.0 đòi `GLIBC_2.38` cho mọi ABI có trong gói (127, 137, 147, tức Node 22, 24, 26), Bookworm chỉ có glibc 2.36. Lùi bản Node không giải quyết được. Các module khác đòi thấp hơn: argon2 `GLIBC_2.34`, ONNX Runtime `GLIBC_2.27`.
- Quyết định đề xuất: đổi nền image service và image smoke sang `node:26.4.0-trixie-slim` (Debian 13, glibc 2.41). Vẫn đúng ý Plan 3 §7 (image glibc slim cho module native), chỉ khác tên bản Debian ghi trong plan. Ảnh PostgreSQL giữ nguyên.

## Điều kiện chốt

Đính kèm URL lượt CI, nền tảng/phiên bản thực tế và lỗi nếu có. Đối chiếu phiên bản ổn định của Node, NestJS và Next.js trước khi chốt. Nếu một module chưa hỗ trợ Node 26, thử bản Node ổn định trước đó theo Plan 5 và cập nhật ADR bằng kết quả chạy.
