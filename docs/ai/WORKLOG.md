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

## 2026-12-15 19:10 +07:00 · claude · feat/web/cfs-redesign
- **Task**: Làm lại `apps/web` theo bản mẫu `cfs` của design lab. Chủ dự án hỏi vì sao v0.3.2 vẫn dùng giao diện cũ.
- **Đã làm**: token giấy sổ/mực, xanh rêu khi tối, note theo bản mẫu, thêm `border-strong`, `pop`, `accent-soft`, `shadow-card`; nút mực `.btn-ink`, ô nhập bo 16 px, avatar pastel theo tên, wordmark tròn, nút + hai lớp, thanh trái có mục đang mở nổi; thẻ bài và confession theo bản mẫu; đăng nhập/đăng ký dạng thẻ; landing mới; hồ sơ có bìa mặc định, avatar 96 px; soạn bài. SHA cc56afb, 1efd78b, a3f0b2c, 2d9b21e. PR 57 (nháp).
- **Kiểm tra**: `pnpm turbo run lint typecheck test --filter=@ltt/web --filter=@ltt/design-tokens` đạt; Playwright với dữ liệu thử: 20 trang × 390/1440 × sáng/tối, 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: bỏ quy tắc "khung phẳng, không bóng card" của Plan 2 §2, thay bằng bóng mềm theo bản mẫu (ghi ở `docs/frontend/visual-language.md` §2).
- **Tiếp theo**: mục Tôi đủ như bản mẫu, lịch học trên bảng tin, tin nhắn, Khám phá con. Chạy: `NEXT_PUBLIC_LTT_FIXTURES=1 npx next dev -p 3100` trong `apps/web`.
- **Rủi ro**: chưa có Google đăng nhập, Lưu bút, Radio, XP ở backend nên các phần đó chưa có trên app.

## 2026-12-15 00:20 +07:00 · claude · claude/project-thread-touma6
- **Task**: Nén video story trên trình duyệt sau khi backend bỏ FFmpeg (D-073).
- **Đã làm**: thêm `mediabunny` 1.66.7 (chủ dự án duyệt); `features/stories/video.ts` nén bằng WebCodecs, `video-plan.ts` tính kích thước, fps, bitrate; composer nén ngay khi chọn, hiện tiến độ, tải poster rồi video, gửi `posterMediaId`; trình xem dùng `posterUrl`; client đọc `story-video-options`; dữ liệu thử giữ tệp đã tải để xem lại; D-074.
- **Kiểm tra**: web tsc, lint, vitest 148/148, `next build` đạt; Playwright (dữ liệu thử) 390 sáng, 1440 tối: nén, đăng, xem video có poster, tắt video thì chỉ nhận ảnh, 0 lỗi JS. Thử riêng trên Chromium: MP4 chỉ `ftyp`/`moov`/`mdat`, không `udta`/`meta`, avc1 High, 60 fps.
- **Quyết định**: D-074.
- **Tiếp theo**: Backend thêm `GET /api/media/story-video-options`, rồi bật `release.storyVideo` và thử trên điện thoại thật.
- **Rủi ro**: Chromium Linux không mã hoá AAC nên chưa thử nhánh có tiếng; lockfile sửa tay vì proxy chặn tarball uWebSockets.js (đã kiểm bằng `install --frozen-lockfile`).

## 2026-12-14 20:40 +07:00 · claude · claude/project-thread-16cqwa
- **Task**: Tạo và quản lý nền bản đồ ngay trong trang quản trị (máy chủ tự tạo theo vùng chọn).
- **Đã làm**: hợp đồng `campusBasemapBuild*`, tuyến `/map/basemaps`, `/map/basemap`, Media `basemapUploads`/`basemapDelete`; khoá `campus.map.build`, `media.basemap.maxFileMB`; migration Campus `0003_basemaps`; bộ ghi PMTiles v3, tiến trình nền, dọn bản cũ; mục "Nền bản đồ" ở trang quản trị (quanh điểm, bốn cạnh, khung bản đồ; ước lượng ô; xem trước; bật, tắt, xoá); dữ liệu thử; tài liệu, runbook, D-069.
- **Kiểm tra**: test Campus 10/10, test tích hợp Campus (Postgres 18 qua Docker) `basemaps` và `campus` đạt; Media 5/5; contracts 84/84; gateway, settings đạt; web lint/typecheck và test campus 33/33; `test:arch`, `contracts:check` đạt; Playwright 1280 sáng và 390 tối: tạo, theo dõi, bật, xem trước, 0 lỗi JS. Bỏ qua test tích hợp PostGIS vì không build được image (apt bị chặn).
- **Quyết định**: D-069.
- **Tiếp theo**: Chủ dự án bật CORS và cache rule cho bucket (một lần), rồi tạo nền ở trang quản trị và đo thời gian mở bản đồ trên 4G.
- **Rủi ro**: Chưa chạy với bản dựng Protomaps thật (sandbox không tới được build.protomaps.com); một bản dựng dài chặn tắt service tới hết thời hạn tắt, bản treo được đánh lỗi sau `staleMinutes`.

## 2026-12-14 12:20 +07:00 · claude · claude/project-thread-16cqwa
- **Task**: Bản đồ tự host cho quán ăn và chọn vị trí bằng chạm.
- **Đã làm**: config `campus.map.basemap` + `basemap` trong `GET /map`; `features/campus/map` (MapLibre + PMTiles, style tự host); bản đồ ở `/food`, trang quán, `/food/suggest`; trang quản trị duyệt đề xuất quán và đặt vùng nhìn; `tools/basemap/build.mjs` + test; runbook `ops/runbooks/basemap.md`, CORS `ops/r2/public-cors.json`.
- **Kiểm tra**: turbo lint/typecheck/test/build cho contracts, campus, settings, web đạt; `test:arch`, `agent-kit/check` đạt; `node --test tools/basemap/build.test.mjs` 6/6; chạy thử script với PMTiles tự sinh và go-pmtiles 1.31.2; Playwright 390/1280 với tiles giả: bản đồ, chọn quán, chạm điền toạ độ, duyệt đề xuất, lưu vùng nhìn, 0 lỗi JS.
- **Quyết định**: D-068.
- **Tiếp theo**: Chủ dự án chạy script cho vùng quanh trường, tải lên bucket, đặt config (runbook). Đo thời gian mở bản đồ trên 4G sau khi có file thật.
- **Rủi ro**: Chưa thử với bản dựng Protomaps thật và font thật (máy làm việc không tới được build.protomaps.com); lockfile thêm gói bằng tay quanh mục uWebSockets.js vì không tải được tarball GitHub đó.

## 2026-12-14 11:40 +07:00 · claude · claude/project-thread-touma6
- **Task**: Giao diện T30: story, ảnh xem một lần, bài tự xoá.
- **Đã làm**: `story-client.ts` và dữ liệu thử; `features/stories` (dải story, trình xem `/stories/[id]`, tạo `/stories/new`, người đã xem, bạn thân, trả lời và cảm xúc); mục Story trong sheet Tạo; ảnh xem một lần trong khung chat (gửi, mở một lần); chọn mức tự xoá khi đăng bài và nhãn thời gian còn lại trên thẻ; tách `uploadMedia` dùng chung cho ảnh và video.
- **Kiểm tra**: web lint/typecheck/test (133) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối: bảng tin, trình xem, trả lời, tạo story, bạn thân, người đã xem, bài tự xoá, ảnh xem một lần: 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: D-067.
- **Tiếp theo**: Nghiệm thu khi T30 merge; đọc các trường backend bổ sung.
- **Rủi ro**: Nhánh backend đang dùng số D-065 cho T30, trùng số với web trên main; cần đổi số khi gộp.

## 2026-12-14 08:30 +07:00 · claude · claude/project-thread-touma6
- **Task**: Nối nhắn tin với T20b (tên, avatar, mở chat theo accountId) và realtime T21.
- **Đã làm**: `realtime-client.ts`, `features/realtime` (kết nối, thứ tự pts, đồng bộ, xác thực lại, kết nối lại, provider trong layout app); khung chat nghe `msg.new`, `msg.recalled`, `receipt`, đang gõ, đang hoạt động; hộp thư tắt hỏi định kỳ khi `live`; tên và avatar người chat, tên người gửi trong nhóm; nút Nhắn tin trên hồ sơ; dữ liệu thử theo T20b.
- **Kiểm tra**: web lint/typecheck/test (121, có 4 test kết nối với socket giả) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440: hồ sơ mở chat, nhóm có tên người gửi: 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: D-066 viết lại.
- **Tiếp theo**: Thử realtime với backend thật sau khi PR #45 merge và có route `/ws`.
- **Rủi ro**: Dev server Next không chuyển `/ws`; production cần cloudflared hoặc proxy định tuyến `/ws` tới service realtime.

## 2026-12-14 03:40 +07:00 · claude · claude/project-thread-touma6
- **Task**: Giao diện nhắn tin theo T20 (PR #45) trong lúc Codex hết hạn mức.
- **Đã làm**: `messaging-client.ts`, dữ liệu thử `messaging-fixtures.ts`; hộp thư `/messages` (đoạn chat, tin nhắn chờ, lưu trữ); khung chat `/messages/[id]` gửi chữ và ảnh, gửi lại khi lỗi, thu hồi, đã xem, tải tin cũ, hỏi tin mới định kỳ; nhận hoặc từ chối yêu cầu; tắt tiếng, lưu trữ, rời nhóm; nút Nhắn tin trên hồ sơ khi có `userId`.
- **Kiểm tra**: web lint/typecheck/test (108) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối: hộp thư, yêu cầu, chat 1-1, nhóm, gửi, đã xem, thu hồi, tắt tiếng, gửi ảnh: 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: D-066.
- **Tiếp theo**: Backend thêm tên người chat và `userId` trên hồ sơ; T21 realtime thay hỏi định kỳ.
- **Rủi ro**: Tin bị thu hồi sau khi đã tải chỉ cập nhật khi mở lại đoạn chat (hỏi định kỳ chỉ lấy tin mới).

## 2026-12-13 02:05 +07:00 · claude · claude/project-thread-touma6
- **Task**: Trang khách, hộp thông báo, cài đặt thông báo và quyền riêng tư, ảnh hồ sơ.
- **Đã làm**: `guest-client.ts` và `/s/[token]`; nút chia sẻ tạo link khách; `notification-client.ts`, chuông có số chưa đọc, `/notifications`; `user-settings-client.ts`, `/settings/notifications`, `/settings/privacy`; `ProfileImages` trong Sửa hồ sơ, ảnh bìa và avatar trên trang cá nhân; dữ liệu thử cho cả bốn phần.
- **Kiểm tra**: web lint/typecheck/test (104) đạt, `next build` đạt, `test:arch` đạt, `agent-kit/check.mjs` đạt; Playwright 390/1440 sáng/tối, thử 409 cài đặt: 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: D-065.
- **Tiếp theo**: Nghiệm thu với backend thật khi PR #45 merge.
- **Rủi ro**: Ảnh hồ sơ của người khác đọc qua `GET /media/assets/:id`, chỉ được khi Media để ảnh hồ sơ ở kho công khai.

## 2026-12-13 01:55 +07:00 · claude · claude/project-thread-1qmgm0
- **Task**: Màn hàng đợi kiểm duyệt cho mod (sau PR #44).
- **Đã làm**: `moderation-client.ts` theo `moderationRoutes` (`/api/v1/moderation/cases`), `moderation/` (chọn hàng đợi, danh sách và hồ sơ hai cột, nhận giữ có đếm ngược, bằng chứng, xử lý, đóng, kháng nghị), tuyến `/admin/moderation[/platform|/school/:id|/group/:id]`, menu "Kiểm duyệt" và nút ở "Quản lý của tôi", `groupModeration` trong `adminAccess`, fixture kiểm duyệt.
- **Kiểm tra**: web lint, typecheck, test (100), build đạt; `test:arch` đạt; Playwright luồng ẩn tạm, đóng, kháng nghị, mobile 390, 0 lỗi JS.
- **Tiếp theo**: backend thêm khoá config danh sách quy định cộng đồng cho mod; nghiệm thu với backend thật.
- **Rủi ro**: chưa thử MFA mới (`p1.reauth_required`) với backend thật ở cấp hệ thống.

## 2026-12-12 21:55 +07:00 · claude · claude/project-thread-touma6
- **Task**: Nối API mới của backend T13d vào web.
- **Đã làm**: `myMemberships` trong client, `features/compose/audience.ts` chọn nơi đăng theo quyền (trường, nhóm, người theo dõi); nút lưu đồng bộ `saved` từ DTO; đánh giá thầy cô dùng `mine`, hiện `reviewerDisplayName` khi công khai, không giữ mã người viết; form chấm quán theo `scoreScale`.
- **Kiểm tra**: web lint/typecheck/test (78) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối: soạn confession và bài, đăng vào CLB, trang thầy cô; 0 lỗi JS, 0 tràn ngang.
- **Tiếp theo**: Nghiệm thu với backend thật khi T13d merge.
- **Rủi ro**: Danh sách nhóm chỉ đọc trang đầu (`community.group.pageSize`).

## 2026-12-12 21:40 +07:00 · claude · claude/project-thread-1qmgm0
- **Task**: Admin web chỉnh mọi cài đặt, phân cấp, dễ thao tác.
- **Đã làm**: `features/admin/api/settings-client.ts` (registry, ghi lô, lịch sử, tình trạng, xuất/nhập), dữ liệu thử dựng từ registry thật, `model/` (cây nhóm lớn → mục → nhóm con, đọc schema JSON thành điều khiển, bản nháp, câu báo lỗi), khung admin mới có menu phân cấp khai báo quyền, `/admin/settings[/category]`, `/admin/history`, `/admin/transfer`, `/admin/system`, `/admin/school/[schoolId]/...`, công tắc khẩn cấp ở tổng quan.
- **Kiểm tra**: web lint/typecheck/test (86) đạt, `next build` đạt, `test:arch` đạt, kit đạt; Playwright 390/1440 sáng/tối: sửa số và công tắc, bảng khác biệt, lưu, lịch sử, tìm không dấu, tình trạng, menu 390; 0 lỗi JS. Test khẳng định mọi khoá trong registry có điều khiển riêng và mặc định qua kiểm tra client.
- **Quyết định**: D-057 trang cài đặt dựng từ registry, nhóm lớn và nhãn nhóm con là dữ liệu UI, server thắng khi có.
- **Bổ sung cùng phiên**: theo T16a (cây registry, phạm vi quản lý): khu quản lý mở cho admin trường, mod, quản lý nhóm, quản lý trang; menu dựng theo phạm vi; `/admin/manage`; cài đặt cấp nhóm `/admin/group/[groupId]/...`; đăng bài với tư cách trang ở màn soạn bài. Web test 90 đạt, build đạt.
- **Tiếp theo**: Nghiệm thu với backend thật khi T16a vào main; hàng chờ kiểm duyệt cho mod.
- **Rủi ro**: Cấp trường chưa có tuyến ghi lô nên ghi lần lượt, lỗi giữa chừng để lại phần đã ghi (báo lỗi và tải lại registry).

## 2026-12-12 21:30 +07:00 · claude · claude/project-thread-touma6
- **Task**: Danh sách lưu riêng và ảnh quán cho campus.
- **Đã làm**: Client danh sách lưu và ảnh quán, `media-client.ts` (phiếu, PUT, báo xong, đọc trạng thái), `shared/lib/image.ts` nén WebP và bỏ EXIF qua canvas, `features/media` (hook tải nhiều ảnh, lưới chọn ảnh), `/lists`, `/lists/[id]` (đổi tên, xoá, bỏ mục, thêm ghim), nút Lưu ở thầy cô và quán, ảnh trong form đề xuất và dải ảnh ở chi tiết quán.
- **Kiểm tra**: web lint/typecheck/test (75) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối: lưu quán và thầy cô, thêm ghim, tải 2 ảnh; 0 lỗi JS, 0 tràn ngang.
- **Tiếp theo**: Nghiệm thu với backend thật; bản đồ khi có PMTiles.
- **Rủi ro**: PUT ảnh đi thẳng từ trình duyệt tới kho, cần CORS của bucket cho tên miền web; chưa kiểm với kho thật.

## 2026-12-11 15:35 +07:00 · claude · claude/project-thread-touma6
- **Task**: Màn Thầy cô và Ăn gì quanh trường (campus) cho bản ra mắt sớm.
- **Đã làm**: `campus-client.ts` (gỡ `authorId` của đánh giá ẩn danh khi parse, vị trí chỉ trong thân yêu cầu), dữ liệu thử campus, `features/campus` (danh sách và chi tiết thầy cô, sheet đánh giá theo tiêu chí, danh sách quán có lọc, chi tiết quán và chỉ đường, form đề xuất quán), ô Thầy cô và Quán ăn trong Khám phá.
- **Kiểm tra**: web lint/typecheck/test (70) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối, 0 lỗi JS, 0 tràn ngang sau khi sửa ô giá ở 390 px.
- **Quyết định**: D-056 quán ăn dạng danh sách trước, bản đồ khi có PMTiles; đánh giá ghi tên hiện "Học sinh trong trường" vì chưa có tuyến tra tên.
- **Tiếp theo**: Bản đồ MapLibre, ảnh quán, danh sách lưu campus.
- **Rủi ro**: Tuyến quán chưa trả thang điểm nên form dùng 1–5 mặc định của `campus.review.scale`.

## 2026-12-11 15:20 +07:00 · claude · claude/project-thread-touma6
- **Task**: Frontend phần app theo hướng `cfs` trong lúc Codex làm backend.
- **Đã làm**: Khung 5 mục (nút + mở sheet Tạo, thanh trái và cột phải trên desktop), confession giấy note có số #CFS, soạn bài có phạm vi, chi tiết bài và bình luận ẩn danh, cảm xúc nhấn giữ, lưu bài, hồ sơ `/u/[handle]`, mục Tôi, sửa hồ sơ, đã lưu, hashtag, tìm kiếm, Khám phá; đổi wordmark sang LTT CFS.
- **Kiểm tra**: web lint/typecheck/test (62) đạt, `next build` đạt, `test:arch` đạt; Playwright 390/1440 sáng/tối với dữ liệu thử, 0 lỗi JS, 0 tràn ngang.
- **Quyết định**: D-055 schema client nới lỏng, màu note ở client; thêm `@tanstack/react-query`, `vaul`, `sonner` theo Plan 2 §5.
- **Tiếp theo**: Nghiệm thu với backend thật; màn Thầy cô và Bản đồ.
- **Rủi ro**: Các tuyến T13c/F04a/F11 mới có trên nhánh backend, chưa vào main; feed chưa trả trạng thái đã lưu.

## 2026-12-11 14:35 +07:00 · claude · claude/project-thread-jvl8wf
- **Task**: Backend đi trước frontend sau khi PR #37 merge; mở PR #39.
- **Đã làm**: Khởi động lại nhánh từ main (d9b288c). Commit T13b (672524e) sau khi sửa lỗi chặn làm lộ người viết confession (D-052), sửa check-nats (ce52e9f), T13c hashtag, bài đã lưu, tìm kiếm (0cda562), F04a+F11 hồ sơ, link công khai, lời mời (a080b82).
- **Kiểm tra**: Codex: T13b 620 unit, tích hợp 89/89; T13c 706 unit, tích hợp Content 25, Community 59, Campus 4; F04a 709 unit, 139 ca PostgreSQL. CI PR #39 xanh ở ce52e9f.
- **Quyết định**: D-051, D-052 chủ dự án đã duyệt; D-053, D-054 chờ duyệt.
- **Tiếp theo**: Resume Codex cho T15d sau 18:02 (lệnh trong ACTIVE_TASK).
- **Rủi ro**: T15d dở dang chưa commit; auto mode chặn `--force-with-lease`, sau khi PR merge thì khởi động lại nhánh từ origin/main để đẩy fast-forward.

## 2026-12-07 23:10 +07:00 · claude · claude/project-thread-jvl8wf
- **Task**: Campus C1 cho bản ra mắt sớm theo yêu cầu chủ dự án.
- **Đã làm**: Codex dựng service campus (f3f7fbd). Claude review ẩn danh của đánh giá giáo viên, sửa check-keys đòi khoá ký media không tồn tại (9ecef8e), sửa mặt nạ quyền community thiếu bit MODERATE_PLACES (8ea93a7).
- **Kiểm tra**: Codex: tích hợp cục bộ 83/83, contracts 79/79. CI PR #37 xanh toàn bộ ở 8ea93a7, gồm lint/test và Testcontainers có PostGIS.
- **Quyết định**: D-049 đưa đánh giá giáo viên và bản đồ lên trước P4; D-050 thiết kế bản đồ.
- **Tiếp theo**: Chủ dự án review PR #37; giao diện web campus; backend kế tiếp xem ACTIVE_TASK.
- **Rủi ro**: Codex chỉ chạy test của service mình sửa nên bỏ sót test community; lần sau ghi rõ chạy test mọi package import registry quyền.

## 2026-12-07 21:40 +07:00 · claude · claude/project-thread-jvl8wf
- **Task**: Hoàn tất T11.14 sau khi máy mất mạng và Codex hết hạn mức.
- **Đã làm**: Resume Codex cho T11.14, review tuyến tải (chủ sở hữu, phiên mới, URL ký 60 giây), commit 13115a4. Nâng sharp 0.35.6 ở worktree riêng (1698c0b), sửa check-keys thiếu NKey media (c67ba9e), gộp 5aca747.
- **Kiểm tra**: Codex: turbo đạt, tích hợp 176/178, contracts 79/79. Claude: media unit và build đạt với sharp 0.35.6, thử thật ra WebP không còn EXIF; frozen install, typecheck media và identity đạt.
- **Quyết định**: D-048 bản xuất có nội dung ẩn danh của chính chủ.
- **Tiếp theo**: Chờ CI PR #37 và chủ dự án review.
- **Rủi ro**: Độ mới xác thực dựa trên thời điểm tạo phiên, giống xoá tài khoản và MFA.

## 2026-12-07 15:00 +07:00 · claude · claude/project-thread-jvl8wf
- **Task**: Điều phối Codex cho P1 backend trên PR #37.
- **Đã làm**: Commit T10.8 đóng vai tài khoản tổ chức (7cbb0af), T15c nhắc tên (71c5070), email Resend (b241aa2); sửa SC2016 ở 4 script (5f127cc, 91b5099); gộp main vào nhánh để PR hết xung đột (e310565).
- **Kiểm tra**: Codex chạy turbo, tích hợp PostgreSQL và NATS cục bộ, tất cả đạt (T10.8 79/79, T15c Content 22/22, Community 57/57, Notification 4/4, Identity 37/37). Claude chạy lại check-stack, agent-kit, ai-docs, ops/deploy 22/22.
- **Quyết định**: D-046 đóng vai, D-047 nhắc tên. Chủ dự án duyệt `resend` và `fflate`.
- **Tiếp theo**: Resume Codex cho T11.14 sau 17:22 (lệnh trong ACTIVE_TASK).
- **Rủi ro**: T11.14 dở dang chưa commit trong worktree; đừng commit trước khi test xanh.

## 2026-12-07 04:10 +07:00 · claude · chore/web/design-lab
- **Task**: Trạng thái chờ và phản hồi khi bấm theo yêu cầu chủ dự án.
- **Đã làm**: `docs/frontend/states.md` (mốc thời gian là config, 7 trạng thái nút, chống gửi trùng ba lớp, optimistic, skeleton, mạng chậm, offline, splash); cập nhật readme, components, screens. Bản mẫu: màn `states`, nút gửi chính (lưu bút, radio, theo dõi, lưu hồ sơ, tham gia, đăng bài, đăng nhập) có trạng thái đang xử lý, chặn bấm lặp, `?net=slow` giả lập mạng chậm.
- **Kiểm tra**: Playwright 25 màn × 390/1440 px × sáng/tối → 0 lỗi JS, 0 tràn ngang; bấm 3 lần liên tiếp → 1 yêu cầu, 2 lần bị chặn; nút lỗi → "Thử lại".
- **Quyết định**: Q07 ghi chủ dự án yêu cầu lần hai đặc tả nguồn tải nhạc; agent không viết phần này.
- **Tiếp theo**: Chủ dự án nhận xét; viết RFC F05–F08, F12; làm lại `apps/web`.

## 2026-12-07 03:45 +07:00 · claude · chore/web/design-lab
- **Task**: Thêm trang giới thiệu (landing) và ghi quyết định nguồn nhạc radio.
- **Đã làm**: Màn `landing` trong concept `cfs` (hero, con số, confession hot, 6 tính năng, radio, an toàn, kêu gọi đăng ký, footer); splash chuyển sang landing. Đặc tả F11 §1a, cập nhật screens, navigation, components. Q07 ghi lựa chọn của chủ dự án; agent không viết phần tải nhạc, pipeline nhận nguồn qua registry.
- **Kiểm tra**: Playwright landing 390/1440 px × sáng/tối → 0 lỗi JS, 0 tràn ngang; `node tools/agent-kit/check.mjs` → đạt.
- **Tiếp theo**: Chủ dự án nhận xét landing; viết RFC cho F05–F08, F12; làm lại `apps/web`.

## 2026-12-07 03:40 +07:00 · claude · claude/project-thread-jvl8wf
- **Task**: Điều phối Codex P1 backend: T11.15c, T17, T17b, T16a, T16b, T15, T15b.
- **Đã làm**: Review và commit 1b773d5 (nhật ký xoá B2), a753ecd (settings), 4224b64 (nhập YAML), c3b6017 (moderation), bfb87c7 (triển khai moderation), 44a47e2 (notification); mở PR #37. Đổi bucket thành `ltt-ops-erasure-meomeo`. Đặt luật tiết kiệm token cho Codex (in ít log, tắt plugin/MCP thừa, `AGENT_KIT_STOP=off`, `resume --last` khi bị ngắt).
- **Kiểm tra**: Mỗi commit: turbo theo gói, `test:arch`, `contracts:check`, `internal-calls.mjs --check`, `check-stack.mjs`, `agent-kit/check.mjs`, `ai-docs.mjs check`, `python -m unittest` ops/deploy đạt. Docker bị chặn trên máy nên check-nats và Testcontainers chạy ở CI.
- **Quyết định**: D-044 (settings), D-045 (phạm vi bài NULL xử lý ở cấp hệ thống tạm thời); chủ dự án duyệt `@aws-sdk/client-s3` và `yaml@2.9.1`.
- **Tiếp theo**: Codex hết hạn mức tới 07:02; tiếp T15b bằng `codex exec resume --last`, review, commit lên PR #37.
- **Rủi ro**: T15b chưa chạy kiểm tra; chưa thử B2 thật và staging Swarm.

## 2026-12-07 03:20 +07:00 · claude · chore/web/design-lab
- **Task**: Ghi quyết định của chủ dự án (Q04, Q07, Q09) và thêm liên kết mạng xã hội, link công khai, XP/cấp độ.
- **Đã làm**: Đặc tả: confession một font, màu giấy ngẫu nhiên do server gán; bài thường được chỉnh nền (F02.R16); radio ghép một file liền mạch, nguồn nhạc là registry hợp pháp, không tải từ Spotify (F07 §3a–3b); liên kết mạng xã hội trong bio (F04 §6); F11 xem không cần đăng nhập; F12 XP và cấp độ; câu hỏi Q17–Q19. Bản mẫu: nút logo mạng xã hội, thanh XP, màn `public` (toast và sheet mời đăng nhập), chọn nền cho bài thường.
- **Kiểm tra**: Playwright 23 màn × 390/1440 px × sáng/tối → 0 lỗi JS, 0 tràn ngang; `node tools/agent-kit/check.mjs` → đạt. Chromium headless của Playwright MCP đứng animation sau khi dựng lại màn (trình duyệt thật không bị), ảnh chụp tắt animation.
- **Tiếp theo**: Chủ dự án chốt nguồn nhạc radio (Q07) và các câu còn mở; rồi viết RFC cho F05–F08, F12.
- **Rủi ro**: Điều khoản Spotify, GIPHY và quyền phát nhạc chưa đối chiếu văn bản chính thức.

## 2026-12-07 02:40 +07:00 · claude · chore/web/design-lab
- **Task**: Vòng 4 phòng mẫu và bộ đặc tả theo nhận xét vòng 3 của chủ dự án.
- **Đã làm**: Concept `cfs`: chọn khối và khoá khi đăng ký, lưu bút làm lại (nhận/gửi, gửi ngay hoặc cuối khoá, chia sẻ), màn viết lưu bút, radio Chủ nhật 20:00 nhận lời nhắn kèm bài hát, bộ chọn GIF/sticker/emoji, nhạc, hashtag và gắn thẻ, bảng xếp hạng và thành tựu, thích trang cá nhân (commit 2bcbadf). Viết `docs/product/` (tổng quan, 10 file tính năng, 16 câu hỏi mở) và `docs/frontend/` (điều hướng, ngôn ngữ hình ảnh, bảng màn, component, tương tác).
- **Kiểm tra**: Playwright 22 màn × 390/1440 px × sáng/tối → 0 lỗi JS, 0 tràn ngang; `node tools/agent-kit/check.mjs` (xem commit).
- **Quyết định**: Chưa; các chỗ lệch Plan 2 và rủi ro bản quyền Spotify ghi ở `docs/product/open-questions.md` chờ chủ dự án.
- **Tiếp theo**: Chủ dự án nhận xét vòng 4 và chốt Q01–Q16; sau đó viết RFC cho F05–F08 và làm lại `apps/web`.
- **Rủi ro**: Điều khoản GIPHY và Spotify chưa kiểm chứng bằng tài liệu chính thức.

## 2026-12-05 16:30 +07:00 · claude · chore/web/design-lab
- **Task**: Vòng 3 phòng mẫu giao diện theo nhận xét vòng 2 của chủ dự án.
- **Đã làm**: Đổi `concepts/hub` thành `concepts/cfs` (LTT CFS): nút + ở giữa thanh dưới, bỏ tab Confession riêng, confession giấy note chọn nét chữ tay, đăng ký Google hoặc tên đăng nhập/email/mật khẩu, mục Tôi kiểu menu Facebook (acc quản lý, thẻ Quản lý, lối tắt, nhóm gập), sheet chuyển acc lớp/CLB, trang cá nhân và màn tuỳ biến kiểu Discord, lượt khách ghé bật tắt, cài đặt hai cột. Commit d43ee2c.
- **Kiểm tra**: `node --check concepts/cfs/app.js` → đạt; Playwright 20 màn × 390/1440 px × sáng/tối → 0 lỗi JS, 0 tràn ngang; thử chuyển acc, nút +, đổi màu/khung/bố cục ở màn tuỳ biến, độ mạnh mật khẩu → đúng.
- **Tiếp theo**: Chờ chủ dự án nhận xét `cfs`, rồi làm lại `apps/web`.

## 2026-12-05 14:45 +07:00 · claude · chore/web/design-lab
- **Task**: Vòng 2 phòng mẫu giao diện theo nhận xét của chủ dự án.
- **Đã làm**: Thêm `concepts/hub` (hướng chính) và `concepts/pulse` (so sánh), `shared/rx.js` + `rx.css` (thả cảm xúc nhấn giữ), màn riêng theo concept trong trình xem, thư viện chia Đề xuất và Tham khảo; xoá brutal, bento, terminal, swiss.
- **Kiểm tra**: `node --check` mọi file JS → đạt; Playwright 390 px và 1440 px cho 26 màn mới → 0 lỗi JS, 0 tràn ngang; thử nhấn giữ chọn "Haha" → đổi đúng nút và số đếm.
- **Quyết định**: Hướng UI tạm theo nhận xét vòng 2, chưa chốt; ghi trong project memory, chưa vào DECISIONS.
- **Tiếp theo**: Chờ chủ dự án nhận xét `hub` và `pulse`, rồi làm lại `apps/web`.

## 2026-12-05 11:46 +07:00 · codex · claude/project-thread-jvl8wf
- **Task**: T16a, nền tảng cho báo cáo và kiểm duyệt.
- **Đã làm**: Khung service, kho báo cáo và hồ sơ, sự kiện, xoá dữ liệu người báo cáo, migration Identity, cấu hình ACL kiểm thử.
- **Kiểm tra**: Turbo 28/28, kiến trúc, registry, stack tĩnh và kit đạt. PostgreSQL 18.4 đạt Moderation 3/3, Content 17/17, Community 54/54, Identity 35/35. Smoke service và ma trận ACL đạt với NATS 2.12.4 cục bộ. Docker bị `EPERM`.
- **Quyết định**: D-045 lưu mã hồ sơ chờ để thử lại việc giữ bằng chứng.
- **Tiếp theo**: Chủ dự án xác nhận phạm vi Content trước khi nối tuyến giữ bằng chứng, xử lý, kiểm toán, kháng nghị và Gateway.

## 2026-12-05 11:35 +07:00 · codex · claude/project-thread-jvl8wf
- **Task**: Bổ sung hồi quy T17 theo review Claude.
- **Đã làm**: Thêm 20 ca xác thực và quyền HTTP, 22 ca PostgreSQL, tách Gateway thành 6 ca. Sửa kiểm đầu vào trước khi gọi upstream, truy vấn khoá cha để mở khoá trường, và thêm `effective` vào YAML định dạng 1. Thay đổi chưa commit trên `1b773d5`.
- **Kiểm tra**: Turbo lint, typecheck, test và build đạt 15/15. Settings tích hợp 23/23 và Identity 35/35 trên PostgreSQL 18.4 cục bộ, smoke Settings dùng NATS 2.12.4. Kiến trúc, `ai-docs.mjs check` và `git diff --check` đạt. Bộ ca tích hợp dùng fixture cục bộ thay cho Docker.
- **Tiếp theo**: Review lại và chạy bộ tích hợp mặc định qua Docker trên CI. Việc nhập YAML tiếp tục chờ duyệt phụ thuộc.
- **Rủi ro**: Script bàn giao gặp `spawnSync git EPERM`, đã ghi bộ nhớ trực tiếp. Khoá hệ thống chặn nhóm được thử ở tầng lưu trữ vì registry chưa có khoá ghi được ở cả hai cấp.

## 2026-12-05 11:20 +07:00 · codex · claude/project-thread-jvl8wf
- **Task**: T17 Settings phần P1.
- **Đã làm**: API JWT qua Gateway, quyền theo cấp, ghi lô, khoá, lịch sử, tình trạng, xuất YAML, cài đặt cá nhân và xoá xuyên service. Thay đổi chưa commit trên `1b773d5`.
- **Kiểm tra**: Turbo lint, typecheck, test và build đạt 30/30. Settings tích hợp 1/1 và Identity 35/35 trên PostgreSQL 18.4, dùng NATS 2.12.4 cục bộ cho Settings. ACL và kiểm ACK khi áp lại consumer, kiến trúc, contracts, stack tĩnh và kit đạt. Docker gặp EPERM. Python đạt 18/19 do lỗi `ssh-keygen`.
- **Quyết định**: D-044 ghi cơ chế quyền chính thức, loopback P0, đồng bộ và dấu xoá cài đặt cá nhân, định dạng file xuất. Tra Context7 cho NATS.js 3.5.0.
- **Tiếp theo**: Chủ dự án duyệt phụ thuộc YAML đã khoá trước khi làm nhập YAML, `import_jobs` và test tương ứng. Chạy Docker/Swarm ở CI.
- **Rủi ro**: Serena bị chặn phê duyệt khi tra symbol. Script bàn giao gặp `spawnSync git EPERM`, đã cập nhật bộ nhớ trực tiếp.

## 2026-12-05 10:48 +07:00 · codex · claude/project-thread-jvl8wf
- **Task**: T11.15c nhật ký xoá B2 Object Lock và đối soát sau khôi phục.
- **Đã làm**: Package object-store, durable Identity, CLI đọc B2, cấu hình và cài secret, kiểm tra staging và runbook. Thay đổi chưa commit trên `13535eb`.
- **Kiểm tra**: Turbo 19/19 với pnpm 10.32.1 từ cache, PostgreSQL 18.4 tích hợp Identity 35/35, ACL và áp lại durable giữ vị trí ACK trên NATS 2.12.4 cục bộ. Kiến trúc, contracts, ma trận nội bộ, stack tĩnh, kit, ai-docs và ShellCheck đạt. Unit service-kit 32/32. Docker gặp EPERM, Python 18/19 vì lỗi `ssh-keygen`.
- **Quyết định**: D-042 bổ sung B2 COMPLIANCE, 120 ngày mặc định. Tra API `@aws-sdk/client-s3` bằng Context7 và ghim bản stable `3.1185.0` theo npm registry. Context7 trả tài liệu hiện hành vì chưa có chỉ mục riêng cho phiên bản này. Đối chiếu tài liệu API S3 của Backblaze về đường dẫn và Object Lock.
- **Tiếp theo**: Review, kiểm Swarm trên CI, cấp kho B2 và chạy diễn tập thật. Script bàn giao gặp `spawnSync git EPERM`, đã cập nhật bộ nhớ trực tiếp.

## 2026-12-05 04:11 +07:00 · codex · claude/project-thread-jvl8wf
- **Task**: T11.15b xoá tài khoản xuyên service.
- **Đã làm**: Migration và consumer Content, Community, Identity. Báo hoàn tất qua outbox, phát lại có giới hạn, ACL JetStream, script `apply-nats` và runbook. Thay đổi chưa commit.
- **Kiểm tra**: Turbo 32/32, PostgreSQL 18.4 đạt 105/105, ma trận ACL và áp lại consumer giữ vị trí ACK đạt với NATS 2.12.4 cục bộ. Kiến trúc, contracts, ma trận nội bộ, stack, ShellCheck và kit đạt. Docker gặp EPERM, Python đạt 18/19 do lỗi công cụ ký SSH.
- **Quyết định**: D-043 ghi UUID nil, thứ tự chuyển chủ, giữ kiểm toán, danh sách service báo hoàn tất và cách cập nhật ACL.
- **Tiếp theo**: Review T11.15b, chạy Docker/Swarm trên CI và thực hiện T11.15c sau khi duyệt đầu vào B2. Script bàn giao gặp `spawnSync git EPERM`, đã ghi bộ nhớ thủ công.
