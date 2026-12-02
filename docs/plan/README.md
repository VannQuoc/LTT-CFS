# Bộ kế hoạch LTT-CFS

> Trạng thái: **BẢN NHÁP v0.5, chờ duyệt vòng 5**. Plan chỉ được chốt khi cả chủ dự án và Claude cùng duyệt.

**LTT Confession** (repo LTT-CFS) là mạng xã hội kiểu confession dành cho học sinh THPT (bắt đầu với THPT Lý Tự Trọng, ~1.500 học sinh), sau này mở rộng thành nhiều trường trên cùng một hệ thống.

| # | File | Nội dung |
|---|------|----------|
| 1 | [01-tong-quan-kien-truc.md](01-tong-quan-kien-truc.md) | Mục tiêu, kiến trúc microservices, danh sách service, giao tiếp, cấu hình ba lớp (tóm tắt), chọn công nghệ, máy chủ, nguyên tắc mở rộng tính năng, an toàn, rủi ro, ADR |
| 2 | [02-frontend-ui-ux.md](02-frontend-ui-ux.md) | Định hướng thẩm mỹ, quy tắc chống "AI slop", design system (màu, font, font hiển thị đặc biệt), ảnh nhạy cảm, Next.js, SEO, danh sách màn hình kể cả quản trị, bảo mật phía client, quy trình duyệt thiết kế |
| 3 | [03-backend-va-trien-khai.md](03-backend-va-trien-khai.md) | Cấu trúc service, API, đăng nhập và xác thực hai bước, thiết kế tính năng lõi (nội dung tạm, nội dung nhạy cảm, kiểm duyệt, dữ liệu cá nhân), hiệu năng, hạ tầng một VPS Linux theo hồ sơ máy, CI/CD, giám sát, sao lưu, bảo trì, **cấu hình ba lớp** (§13) |
| 4 | [04-database-ha-tang.md](04-database-ha-tang.md) | Database theo service, phân quyền kiểu Discord, nhóm kiểu VNOJ, sự kiện, presence/đồng bộ, Valkey, media và vòng đời file, cấu hình PostgreSQL, chi phí, ma trận trường hợp biên, lưu giữ và xoá dữ liệu |
| 5 | [05-roadmap.md](05-roadmap.md) | Giai đoạn và tiêu chí, điều phối AI agent, việc ngay sau khi duyệt |
| 6 | [06-qa-test-review-ci.md](06-qa-test-review-ci.md) | Tự kiểm tra, review chéo Claude ↔ Codex, chống lách test, CI/CD trong giới hạn GitHub, chiến lược test |
| 7 | [07-agent-kit.md](07-agent-kit.md) | Bộ rule/skill/docs cho AI agent; kit v1.0 đã đóng gói (§7): `AGENTS.md`, `.agents/skills/`, MCP, `docs/ai/`, hook |
| — | [ra-soat-v0.5.md](ra-soat-v0.5.md) | **Báo cáo rà soát vòng 5**: 107 vấn đề tìm thấy và đã sửa (kể cả 40 mục từ lần review toàn bộ bằng Codex CLI, §9), những gì đã kiểm tra với nguồn ngoài, những gì còn để ngỏ, việc chuyển sang một VPS Linux (§10), hồ sơ máy theo giai đoạn (§11) và phương án cuối cùng để hạ cấu hình không hạ chất lượng (§12) |
| — | [reviews/codex-cli-v0.5.md](reviews/codex-cli-v0.5.md) | Nguyên văn review của Codex CLI cho bản v0.5 gốc |
| — | [reviews/codex-cli-toi-uu-cau-hinh.md](reviews/codex-cli-toi-uu-cau-hinh.md) | Nguyên văn review của Codex CLI về cách giảm cấu hình server (hồ sơ máy S / M / L, một phần đã thay ở lượt sau) |
| — | [reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md](reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md) | Nguyên văn thảo luận lại với Codex CLI: hạ cấu hình mà không hạ chất lượng, phương án cuối cùng |
| — | [reviews/codex-cli-agent-kit.md](reviews/codex-cli-agent-kit.md) | Nguyên văn Codex CLI phản biện thiết kế AI Agent Kit (Plan 7 §7) |

Bản xem nhanh màu và font (mở sẵn lựa chọn đã chốt): [../design/explorations/brand-explorer.html](../design/explorations/brand-explorer.html). Vòng 5 thêm mục **Font hiển thị đặc biệt**: ba vai trò, mỗi vai trò vài phương án để so sánh, có mẫu story với chú thích kiểu viên thuốc như Locket, xem được ở cả sáng và tối.

## Cần chủ dự án chốt ở vòng 5

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| T1 | Chọn font cho từng vai trò font hiển thị (mục "Font hiển thị đặc biệt" trong bản xem nhanh). Vai trò nào thấy không cần thì bỏ. | **Tròn**: `ui-rounded` (hiện SF Pro Rounded trên máy Apple), máy khác dùng Nunito. **Viết tay**: Patrick Hand. **Nổi bật**: Fraunces. |
| T2 | ~~Có nâng repo lên GitHub Pro không?~~ **Không cần nữa** (02/12/2026). | Repo đang để public, nên runner của GitHub, ruleset bảo vệ `main`, CodeQL và secret scanning đều miễn phí (Plan 3 §9). Chỉ quay lại câu này nếu anh muốn chuyển repo sang private. |
| T3 | Duyệt v0.5 để chuyển sang ghi ADR và đóng gói agent kit (Plan 7)? Còn chỗ nào muốn đổi không, kể cả các điểm Claude tự quyết trong [ra-soat-v0.5.md](ra-soat-v0.5.md) §7: giữ ảnh xem một lần thêm 24 giờ sau khi xem để người nhận báo cáo được; **vào trường bằng link mời hoặc mod trường duyệt** (trường chọn lúc đăng ký chỉ để gợi ý, Plan 4 §3); tính năng tuỳ chọn đăng confession sau khoảng ngẫu nhiên, mặc định tắt (Plan 3 §5.3)? | Duyệt được sau khi anh xem bản đã sửa theo review của Codex CLI; T1 trả lời cùng lúc hoặc trước khi bắt đầu P0 đều được. |
| T4 | ~~Thuê VPS cấu hình nào?~~ **Đã chốt 02/12/2026: thuê 2 vCPU / 4 GB (hồ sơ M).** | Đủ cho P0 và thử kín. Khi tính đủ cho toàn trường mà không đánh đổi chất lượng, ngân sách thiết kế vượt ngưỡng 85% của 4 GB khoảng 261 MiB, nên toàn trường trên 4 GB chỉ mở khi bài nghiệm thu trên VPS cùng gói đạt; không đạt thì nâng 4 vCPU / 6 GB (hồ sơ L) trước khi mở. Bật quét ảnh và video thì lập kế hoạch 8 GB. Nâng hồ sơ không phải sửa code (Plan 1 §4.4). |

## Quyết định vòng 5 (trả lời S1–S5, ngày 02/12/2026)

| Mã | Câu trả lời | Đưa vào plan |
|---|---|---|
| S1 | Giữ VPS Windows | ~~Staging, máy dự phòng nguội và runner CI tự host `ci`~~: đã thay bằng dòng dưới |
| S1, đổi ngày 02/12/2026 | Chuyển sang Linux làm chính, Windows chỉ dự phòng nếu cần; không cần staging và runner riêng, CI chạy hoàn toàn trên GitHub nếu không phải mua Pro | **Một VPS Linux**: staging thu gọn (~1,5 GB) trên cùng máy, chỉ bật khi phát hành, hằng đêm hoặc khi anh bật tay; mọi job CI trên runner của GitHub (repo public nên miễn phí, bỏ runner tự host); không còn máy dự phòng nguội, VPS hỏng thì thuê máy mới và khôi phục, RTO ≤ 4 giờ; VPS Windows chỉ là tuỳ chọn (Plan 1 §4.4, Plan 3 §7, §9, §11, [ra-soat-v0.5.md](ra-soat-v0.5.md) §10) |
| S2 | Thân bài dùng font hệ thống, chỗ khác dùng Lexend; thêm vài font cho tiêu đề và hiển thị đặc biệt, ví dụ font của Locket | Giữ Lexend + font hệ thống; thêm ba vai trò **font hiển thị** (Tròn, Viết tay, Nổi bật) với quy tắc dùng chặt (tối đa 2 chỗ mỗi màn hình, không dùng cho chữ dài, người dùng tắt được); story có 4 kiểu chữ và kiểu chú thích viên thuốc như Locket (Plan 2 §3.2, §8.6) |
| S3 | Ẩn ảnh khoả thân là tính năng bật tắt được | `safety.restricted.hideUntilReviewed`, mặc định bật, khuyến nghị khoá ở cấp hệ thống; trường nào tắt thì ảnh vẫn bị che với cảnh báo rõ hơn, không bao giờ tự hiện (Plan 1 §6, Plan 3 §5.16) |
| S4 | Được tạo `main` | Đã tạo `main` (một commit README); bộ plan mở PR vào `main` |
| S5 | Cấu hình chia ba phần: biến môi trường; config cho mọi tham số vận hành, chia mục, có giao diện cho admin; tính năng có giao diện cho mod và cài đặt của người dùng | **Cấu hình ba lớp**: env (chỉ bí mật và thứ cần trước khi service chạy) / config 13 mục có trang quản trị, lịch sử, quay lại / tính năng ở bốn cấp hệ thống → trường → nhóm → người dùng, cấp trên khoá được cấp dưới; service `settings` (Plan 3 §13, Plan 1 §3.6, Plan 2 §8.3, §8.4, §8.10, §8.11, Plan 4 §2, §5, §14.9) |
| Rà soát | Soát kỹ Plan 1–7 lần cuối trước khi duyệt | 107 vấn đề (39 cao, 46 trung bình, 22 thấp), đã sửa hết: [ra-soat-v0.5.md](ra-soat-v0.5.md) |
| Codex CLI | Gọi trực tiếp Codex CLI để review toàn bộ | Chạy trên máy anh, chế độ chỉ đọc: 40 mục, cả 40 đều đúng và đã sửa ([ra-soat-v0.5.md](ra-soat-v0.5.md) §9, [nguyên văn](reviews/codex-cli-v0.5.md)) |
| Giảm cấu hình | Tính năng nặng đang tắt nên chưa cần máy lớn; hỏi Codex cách tối ưu để giảm cấu hình | Codex đề xuất hồ sơ máy S / M / L; Claude áp dụng: service của tính năng đang tắt không chạy, PostgreSQL, Valkey, NATS, log theo hồ sơ, staging tạm trên runner GitHub, sửa vài chỗ tính sai (hàng đợi WebSocket, trần staging, công thức RAM PostgreSQL) ([ra-soat-v0.5.md](ra-soat-v0.5.md) §11, [nguyên văn](reviews/codex-cli-toi-uu-cau-hinh.md)). Một phần đã thay ở dòng dưới |
| Không hạ chất lượng | "Hạ cấu hình xuống không đồng nghĩa với việc giảm chất lượng code xuống"; thảo luận lại với Codex và chốt phương án cuối | Hồ sơ máy chỉ khác tài nguyên, không khác cách cài đặt; bỏ hồ sơ S; mọi thành phần lõi chạy ở mọi hồ sơ; staging chạy đúng file stack trên Swarm một node; deploy thiếu RAM thì dừng, không tự gây gián đoạn; chống dò mật khẩu bằng bộ đếm trong DB; một pipeline ảnh; hai `cloudflared`; giữ trace mọi request lỗi, chậm; ngân sách RAM theo service kiểm tra trong CI; toàn trường trên 4 GB phải qua bài nghiệm thu ([ra-soat-v0.5.md](ra-soat-v0.5.md) §12, [nguyên văn](reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md)) |

## Thay đổi v0.4 → v0.5

| Chủ đề | v0.4 | v0.5 |
|---|---|---|
| Cấu hình | Biến môi trường, công tắc nằm rải rác ở từng service | **Ba lớp** (env / config / tính năng bốn cấp), registry trong `contracts`, service `settings` + NATS KV, trang quản trị, `client-config` cho web (Plan 3 §13) |
| Font | Lexend + font hệ thống | Thêm **font hiển thị đặc biệt** ba vai trò, tải khi cần, người dùng tắt được (Plan 2 §3.2) |
| Ảnh khoả thân | Luôn ẩn chờ mod | Tính năng bật tắt, mặc định bật (Plan 3 §5.16) |
| Máy chủ | VPS Linux cho production, VPS Windows cho staging và dự phòng nguội | **Một VPS Linux** chạy theo hồ sơ máy M / L (chỉ khác tài nguyên), thuê ban đầu 2 vCPU / 4 GB, toàn trường cần qua bài nghiệm thu; staging là Swarm một node tạm trên runner của GitHub với đúng file stack; máy thay thế thuê theo giờ; VPS Windows tuỳ chọn (Plan 1 §4.4, Plan 3 §7) |
| CI/CD | Runner trên máy production, duyệt bằng GitHub Environment, CodeQL | Deploy kiểu kéo, mỗi bản phát hành qua staging trước, **production chỉ nhận tag có chữ ký của anh**; mọi job trên runner của GitHub (repo public); thiết lập an toàn cho repo public; công cụ quét miễn phí cộng CodeQL và secret scanning (Plan 3 §9, Plan 6 §6) |
| Tài khoản | Mật khẩu, OTP email | Quên mật khẩu, Turnstile, **xác thực hai bước cho admin và mod**, xoay khoá JWT, cookie và CSRF cụ thể, WebSocket không đặt token trên URL (Plan 3 §4, §5.6) |
| Media | Story ở bucket công khai, vòng đời 2 ngày cho mọi file tạm | Bucket theo phạm vi người xem; tiền tố có vòng đời khớp với hạn của từng loại nội dung tạm; xoá cache khi gỡ ảnh công khai (Plan 4 §9.3, Plan 3 §5.4, §5.11) |
| Kiểm duyệt | Xử lý khi có báo cáo | Hồ sơ, hàng đợi, xử phạt theo bậc, **kháng nghị**, **giữ bằng chứng** khi nội dung bị báo cáo (Plan 3 §5.17) |
| Dữ liệu cá nhân | — | Tải dữ liệu của tôi, xoá tài khoản xuyên service, nhật ký xoá để khôi phục không làm "sống lại" tài khoản, bảng lưu giữ dữ liệu (Plan 3 §5.18, Plan 4 §15) |
| Vận hành | — | `archive_timeout`, ngân sách kết nối PostgreSQL, diễn tập khôi phục cách ly, hạn mức Grafana Cloud, lịch bảo trì (Plan 3 §10–12, Plan 4 §12) |
| Giao diện | — | Chốt màu trạng thái, màn hình quản trị hệ thống, trang tính năng dựng từ registry, server chỉ render khung app, CSP cụ thể (Plan 2) |
| Sau review của Codex CLI | — | Phát hành bằng manifest có chữ ký ghim digest image; image build trên máy sạch; deploy từng service có kiểm tra RAM, quay lui cả bản; hợp đồng migration; khởi tạo từ máy trắng; khôi phục không bỏ WAL, phát lại outbox khi mất NATS, nhật ký xoá ngoài bản sao lưu, runbook chuyển máy chặn ghi ở tầng database và cô lập máy cũ; vòng đời phiên WebSocket; thu hồi phiên không qua Valkey; giữ bằng chứng đồng bộ; bỏ khử trùng lặp object; ID công khai không lộ thời điểm cho confession; khuyến nghị VPS 8 GB (ra-soat §9) |

## Lịch sử

### Quyết định vòng 4 (trả lời R1–R7, ngày 02/12/2026)

| Mã | Câu trả lời | Đưa vào plan |
|---|---|---|
| R1, R7 | Sẵn sàng thuê thêm VPS Linux nếu chuyển qua lại giữa hai hệ điều hành không gặp vấn đề | **Production trên VPS Linux** (Docker chạy thẳng, không cần ảo hoá lồng), VPS Windows làm staging và dự phòng nguội; yêu cầu VPS, công cụ, cloudflared, 7 quy tắc chạy được trên cả hai máy (Plan 1 §4.4, Plan 3 §7, §11) |
| R2 | Xanh đồng phục + Lexend + San Francisco, sáng/tối, thẻ confession nhiều màu | Token màu chốt; **Lexend cho tiêu đề, font hệ thống cho thân bài** (hiện SF trên máy Apple, vì Apple không cho nhúng SF làm web font) (Plan 2 §3.1, §3.2) |
| R3 | Danh sách service tạm ổn | Giữ nguyên, xem lại khi có số đo |
| R4 | Bật tắt được, người khác thấy cảnh báo ảnh nhạy cảm như Facebook | Ba mức `none` / `sensitive` (mờ + cảnh báo + "Xem ảnh") / `restricted` (ẩn chờ mod); công tắc cho trường và cho từng người (Plan 3 §5.16, Plan 2 §3.10, Plan 4 §5, §14.6) |
| R5 | Đồng ý B2 + Grafana Cloud | Giữ |
| R6 | Dự kiến `lttcfs.xyz` | Ghi vào plan; lưu ý email cho tên miền mới (Plan 3 §4.1) |

### Thay đổi v0.3 → v0.4

| Chủ đề | v0.3 | v0.4 |
|---|---|---|
| Máy chủ | Máy ảo Ubuntu trên Hyper-V của VPS Windows | **VPS Linux cho production**, VPS Windows cho staging + dự phòng nguội; RAM dư tăng từ ~1,2 GB lên ~2,7 GB |
| Chuyển máy | — | Quy tắc chạy được trên cả hai hệ điều hành, runbook chuyển máy không đổi DNS (nhiều connector Cloudflare Tunnel), diễn tập mỗi giai đoạn, job CI `portability` |
| Dựng máy | Script Hyper-V + VM | `ops/hosts/linux/bootstrap.sh` + `verify.sh` (11 bước), lưu ý cổng Docker đi vòng qua `ufw` |
| Thương hiệu | 7 hướng màu × 6 font để chọn | Chốt Xanh đồng phục, Lexend + font hệ thống, thẻ nhiều màu; huy hiệu xác minh dùng `accent-ink` |
| Ảnh nhạy cảm | Tự làm mờ và ẩn chờ mod | Cảnh báo kiểu Facebook, ba mức, các công tắc, không tải ảnh thật trước khi bấm, danh sách chặn theo hash |
| File | `03-backend-windows-server.md` | Đổi tên thành `03-backend-va-trien-khai.md` |

### Thay đổi v0.2 → v0.3 (theo góp ý vòng 2)

| Chủ đề | v0.2 | v0.3 |
|---|---|---|
| Cách chạy | Native Windows (WinSW), không Docker | **Docker Swarm 1 node trong máy ảo Ubuntu trên Hyper-V** của VPS; WSL2 và native Windows là phương án dự phòng (Plan 1 §4.4) |
| Cache | Garnet | **Valkey 9** |
| Hiệu năng dài hạn | Viết lại bằng Go nếu cần | **Đường lên Rust** theo cách Discord: viết lại service nóng hoặc module napi-rs, chỉ khi có số đo |
| Quan sát | Seq trên VPS | **Grafana Cloud gói miễn phí** (tiết kiệm ~300–500 MB RAM) |
| Sao lưu | pg_dump + WAL bằng rclone | **pgBackRest** (khôi phục về thời điểm bất kỳ) lên B2 |
| Frontend plan | Rút gọn chi tiết màn hình | **Khôi phục đầy đủ** điểm mạnh v0.1 + §4 tách bạch bài thường và confession; tên **LTT Confession**; bản HTML xem màu/font |
| Backend plan | — | Thêm thiết kế thông báo (gộp, giới hạn push), rate limit GCRA, tìm kiếm, tắt êm khi deploy; chi tiết VM, mạng, image, secret |
| Database plan | — | **Ma trận trường hợp biên** (~70 tình huống) ở Plan 4 §14 |
| Điều phối | Vai trò + mẫu task | Kênh giao tiếp, nhịp với người (tóm tắt hằng ngày, gom câu hỏi), giới hạn 3 PR chờ duyệt, cổng duyệt, bàn giao, xử lý bất đồng, đo chất lượng từng agent |

### Thay đổi v0.1 → v0.2 (theo góp ý vòng 1)

| Chủ đề | v0.1 | v0.2 |
|---|---|---|
| Kiến trúc | Monolith module hoá | **Microservices thô (~10 service)**, NATS JetStream, mỗi service một DB |
| Backend | .NET 10 | **Node.js 26 LTS + NestJS 12**; realtime bằng **uWebSockets.js** |
| Frontend | React + Vite | **Next.js 16**, SEO cơ bản cho trang công khai |
| UI/UX | Design system sơ lược | Định hướng thẩm mỹ, **quy tắc chống "AI slop"**, token chi tiết, quy trình duyệt thiết kế |
| Pháp lý | Có phần Nghị định 13/147 | **Bỏ**, chỉ giữ nguyên tắc riêng tư/an toàn cơ bản |
| Kiểm duyệt | Duyệt confession trước | **Đăng ngay, xử lý khi có báo cáo** (có công tắc duyệt trước theo trường) |
| Auth | Email, (SĐT OTP) | Email + Google, **OTP email bật/tắt**, SĐT chỉ là thông tin, SMTP tên miền hoặc dịch vụ rẻ |
| Phân quyền | RBAC có phạm vi | **Kiểu Discord**: role / tag / huy hiệu / ghi đè theo không gian; **nhóm kiểu VNOJ** (feed công khai + feed chỉ thành viên) |
| Presence/đồng bộ | Sơ lược | Nghiên cứu Slack, Discord, WhatsApp, Telegram → đăng ký presence theo màn hình, đồng bộ `pts` |
| Media | R2 | R2 + kho phụ hợp lệ (B2…), **không gom nhiều tài khoản Cloudflare** (vi phạm điều khoản) |
| Mã hoá, phụ huynh, ảnh thẻ | Có | **Bỏ** / để sau |
| AI agent | Mẫu task | Vai trò, review chéo Claude ↔ Codex, chống lách test, **Plan 7 agent kit** |
