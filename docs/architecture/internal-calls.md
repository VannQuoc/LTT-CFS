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
| `identity` | `POST /internal/v1/auth/register` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/login` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/refresh` | `REFRESH_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/email/verify` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/email/resend` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/password-reset` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/password-reset/confirm` | `PUBLIC` | `gateway` |
| `identity` | `GET /internal/v1/auth/sessions` | `OWN_SESSION` | `gateway` |
| `identity` | `DELETE /internal/v1/auth/sessions/:sessionId` | `OWN_SESSION` | `gateway` |
| `identity` | `GET /internal/v1/auth/revocations` | `SYSTEM` | `gateway`, `realtime` |
| `identity` | `GET /internal/v1/auth/revocations/:sessionId` | `SYSTEM` | `gateway`, `realtime` |
| `identity` | `POST /internal/v1/auth/google/start` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/google/callback` | `PUBLIC` | `gateway` |
| `identity` | `POST /internal/v1/auth/google/link/start` | `OWN_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/google/link/callback` | `OWN_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/mfa/totp/start` | `OWN_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/mfa/totp/confirm` | `OWN_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/mfa/verify` | `OWN_SESSION` | `gateway` |
| `identity` | `POST /internal/v1/auth/mfa/staff-assurance` | `OWN_SESSION` | `gateway` |
| `content` | `PUT /internal/v1/content/posts/:id/reaction` | `OWN_SESSION` | `gateway` |
| `content` | `DELETE /internal/v1/content/posts/:id/reaction` | `OWN_SESSION` | `gateway` |
| `content` | `PUT /internal/v1/content/comments/:id/reaction` | `OWN_SESSION` | `gateway` |
| `content` | `DELETE /internal/v1/content/comments/:id/reaction` | `OWN_SESSION` | `gateway` |
| `content` | `GET /internal/v1/content/reactions` | `OWN_SESSION` | `gateway` |
| `content` | `GET /internal/v1/content/posts/:id/comments` | `OWN_SESSION` | `gateway` |
| `content` | `POST /internal/v1/content/posts/:id/comments` | `OWN_SESSION` | `gateway` |
| `content` | `GET /internal/v1/content/comments/:id/replies` | `OWN_SESSION` | `gateway` |
| `content` | `DELETE /internal/v1/content/comments/:id` | `OWN_SESSION` | `gateway` |
| `content` | `POST /internal/v1/admin/comments/:id/hide` | `SYSTEM_ADMIN` | `gateway` |
| `content` | `POST /internal/v1/admin/comments/:id/restore` | `SYSTEM_ADMIN` | `gateway` |
| `content` | `GET /internal/v1/content/feed` | `OWN_SESSION` | `gateway` |
| `content` | `POST /internal/v1/content/posts` | `OWN_SESSION` | `gateway` |
| `content` | `DELETE /internal/v1/content/posts/:id` | `OWN_SESSION` | `gateway` |
| `content` | `GET /internal/v1/admin/posts` | `SYSTEM_ADMIN` | `gateway` |
| `content` | `POST /internal/v1/admin/posts/:id/hide` | `SYSTEM_ADMIN` | `gateway` |
| `content` | `POST /internal/v1/admin/posts/:id/restore` | `SYSTEM_ADMIN` | `gateway` |
| `content` | `GET /internal/v1/admin/post-counts` | `SYSTEM_ADMIN` | `gateway` |
| `identity` | `GET /internal/v1/identity/me` | `OWN_SESSION` | `gateway` |
| `identity` | `GET /internal/v1/identity/me/preferences` | `OWN_SESSION` | `gateway` |
| `identity` | `PUT /internal/v1/identity/me/preferences` | `OWN_SESSION` | `gateway` |
| `identity` | `GET /internal/v1/admin/access` | `OWN_SESSION` | `gateway` |
| `identity` | `GET /internal/v1/admin/users` | `SYSTEM_ADMIN` | `gateway` |
| `identity` | `GET /internal/v1/admin/user-count` | `SYSTEM_ADMIN` | `gateway` |
| `identity` | `POST /internal/v1/admin/users/:id/revoke-sessions` | `SYSTEM_ADMIN` | `gateway` |
| `community` | `POST /internal/v1/admin/community/schools` | `SYSTEM_ADMIN` | `gateway` |
| `community` | `POST /internal/v1/community/groups` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/groups/:id` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/groups/:id/spaces` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/groups/:id/join` | `OWN_SESSION` | `gateway` |
| `community` | `DELETE /internal/v1/community/groups/:id/membership` | `OWN_SESSION` | `gateway` |
| `community` | `DELETE /internal/v1/community/groups/:id/join-request` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/groups/:id/join-requests` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/join-requests/:id/approve` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/join-requests/:id/reject` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/groups/:id/invites` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/groups/:id/invites` | `OWN_SESSION` | `gateway` |
| `community` | `DELETE /internal/v1/community/groups/:id/invites/:inviteId` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/invites/:code/accept` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/groups/:id/owner` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/me/account` | `OWN_SESSION` | `gateway` |
| `community` | `PUT /internal/v1/community/me/account` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/accounts/by-handle/:handle` | `OWN_SESSION` | `gateway` |
| `community` | `GET /internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/accounts/:id/managers` | `OWN_SESSION` | `gateway` |
| `community` | `PUT /internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | `gateway` |
| `community` | `DELETE /internal/v1/community/accounts/:id/managers/:userId` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/community/accounts/:id/owner` | `OWN_SESSION` | `gateway` |
| `community` | `POST /internal/v1/admin/community/accounts` | `SYSTEM_ADMIN` | `gateway` |
