# ACTIVE_TASK — việc đang làm theo từng nhánh

> Mỗi nhánh đang làm có **một mục** `## <tên-nhánh>`. Agent chỉ sửa mục của nhánh mình, cập nhật mỗi lần `handoff-end`.
> Khi PR chuyển sang chờ review, chuyển nội dung vào mô tả PR và xoá mục. Hai nhánh song song không đụng mục của nhau;
> xung đột khi rebase thì chạy `node tools/agent-kit/ai-docs.mjs resolve`. Định dạng do `ai-docs.mjs check` kiểm tra.
>
> Mẫu (giữ đúng tên trường; Trạng thái là một trong: đang làm, chờ review, bị chặn, tạm dừng; Agent là claude, codex hoặc người):
>
> ```
> ## feat/content/42-tao-bai-viet
> - **Issue**: #42
> - **Agent**: codex
> - **Trạng thái**: đang làm
> - **Mục tiêu**: một câu, lấy từ issue
> - **Tiêu chí xong**: các tiêu chí nghiệm thu chính
> - **Đã xong**: những gì đã chạy được, kèm SHA nếu đã commit
> - **Còn lại**: việc tiếp theo, theo thứ tự
> - **Lệnh tiếp tục**: lệnh chạy được ngay để tiếp tục hoặc kiểm tra
> - **Cập nhật**: 2026-12-02 14:30 +07:00
> ```

## claude/project-thread-1qmgm0
- **Issue**: Yêu cầu của chủ dự án ngày 12/12/2026: admin web chỉnh được mọi trạng thái, công tắc, thông số; phân cấp, dễ thao tác. Chưa có issue riêng.
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: Trang quản trị cài đặt dựng tự động từ registry của service settings (Plan 2 §8.11), cấp hệ thống và cấp trường.
- **Tiêu chí xong**: Menu phân cấp theo quyền; nhóm lớn → mục → nhóm con; điều khiển đúng kiểu cho mọi khoá; tìm, lọc; lưu nhiều khoá qua bảng khác biệt, lý do cho khoá rủi ro cao; công tắc khẩn cấp; lịch sử và dùng lại phiên bản; xuất/nhập YAML; tình trạng service; cài đặt trường.
- **Đã xong**: Toàn bộ tiêu chí trên với dữ liệu thử dựng từ registry thật (214 khoá). Theo T16a (2d434b0 trên nhánh backend): nhận `group`/`groupLabel`/`category`, `override: null`, `x-step`, ẩn đơn vị "không đơn vị". Tầng quản lý theo `/community/me/management-scopes`: admin trường, mod, quản lý nhóm, quản lý trang vào được khu quản lý và chỉ thấy phần của mình; trang "Quản lý của tôi"; cài đặt cấp nhóm; đăng bài với tư cách trang (`X-Act-As`, D-058). Web lint, typecheck, test (90), build đạt; `test:arch` đạt; Playwright 390/1440, 0 lỗi JS.
- **Còn lại**: (1) nghiệm thu với backend thật khi T16a vào main (MFA mới, `p1.reauth_required`); (2) hàng chờ kiểm duyệt cho mod (API moderation đã có, chưa có màn); (3) xoá bảng nhãn nhóm con tạm trong catalog khi T16a vào main.
- **Lệnh tiếp tục**: PowerShell `$env:NEXT_PUBLIC_LTT_FIXTURES='1'` rồi `npx -y pnpm@10.32.1 --filter @ltt/web dev`, đăng nhập `admin@example.test`, mở `/admin/settings`.
- **Cập nhật**: 2026-12-12 21:40 +07:00

## claude/project-thread-touma6
- **Issue**: Yêu cầu của chủ dự án ngày 11/12/2026 (làm frontend trong lúc Codex làm backend), chưa có issue riêng. Lát 1 đã merge ở PR #40.
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: Màn Thầy cô (`/teachers`, `/teachers/[id]`) và Ăn gì quanh trường (`/food`, `/food/[id]`, `/food/suggest`) theo docs/api/campus.md.
- **Tiêu chí xong**: Danh sách thầy cô tìm và lọc môn, chi tiết có điểm theo tiêu chí, viết và sửa đánh giá (ẩn danh mặc định); danh sách quán lọc gần tôi, đang mở, giá, loại; chi tiết quán, chỉ đường, đánh giá; đề xuất quán mới hoặc sửa quán; lint, typecheck, test, build đạt; ảnh 390/1440 sáng và tối không lỗi JS, không tràn ngang.
- **Đã xong**: Toàn bộ tiêu chí trên với dữ liệu thử; thêm danh sách lưu riêng (`/lists`, `/lists/[id]`, nút Lưu ở thầy cô và quán, ghim riêng) và ảnh quán (nén WebP trên máy, phiếu Media `purpose: campus`, dải ảnh ở chi tiết quán). Web lint, typecheck, test (75) đạt, `next build` đạt, `test:arch` đạt.
- **Còn lại**: (1) bản đồ MapLibre khi có nguồn PMTiles; (2) nghiệm thu với backend thật khi bật `release.campus`, gồm CORS của bucket cho PUT ảnh từ trình duyệt; (3) trang khách xem link chia sẻ (F11, chờ backend).
- **Lệnh tiếp tục**: PowerShell `$env:NEXT_PUBLIC_LTT_FIXTURES='1'` rồi `npx -y pnpm@10.32.1 --filter @ltt/web dev`, đăng nhập `ban@example.test`, mở `/explore`.
- **Cập nhật**: 2026-12-12 21:30 +07:00

## chore/web/design-lab
- **Issue**: Brief cục bộ của chủ dự án (chọn hướng giao diện trước khi làm lại `apps/web`).
- **Agent**: claude
- **Trạng thái**: tạm dừng
- **Mục tiêu**: Chốt hướng giao diện bằng phòng mẫu chạy được, rồi làm lại `apps/web` theo hướng đã chốt.
- **Tiêu chí xong**: Chủ dự án chọn một concept; ảnh Playwright 390 px và 1440 px không lỗi JS, không tràn ngang.
- **Đã xong**: Vòng 1 (10 concept) đã được nhận xét. Vòng 2: concept chính `hub` (thanh 5 mục kiểu TikTok, Khám phá phân cấp, mục Tôi chi tiết, Confession cuộn dọc, skin riêng cho Lưu bút, Radio, Khoảnh khắc, 17 màn), concept so sánh `pulse` (X/Threads/TikTok/Facebook, 9 màn), nút thả cảm xúc nhấn giữ dùng chung `shared/rx.js`; bỏ brutal, bento, terminal, swiss; thư viện chia Đề xuất và Tham khảo. Quét 52 màn (hub 17 và pulse 9, mỗi màn hai cỡ): không lỗi JS, không tràn ngang. Vòng 3: đổi `hub` thành `cfs` (LTT CFS), nút + thay tab Confession, confession giấy note chữ tay, đăng ký Google hoặc tên đăng nhập/email/mật khẩu, mục Tôi kiểu menu Facebook có Quản lý và chuyển acc nhanh, trang cá nhân tuỳ biến kiểu Discord, lượt khách ghé bật tắt, cài đặt chia nhóm (20 màn). Quét 80 lượt (20 màn, 390 và 1440 px, sáng và tối): không lỗi JS, không tràn ngang. Vòng 4: khối và khoá, lưu bút làm lại, radio hằng tuần, GIF/sticker/emoji/nhạc, hashtag và gắn thẻ, xếp hạng và thành tựu, thích trang (22 màn); bộ đặc tả `docs/product/` và `docs/frontend/`.
- **Còn lại**: (1) chờ chủ dự án nhận xét landing và chốt các câu còn mở ở `docs/product/open-questions.md`; (2) viết Feature RFC cho F05–F08; (3) làm lại `apps/web` theo `docs/frontend/` và `brand-explorer.html`, review đặt hai bản cạnh nhau; (4) trang quản trị và mod làm kỹ sau.
- **Lệnh tiếp tục**: `node prototypes/design-lab/server.mjs` rồi mở http://localhost:4600.
- **Cập nhật**: 2026-12-07 04:10 +07:00

## claude/project-thread-jvl8wf
- **Issue**: P1 backend, campus C1 và T13b trên PR #37.
- **Agent**: codex
- **Trạng thái**: chờ review
- **Mục tiêu**: Gom P1 backend còn lại và campus bản ra mắt sớm (đánh giá giáo viên, bản đồ tuỳ biến, mục đã lưu) vào PR #37.
- **Tiêu chí xong**: Review và CI cho T13b, duyệt D-051 và các quyết định đang chờ của PR #37, cấp consumer NATS và triển khai theo thứ tự trong API.
- **Đã xong**: T13b để lại diff chưa commit tại 5437b0f. Có phạm vi bài, lọc quyền đọc và chặn hai chiều, số #CFS, UUID công khai v4, `commentCount` và phân tuyến moderation. Turbo 44/44 tác vụ ở 10 package, 620 unit test. Tích hợp PostgreSQL 18 đạt 89/89, smoke NATS 2.12.4 nhận 3 sự kiện và ghi 1 bản chiếu. Kiểm tra kiến trúc, contracts, ma trận nội bộ, stack và kit đạt. C1 campus trước đó qua CI tại 8ea93a7.
- **Còn lại**: Review, commit và CI. `check-nats.mjs` bị chặn tại Docker `network create` (EPERM). Giao diện campus, webhook thư dội Resend, F02 và T14b vẫn chờ theo phạm vi riêng.
- **Lệnh tiếp tục**: `git diff --check`, xem `docs/api/content-audiences.md` và `gh pr checks 37` sau khi đẩy commit.
- **Cập nhật**: 2026-12-08 18:08 +07:00
## feat/content/t13-feed-admin
- **Issue**: T11.13 và lát cắt T13 theo `docs/api/p1-slice.md`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Bảng tin, bài đăng, API quản trị và tuỳ chọn giao diện theo tài khoản trên VPS đã bootstrap.
- **Tiêu chí xong**: API theo hợp đồng P1, bảo vệ ẩn danh, quyền quản trị có xác thực lại, preferences thuộc chủ tài khoản và đường triển khai trên M/L.
- **Đã xong**: Backend feed và quản trị ở `d0b563a`. GET/PUT preferences, danh sách preset và migration `0007` nằm trong worktree. Turbo 44/44, PostgreSQL 18.4 cục bộ 9/9, Python deploy 14/14, kiến trúc, contracts và stack tĩnh đạt.
- **Còn lại**: Claude review và commit preferences. CI chạy image, Swarm và staging với Docker. Sau khi duyệt và ký, chủ dự án nâng VPS theo `ops/runbooks/content.md`.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run lint typecheck test build` và `node tools/check-stack.mjs --render` trên CI Linux.
- **Cập nhật**: 2026-12-03 16:04 +07:00

## feat/gateway/t10-khung
- **Issue**: T10.1–T10.3 trong `docs/tasks/readme.md`, chưa có issue GitHub riêng.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Khung gateway, ma trận bên gọi và token dịch vụ theo Plan 3 §4.2.
- **Tiêu chí xong**: Probe HTTP, ma trận sinh từ contracts, token Ed25519 sống 60 giây và xác minh theo tuyến với khóa NATS KV.
- **Đã xong**: T10.1 ở `34d7996`. T10.2 thêm registry và ma trận. T10.3 thêm ký/xác minh, đọc JWKS và quyền đọc chính xác khóa `keys/signing`. Hai task còn trong worktree. Smoke NATS 2.12.4 với cấu hình thật đạt.
- **Còn lại**: Commit riêng T10.2 và T10.3, gộp vào cùng PR T10.1 với nhánh nền `claude/project-thread-xito9a` tại `8257a98` theo phê duyệt của chủ dự án. Chạy bộ tích hợp và kiểm quyền NATS bằng Docker trên CI Linux. T10.6 sẽ dùng signer trong proxy.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` và `node tools/check-nats.mjs` trên máy có Docker sau khi build.
- **Cập nhật**: 2026-12-02 23:42 +07:00

## feat/gateway/t10-ops
- **Issue**: T10.4 trong `docs/tasks/readme.md`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Cho gateway chạy trong Swarm và nhận `/api/*` từ Caddy.
- **Tiêu chí xong**: Image Node Trixie, render M/L, kiểm overlay, không publish cổng và probe staging.
- **Đã xong**: Image gateway, Swarm/Caddy, manifest theo digest, bootstrap và probe staging ở worktree. Render trực tiếp bốn cấu hình bằng Docker CLI đạt. Smoke Caddy/gateway qua loopback đạt.
- **Còn lại**: Commit, mở PR riêng với base `feat/gateway/t10-khung` tại `1aa6322`, chạy CI Linux và xác nhận thứ tự với T03 nếu đã chọn manifest P0.
- **Lệnh tiếp tục**: `node tools/check-stack.mjs --render` và `python3 -B -m unittest discover -s ops/deploy` trên CI Linux, sau đó workflow `release-staging`.
- **Cập nhật**: 2026-12-02 23:54 +07:00

## feat/web/t19-redesign
- **Issue**: Lát cắt T18/T19 theo yêu cầu chủ dự án, chưa có issue GitHub riêng.
- **Agent**: codex
- **Trạng thái**: chờ review
- **Mục tiêu**: Làm lại giao diện khách, tài khoản, bảng tin và quản trị theo hợp đồng P1, thêm tuỳ chọn giao diện theo tài khoản.
- **Tiêu chí xong**: Chuyển hướng theo phiên, chặn quản trị theo quyền, phân biệt confession, đồng bộ giao diện từ tài khoản, chạy kiểm tra web và kiến trúc.
- **Đã xong**: Phần thiết kế lại ở `d522767`, trang Giao diện ở `4463e04`. Sửa splash chưa commit. Turbo lint/typecheck/test 11/11, 49 test web, Chromium 375/1280 px và luồng điều hướng đáy đạt.
- **Còn lại**: Claude review và commit. Nghiệm thu với Gateway/Identity/backend thật, gồm preferences và xác thực lại quản trị, rồi đối chiếu DTO chính thức.
- **Lệnh tiếp tục**: PowerShell `$env:NEXT_PUBLIC_LTT_FIXTURES='1'` rồi `npx -y pnpm@10.32.1 --filter @ltt/web dev`. Đăng nhập thử bằng `ban@example.test` hoặc `admin@example.test` với mật khẩu thử bất kỳ.
- **Cập nhật**: 2026-12-03 16:20 +07:00
