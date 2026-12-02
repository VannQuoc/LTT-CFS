# Ma trận gọi nội bộ

<!-- Sinh từ packages/contracts/src/internal-routes.ts bằng pnpm contracts:generate. -->

Cột bên gọi áp dụng cho token dịch vụ. Service đích vẫn kiểm tra quyền của người dùng theo cờ quyền của tuyến.

| Service đích | Tuyến | Cờ quyền | Bên gọi được phép |
|---|---|---|---|
| `sample` | `PUT /internal/v1/records/:id` | `PLATFORM_ADMIN` | — |
| `settings` | `PUT /internal/v1/settings/platform/:key` | `PLATFORM_ADMIN` | `gateway` |
| `settings` | `GET /internal/v1/settings/platform/:key/history` | `PLATFORM_ADMIN` | `gateway` |
| `settings` | `PUT /internal/v1/settings/school/:scopeId/:key` | `MANAGE_SCHOOL_SETTINGS` | `gateway` |
| `settings` | `GET /internal/v1/settings/school/:scopeId/:key/history` | `MANAGE_SCHOOL_SETTINGS` | `gateway` |
| `settings` | `PUT /internal/v1/settings/group/:scopeId/:key` | `MANAGE_GROUP` | `gateway` |
| `settings` | `GET /internal/v1/settings/group/:scopeId/:key/history` | `MANAGE_GROUP` | `gateway` |
