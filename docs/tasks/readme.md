# Hàng đợi task cho agent (P0 → P3)

> Lập 02/12/2026 theo yêu cầu chủ dự án: Codex làm phần lớn việc code, Claude review và điều phối.
> Nguồn sự thật vẫn là bộ plan v0.5 (`docs/plan/`). File này chỉ xếp thứ tự và cắt việc; mâu thuẫn với plan thì plan thắng, và dừng lại hỏi (skill `owner-question`).

## Nguyên tắc chung cho mọi task

1. **Đầu task:** `$handoff-start`. Đọc các mục plan ghi ở task. Nếu task lớn hơn một PR hợp lý (khoảng ≤ 1.500 dòng code không tính lockfile), dùng skill `write-task-spec` cắt thành task con, ghi thêm vào bảng dưới và làm task con đầu tiên.
2. **Mục tiêu giai đoạn này: chạy ổn cho vài chục người dùng trước**, nhưng **không đổi kiến trúc** đã chốt (microservices, outbox, NATS, registry config/tính năng, phân quyền theo không gian, ẩn danh tách danh tính). Tiết kiệm bằng cách: hồ sơ máy M, mỗi service 1 replica, tính năng tốn tài nguyên để công tắc tắt (quét ảnh nhạy cảm, Turnstile, OTP email…) nhưng vẫn có code và test như plan yêu cầu. Không bỏ test, phân quyền, ẩn danh, bảo mật.
3. **Tạm hoãn (chủ dự án quyết 02/12/2026):** diễn tập sao lưu/khôi phục, diễn tập B2 gián đoạn, diễn tập thay máy và mọi việc cần **thuê VPS theo giờ**, bài nghiệm thu tải trên VPS thuê. Giữ code và runbook đã có, không xoá; ghi "tạm hoãn" trong PR khi tiêu chí plan có nhắc tới.
4. **Mỗi task một nhánh từ `main` mới nhất**, tên theo AGENTS.md §8 (`feat/<service>/<tên-ngắn>`), một PR. Task sau phụ thuộc task trước thì chờ PR trước merge (hoặc tạo nhánh từ nhánh trước và ghi rõ trong PR).
5. **Kiểm tra trước khi xong:** `npx -y pnpm@10.32.1 install --frozen-lockfile`, `npx -y pnpm@10.32.1 turbo run lint typecheck test build`, `npx -y pnpm@10.32.1 test:arch`, `npx -y pnpm@10.32.1 contracts:check`, `node tools/agent-kit/check.mjs`. Test tích hợp cần Docker chạy trên CI.
6. **Thư viện:** chỉ thư viện plan nêu tên hoặc đã duyệt trong `docs/ai/DECISIONS.md`. Cần thêm thì dừng và hỏi.
7. **Cuối task:** `$handoff-end`, đánh dấu ✓ ở bảng dưới kèm SHA hoặc số PR.

## Chạy Codex

Sandbox `workspace-write` của Codex trên Windows **không ghi được git** (worktree dùng `.git` chung ngoài thư mục) và không chạy được test kit cần tiến trình con. Hai cách:
- **Khuyên dùng:** chạy `codex` tương tác trong worktree của task, duyệt lệnh git khi nó hỏi.
- **Không tương tác:** `codex exec -C <worktree> -s workspace-write -c sandbox_workspace_write.network_access=true "Làm task <ID> trong docs/tasks/readme.md"`. Codex để thay đổi chưa commit và ghi commit dự kiến; Claude hoặc chủ dự án commit, chạy `node --test "tools/agent-kit/test/*.test.mjs"` ngoài sandbox, rồi push.

## Bảng task

| ID | Giai đoạn | Việc | Phụ thuộc | Trạng thái |
|---|---|---|---|---|
| T01 | P0 | Soát nốt bước C | — | ✓ |
| T02 | P0 | Token thiết kế + Storybook | — | ✓ PR #7 |
| T03 | P0 | Deploy thật lên VPS (PR nửa hai đã merge: #8) | T01 | ○ (cần chủ dự án) |
| T10 | P1 | `gateway` khung + xác thực token dịch vụ | T01 (PR nửa hai đã merge; không chờ T03) | ○ |
| T10.1 | P1 | Khung chạy độc lập và probe sức khỏe | T01 | ✓ fcf04bd |
| T10.2 | P1 | Hợp đồng định tuyến nội bộ và ma trận bên gọi | T10.1 | ✓ adcbab3 |
| T10.3 | P1 | Ký và kiểm tra token dịch vụ, nguồn khóa NATS KV | T10.2 | ✓ 2523e33 |
| T10.4 | P1 | Caddy, image và stack cho gateway | T10.1 | ✓ |
| T10.5 | P1 | Xác thực access token và thu hồi phiên | T10.3, T11.7 | ✓ |
| T10.6 | P1 | Proxy HTTP theo hợp đồng | T10.2, T10.3, T10.5 | ✓ |
| T10.7 | P1 | Rate limit theo IP/người dùng với Valkey và trần trong process | T10.4, T10.6 | ✓ |
| T10.8 | P1 | Kiểm tra sớm quyền theo không gian và tài khoản đóng vai | T10.6, T12 (cache quyền) | ✓ (chờ review, thay đổi trên `5f127cc`) |
| T11 | P1 | `identity` lõi | T10.3 | ○ |
| T11.1 | P1 | Lõi đăng ký và kiểm tra thông tin xác thực bằng Argon2id | T10.3 | ✓ |
| T11.2 | P1 | Hợp đồng HTTP, sự kiện thu hồi phiên và khóa cấu hình xác thực (đăng ký trùng email không được lộ qua HTTP: trả phản hồi chung, Plan 2 §8 chống dò tài khoản) | T11.1, T10.2 | ✓ |
| T11.3 | P1 | Chống dò mật khẩu trong PostgreSQL và Turnstile | T11.1, T11.2 | ✓ |
| T11.4 | P1 | Mở phiên theo thiết bị và cấp JWT EdDSA | T11.2, T11.3 | ✓ |
| T11.5 | P1 | Xoay refresh token và xử lý dùng lại | T11.4 | ✓ |
| T11.6 | P1 | Danh sách thiết bị và đăng xuất từ xa | T11.4 | ✓ |
| T11.7 | P1 | Nguồn khóa ký và trạng thái thu hồi cho Gateway | T11.4, T11.6 | ✓ |
| T11.8 | P1 | Xác minh email qua OTP | T11.2, T11.3 | ✓ tại worktree `feat/identity/t11-xac-minh`, chờ commit |
| T11.9 | P1 | Đăng nhập và liên kết Google | T11.4 | ✓ tại worktree `feat/identity/t11-google-2fa`, chờ review |
| T11.10 | P1 | Yêu cầu và xác nhận đặt lại mật khẩu | T11.3, T11.6 | ✓ tại worktree `feat/identity/t11-xac-minh`, chờ commit |
| T11.11 | P1 | Xác thực hai bước và xác thực lại cho người có quyền cao | T11.4 | ✓ TOTP tại worktree `feat/identity/t11-google-2fa`, chờ review |
| T11.12 | P1 | Đấu nối đăng ký, đăng nhập qua Gateway và dựng runtime Identity | T11.5, T11.7, T11.8, T11.9, T11.10, T11.11, T10.6, T10.7 | ○ (đã đấu nối, chờ review và staging) |
| T11.13 | P1 | Lệnh cấp quyền quản trị hệ thống ban đầu | T11.11, T11.12 | ✓ trong worktree `feat/content/t13-feed-admin`, chờ review và staging |
| T11.14 | P1 | Yêu cầu và tải bản xuất dữ liệu cá nhân | T11.12 | ◐ đang review |
| T11.15a | P1 | Yêu cầu, huỷ, xoá theo lịch, nhật ký và đối soát JSONL trong Identity | T11.6, T11.12 | ◐ đang review |
| T11.15b | P1 | Consumer xoá, báo hoàn tất, phát lại và cập nhật cấu hình NATS | T11.15a | ◐ đang review |
| T11.15c | P1 | Nhật ký xoá B2 Object Lock, đối soát B2 và diễn tập khôi phục | T11.15b | ◐ đang review |
| T12 | P1 | `community` + phân quyền | T11 | ○ |
| T13 | P1 | `content` + confession + feed | T12 | ○ (feed, bài đăng, quản trị, T13b và backend T13c chờ review và staging) |
| T14 | P1 | `media` | T13 | ○ |
| T15 | P1 | `notification` | T13 | chờ review |
| T16 | P1 | `moderation` | T13 | ○ |
| T17 | P1 | `settings` phần P1 (API cho trang quản trị, YAML) | T12 | ◐ đang review, nhập YAML chờ duyệt phụ thuộc |
| C1 | P1 sớm | `campus`: đánh giá giáo viên, bản đồ tuỳ biến và mục riêng | T11.14, T12, T14, T15, T16, T17 | ◐ triển khai |
| F04a + F11 | P1 | [Backend hồ sơ, xem trước công khai và mã mời đăng ký](../api/profiles-and-guest.md) | T11, T12, T13, T14, C1 | ◐ chờ review |

| T18 | P1 | `web` khung + design system v1 + màn hình tài khoản | T02, T11 | ○ (lát cắt giao diện chờ review) |
| T18.1 | P1 | Màn đăng ký, đăng nhập (form theo hợp đồng identity, chưa nối gateway) | T11.2 | ✓ |
| T18.2 | P1 | Giữ phiên bằng refresh cookie (Web Locks, BroadcastChannel), màn thiết bị đang đăng nhập | T11.6, T18.1 | ✓ |
| T18.4 | P1 | Hiện thử thách Turnstile trong form đăng ký, đăng nhập khi gặp `identity.challenge_required` (khoá `auth.turnstile`, mặc định tắt) | T18.1 | ○ |
| T19 | P1 | `web` feed, bài viết, confession, nhóm, hồ sơ, thông báo | T13, T18 | ○ (lát cắt bảng tin chờ review và đấu API thật) |
| T1A | P1 | `web` mod, cài đặt (dựng từ registry), quản trị hệ thống | T16, T17, T19 | ○ |
| T20 | P2 | `messaging` | P1 xong | ○ |
| T21 | P2 | `realtime` (uWebSockets.js) | T20 | ○ |
| T22 | P2 | `web` nhắn tin + realtime | T21 | ○ |
| T30 | P3 | Story 24 giờ, bài tự xoá, ảnh xem một lần (backend) | P2 xong | ○ |
| T31 | P3 | `web` story và nội dung tạm thời | T30 | ○ |
| T30b | P3 | Bổ sung DTO story và cấu hình trình soạn bài | T30 | ○ |
| T40 | P4 | Thời khoá biểu theo lớp, mẫu CSV, phiên bản và duyệt | P3 | ○ |
| T41 | P4 | Tin chính thức và tin thu thập theo cấu hình trường | T40 | ○ |
| T42 | P4 | Quản trị phiên bản nền và nội dung bản đồ | T40 | ○ |

## Chi tiết từng task

### T01 — Soát nốt bước C (P0)
Commit `88c476a` là bản dở của bước C (Codex hết hạn mức giữa chừng). Đọc Plan 3 §10, §11, §7.10. Soát và hoàn thiện: Alloy → Grafana Cloud (OTLP, header từ secret `grafana_otlp_auth`), luật cảnh báo Telegram (chat `-1001922603443`, secret `telegram_bot_token`), pgBackRest lên B2 (`ltt-pgbackrest-meomeo`, `s3.us-east-005.backblazeb2.com`), tự sinh bí mật nội bộ trong `bootstrap-production` (không sinh đè, không in giá trị). Bí mật bên ngoài đã có trên VPS: `tunnel_token`, `b2_key_id`, `b2_application_key`, `grafana_otlp_auth`, `telegram_bot_token`; `r2_*` cho phép thiếu ở P0. Script diễn tập giữ nguyên nhưng **không chạy** (tạm hoãn). Cập nhật `docs/ai/DECISIONS.md` nếu có quyết định mới. Không tạo nhánh mới: làm tiếp trên `claude/project-thread-xito9a`.

### T02 — Token thiết kế + Storybook (P0)
Plan 2 §2 (checklist chống "AI slop"), §3 (thương hiệu: Xanh đồng phục, Lexend + font hệ thống, màu trạng thái, ba font hiển thị theo vai trò đã chốt), Plan 5 P0 dòng Thiết kế. Package token (CSS variables + TS), chế độ sáng/tối, bảng tham chiếu, Storybook với component nền (Button, Input, Card, Avatar, Badge, Dialog, Toast…) đủ 4 trạng thái. Một bộ icon theo plan. Kiểm 390px và 1280px, sáng/tối, bàn phím bằng Playwright MCP. Làm trên `claude/project-thread-xito9a` (thuộc PR nửa hai).

### T03 — Deploy thật lên VPS (P0)
Cần chủ dự án: mở PR nửa hai, merge, ký tag phát hành bằng khoá `ltt_release` (`git tag -s`), gắn public hostname `lttcfs.xyz` trên Cloudflare khi tunnel Healthy. Agent: chạy `ops/hosts/linux/bootstrap.sh` qua `ssh ltt-vps-ts` (Tailscale `100.64.172.30`; giữ console nhà cung cấp mở, chỉ đóng cổng 22 công khai sau khi SSH qua Tailscale chạy), `verify.sh`, `bootstrap-production` bước 1–10 (bước 5 sao lưu đầu tiên vẫn chạy, chỉ hoãn diễn tập), cài deploy agent, nhận bản theo manifest, smoke test qua Tailscale rồi qua tên miền, xác nhận trace trên Grafana Cloud và cảnh báo Telegram khi tắt thử một service. Ghi kết quả vào runbook và PR.

### T10 — `gateway` (P1)
T03 làm sau khi T10.1–T10.4 merge (PR #9) để bản phát hành đầu tiên có gateway. T10 hoàn tất khi đủ các task con. T11 cung cấp khóa và thông tin thu hồi phiên cho T10.5. T12 cung cấp cache quyền cho T10.8.

#### T10.1 — Khung gateway

- **Bối cảnh** — Tạo tiến trình gateway theo Plan 1 §3 và Plan 3 §2–3, §7.5 từ mẫu vàng.
- **Phạm vi** — Sinh khung bằng `node tools/generators/new-service.mjs gateway`. Dùng bootstrap và cấu hình HTTP chung. Thư mục sửa gồm `services/gateway/`, lockfile và tài liệu task/bàn giao. Định tuyến, token, rate limit, cache quyền, Caddy và Swarm thuộc các task sau.
- **Hợp đồng** — Dùng hai probe của `service-kit`. Hợp đồng nghiệp vụ thuộc T10.2 trở đi.
- **Hành vi** — Khi cấu hình hợp lệ và app đã khởi tạo, hai probe trả 200. Khi cấu hình HTTP thiếu hoặc sai, tiến trình thoát lỗi. Khi gọi đường API chưa đăng ký, trả 404.
- **Quyền** — Hai probe vận hành mang cờ `PUBLIC`. Khung chưa đăng ký endpoint nghiệp vụ.
- **Hiệu năng** — Hai probe xử lý tại chỗ, không có I/O tới service khác.
- **Nghiệm thu** — Test health, readiness, đường API chưa đăng ký và lỗi cấu hình HTTP. Chạy lint, typecheck, test, build, cổng kiến trúc và kiểm tra registry.
- **Tài liệu** — Plan 1 §3, Plan 3 §2–4, §5.13, §7.5, Plan 4 §4.6 và luật trong `services/sample/agents.md`.
- **Phụ thuộc** — PR #8 (P0 nửa hai), đã merge.

#### Các phần tiếp theo của T10

- **T10.2** (`sensitive`, contracts) — Khai báo tuyến và bên gọi được phép theo Plan 3 §3–4. Sinh ma trận `docs/architecture/internal-calls.md` từ contracts. Kiểm thử khai báo trùng và quyền gọi từng tuyến.
- **T10.3** (`sensitive`, service-kit) — Theo Plan 3 §4.2, ký token riêng cho service đích với hạn 60 giây, kiểm chữ ký bằng khóa công khai từ NATS KV và đối chiếu ma trận bên gọi. Test sai audience, sai chữ ký, hết hạn, xoay khóa và cấu hình quyền NATS.
- **T10.4** (`sensitive`, ops) — Theo Plan 3 §7.5–7.8, dùng image gateway cho hai hồ sơ và chuyển `/api/*` qua Caddy. Render cả hai hồ sơ, kiểm overlay, cổng và probe từ staging.
- **T10.5** (`sensitive`, JWT) — Theo Plan 3 §4.2, kiểm access token EdDSA theo `kid`, nạp danh sách phiên thu hồi và cập nhật qua JetStream. Kiểm tra token đã thu hồi, xoay khóa và tra identity khi luồng thu hồi trễ.
- **T10.6** — Chuyển tiếp tuyến đã khai báo bằng client kiểu từ contracts và `undici` theo Plan 1 §3.4, Plan 3 §3. Test từ chối tuyến chưa khai báo, giữ access token gốc khi có người dùng và gửi token dịch vụ đến đúng đích.
- **T10.7** — Đọc khóa `ratelimit.gateway.*`, giới hạn theo IP từ Tunnel và theo người dùng. Đã kiểm 429 kèm `Retry-After`, request đồng thời, cập nhật config và trần trong process khi Valkey lỗi. Ca tích hợp Valkey chạy trên CI. Đấu nối staging cùng T11.12.
- **T10.8** (`sensitive`, phân quyền) — Theo Plan 3 §4.3 và Plan 4 §4.6, kiểm sớm quyền và `X-Act-As` từ cache của community. Test khác không gian, thu hồi quyền quản lý, cấm đóng vai ở luồng ẩn danh và kiểm tra lại tại service sở hữu dữ liệu.

### T11 — `identity` (P1)
Plan 3 §4.1, §4.2, §5.18; Plan 4 phần identity. Email + mật khẩu (argon2), phiên/thiết bị, refresh token xoay vòng, xoay khoá ký JWT, xác thực hai bước bắt buộc cho admin và mod, quên mật khẩu, xoá tài khoản + nhật ký xoá, tải dữ liệu của tôi. Google, OTP email, Turnstile có code và test, mặc định tắt bằng khoá tính năng. Lệnh `grant-platform-admin` (bước 12 của bootstrap-production).

PR chung T11.1–T11.3 dùng base `feat/gateway/t10-khung` tại `1aa6322` và cần review vùng `sensitive`.

#### T11.1 — Lõi thông tin xác thực email

- **Bối cảnh** — Tạo và xác minh thông tin xác thực của tài khoản trong Identity theo Plan 3 §4.1.
- **Phạm vi** — `services/identity/`, lockfile, bước chạy test tích hợp trong CI và tài liệu task/bàn giao. Bao gồm lưu tài khoản mới trong PostgreSQL, chuẩn hóa email, chính sách mật khẩu và một hàng đợi Argon2id dùng chung cho băm lẫn kiểm tra. Đây là module nội bộ với cổng chính sách bắt buộc. Phiên, adapter chống dò, HTTP và tích hợp Gateway nằm ở các task sau.
- **Hợp đồng** — Cổng kho thông tin xác thực, chính sách trước khi băm và ghi nhận đăng nhập sai thuộc Identity. Hợp đồng liên service thuộc T11.2.
- **Hành vi** — Given chính sách cho phép và dữ liệu hợp lệ, when đăng ký, then tạo một tài khoản và chỉ lưu bản băm mật khẩu. Given cùng một email được gửi đồng thời, when lưu, then ràng buộc DB chỉ cho một bản ghi. Given email lạ hoặc mật khẩu sai, when xác minh, then dùng cùng mã lỗi và vẫn thực hiện một lượt Argon2id. Given cổng chống lạm dụng lỗi hoặc hàng đợi đầy, when yêu cầu băm, then từ chối và trả lỗi an toàn.
- **Quyền** — Module nội bộ. Cổng chính sách phải cho phép từng thao tác trước khi truy cập đường băm.
- **Hiệu năng** — Một truy vấn theo chỉ mục email khi xác minh, một lệnh insert khi đăng ký. Mỗi lượt Argon2id dùng 64 MiB, tối đa hai lượt theo `auth.hash.maxConcurrent`. Sức chứa hàng đợi và thời gian thử lại lấy từ cấu hình.
- **Nghiệm thu** — Kiểm Argon2id thật, email trùng đồng thời, lỗi đăng nhập đồng nhất, cổng chính sách lỗi, quá tải và giải phóng suất băm. Kiểm mã trả về khi adapter lỗi có chứa email hoặc dữ liệu SQL.
- **Tài liệu và phụ thuộc** — Plan 3 §4.1, §13; Plan 4 §5, §14.1; D-005; ADR-0002; `services/identity/agents.md`. Chờ T10.3.

#### Các phần tiếp theo của T11

Mọi phần dưới đây mang nhãn `sensitive`. Các task dùng đường đọc có xác thực kiểm quyền ở Identity và chỉ lấy dữ liệu của chủ tài khoản. Các tuyến trước đăng nhập giới hạn tần suất theo Plan 3 §5.13. T11.2 khai báo hợp đồng trước khi Identity cung cấp và Gateway sử dụng.

- **T11.2** · `packages/contracts/` · Plan 3 §3, §4, §13. Định nghĩa tuyến, quyền gọi, DTO, lỗi, sự kiện `identity.session.revoked.v1` và khóa còn thiếu cho băm, chống dò và token. Kiểm đồng bộ ma trận tuyến, cấu hình và schema sự kiện. Dùng khóa ân hạn theo D-016.
- **T11.3** · `services/identity/` · Plan 3 §4.1, §5.13, Plan 4 §14.1, D-005. Ghi bộ đếm nguyên tử theo tài khoản và nguồn đáng tin cậy, dọn theo chỉ mục, áp dụng chờ tăng dần và Turnstile theo cờ. Kiểm nhiều lần sai đồng thời, mất Valkey, lỗi DB, cờ Turnstile và yêu cầu bị chặn trước khi băm.
- **T11.4** · `services/identity/` · Plan 3 §4.2, Plan 4 §5, §14.1. Khóa theo tài khoản khi mở phiên, đối chiếu phiên bản thông tin xác thực và trạng thái tài khoản trước khi cấp, lưu bản băm refresh token, thu hồi phiên cũ nhất và nối outbox trong cùng giao dịch, ký JWT EdDSA. Kiểm hạn phiên, đổi mật khẩu đồng thời, đăng nhập đồng thời ở trần thiết bị và rollback khi ghi outbox lỗi.
- **T11.5** · `services/identity/` · Plan 3 §4.2. Khóa dòng phiên khi xoay token, mã hóa token kế nhiệm trong khoảng ân hạn, dọn sau hạn và thu hồi cả họ phiên khi dùng lại quá hạn. Kiểm hai lần refresh đồng thời, mất phản hồi, token sai hoặc hết hạn và cookie/Origin tại biên HTTP.
- **T11.6** · `services/identity/` · Plan 3 §4.2. Xem và thu hồi phiên của chính mình. Kiểm chủ sở hữu, gọi lặp, phân trang và tính nguyên tử của outbox.
- **T11.7** · `services/identity/` · Plan 3 §4.2, T10.3. Cấp snapshot và tra cứu phiên thu hồi cho bên gọi được phép, cập nhật JWKS khóa hiện hành và giữ khóa cũ đủ vòng đời token. Kiểm sai bên gọi, xoay khóa và Gateway bắt kịp sự kiện sau gián đoạn.
- **T11.8** · `services/identity/` · Plan 3 §4.1. Gửi, xác nhận và gửi lại OTP theo cờ và cấu hình. Kiểm dùng một lần, hết hạn, hết lượt thử và lỗi gửi thư.
- **T11.9** · `services/identity/` · Plan 3 §4.1, Plan 4 §14.1. Đăng nhập Google và liên kết bằng phiên của tài khoản hiện có, không tự gộp email. Kiểm cờ trường, email trùng, chữ ký ID token, state và nonce. T11.12 nối cookie OIDC, callback, nguồn cờ trường và lịch dọn OIDC.
- **T11.10** · `services/identity/` · Plan 3 §4.1, Plan 6 §4.3. Link một lần và phản hồi yêu cầu đồng nhất. Kiểm hết hạn, hai yêu cầu dùng cùng link và thu hồi mọi phiên sau khi đổi thành công.
- **T11.11** · `services/identity/` · Plan 3 §4.1. TOTP, mã khôi phục và thời điểm xác thực lại theo phiên. Kiểm người chưa bật chỉ có quyền thường, mã dùng một lần và xác thực lại hết hạn. Passkey để hạng mục sau nếu duyệt SimpleWebAuthn.
- **T11.12** · `services/identity/` và các thay đổi đấu nối hạ tầng theo PR riêng · Plan 3 §4.1–4.2, §5.13, §7. Đấu nối qua token dịch vụ, khóa cấu hình/tính năng và xác thực Origin với cookie. Kiểm log đầu cuối, kiểm rate limit, probe, luồng qua Gateway và cờ mặc định môi trường triển khai.
  - Runtime, proxy đăng ký/đăng nhập/refresh/OTP/reset, probe, migration, image, Swarm M/L và smoke staging đã có trong worktree. Đã kiểm auth cục bộ qua Gateway với PostgreSQL và NATS. Cần chạy staging Docker, chốt callback Google với policy trường và xác nhận trạng thái seed VPS trước khi ký bản phát hành.
- **T11.13** · `services/identity/` · Plan 3 §7.10 bước 12. Cấp quyền cho tài khoản đã đăng ký qua lệnh bootstrap quản trị. Kiểm lệnh chạy lặp, tài khoản không tồn tại và chặn quyền cao cho đến khi bật MFA.
  - Đã có lệnh cấp/thu qua Tailscale, thu hồi phiên khi cờ đổi, `/api/identity/me` và kiểm MFA trước các tuyến quản trị. Xem [runbook Content](../../ops/runbooks/content.md).
- **T11.14** · Plan 3 §5.18. Identity và sáu service thu thập JSON qua NATS, gộp ZIP và gửi thư qua transport Identity. Gateway kiểm phiên mới và quyền sở hữu trước khi chuyển hướng. Xem [API](../api/data-export.md) và [runbook](../../ops/runbooks/data-export.md).
- **T11.15a** · `services/identity/`, `services/gateway/` · Plan 3 §5.18, Plan 4 §14.1 và §15. Yêu cầu, huỷ, thực thi xoá, phát sự kiện qua outbox và đối soát JSONL sau khôi phục.
- **T11.15b** · Consumer xoá trong Content và Community, báo hoàn tất qua outbox, đối soát và phát lại từ Identity, cập nhật JetStream và ACL bằng `apply-nats`.
- **T11.15c** · Ghi nhật ký vào bucket B2 `ops-erasure` có Object Lock, đối soát đọc từ B2 và diễn tập khôi phục. Đã thêm kiểm tra PostgreSQL với nguồn B2 giả lập. Chủ dự án cấp khoá B2 và diễn tập thật theo `ops/runbooks/erasure.md`.

**Khóa ân hạn cho T11.5.** Dùng `auth.session.refreshGraceSeconds` theo D-016.

### T12 — `community` + phân quyền (P1)
Plan 3 §4.3; Plan 4 phần community. Hồ sơ, loại tài khoản + năng lực, nhóm (trường/khối/lớp/CLB), không gian, role/tag/huy hiệu/ghi đè quyền (gồm `MANAGE_SCHOOL_SETTINGS`), theo dõi/bạn bè/chặn. Bộ test ma trận role × quyền × không gian đạt 100%. Seed bước 11 của bootstrap-production.

- **T12.1** (đang review) — khung dịch vụ, registry cờ quyền, bộ tính quyền và schema nhóm/vai trò.
- **T12.2** (đang review) — tài khoản cá nhân/tổ chức, hồ sơ, `AccountTypeRegistry`, người quản lý trang.
- **T12.3** — nhóm, không gian mặc định, tham gia, yêu cầu tham gia và lời mời (đang review).
- **T12.4** — vai trò, ghi đè, không gian, thành viên, tag, huy hiệu và nhật ký theo thứ bậc (đang review).
- **T12.5** — theo dõi, bạn bè, chặn và tắt tiếng (đang review).
- **T12.6** — đang review. Trigger ghi sự kiện đổi quyền và khoá người xem vào outbox. Community cung cấp hai tuyến `SERVICE` để tính quyền và khoá người xem theo yêu cầu.
- **T12.7a** — đang review. Stack, secret, phát hành và seed bootstrap bước 11. Community được publish hai subject vào stream `EVENTS`.
- **T12.7b** — đang review. Gateway mở API Community cho phiên người dùng và quản trị hệ thống.
- **T12 còn lại** — xử lý `X-Act-As` trong task đăng bài với tư cách trang ở Content, và consumer cập nhật cache quyền, khoá người xem ở Gateway.

### T13 — `content` (P1)
Plan 3 §5.1, §5.2, §5.3. Bài viết, bình luận 2 cấp, cảm xúc, confession (đăng ngay + tách danh tính: không lộ người đăng ở API, sự kiện, thông báo, log), feed fan-out khi đọc + audience keys, số đếm gộp ghi. Test chống lộ danh tính ẩn danh.

- Lát cắt [P1 feed và quản trị](../api/p1-slice.md) đã có trong worktree. T13b thêm [phạm vi bài viết, audience keys, số #CFS và UUID công khai](../api/content-audiences.md). Còn confession theo lịch và các luồng sự kiện ngoài T13b.
- T13c thêm [hashtag, bài đã lưu và tìm kiếm](../api/content-discovery.md). Tích hợp giao diện và các phần F02 ngoài lát cắt này theo phạm vi riêng.
- Bình luận 2 cấp, biệt danh ẩn danh (C3) và cảm xúc (C4) đã có trên nhánh `claude/project-thread-jvl8wf`.

### T14 — `media` (P1)
Plan 3 §5.11, §5.16. Upload trực tiếp R2 (cần chủ dự án tạo bucket R2 và nạp `r2_*`), hai bucket công khai/riêng tư, xử lý ảnh (sharp), xoá EXIF, quét ảnh nhạy cảm có code và test, **tắt trên production ở hồ sơ M**, xoá cache CDN khi xoá ảnh.

### T15 — `notification` (P1)
Plan 3 §5.12. Trong app, Web Push, email; cài đặt theo loại; email dội và List-Unsubscribe. Staging chỉ gửi tới danh sách cho phép (khoá `ops.outboundEmail`/`ops.outboundPush` đã ép tắt ở staging).

- **T15a** — Trong app, Web Push VAPID cho kết quả báo cáo, xoá tài khoản và stack tuỳ chọn theo manifest. Xem [API Notification](../api/notification.md) và [runbook](../../ops/runbooks/notification.md).
- **T15b** — Sự kiện còn thiếu. Đồng bộ `pts`, presence và WebSocket theo P2.

- **T15c — Chờ review.** Nhắc tài khoản cá nhân trong bài viết và bình luận, thông báo trong app và xoá liên kết theo sự kiện xoá tài khoản. `MENTION_EVERYONE` ngoài phạm vi vì chưa có tuyến đăng bài trong không gian nhóm.
- **T15d — Chờ review.** Email theo loại, giờ yên lặng, webhook dội/thư rác, hủy nhận một chạm và cài đặt F09. Xem [API email thông báo](../api/notification-email.md) và [runbook Identity](../../ops/runbooks/identity-email.md).

### T16 — `moderation` (P1)
Plan 3 §5.17. Báo cáo gộp thành hồ sơ, giữ bằng chứng, hàng đợi, xử lý theo bậc, kháng nghị, hàng đợi ảnh nhạy cảm, nhật ký kiểm toán.

- **T16a — Đang review.** Nhận báo cáo, ghim bằng chứng, xử lý theo cấp, kháng nghị, kiểm toán, xoá dữ liệu người báo cáo và mở API qua Gateway. Phạm vi `NULL` của bài P1 do cấp hệ thống xử lý tạm thời. Xem [API kiểm duyệt](../api/moderation.md).
- **T16b — Đang review.** Stack Moderation tuỳ chọn theo manifest, role DB riêng, secrets, ACL NATS, consumer Content và cấp phát theo [runbook Moderation](../../ops/runbooks/moderation.md). Hàng đợi ảnh nhạy cảm và sao chép tệp bằng chứng cần T14, thông báo cần T15.

### T17 — `settings` phần P1
Plan 3 §13.4, §13.5; Plan 2 §8.11. API cho trang quản trị Config, tính năng bốn cấp, tình trạng hệ thống, lịch sử, xuất/nhập YAML; chuyển xác thực từ bearer vận hành sang JWT + cờ quyền khi `identity`/`gateway` đã có. Chuyển kiểm tra chéo ngưỡng quét ảnh trong `pg-settings.ts` thành ràng buộc khai báo trong registry (góp ý review PR 6).

API JWT, kiểm quyền theo không gian, thay đổi theo phiên bản, lịch sử, tình trạng, xuất YAML, cài đặt cá nhân và xoá xuyên service đã có trong worktree. Chờ chủ dự án duyệt dùng `yaml@2.9.1` đã khoá dưới dạng phụ thuộc gián tiếp để làm phần nhập, bảng `import_jobs` và nghiệm thu round trip.

### C1 — Campus thí điểm

- Đánh giá giáo viên, bản đồ quán, hàng đợi đóng góp và danh sách riêng. Bật theo trường.
- Nhập giáo viên bằng JSON UTF-8, mỗi hàng có `externalKey`, `name`, `subject`. Xem [API Campus](../api/campus.md) và [runbook](../../ops/runbooks/campus.md).
- Tin trường, thời khoá biểu và crawler giữ lịch P4 theo D-049.


### T18 — `web` khung (P1)
Plan 2 (toàn bộ phần web), Next.js theo phiên bản đã kiểm ở P0. Khung app, design system v1 từ T02, màn hình đăng ký/đăng nhập/2FA/phiên/thiết bị/xoá tài khoản. 390px và 1280px, sáng/tối, bàn phím; Playwright Test cho luồng chính.

- **T18.3** ✓ — Đóng gói Next.js standalone, triển khai `web` trên mạng edge sau Caddy ở cả hồ sơ M/L. Đưa digest web vào phát hành và rollback, chạy smoke và Trivy trong CI (Plan 2 §10–§14, Plan 3 §7 và §9).
- **Lát cắt giao diện** — Trang khách, tải trang, đăng nhập/đăng ký, khung bảng tin, tài khoản, sáng/tối và SEO đã có ở `d522767`.
- **Giao diện tuỳ chỉnh** — Chọn chế độ, màu nhấn, font tiêu đề và cỡ chữ ở `/settings/appearance`. Playwright đã kiểm 390 px và 1280 px sáng/tối. Còn nghiệm thu đồng bộ tài khoản với Identity thật.

### T19 — `web` lõi xã hội (P1)
Plan 2 các màn feed, bài viết, confession, nhóm, hồ sơ, thông báo. 4 trạng thái mỗi màn, câu chữ theo bảng thuật ngữ.

- **Lát cắt bảng tin** — Cuộn theo cursor, soạn bài thường/ẩn danh, cập nhật lạc quan và xoá bài mình. Trang quản trị tối thiểu đi cùng lát cắt. Dùng client theo [hợp đồng tạm P1](../api/p1-slice.md). Dữ liệu thử chỉ bật khi chạy Next ở dev với `NEXT_PUBLIC_LTT_FIXTURES=1`. Còn nghiệm thu Gateway/backend thật. Nhóm, hồ sơ và thông báo vẫn thuộc phần sau của T19.

### T1A — `web` quản trị (P1)
Plan 2 §8.11 và các màn mod, cài đặt dựng từ registry, quản trị hệ thống.

### T20 — `messaging` (P2)
Plan 3 §5.5. 1-1, nhóm, seq, đã nhận/đã xem gộp ghi, thu hồi, ảnh, yêu cầu tin nhắn từ người lạ, push khi offline.

### T21 — `realtime` (P2)
Plan 3 §5.6. uWebSockets.js, đăng ký presence theo màn hình, đang gõ, đồng bộ `pts`, vòng đời phiên WebSocket đúng bảng §5.6. Đo RAM chi phí biên mỗi kết nối (≤ 10 KB) bằng script trong repo; bài k6 500 người dùng trên VPS thuê **tạm hoãn**.

### T22 — `web` nhắn tin (P2)
Plan 2 các màn nhắn tin; test mất mạng/đổi mạng không mất, không trùng tin.

### T30 — Nội dung tạm thời (P3)
Plan 3 §5.4; Plan 2 §8.6. Story 24 giờ (ảnh/video ngắn, người xem, bạn thân, 4 kiểu chữ), bài tự xoá, ảnh xem một lần. Test tự động: hết hạn là không lấy được qua API/URL; xoá thật trong 2 giờ, trừ bản giữ làm bằng chứng.

### T31 — `web` story (P3)
Plan 2 §8.6 và màn story, bài tự xoá, ảnh xem một lần.
