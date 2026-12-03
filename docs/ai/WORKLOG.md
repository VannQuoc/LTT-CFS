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

## 2026-12-03 16:14 +07:00 · codex · feat/web/t19-redesign
- **Task**: Giao diện tuỳ chỉnh theo tài khoản trong lát cắt T18/T19.
- **Đã làm**: Trang `/settings/appearance` cho khách và thành viên, sáu preset AA, font tiêu đề, cỡ chữ, xem trước và khôi phục mặc định. Nối GET/PUT, đồng bộ tab, hoàn tác khi lưu lỗi. Sửa nút liên kết Radix Slot làm trang chủ và trang lỗi hỏng khi render.
- **Kiểm tra**: Install theo lockfile, Turbo lint/typecheck/test/build 12/12, 47 test web, 15 test token, `test:arch` và `contracts:check` đạt. Playwright trên dev kiểm cookie với JavaScript tắt, khách, ưu tiên server sau login, hoàn tác, hai tab, phiên trình duyệt thứ hai và bàn phím. Ảnh 390/1280 px sáng/tối trong `apps/web/.local/appearance-qa/`. Tra Context7 Next.js 16.4.6 (tài liệu 16.4.5), Radix Slot 1.5.0 (tra kiểu và mã gói đã cài).
- **Quyết định**: D-028 dùng cookie tuỳ chọn để render trang ngay lần đầu, ưu tiên lựa chọn theo tài khoản.
- **Tiếp theo**: Claude review và commit thay đổi trên `d522767`. Đối chiếu các ID preset và nghiệm thu GET/PUT khi Identity thật có tuyến preferences.
- **Rủi ro**: Kiểm tra preferences dùng API giả trong Playwright. Cookie ở layout gốc khiến các trang HTML render theo yêu cầu.

## 2026-12-03 15:54 +07:00 · codex · feat/web/t19-redesign
- **Task**: Lát cắt web T18/T19 và quản trị tối thiểu theo hợp đồng P1.
- **Đã làm**: Trang khách, splash và thanh tải, màn tài khoản, khung app sáng/tối, bảng tin, cổng và màn quản trị, trang lỗi, metadata và Open Graph. Dữ liệu thử chỉ bật trong dev. Mọi thay đổi chưa commit.
- **Kiểm tra**: Install theo lockfile, Turbo lint/typecheck/test (39 test web), `test:arch`, `contracts:check` và smoke luồng dữ liệu thử đạt. Next biên dịch được nhưng build dừng ở bước TypeScript với `spawn EPERM`. Preview qua API Next trả 200 cho các route và ảnh Open Graph, 404 cho đường dẫn lạ. Playwright MCP và Chrome bị chặn quyền. Tra Context7 Next.js 16.4.6 (trả tài liệu 16.4.5).
- **Quyết định**: D-027 ghi cách hiển thị confession khi DTO P1 chưa có số thứ tự.
- **Tiếp theo**: Claude review/commit. Chạy build và kiểm tra 390/1280 px sáng/tối, bàn phím ngoài sandbox. Thử với backend thật khi Gateway mở các tuyến P1.
- **Rủi ro**: Chưa có tuyến web công khai cho bước xác thực lại của quản trị. Serena bị chặn truy vấn symbol. Script bàn giao lỗi `spawnSync git EPERM`, đã đọc và ghi trực tiếp.

## 2026-12-03 15:30 +07:00 · claude · docs/ai/production-live
- **Task**: đưa production lên VPS với miền lttcfs.xyz (T03).
- **Đã làm**: sửa các lỗi lộ ra khi bootstrap thật qua PR #21–#29. Mật khẩu Valkey với ioredis 6, ngưỡng đĩa theo hồ sơ (M 35 GB), cờ `swapon`, CA cho pgBackRest, `init: true` cho PostgreSQL (tiến trình archive-async mồ côi làm sập postmaster), `task_container` chọn đúng task, thử lại `stanza-create` khi gặp lỗi khoá [050]. Phát hành lại thành `v0.1.1`. Chủ dự án chạy bootstrap, scale `ltt_cloudflared=2`, bật `ltt-deploy.timer`.
- **Kiểm tra**: bootstrap báo "P0 bootstrap checks passed", 11 service khoẻ, `deploy.sh status` cho active `v0.1.1`. Từ Internet, `https://lttcfs.xyz/healthz`, `/` và `/login` đều trả 200.
- **Tiếp theo**: chủ dự án xoá `/opt/ltt/setup-agent.sh`, xem Grafana và cảnh báo Telegram, xoay các bí mật đã lộ ngày 02/12. Có thể dùng `docker stack deploy --detach=false` để đóng hẳn khe race sau khi cập nhật stack.
- **Rủi ro**: chưa diễn tập khôi phục từ B2 (chủ dự án tạm hoãn).

## 2026-12-03 11:37 +07:00 · codex · feat/identity/t11-dau-noi
- **Task**: T11.12, chạy auth qua Caddy, Gateway và Identity.
- **Đã làm**: Runtime và probe, migration trước khi chạy task bằng release agent, job nền qua config, nguồn IP qua overlay riêng, secrets và ACL, image M/L, release và smoke CI. Tra Context7 cho CIDR của Zod 4.6.7. Các thay đổi nằm trong worktree trên `b0e3ee0`.
- **Kiểm tra**: Turbo lint/typecheck/test/build 40/40, `test:arch`, `contracts:check`, stack M/L, Caddy validate, ShellCheck, kit và ai-docs đạt. Python deploy đạt 12/13, ca SSH ký tag gặp lỗi `ssh-keygen` trong sandbox. Luồng đăng ký, login, refresh, thiết bị và thu hồi qua Caddy cục bộ đạt với PostgreSQL 18.4 và NATS 2.12.4. JetStream xác nhận ACK sự kiện thu hồi.
- **Quyết định**: D-026 cấp hai durable và đổi slot cho Gateway khi đổi digest.
- **Tiếp theo**: Claude review, chạy ops CI và release-staging, xác nhận có cần nâng topology từ VPS đã seed. Chốt callback Google, nguồn trường và adapter mail thật trước khi bật.
- **Rủi ro**: Máy thiếu Docker daemon. Serena bị chặn truy vấn symbol và hai script handoff gặp `spawnSync git EPERM`, đã đọc và ghi thủ công.

## 2026-12-03 11:16 +07:00 · codex · feat/identity/t11-google-2fa
- **Task**: T11.9 và T11.11, Google OIDC, liên kết tài khoản và MFA cho staff.
- **Đã làm**: Thêm state dùng một lần, kiểm ID token RS256 bằng service-kit, PKCE, cờ trường, TOTP AES-256-GCM, mã khôi phục băm, xác thực lại theo phiên và tám tuyến nội bộ. Tái dùng Zod 4.6.7 và service-kit đã có trong workspace. Thay đổi chưa commit trên `fbee743`.
- **Kiểm tra**: pnpm 10.32.1 `turbo run lint typecheck test build` cho identity, contracts và service-kit đạt 14/14. `test:arch`, `contracts:check` và `ai-docs.mjs check` đạt. Năm ca tích hợp đạt trên PostgreSQL 18.4 cục bộ với fixture thay trình khởi động container. Tra Context7 cho Zod 4.6.7.
- **Quyết định**: D-021 ràng buộc luồng OIDC và D-022 lưu mốc MFA theo phiên.
- **Tiếp theo**: Claude review. T11.12 đấu nối runtime và callback Google. T10.8 dùng assurance khi kiểm quyền. Nếu cần passkey, duyệt SimpleWebAuthn trước.
- **Rủi ro**: Chưa chạy Google thật và máy thiếu Docker. Serena bị chặn khi tra symbol. Hai script handoff gặp `spawnSync git EPERM` nên đã đối chiếu và ghi thủ công.

## 2026-12-03 10:54 +07:00 · codex · feat/identity/t11-xac-minh
- **Task**: T11.8 và T11.10, OTP email và đặt lại mật khẩu.
- **Đã làm**: Thêm OTP HMAC, link reset dùng một lần, bộ đếm PostgreSQL, cổng gửi thư, tuyến Gateway trong contracts và thu hồi mọi phiên cùng giao dịch đổi mật khẩu. Thay đổi trong worktree trên `d17e2fc`.
- **Kiểm tra**: Turbo `lint typecheck test build --filter=@ltt/identity --filter=@ltt/contracts` 10/10, `test:arch` và `contracts:check` đạt. Bảy ca tích hợp đạt trên PostgreSQL 18.4 cục bộ với fixture thay trình khởi động container. Context7 tra Zod 4.6.7.
- **Quyết định**: D-020 tách gửi thư reset khỏi phản hồi HTTP, giữ link còn hạn đến khi đổi mật khẩu thành công.
- **Tiếp theo**: Claude review và commit. T11.12 nối đăng ký và Gateway, cờ theo trường, lịch gửi/dọn, mail thật và che log của trang reset.
- **Rủi ro**: Testcontainers thiếu runtime. Serena bị chặn khi tra symbol. Hai script handoff lỗi `spawnSync git EPERM`, đã đối chiếu và ghi bàn giao thủ công.

## 2026-12-03 10:37 +07:00 · codex · feat/web/t18-trien-khai
- **Task**: T18.3, triển khai Next.js standalone.
- **Đã làm**: Image non-root, Swarm chỉ nối edge, Caddy chia tuyến, web digest trong bootstrap và phát hành, smoke và Trivy trong CI. Giữ thay đổi chưa commit.
- **Kiểm tra**: `docker stack config` qua CLI rời đạt production/staging × M/L, `caddy validate` 2.10.2 đạt. Next typegen, TypeScript, ESLint, Prettier, `test-arch`, kiểm tra stack tĩnh, kit và `git diff --check` đạt. Next build qua bước biên dịch rồi gặp spawn EPERM. Deploy unit 11/12 do `ssh-keygen`. Bash bị sandbox chặn. Context7 truy vấn 16.4.6, trả tài liệu 16.4.5. Handoff thực hiện thủ công vì Node gọi Git gặp EPERM.
- **Tiếp theo**: Chạy CI build/smoke/Trivy và Swarm staging trên Linux có Docker daemon. Xác nhận trạng thái seed của T03.
- **Rủi ro**: Manifest mới yêu cầu digest web, nên cần xử lý riêng nếu VPS đã seed manifest trước web. Chưa đo RAM runtime thực tế. Sandbox khoá dữ liệu thử SSH còn trong thư mục ignored `node_modules/ltt-test-341b620c-f45e-4215-99a6-e1cff19ce9ed`.

## 2026-12-03 10:19 +07:00 · codex · feat/gateway/t10-xac-thuc
- **Task**: T10.7 trên nền `11f1262`.
- **Đã làm**: GCRA theo IP và người dùng trong một lệnh Valkey, trần cục bộ IP/người dùng/tổng, config registry và 429 kèm `Retry-After`. Thêm test Gateway và tích hợp Valkey vào CI, sinh lại tài liệu env. Thay đổi nằm trong worktree.
- **Kiểm tra**: pnpm 10.32.1 `install --frozen-lockfile`, `turbo run lint typecheck test build` (40/40, Gateway 15 test), `test:arch` và `contracts:check` đạt. `node tools/agent-kit/check.mjs` đạt. `--filter @ltt/gateway test:integration` dừng vì máy thiếu Docker. Context7 đã tra ioredis 6.1.0. Serena bị chặn khi tra symbol nên đọc tệp trực tiếp.
- **Quyết định**: D-024 ghi thứ tự chạy trần cục bộ và cách tính lượt chung trong Valkey.
- **Tiếp theo**: Chạy test tích hợp Valkey trên CI, review chéo. Commit dự kiến `feat(gateway): giới hạn tần suất theo IP và người dùng`. Đấu nối T10.4 cùng T11.12.
- **Rủi ro**: Xác nhận ngưỡng mặc định trên mạng trường có NAT dùng chung khi chạy staging.

## 2026-12-03 01:04 +07:00 · codex · feat/gateway/t10-xac-thuc
- **Task**: T10.5–T10.6 trên nền T11.4–T11.7 ở `a3e7332`.
- **Đã làm**: Kiểm access token EdDSA theo kid, nạp snapshot và consumer thu hồi, tra Identity khi trễ. Proxy theo contracts, ký token theo đích, giữ bearer và đặt cookie refresh ở biên. Thay đổi nằm trong worktree.
- **Kiểm tra**: Turbo `build typecheck lint test --filter='!@ltt/web'` đạt 36/36. Ba ca tích hợp qua Vitest với NATS 2.12.4 cục bộ đạt. `contracts:check`, `test:arch`, kit, định dạng và `git diff --check` đạt. Cài frozen đầy đủ dừng vì pnpm yêu cầu TTY để thay thư mục phụ thuộc, kiểm `--lockfile-only --frozen-lockfile` đạt. Không có Docker. Script bàn giao gọi Git gặp `EPERM`, đã cập nhật thủ công. Context7 đã tra Node 26.4, NATS.js 3.5.0 và Zod 4.6.7.
- **Quyết định**: D-023 ghi yêu cầu mỗi tiến trình Gateway dùng durable riêng.
- **Tiếp theo**: Review chéo, commit dự kiến `feat(gateway): xác thực phiên và chuyển tiếp theo hợp đồng`. Chốt phần đấu nối T10.4 và chạy staging sau khi có HTTP/outbox Identity ở T11.12.
- **Rủi ro**: Cấu hình staging cần xác minh biên Tunnel/Caddy và tên durable khi cập nhật start-first.

## 2026-12-03 00:48 +07:00 · codex · feat/identity/t11-phien
- **Task**: T11.6–T11.7, thiết bị và nguồn xác thực phiên cho Gateway.
- **Đã làm**: Liệt kê phiên theo chủ sở hữu, thu hồi nguyên tử với outbox và xử lý gọi lặp. Thêm snapshot, tra cứu trực tiếp, JWKS EdDSA theo revision và bộ nhớ thu hồi nhận được sự kiện phát lại. Thay đổi ở worktree trên `8974fa8`.
- **Kiểm tra**: pnpm 10.32.1 `turbo run lint typecheck test build --filter=!@ltt/web --force` đạt 36/36, `contracts:check` và `node tools/test-arch.mjs` đạt. Dùng Vitest với fixture cục bộ, PostgreSQL 18.4 đạt 11 ca và NATS 2.12.4 đạt 2 ca. Tra Context7 cho NATS.js 3.5.0.
- **Quyết định**: D-019 giữ khóa cũ và thời gian snapshot theo trần vòng đời access token.
- **Tiếp theo**: Review chéo, tách commit theo T11.6/T11.7, chạy Testcontainers trên CI. T10.5 đấu nối Gateway, T11.12 đấu nối Identity và quyền NATS runtime.
- **Rủi ro**: Thiếu Docker. Script handoff gọi Git gặp `EPERM` nên đối chiếu thủ công. Serena bị chặn phê duyệt khi tra symbol nên đọc file trực tiếp.

## 2026-12-03 00:36 +07:00 · codex · feat/identity/t11-phien
- **Task**: T11.4–T11.5, mở phiên, ký JWT EdDSA và xoay refresh token.
- **Đã làm**: Thêm migration, khóa tài khoản/dòng phiên và outbox thu hồi. Refresh lưu bản băm SHA-256 và bản mã AES-256-GCM có hạn, thu hồi cả họ khi dùng lại quá hạn, xếp cảnh báo email và kiểm cookie/Origin ở biên HTTP. Thay đổi nằm trong worktree, trên `d3ee590`.
- **Kiểm tra**: Turbo `lint typecheck test build --filter='!@ltt/web'` đạt 36/36. `contracts:check`, `test:arch`, kit, định dạng và `git diff --check` đạt. Tám bài tích hợp phiên đạt trên PostgreSQL 18.4 cục bộ. Kiểm lockfile offline đạt.
- **Quyết định**: D-018 chốt hạn bản mã tại lần xoay. Access JWT dùng `typ=access+jwt` với `sid` và `jti`.
- **Tiếp theo**: Review chéo, tách commit T11.4/T11.5 và mở PR riêng. T11.12 đấu nối HTTP, lịch dọn và gửi mail thật.
- **Rủi ro**: Testcontainers thiếu Docker. Build web, test kit và script handoff gặp `EPERM`. Serena bị chặn khi tra symbol nên đã đọc file trực tiếp. Cài đầy đủ offline bị pnpm từ chối vì store của modules hiện tại khác store trong worktree.

## 2026-12-03 00:21 +07:00 · codex · feat/identity/t11-loi
- **Task**: T11.2–T11.3, hợp đồng Identity và chống dò mật khẩu.
- **Đã làm**: Thêm DTO, quyền gọi, phản hồi đăng ký chung HTTP 202, sự kiện thu hồi và khóa registry. Thêm bộ đếm PostgreSQL, Turnstile và dọn theo lô. Tất cả trong worktree, trên T11.1 `ae6b47d`. Context7 đã tra `zod@4.6.7`.
- **Kiểm tra**: Turbo `lint typecheck test build --filter='!@ltt/web'` 36/36, `contracts:check`, `test:arch`, kit, định dạng và `git diff --check` đạt. Hai bài tích hợp đạt với PostgreSQL 18.4 cục bộ. `--filter @ltt/identity test:integration` thiếu Docker. `--filter @ltt/web build` gặp `spawn EPERM`.
- **Quyết định**: D-016 giữ khóa ân hạn trong registry. D-017 áp dụng Turnstile theo email và IP, thời gian chờ tăng dần theo IP.
- **Tiếp theo**: Review chéo, hai commit T11.2 và T11.3 trong cùng PR T11.1, chạy lại Docker và build web trên CI. T11.12 đấu nối các adapter vào runtime.
- **Rủi ro**: Turnstile đã kiểm bằng phản hồi Siteverify giả lập. Xác nhận widget và bí mật thật khi đấu nối. Script handoff gặp `EPERM` khi gọi Git, đã bàn giao thủ công. Serena bị chặn quyền khi tra symbol.

## 2026-12-03 00:10 +07:00 · codex · feat/identity/t11-loi
- **Task**: T11.1, lõi đăng ký và xác minh thông tin xác thực email.
- **Đã làm**: Chia T11, thêm migration tài khoản, adapter PostgreSQL, hàng đợi Argon2id và cổng chính sách. Thay đổi nằm trong worktree trên base Gateway `1aa6322`. Context7 đã tra `argon2@0.44.0`.
- **Kiểm tra**: pnpm 10.32.1 `install --frozen-lockfile --offline --store-dir .local/pnpm-store`, Turbo `lint typecheck test build --filter='!@ltt/web' --force` (36/36), `contracts:check`, `test:arch`, kit và định dạng đạt. Test tích hợp đạt với PostgreSQL 18.4 cục bộ. Testcontainers cần Docker. Build web toàn workspace dừng ở `spawn EPERM`.
- **Tiếp theo**: Review chéo, commit `feat(identity): thêm lõi xác thực email và mật khẩu`, PR riêng trên `feat/gateway/t10-khung`. Chốt khóa ân hạn cho T11.2 rồi mới làm phần phiên và refresh.
- **Rủi ro**: Script handoff gọi Git bị EPERM và Serena bị chính sách phê duyệt chặn; đã đối chiếu thủ công. CI cần xác nhận build web và luồng Testcontainers.

## 2026-12-02 23:54 +07:00 · codex · feat/gateway/t10-ops
- **Task**: T10.4, image, stack và Caddy cho gateway.
- **Đã làm**: Thêm gateway vào Swarm, manifest theo digest và luồng rollback. Caddy proxy nguyên đường dẫn `/api/*`, gateway ở overlay `edge` và `app`. Hồ sơ M/L chỉ khác tài nguyên. Chưa commit.
- **Kiểm tra**: `docker stack config` đạt production/staging × M/L, không publish cổng. Caddy 2.10.2 validate và smoke với gateway thật qua loopback đạt. ShellCheck, Turbo lọc gateway, `contracts:check`, kiến trúc và kit đạt. Deploy unit 11/12 do `ssh-keygen` bị sandbox chặn. Turbo toàn repo dừng ở web build do spawn EPERM.
- **Tiếp theo**: Commit `feat(ops): triển khai gateway qua Caddy trong Swarm`, mở PR riêng vào `feat/gateway/t10-khung`, chạy CI image và staging trên Linux.
- **Rủi ro**: Thiếu Docker daemon để build image và chạy Swarm staging. Handoff thủ công vì Node gọi Git lỗi EPERM. Nếu T03 đã chọn manifest P0, chủ dự án cần chốt lại bản bootstrap có digest gateway hoặc luồng chuyển tiếp.

## 2026-12-02 23:42 +07:00 · codex · feat/gateway/t10-khung
- **Task**: T10.2 và T10.3, hợp đồng tuyến và token dịch vụ.
- **Đã làm**: Registry, ma trận sinh tự động, ký/xác minh Ed25519 theo audience và bên gọi, đọc JWKS từ NATS KV và ACL cho `settings`. T10.1 đã ở `34d7996`. Thay đổi mới nằm trong worktree theo yêu cầu.
- **Kiểm tra**: pnpm 10.32.1 Turbo `lint typecheck test build --force` đạt 28/28. `contracts:check`, `test:arch`, kit và smoke xoay khóa, ACL trên NATS 2.12.4 chạy trực tiếp đạt. `test:integration` và `tools/check-nats.mjs` bị chặn bởi Docker trong sandbox.
- **Quyết định**: D-015 giữ quy tắc `kid` của bootstrap và đọc đúng mục JWKS hiện hành.
- **Tiếp theo**: Commit T10.2 và T10.3 vào cùng PR T10.1, chạy bộ Docker trên CI Linux.
- **Rủi ro**: Script handoff gọi Git gặp EPERM, đã bàn giao thủ công. Tra Context7 NATS.js 3.5.0, đối chiếu mã package ghim khi cấu hình direct read.

## 2026-12-02 23:31 +07:00 · codex · feat/gateway/t10-khung
- **Task**: T10.1, khung gateway và probe sức khỏe.
- **Đã làm**: Chia T10 theo phụ thuộc. Sinh service bằng `node tools/generators/new-service.mjs gateway`, giữ bootstrap chung và cấu hình HTTP. Chưa commit.
- **Kiểm tra**: pnpm 10.32.1 `install --frozen-lockfile --offline --store-dir D:/.pnpm-store` đạt. Turbo `lint typecheck test build` đạt 28/28, gồm 6 test gateway. `contracts:check`, `test:generator`, `node tools/test-arch.mjs`, `node tools/agent-kit/check.mjs`, `node tools/agent-kit/ai-docs.mjs check` và `git diff --check` đạt. Smoke bản build trả 200/200/404, cấu hình cổng sai thoát mã 1.
- **Tiếp theo**: Commit `feat(gateway): dựng khung HTTP và kiểm tra sức khỏe`, chạy CI Linux, sau đó làm T10.2.
- **Rủi ro**: Ghi chú PR phải nêu nhánh nền `claude/project-thread-xito9a` tại `8257a985d941aad0ef3140aa75d6ff98b3fc8547` còn chờ merge vào main, chủ dự án đã cho phép làm tiếp. Script handoff lỗi khi Node gọi Git (EPERM), đã bàn giao thủ công. Test tích hợp Docker thuộc CI.

## 2026-12-02 22:58 +07:00 · codex · claude/project-thread-xito9a
- **Task**: T01, soát nốt bước C.
- **Đã làm**: Sửa Alloy staging và kiểm OTLP production với secret giả lập. Sửa cảnh báo timeout backup và WAL chờ, thêm tín hiệu Alloy, deploy và container. Kiểm luồng pgBackRest/B2, cập nhật bootstrap và runbook, giữ các thay đổi chưa commit.
- **Kiểm tra**: Frozen install từ cache, Turbo 24/24 không cache, `test:arch`, `contracts:check`, `check-stack`, Docker CLI render M/L và staging M, ShellCheck, Alloy 1.12.2 validate cả hai cấu hình, fixture OTLP/header/sự kiện Docker, định dạng và kit đều đạt. Python deploy 9/10 vì `ssh-keygen`; test kit và script handoff lỗi tiến trình con trong sandbox.
- **Quyết định**: D-014 ghi riêng smoke test và diễn tập khôi phục ban đầu. Bước 5 vẫn chạy backup đầu tiên.
- **Tiếp theo**: Review và commit T01. Chạy CI Linux, sau đó nghiệm thu Grafana Cloud, Telegram và B2 ở T03.
- **Rủi ro**: Máy thiếu Docker daemon/Linux để xác nhận runtime pgBackRest, sinh bí mật và Swarm. Diễn tập tạm hoãn theo chủ dự án.

## 2026-12-02 21:40 +07:00 · claude · feat/ui/design-system
- **Task**: T02, token thiết kế và Storybook, làm song song với Codex (Codex ở `ops/`, nhánh khác).
- **Đã làm**: `packages/design-tokens` sinh `tokens.css`; `apps/web` Next.js 16.4.6, React 19.3.1, Tailwind 4.3.5, Storybook 11.0.1, Phosphor 2.1.10, Radix Slot 1.5.0; bảng tham chiếu và 6 component nền có story.
- **Kiểm tra**: turbo lint/typecheck/test/build 32/32, `test:arch`, kit đạt; xem bảng tham chiếu ở 375 px chế độ tối bằng trình duyệt.
- **Tiếp theo**: chủ dự án duyệt ảnh chụp; T18 dựng màn hình P1 trên bộ component này.
- **Rủi ro**: chưa có ESLint cho TSX.

## 2026-12-02 20:50 +07:00 · claude · claude/project-thread-xito9a
- **Task**: Điều phối P0 nửa hai; Codex hết hạn mức giữa bước C.
- **Đã làm**: Review và commit bước A, B; lưu tạm bước C (`88c476a`). Đưa VPS vào tailnet. Viết hàng đợi task cho Codex P0 → P3 ở `docs/tasks/`.
- **Kiểm tra**: turbo lint/typecheck/test/build, `test:arch`, kit, `check-stack` đạt trên Windows. Bước C chưa kiểm trên VPS.
- **Tiếp theo**: Codex chạy `docs/tasks/readme.md` từ T01 khi có hạn mức lại (sau 22:44 ngày 02/12).
- **Rủi ro**: Sandbox Windows của Codex không ghi được git; xem mục "Chạy Codex" trong `docs/tasks/readme.md`.

## 2026-12-02 19:40 +07:00 · codex · claude/project-thread-xito9a
- **Task**: Sửa review UFW bước A và triển khai phát hành, deploy agent, staging cho P0 bước B.
- **Đã làm**: Dọn luật SSH ALLOW/LIMIT IPv4 và IPv6 sau khi xác minh Tailscale. GHCR build theo đầu vào thay đổi, kiểm chứng artifact và staging bằng digest. Agent xác minh tag ngoài repo, ghi tiến độ schema, giữ khoá chung và quay lui cả lượt nếu rollout/smoke lỗi.
- **Kiểm tra**: Frozen install, Turbo 24/24 không cache, `test:arch`, kit, ShellCheck, YAML và render production M/L cùng staging M đạt. 9 ca Python đạt. Windows chặn OpenSSH tạo khóa trong sandbox và Git Bash không khởi động được. Máy thiếu daemon Docker.
- **Quyết định**: D-013 ghi vòng đời manifest và fingerprint của schema. Chuyển digest PostgreSQL theo khung bảo trì.
- **Tiếp theo**: Claude commit/review. Chạy workflow trên runner Linux và thử UFW qua Tailscale; thiết lập GHCR/ruleset, thử tag thật và đo RAM VPS, rồi nối hai hook bước C.
- **Rủi ro**: Cần xác minh cả rollout và quay lui `start-first` dưới tải trên VPS M.

## 2026-12-02 19:16 +07:00 · codex · claude/project-thread-xito9a
- **Task**: Triển khai bước A của P0 nửa hai sau khi PR #6 merge.
- **Đã làm**: Image cho service và PostgreSQL, smoke native, stack/profile/RAM, bootstrap Linux/production, cấp quyền PostgreSQL/NATS, settings-cli và CI. Claude sẽ commit thay đổi trong worktree.
- **Kiểm tra**: Frozen install, Turbo 24/24, `test:arch`, kit, ShellCheck, render M/L bằng Docker CLI, import hai gói deploy và nghiệm thu ACL JetStream trên NATS Windows đạt. Git Bash lỗi CreateFileMapping. Image Docker, Swarm runtime và Ubuntu VPS chờ kiểm tra.
- **Quyết định**: PostgreSQL 18.1 tạm theo Plan 3. Chờ chủ dự án chốt 18 hay 19 trước dữ liệu thật. D-012 ghi cơ chế NKey của NATS.
- **Tiếp theo**: Claude commit/review và chạy workflow `ops`; B ghim digest, C nối hook backup/restore rồi mới nghiệm thu VPS.
- **Rủi ro**: Lần đổi SSH/UFW đầu tiên và trạng thái Swarm sẵn có trên VPS. Dùng console của nhà cung cấp theo runbook.

## 2026-12-02 18:13 +07:00 · codex · claude/project-thread-xito9a
- **Task**: Đưa bản sửa lên PR #6 và xử lý lỗi lịch sử từ CI.
- **Đã làm**: Push `4b81f81`. Bỏ lỗi tràn kiểu khi truy vấn lịch sử trang đầu bằng cách dùng tham số bigint. Thêm kiểm tra trang kế tiếp với cursor.
- **Kiểm tra**: Lượt CI 46868412317 qua quality, CodeQL, kit hai hệ điều hành, NATS và outbox PostgreSQL. Suite settings dừng ở GET lịch sử trả 500. Turbo của settings 8/8 và kiểm tra kiến trúc đạt local sau khi sửa.
- **Tiếp theo**: Chờ CI của bản sửa lịch sử và Claude review chéo trước khi chủ dự án merge PR #6.

## 2026-12-02 18:06 +07:00 · codex · claude/project-thread-xito9a
- **Task**: Sửa hai nhận xét của review PR #6 và cho CI tích hợp chạy ngay ở Draft.
- **Đã làm**: Kiểm tra cặp ngưỡng trong giao dịch và dùng chung advisory lock. Relay lưu lịch thử lại từng dòng lỗi, rồi tiếp tục các dòng còn lại. Thêm migration cộng thêm, test đơn vị và ca tích hợp cho hai lỗi.
- **Kiểm tra**: Turbo lint/typecheck/test/build 24/24 không cache, `test:arch`, `contracts:check` (10/10), `test:generator`, kiểm tra kit và test kit (32/32) đạt. Ba suite tích hợp đều dừng vì máy thiếu container runtime.
- **Quyết định**: D-011. Workflow chạy Testcontainers trên Draft để đáp ứng luồng CI xanh trước Ready trong Plan 6 §4.1.
- **Tiếp theo**: Commit, push khi được phép, đợi CI tích hợp xanh và Claude review SHA mới trước khi chủ dự án duyệt merge.
- **Rủi ro**: Migration `0001` phải chạy trước relay mới. Đo độ trễ settings, kiểm tra khóa đồng thời và relay trên PostgreSQL/NATS thật còn chờ CI.

## 2026-12-02 17:15 +07:00 · codex · claude/project-thread-xito9a
- **Task**: Nối PostgreSQL thật cho sample và settings trong P0.
- **Đã làm**: Dùng Drizzle/node-postgres cho giao dịch, pool hữu hạn và LISTEN. Đăng ký hai suite Testcontainers, bật bước CI và kiểm tra cách ly role giữa hai database. Thay đổi đang ở worktree.
- **Kiểm tra**: `pnpm install` và frozen install, Turbo lint/typecheck/test/build 24/24 không cache, `test:arch`, `test:generator`, kiểm tra kit và định dạng docs AI, sinh env catalog và phân tích YAML đạt. Hai suite được Vitest đăng ký và dừng ở Testcontainers vì thiếu container runtime. Script handoff gặp `spawnSync git EPERM`, cập nhật thủ công.
- **Quyết định**: D-010. Đã tra Context7 cho Drizzle 0.45.4 và pg 8.23.1. Context7 trả tài liệu pg hiện hành, đã đối chiếu thêm mã nguồn pool đúng tag.
- **Tiếp theo**: Review, commit rồi xác minh CI với Docker. Khai báo pool và URL riêng khi cấp database/role trên cụm triển khai.
- **Rủi ro**: Độ trễ settings qua PostgreSQL outbox và JetStream KV cần xác nhận trong cửa sổ 2 giây.

## 2026-12-02 17:07 +07:00 · codex · claude/project-thread-xito9a
- **Task**: P0 nửa 1, bước 3/3, test kiến trúc và CI PR.
- **Đã làm**: thêm `test:arch`, nối các job chất lượng, Testcontainers NATS và CodeQL JS/TS vào workflow có job agent-kit Linux/Windows. Ghi bước tích hợp PostgreSQL chờ driver và runbook cho thiết lập repo public. Thay đổi chờ Claude commit.
- **Kiểm tra**: frozen install, Turbo 24/24 không cache, `test:arch` cùng thử nghiệm 9 dòng vi phạm, `contracts:check` (10/10), `test:generator`, `node tools/agent-kit/check.mjs`, phân tích YAML và kiểm tra SHA đạt. Máy thiếu actionlint và Docker. Test kit gặp `spawn EPERM`; chạy cùng tiến trình được 22/32. Hai script handoff gặp `spawnSync git EPERM`, bàn giao thủ công.
- **Tiếp theo**: review và commit bước 3, xác minh job tích hợp và SARIF của CodeQL trên GitHub, đối chiếu Secret scanning, Push protection và Dependabot với runbook. Bật PostgreSQL sau khi driver được duyệt và có test entrypoint.
- **Rủi ro**: NATS trên runner Ubuntu chưa được xác minh. Cổng tĩnh kiểm tra đường dẫn và phụ thuộc workspace, quyền kết nối PostgreSQL lúc chạy cần được kiểm chứng bằng role của từng service.

## 2026-12-02 16:59 +07:00 · codex · claude/project-thread-xito9a
- **Task**: P0 nửa 1, bước 2/3, mẫu vàng, settings, transport NATS KV và generator.
- **Đã làm**: đưa quy tắc staging và drill vào registry, thêm transport NATS KV, bootstrap và trace HTTP/NATS, SQL ghi giá trị/lịch sử/outbox và consumer inbox, API nội bộ P0, generator và mẫu env. Hai service nhận `DatabaseFactory`; các kịch bản tích hợp PostgreSQL đã viết, chờ đăng ký với driver. Thay đổi nằm trong worktree vì Git bị từ chối tạo `index.lock`.
- **Kiểm tra**: frozen install, Turbo 24/24, `test:generator`, sinh env catalog, `node tools/agent-kit/check.mjs` và `git diff --check` đạt. Test NATS gặp lỗi không có container runtime. Test kit và hai script handoff gặp `spawn EPERM`; bàn giao thủ công theo mẫu skill.
- **Quyết định**: D-009 ghi cách nối snapshot với watch và giữ tombstone trong KV.
- **Tiếp theo**: duyệt driver (đề xuất `pg` và `@types/pg` 8.23.1), nối hai điểm vào, đăng ký hai suite PostgreSQL và chạy các test Testcontainers trên máy có Docker.
- **Rủi ro**: cần xác nhận trên NATS thật rằng watch mở trước lịch sử, CAS giữ version lớn nhất khi relay chạy đồng thời và client tải lại sau mất kết nối. API token vận hành P0 chỉ có quyền cấp hệ thống.

## 2026-12-02 16:32 +07:00 · codex · claude/project-thread-xito9a
- **Task**: P0 nửa 1, bước 1/3, monorepo và các package nền.
- **Đã làm**: pnpm qua Corepack cục bộ, Turbo, lockfile, registry Zod, tải env và sinh catalog, logger Pino, SettingsClient với transport giả, khung Drizzle và test. Toàn bộ thay đổi đang trong worktree, Git bị từ chối tạo `index.lock` ở metadata dùng chung.
- **Kiểm tra**: frozen install đạt, Turbo 16/16 tác vụ và 33/33 test, `contracts:check` 10/10, `node tools/agent-kit/check.mjs` đạt. Bộ test kit và script handoff gặp `spawn EPERM` trên Windows. Chạy kit với `--test-isolation=none` đạt 22/32, 10 test cần tiến trình con vẫn lỗi. Đã bàn giao thủ công theo mẫu skill.
- **Tiếp theo**: chạy `node --test "tools/agent-kit/test/*.test.mjs"` và commit trong phiên có quyền phù hợp. Bước 2 chọn driver PostgreSQL, nối NATS KV và xây service mẫu.
- **Rủi ro**: transport phải bảo toàn mốc snapshot/watch, tombstone và phiên bản khi kết nối lại. Chờ chốt các mặc định plan chưa ghi và ngưỡng quét P1. `contracts:check` hiện kiểm tra registry, đối chiếu DTO/sự kiện và sinh client cần có hợp đồng đầu tiên.

## 2026-12-02 16:09 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: thêm skill frontend và caveman cho Claude; chạy thử một vòng quy trình kit (PR #5)
- **Đã làm**: chép 3 skill Vercel kèm LICENSE; bật frontend-design và caveman v5.1.0 (D-008), `CAVEMAN_DEFAULT_MODE=caveman`, telemetry tắt; `.claude/settings.json` để đúng định dạng Claude ghi nên lệnh cài không làm đổi file; hướng dẫn `marketplace add` trước khi cài; frontmatter nhận chuỗi nhiều dòng, từ chối danh sách; chép entry bàn giao của Codex (15:04) từ máy chủ dự án vào WORKLOG
- **Kiểm tra**: trên máy chủ dự án (Windows): cài được frontend-design 1.1.1 và caveman 5.1.0 (caveman cần `marketplace add` trước); Claude nạp đủ skill kit, Vercel, frontend-design, caveman; hook kit chạy; caveman không bật trong `claude -p` khi thiếu `CAVEMAN_DEFAULT_MODE` (đã sửa); Codex `$handoff-start` tóm tắt đúng mục ACTIVE_TASK; `codex review --base origin/main` ra 1 P1, 3 P2, 1 P3, đã sửa hết. Linux: check đạt, 32/32 test
- **Tiếp theo**: Codex bot review lại PR #5 khi chuyển Ready; chủ dự án merge; mỗi clone cài plugin theo `docs/process/mcp.md` mục 2
- **Rủi ro**: trên máy chủ dự án còn 3 file docs/ai chưa commit ở commit cũ 155223e (nội dung đã chép vào PR này), cần bỏ trước khi kéo nhánh mới

## 2026-12-02 15:05 +07:00 · claude · claude/project-thread-c65wjo
- **Task**: ghi chốt câu T1 (font hiển thị); dọn ACTIVE_TASK sau khi PR #2 merge
- **Đã làm**: chủ dự án giữ đề xuất: Tròn `ui-rounded`/Nunito, Viết tay Patrick Hand, Nổi bật Fraunces; cập nhật README, Plan 2 §3.2 và §15, ra-soat-v0.5; xoá mục ACTIVE_TASK của nhánh vì PR #2 (kit v1.0) đã merge
- **Kiểm tra**: `node tools/agent-kit/check.mjs` → Kit đạt
- **Tiếp theo**: chủ dự án đổi nhánh mặc định của repo sang `main`; chuẩn bị P0

## 2026-12-02 15:04 +07:00 · codex · claude/project-thread-c65wjo
- **Task**: sửa lỗi bắt tay MCP Serena trên Windows
- **Đã làm**: cài uv 0.13.12 và Serena 2.1.0 vào PATH người dùng, đổi tên `~/.serena/news_read.pkl` để giữ bản sao cache không tương thích
- **Kiểm tra**: qua `mcp-launch.mjs`, `initialize` và `tools/list` đạt ở cả hai context, có `serena_repl`. `doctor.mjs` xác nhận uv, Serena và Codex trust. `node tools/agent-kit/check.mjs` đạt, `node --test "tools/agent-kit/test/*.test.mjs"` đạt 28/28
- **Tiếp theo**: mở lại Codex để nạp PATH mới, rồi kiểm tra các MCP và hook còn lại trên Windows
