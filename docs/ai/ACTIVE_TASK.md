# ACTIVE_TASK — việc đang làm theo từng nhánh

## claude/launch-hardening-1797687393
- **Issue**: A1–A3, API cho frontend PR #57.
- **Agent**: codex
- **Trạng thái**: chờ review
- **Mục tiêu**: Feed theo dõi; khối/lớp/khoá và quyền riêng tư; đọc media theo lô.
- **Tiêu chí xong**: Contracts thêm tương thích, không lộ tác giả ẩn danh; unit và tích hợp các service sửa đạt; tài liệu API cập nhật.
- **Đã xong**: A1 lấy quan hệ theo lô, loại tuyệt đối bài ẩn danh, giữ quyền/chặn/tắt tiếng và cursor riêng. A2 thêm lựa chọn lớp sau xác minh, duyệt/tự vào theo settings, khối/khoá và quyền riêng tư, đổi lớp, erasure/export. A3 batch asset một lookup, bỏ id không có quyền. Thêm 3 migration, registry, NATS, Gateway và docs API/internal-calls. Lint/typecheck/test/build 6 package đạt (618 unit); tích hợp 5 service đạt 155 ca; contracts:check, test:arch, check-stack đạt.
- **Còn lại**: Claude review kỹ ẩn danh A1, quyền riêng tư/lớp và sự kiện xác minh A2, quyền media A3 rồi commit. Chưa xác nhận trên Docker: máy không có CLI; tích hợp đã chạy bằng PostgreSQL 18.4/NATS 2.12.4 cục bộ và Memurai. Không sửa apps/web, không thêm dependency, không commit.
- **Lệnh tiếp tục**: Xem diff và log node_modules/.cache/a1-a3-*.log; trên CI Docker chạy test:integration của community/content/identity/media/gateway trước khi merge.
- **Cập nhật**: 2026-12-19 21:25 +07:00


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


## feat/web/core-ready
- **Issue**: chủ dự án yêu cầu trong thread ngày 19/12 (đưa giao diện mới vào bản phát hành tiếp, đủ tính năng lõi cho nhóm nhỏ dùng thử)
- **Agent**: claude
- **Trạng thái**: chờ review
- **Mục tiêu**: Giao diện cfs (đã merge ở PR 57) dùng được ngay với backend thật cho nhóm nhỏ: ảnh trong bài, lịch học, tin trường, quên mật khẩu.
- **Tiêu chí xong**: lint, typecheck, test đạt; 0 lỗi JS, 0 tràn ngang ở 390/1440; tính năng Campus ẩn hẳn khi trường chưa bật (404).
- **Đã xong**: ảnh trong bài (27d6f2d), thời khoá biểu và tin trường (f916a70), quên mật khẩu (188f413). Đã gửi luồng backend danh sách API còn thiếu: feed scope=following, khối/lớp lúc đăng ký, đọc nhiều asset một lần, nhãn hot, lượt xem hồ sơ, lưu bút, màu hồ sơ.
- **Còn lại**: khi backend có từng mục thì thêm vào web (tab Đang theo dõi trước); xác minh email bằng mã OTP chưa có màn; chưa chạy với backend thật (máy không có Docker).
- **Lệnh tiếp tục**: trong `apps/web`: `NEXT_PUBLIC_LTT_FIXTURES=1 npx next dev -p 3100`; bản mẫu: `node prototypes/design-lab/server.mjs` (cổng 4600).
- **Cập nhật**: 2026-12-19 21:10 +07:00

## claude/project-thread-1qmgm0
- **Issue**: Yêu cầu của chủ dự án ngày 12/12/2026 (tiếp sau PR #44 đã merge): màn hàng đợi kiểm duyệt cho mod. Chưa có issue riêng.
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: Mod hệ thống, trường, nhóm xử lý báo cáo và kháng nghị trên web theo `docs/api/moderation.md`.
- **Tiêu chí xong**: Menu "Kiểm duyệt" theo quyền; hàng đợi theo ưu tiên, quá hạn, chuyển lên từ cấp dưới; nhận giữ hồ sơ có đếm ngược; xem bằng chứng; ẩn, gỡ, khôi phục, cảnh cáo, hạn chế, cấm (khoá hạn chế và cấm khi ẩn danh); kết luận đóng hồ sơ; duyệt kháng nghị.
- **Đã xong**: Toàn bộ tiêu chí với dữ liệu thử (`moderation-fixture.ts` mô phỏng luật chính của service). Web lint, typecheck, test (100), build đạt; `test:arch` đạt; Playwright 1440 và 390, 0 lỗi JS.
- **Còn lại**: (1) backend: danh sách quy định cộng đồng thành khoá config đọc được cho mod, để ô "Quy định bị vi phạm" thành danh sách chọn; (2) nghiệm thu với backend thật (MFA mới cho cấp hệ thống); (3) xoá bảng nhãn nhóm con tạm khi T16a vào main.
- **Lệnh tiếp tục**: `NEXT_PUBLIC_LTT_FIXTURES=1 npx -y pnpm@10.32.1 --filter @ltt/web dev`, đăng nhập `ban@example.test`, mở `/admin/moderation`.
- **Cập nhật**: 2026-12-13 01:55 +07:00

## claude/project-thread-touma6
- **Issue**: Yêu cầu của chủ dự án: web tự nén video story vì server bỏ FFmpeg (D-073 backend). Đã merge PR #40 đến #48.
- **Agent**: claude
- **Trạng thái**: chờ review
- **Mục tiêu**: Video story nén ngay trên trình duyệt thành MP4 H.264 + AAC-LC sạch metadata theo giới hạn quản trị, poster tải riêng, trình xem dùng `posterUrl`.
- **Tiêu chí xong**: Chọn MP4, MOV hoặc WebM thì nén, thu nhỏ, giới hạn fps, cắt độ dài, bitrate vừa dung lượng; MP4 chỉ có `ftyp`, `moov`, `mdat`; story gửi `posterMediaId`; giới hạn đọc từ `GET /api/media/story-video-options`, thiếu thì chỉ nhận ảnh.
- **Đã xong**: Toàn bộ tiêu chí với dữ liệu thử (D-074). Web lint, typecheck, test (148), `next build` đạt; Playwright 390 sáng và 1440 tối: nén WebM 18 giây thành MP4 606×1080 14,95 giây có poster, đăng và xem lại, 0 lỗi JS.
- **Còn lại**: Backend thêm tuyến `story-video-options` (đã đề xuất); nghiệm thu với Media thật; thử trên iPhone Safari và Android Chrome (âm thanh AAC).
- **Lệnh tiếp tục**: PowerShell `$env:NEXT_PUBLIC_LTT_FIXTURES='1'` rồi `npx -y pnpm@10.32.1 --filter @ltt/web dev`, đăng nhập `ban@example.test`, mở `/stories/new`.
- **Cập nhật**: 2026-12-15 00:20 +07:00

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
- **Issue**: T42m — hợp nhất main vào PR #50.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Giữ mô hình nền bản đồ và giao diện quản trị của main, bổ sung lịch sử, quay lui và audit của T42.
- **Tiêu chí xong**: Hết marker xung đột, migration main nguyên vẹn, bảng tuyến và lockfile sinh lại, kiểm tra phần bị ảnh hưởng.
- **Đã xong**: Xử lý 12 tệp xung đột trong working tree. Giữ `basemap_builds` và `school_basemaps`, kiểm header trước khi tải, ghi lịch sử vào audit. Turbo lint/typecheck/build đạt; unit 187 ca, web admin 13 ca, tích hợp Campus/Media 15 ca đạt sau khi chạy riêng ca XLSX. Kiến trúc, hợp đồng, bảng tuyến, stack và kit đạt.
- **Còn lại**: Chủ dự án stage và commit merge. Hai ca PostGIS chưa chạy vì PostgreSQL cục bộ thiếu extension.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/campus test:integration` với PostGIS.
- **Cập nhật**: 2026-12-15 01:22 +07:00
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
