# Rà soát Plan 1–7 trước khi duyệt (v0.5)

> Ngày: 02/12/2026 · Phạm vi: Plan 1–7, README, bản xem nhanh màu và font · Kết quả: **67 vấn đề, đã sửa hết** (53 ở lượt rà soát đầu, 14 ở lượt bổ sung sau góp ý thêm của anh và review của Codex, §8); còn 7 điểm để ngỏ có chủ đích (§7).

Vòng 5 anh yêu cầu soi kỹ từng mục trước khi duyệt: còn thiếu gì, chỗ nào chưa ổn, làm cho đúng và đủ. File này ghi lại cách rà soát, từng vấn đề đã tìm thấy và đã sửa ở đâu, những gì đã kiểm tra nhưng giữ nguyên, và những gì còn để ngỏ. Anh có thể duyệt dựa trên file này mà không cần đọc lại cả bảy plan.

## 1. Cách rà soát

1. **Đọc hết từng plan**, đối chiếu với mọi quyết định đã chốt ở vòng 1–5.
2. **Đối chiếu chéo giữa các plan**: cùng một việc (bucket media, cookie, runner CI, hạn xoá dữ liệu…) phải được mô tả giống nhau ở mọi file. Phần lớn lỗi tìm được nằm ở bước này.
3. **Đi hết từng luồng như người dùng và người vận hành thật**: đăng ký, quên mật khẩu, đăng bài rồi đổi phạm vi, story hết hạn, ảnh xem một lần, bị báo cáo, kháng nghị, xoá tài khoản, khôi phục bản sao lưu, đưa một bản sửa lỗi lên production.
4. **Kiểm tra lại với nguồn hiện tại (12/2026)** mọi chỗ dựa vào hạn mức hay khả năng của dịch vụ bên ngoài (§5).
5. **Kiểm tra tự động**: script dò mọi tham chiếu "Plan X §Y" xem có trỏ đúng mục có thật không; tìm chữ cũ còn sót sau các lần đổi thiết kế (Seq, Garnet, WinSW, story ở bucket công khai…).
6. **Bản xem nhanh**: mở ở 1400 px và 390 px, sáng và tối; kiểm tra font đã tải, không có lỗi trong console, không cuộn ngang, chữ tiếng Việt có dấu chồng (Ở, Ỗ, ặ) hiển thị đúng.

Mức độ:
- **Cao**: để nguyên thì lộ dữ liệu, mất dữ liệu, hoặc plan không làm được như đã viết.
- **Trung bình**: một luồng hay tính năng còn thiếu, hoặc các plan nói khác nhau; để nguyên sẽ gây lỗi hoặc phải làm lại.
- **Thấp**: câu chữ, tham chiếu, chi tiết nhỏ; không đổi thiết kế.

## 2. Tóm tắt

| Mức | Số vấn đề | Đã sửa |
|---|---|---|
| Cao | 12 + 1 | 13 |
| Trung bình | 23 + 11 | 34 |
| Thấp | 18 + 2 | 20 |
| **Cộng** | **67** | **67** |

(Số sau dấu cộng là lượt bổ sung ở §8.)

Ba nhóm đáng chú ý nhất:
- **CI/CD viết theo tính năng GitHub mà repo private không có** (bảo vệ nhánh, environment, CodeQL), cộng với việc agent dùng chung tài khoản GitHub của anh. Đã viết lại để production chỉ nhận tag có chữ ký của anh, không phụ thuộc vào gói GitHub.
- **Dữ liệu không biến mất đúng như đã hứa, hoặc biến mất quá sớm**: story còn trong cache CDN sau khi hết hạn; vòng đời kho 2 ngày xoá mất ảnh của bài tự xoá và ảnh xem một lần trước hạn; tài khoản đã xoá "sống lại" sau khi khôi phục bản sao lưu.
- **Thiếu những luồng một mạng xã hội cho học sinh bắt buộc phải có**: quên mật khẩu, xác thực hai bước cho admin và mod, kháng nghị, giữ bằng chứng khi nội dung bị báo cáo, thời hạn lưu giữ từng loại dữ liệu.

## 3. Các vấn đề đã sửa

### 3.1. Mức cao

| # | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|
| C1 | Deploy ở v0.4 dựa vào runner tự host đặt ngay trên máy production và "GitHub Environment protection" để duyệt. Repo private ở gói Free không có environment; gói Pro có environment nhưng không có người duyệt bắt buộc (chỉ có ở Enterprise hoặc repo public). Runner trên máy production còn là đường để code của một PR chạm tới production. | Deploy kiểu kéo: agent trên từng máy tự kéo bản mới; staging theo `main`, production chỉ khi có tag mang chữ ký của anh. Runner CI chuyển sang VPS Windows, Tailscale ACL chặn đường tới production. | Plan 3 §9; Plan 6 §6.2–6.4; Plan 5 P0 |
| C2 | Agent mở PR bằng tài khoản GitHub của anh. GitHub không cho người mở PR tự duyệt PR của mình, nên luật "bắt buộc 1 người duyệt" sẽ chặn chính anh; còn luật "chỉ chủ repo được tạo tag" không chặn được agent vì dùng cùng tài khoản. | Số lượt duyệt bắt buộc là 0, lần anh bấm merge là lần duyệt. Ranh giới thật là **chữ ký trên tag**: khoá ký chỉ có trên máy của anh (có passphrase hoặc khoá phần cứng), deploy agent kiểm tra với `ops/deploy/allowed_signers`. | Plan 3 §9; Plan 6 §6.2, §6.3 |
| C3 | Plan dùng CodeQL và secret scanning, hai thứ không miễn phí cho repo private. | Thay bằng Semgrep CE, gitleaks, osv-scanner, Trivy (quét file) và Dependabot alerts, đều miễn phí. | Plan 6 §6.1 |
| C4 | Story nằm ở bucket công khai có cache CDN: hết hạn rồi vẫn còn trong cache, ai có link vẫn xem được. | `media-public` chỉ còn ảnh của bài công khai, avatar, ảnh bìa. Mọi thứ khác ở `media-private`, chỉ đọc bằng URL ký có hạn, không qua cache. Gỡ ảnh công khai thì xoá cả cache. | Plan 4 §9.3; Plan 3 §5.11 |
| C5 | Token WebSocket đặt trên URL nên lọt vào log của proxy, Cloudflare và lịch sử trình duyệt. | Token gửi trong gói tin đầu tiên sau khi kết nối, quá 5 giây chưa xác thực thì đóng; kiểm tra header `Origin`; giới hạn số kết nối chưa xác thực theo IP. | Plan 3 §5.6; Plan 2 §12 |
| C6 | Admin và mod chỉ đăng nhập bằng mật khẩu: lộ một mật khẩu là lộ được tác giả confession và toàn quyền kiểm duyệt. Chưa có cách tạo admin hệ thống đầu tiên. | Xác thực hai bước bắt buộc cho admin, mod và người xem được tác giả ẩn danh (passkey hoặc TOTP, 10 mã khôi phục), xác thực lại sau 15 phút trước thao tác nhạy cảm; các tài khoản dịch vụ (GitHub, Cloudflare, B2, nhà cung cấp VPS…) đều bật 2FA; admin đầu tiên tạo bằng script `ops/scripts/grant-platform-admin`. | Plan 3 §4.1, §7.8; Plan 4 §4.4, §5, §14.1 |
| C7 | Thiếu `archive_timeout`: lúc ít ghi, một file WAL có thể nhiều giờ mới đầy nên chưa được đẩy lên B2, RPO 15 phút không đạt. | `archive_timeout = 300`; cảnh báo khi WAL chưa đẩy được quá 10 phút. | Plan 4 §12; Plan 3 §11 |
| C8 | Tổng pool kết nối của các service có thể chạm `max_connections = 100`, chưa tính sao lưu, migration và lúc cập nhật lần lượt có hai bản của một service cùng chạy. | Bảng ngân sách theo từng service: 54 kết nối khi chạy bình thường, đỉnh dự kiến ~76/100; tổng vượt ~80 thì thêm PgBouncer; cảnh báo khi vượt 80. | Plan 4 §12 |
| C9 | Diễn tập khôi phục dùng dữ liệu thật nhưng không cách ly: bản khôi phục có thể gửi push và email thật cho học sinh. | `APP_ENV=drill` ép tắt push và email, không bật cloudflared, chỉ vào qua Tailscale, không chạy crawler hay job gửi thông báo; xong thì xoá volume và secret. Dữ liệu thật không bao giờ dùng để dev hay test. | Plan 3 §11; Plan 6 §7.3 |
| C10 | Tài khoản đã xoá "sống lại" sau khi khôi phục một bản sao lưu cũ hơn thời điểm xoá. | `identity` giữ nhật ký xoá (chỉ id và thời điểm); sau mỗi lần khôi phục chạy lại việc xoá; có test bất biến. | Plan 3 §5.18; Plan 4 §15; Plan 6 §7.1 |
| C11 | Vòng đời 2 ngày của tiền tố `ephemeral/` xoá mất ảnh của bài tự xoá (hạn do người đăng chọn) và ảnh xem một lần chưa mở (giữ tới 7 ngày) trước hạn. Ảnh của bài tự xoá ở chế độ công khai lại nằm trong bucket có cache. | Hai tiền tố: `ephemeral/2d/` cho story, `ephemeral/10d/` cho bài tự xoá (tối đa 7 ngày, chỉ đặt lúc đăng) và ảnh xem một lần. File được chuyển vào đúng chỗ lúc đăng nên vòng đời tính từ lúc đăng. Giới hạn trên của các hạn này cố định trong registry, có test so với `ops/r2/lifecycle.json`. Không khử trùng lặp giữa file tạm và file lâu dài. Bài tự xoá luôn để ảnh ở `media-private`. | Plan 3 §5.4, §5.11; Plan 4 §9.3, §14.6, §15; Plan 6 §7.1 |
| C12 | Nội dung bị báo cáo có thể biến mất trước khi mod kịp xem: story hết hạn, ảnh xem một lần bị xoá ngay sau khi xem, tác giả xoá bài, thu hồi tin hoặc xoá tài khoản. Người quấy rối có thể xoá dấu vết như vậy. | Mỗi hồ sơ mới giữ bằng chứng: bản ghi gắn `hold_case_id`, file chép sang `evidence/`; chỉ mod đang xử lý hồ sơ đó xem được, có ghi nhật ký. Job dọn chỉ xoá cứng sau hạn 1 giờ để báo cáo gửi sát giờ vẫn kịp. Ảnh xem một lần giữ thêm 24 giờ sau khi xem để người nhận báo cáo được (config, đặt 0 thì xoá ngay). Tin đã thu hồi giữ bản gốc 30 ngày, chỉ để xử lý báo cáo. | Plan 3 §5.4, §5.5, §5.17; Plan 4 §5, §14.3, §14.7, §15; Plan 2 §8.4, §8.5 |

### 3.2. Mức trung bình

| # | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|
| M1 | Không có luồng quên mật khẩu; đăng ký và đăng nhập không có lớp chống bot. | Link đặt lại dùng một lần, sống 30 phút, DB chỉ lưu bản băm, đặt xong thì thu hồi mọi phiên. Cloudflare Turnstile ở đăng ký, đăng nhập sai nhiều lần, quên mật khẩu, gửi lại OTP. | Plan 3 §4.1; Plan 2 §8.1; Plan 4 §5 |
| M2 | Chưa có cách xoay khoá ký JWT; cookie refresh chưa ghi rõ thuộc tính; chưa nói chống CSRF. | Khoá có `kid`, đổi mỗi quý hoặc ngay khi nghi lộ; cookie `__Secure-rt` (HttpOnly, Secure, SameSite=Strict, Path=/api/v1/auth); endpoint dùng cookie kiểm tra `Origin`. | Plan 3 §4.2 |
| M3 | Plan 2 muốn server Next.js render dữ liệu cá nhân, trong khi cookie refresh chỉ gửi tới `/api/v1/auth` nên server không có phiên của người dùng. | Server chỉ render khung app; dữ liệu cá nhân lấy phía client; lần làm mới token đầu tiên trả kèm dữ liệu khởi động; thẻ Open Graph của bài công khai lấy qua API công khai. | Plan 2 §5 |
| M4 | Nhiều tab cùng làm mới token: dùng lại refresh token cũ bị coi là đánh cắp và thu hồi cả phiên. Plan 2 và Plan 4 còn nói khác nhau về chuyện này. | Chỉ một tab làm mới tại một thời điểm (Web Locks API), token mới gửi sang tab khác qua BroadcastChannel; server có cửa sổ ân hạn vài giây. Hai plan đã thống nhất. | Plan 2 §12; Plan 4 §14.1 |
| M5 | CSP chỉ ghi chung chung "chặt". | Liệt kê từng nguồn được phép: Turnstile, tên miền media, tên miền URL ký, `blob:`, `data:`, gateway, WebSocket, URL upload của R2, Grafana Faro. | Plan 2 §12 |
| M6 | Kiểm duyệt chỉ có câu "xử lý khi có báo cáo": thiếu hồ sơ, hàng đợi, bậc xử phạt, kháng nghị. | Hồ sơ gộp nhiều báo cáo, ưu tiên theo loại báo cáo, giữ hồ sơ 10 phút cho mod đã nhận, xử phạt theo bậc có lý do, kháng nghị trong 14 ngày do người khác người quyết định xem lại, trường hợp khẩn lên đầu hàng đợi. | Plan 3 §5.17; Plan 2 §8.4; Plan 4 §5 |
| M7 | Chưa có "Tải dữ liệu của tôi"; xoá tài khoản xuyên service còn sơ lược. | Mỗi service ghi phần dữ liệu của mình vào file xuất (giữ 7 ngày); xoá tài khoản chờ 30 ngày, mỗi service tự xoá hoặc ẩn danh hoá, có job đối soát. | Plan 3 §5.18; Plan 4 §14.1, §15 |
| M8 | Không có thời hạn lưu giữ cho từng loại dữ liệu. | Bảng lưu giữ và xoá dữ liệu; các con số là config `retention.*`. | Plan 4 §15 |
| M9 | Email bị trả lại hoặc bị đánh dấu spam không được xử lý: uy tín tên miền gửi giảm dần, OTP không tới được ai. | Nhận webhook trả lại và báo thư rác từ nhà cung cấp, ghi vào `email_suppressions` (chỉ lưu bản băm) để không gửi lại, nhắc người dùng cập nhật email; trần email mỗi ngày, gần chạm trần thì chỉ gửi email bảo mật và OTP. | Plan 3 §5.12; Plan 4 §5 |
| M10 | Đọc file thời khoá biểu (Excel, Word, PDF) chưa có biện pháp an toàn. | Kiểm tra loại file thật, giới hạn dung lượng, từ chối file có macro hoặc mật khẩu, chống zip bomb và XXE, chỉ đọc giá trị ô, chạy trong worker có giới hạn; file gốc chỉ tải về dạng tệp đính kèm; chống chèn công thức khi xuất Excel. | Plan 3 §5.10 |
| M11 | Chưa tính hạn mức gói miễn phí của Grafana Cloud. | Ghi hạn mức đã kiểm tra, cách giữ trong hạn mức (nhãn metrics, lấy mẫu trace, mức log), cảnh báo ở 70%; lỗi trình duyệt qua Grafana Faro. | Plan 3 §10; Plan 4 §13 |
| M12 | Chưa tính phút GitHub Actions: tháng bận có thể vượt 2.000 phút của gói Free. | Job nhẹ trên runner của GitHub, job nặng trên runner tự host `ci`; ước tính phút, theo dõi hằng tuần, vượt 70% thì chuyển thêm job sang `ci`. | Plan 6 §6.4 |
| M13 | Image PostgreSQL chính thức không có PostGIS và pgBackRest. | Tự build từ `postgres:18`, thêm PostGIS và pgBackRest. | Plan 3 §7.7 |
| M14 | Khoá mã hoá bản sao lưu không có bản sao ngoại tuyến: mất khoá là mất toàn bộ bản sao lưu. | Bản sao trong trình quản lý mật khẩu của anh và một bản in cất riêng; diễn tập hằng tháng chứng minh khoá vẫn đúng. | Plan 3 §11 |
| M15 | Kiểm thử tải chuẩn chạy trên VPS production, kể cả khi đã có người dùng thật. | Trước ra mắt vẫn chạy trên VPS production (chưa có ai dùng) với database dữ liệu giả riêng; sau ra mắt thì thuê theo giờ một VPS cùng cấu hình, dựng bằng `bootstrap.sh`, nạp dữ liệu giả. | Plan 6 §7.2 |
| M16 | Thiếu test cho cấu hình ba lớp và cho các bất biến mới (xác thực hai bước, nhật ký xoá, ảnh nhạy cảm, quyền cao). | Bộ test riêng cho cấu hình ba lớp; thêm vào bộ test bất biến. | Plan 6 §7.1, §7.4 |
| M17 | Màu trạng thái (thích, nguy hiểm, thành công, cảnh báo) chưa có giá trị và chưa kiểm tương phản. | Chốt giá trị cho sáng và tối, đạt ít nhất 4,9:1 trên mọi nền. | Plan 2 §3.1 |
| M18 | Không có màn hình quản trị hệ thống. | Config theo 13 mục, tính năng cấp hệ thống kèm công tắc khẩn cấp, tình trạng hệ thống, lịch sử thay đổi có nút quay lại, xuất/nhập YAML, người quản trị; khoá rủi ro cao bắt nhập lý do và xác thực lại. | Plan 2 §8.11 |
| M19 | Chưa quy định ai được đổi config và tính năng trên production; P0 chưa có khung cấu hình. | Quy định trong điều phối; P0 dựng khung cấu hình ba lớp trước khi làm tính năng. | Plan 5 P0, §4.2, §4.5; Plan 3 §13.6 |
| M20 | Danh sách rủi ro thiếu hạn mức gói miễn phí, chỉnh cấu hình sai qua giao diện, runner CI tự host. | Thêm ba rủi ro kèm cách giảm. | Plan 1 §7 |
| M21 | Agent kit chưa có hướng dẫn cho cấu hình. | `settings.md`, catalog sinh tự động, skill `env-var`, `config-key`, `feature-toggle`. | Plan 7 §2, §4 |
| M22 | Trang web chưa đăng nhập không biết các giá trị nó cần (ví dụ trường có bật đăng nhập Google không). | `GET /api/v1/client-config?school=<id>` chỉ trả khoá có `web` trong danh sách service đọc; review chặn khoá giúp lách kiểm duyệt. | Plan 3 §13.5 |
| M23 | Đổi bài từ công khai sang riêng không xoá cache CDN, ảnh vẫn xem được qua link cũ. | Chuyển file sang `media-private` và xoá cache của URL công khai cũ. | Plan 3 §5.11; Plan 4 §14.6 |

### 3.3. Mức thấp

| # | Vấn đề | Đã sửa | Ở đâu |
|---|---|---|---|
| L1 | "~900 hoạt động/ngày" không rõ là 900 lượt hay 900 người; ngân sách chưa nhắc Turnstile và GitHub Pro. | Ghi rõ ~900 người dùng hoạt động mỗi ngày (~60% số học sinh); thêm Turnstile và khuyến nghị GitHub Pro vào ngân sách. | Plan 1 §2 |
| L2 | Sơ đồ kiến trúc, số service và ngân sách RAM chưa tính service `settings`. | Thêm vào sơ đồ; ghi khoảng 12 service (kể cả `web`, `gateway`, `realtime`); RAM tính lại (lượt bổ sung tính lại lần nữa, xem N3–N4). | Plan 1 §3.1, §3.2, §4.4 |
| L3 | Plan ngầm hiểu NestJS hỗ trợ JetStream sẵn; thực tế transport NATS của Nest chỉ có NATS lõi. | `service-kit` dùng thẳng thư viện `@nats-io/*` cho JetStream và KV. | Plan 1 §4.3 |
| L4 | PostgreSQL 19 đã phát hành. | Chốt 18 hay 19 ở P0, trước khi có dữ liệu thật. | Plan 1 §4.3; Plan 5 P0 |
| L5 | Thiếu ADR cho cấu hình ba lớp và cho cách deploy. | ADR-0013, ADR-0014. | Plan 1 §8 |
| L6 | Tham chiếu sai: Feature RFC trỏ §4.2 (đúng là §4.4); "khi nào phải hỏi" trỏ Plan 5 §4.6 (đúng là §4.10). | Sửa. | Plan 5; Plan 7 |
| L7 | Còn sót Seq sau khi đã chuyển sang Grafana Cloud. | Đổi thành Grafana Cloud + Faro. | Plan 6 §8 |
| L8 | Câu về sao lưu NATS dễ hiểu nhầm là phải sao lưu. | NATS không cần sao lưu: cấu hình nằm trong repo, KV dựng lại từ DB, sự kiện chưa phát nằm trong outbox. | Plan 3 §11 |
| L9 | Tên file media dùng UUIDv7, lộ thời điểm tạo. | Chuỗi ngẫu nhiên 128 bit. | Plan 3 §5.11; Plan 4 §9.3 |
| L10 | Chưa ghi cách băm mật khẩu của PostgreSQL. | `password_encryption = scram-sha-256`. | Plan 4 §12 |
| L11 | Chưa có cách đếm người dùng hoạt động mà không dùng công cụ theo dõi bên thứ ba (phần lớn người dùng dưới 18 tuổi). | HyperLogLog trong Valkey, không lưu danh sách ai đã vào. | Plan 3 §10; Plan 4 §8 |
| L12 | Chưa có quy ước phiên bản API. | Ghi quy ước `/api/v1`, khi nào lên `/v2`. | Plan 3 §3 |
| L13 | Chưa có lịch bảo trì định kỳ. | Thêm lịch (xoay khoá, cập nhật, diễn tập). | Plan 3 §12 |
| L14 | Bản xem nhanh: màu huy hiệu, nút thích, chấm online chưa khớp token. | Sửa theo token. | `docs/design/explorations/brand-explorer.html` |
| L15 | Kit ghi "chỉ một font", trái với font hiển thị mới. | "Font theo Plan 2 §3.2". | Plan 7 §3 |
| L16 | Bảng font hiển thị ghi "số streak" dùng font Tròn, trái với bảng font chính (số đếm dùng Lexend). | Sửa ô đó. | Plan 2 §3.2 |
| L17 | Plan 2 ghi URL ảnh xem một lần "hết hạn sau vài giây", Plan 3 ghi 30 giây. | Thống nhất 30 giây. | Plan 2 §12 |
| L18 | Plan 4 gọi `uploads/` là bucket, thực ra là tiền tố tạm trong `media-private`. | Sửa, và ghi rõ đủ các tiền tố có vòng đời. | Plan 3 §5.11; Plan 4 §9.3, §14.6 |

## 4. Thêm mới theo câu trả lời vòng 5

| Mã | Anh yêu cầu | Đã đưa vào |
|---|---|---|
| S1 | Giữ VPS Windows | Staging, máy dự phòng nguội và runner CI tự host `ci` (Plan 1 §4.4; Plan 3 §7.4, §9, §11). |
| S2 | Thân bài dùng font hệ thống, chỗ khác dùng Lexend; thêm vài font cho tiêu đề, hiển thị đặc biệt kiểu Locket | Ba vai trò font hiển thị: **Tròn**, **Viết tay**, **Nổi bật**, mỗi vai trò có font đề xuất và phương án khác. Quy tắc: tối đa 2 chỗ mỗi màn hình, không dùng cho chữ dài, người đăng confession không chọn font, cỡ tối thiểu, chỉ tải khi cần, không tải khi trình duyệt bật tiết kiệm dữ liệu, người dùng tắt được (`display.decorativeFonts`). Story có 4 kiểu chữ và 3 kiểu nền chữ, có kiểu viên thuốc mờ như chú thích của Locket (Plan 2 §3.2, §8.6; bản xem nhanh). |
| S3 | Ẩn ảnh khoả thân là tính năng bật tắt được | `safety.restricted.hideUntilReviewed`, mặc định bật, khuyến nghị khoá ở cấp hệ thống. Trường nào tắt thì ảnh vẫn bị che với cảnh báo rõ hơn, không bao giờ tự hiện, vẫn vào hàng đợi mod (Plan 1 §6; Plan 3 §5.16; Plan 4 §14.6). |
| S4 | Được tạo `main` | Đã tạo `main` (một commit README); bộ plan mở PR vào `main`. |
| S5 | Cấu hình chia ba phần: env; config có giao diện cho admin; tính năng có giao diện cho mod và người dùng | **Lớp 1, env**: chỉ bí mật và thứ phải có trước khi service chạy, kiểm tra bằng schema, catalog sinh tự động. **Lớp 2, config**: mọi tham số vận hành không bí mật, chia 13 mục, trang quản trị có lịch sử và quay lại. **Lớp 3, tính năng**: công tắc ở bốn cấp hệ thống → trường → nhóm → người dùng, cấp trên khoá được cấp dưới, có giá trị an toàn khi không đọc được. Service `settings` chỉ lo việc ghi; các service đọc qua NATS KV nên `settings` dừng cũng không ảnh hưởng (Plan 3 §13; Plan 1 §3.6; Plan 2 §8.3, §8.4, §8.10, §8.11; Plan 4 §2, §5, §14.9; Plan 6 §7.4; Plan 7 §4). |

## 5. Đã kiểm tra với nguồn bên ngoài (12/2026)

| Điều kiểm tra | Kết quả và ảnh hưởng tới plan |
|---|---|
| Giới hạn GitHub cho repo private | Gói Free: 2.000 phút Actions mỗi tháng, không có bảo vệ nhánh, ruleset, environment. Gói Pro: 3.000 phút, có ruleset và environment, nhưng người duyệt bắt buộc ở environment chỉ có ở Enterprise hoặc repo public. CodeQL và secret scanning cho repo private phải trả tiền. GitHub không cho người mở PR tự duyệt. Dẫn tới C1–C3. |
| GitHub Container Registry | Dung lượng và băng thông image hiện miễn phí, kể cả image private; GitHub cam kết báo trước nếu đổi. |
| Grafana Cloud Free | 10.000 chuỗi metrics, 50 GB log và 50 GB trace mỗi tháng, giữ 14 ngày, 3 người dùng; Faro 50.000 phiên mỗi tháng. |
| Cloudflare Turnstile, R2 | Turnstile miễn phí, không giới hạn lượt kiểm tra, tối đa 20 widget. R2 miễn phí 10 GB, 1 triệu thao tác ghi và 10 triệu thao tác đọc mỗi tháng. Quy tắc vòng đời của R2 lọc được theo tiền tố, xoá file sau số ngày đặt trước, thường trong vòng 24 giờ sau mốc (tức là muộn hơn chứ không sớm hơn), tối đa 1.000 quy tắc mỗi bucket; đủ cho thiết kế ở C11. |
| PostgreSQL | Bản 19 đã phát hành; dẫn tới L4. |
| NestJS | Transport NATS chỉ hỗ trợ NATS lõi, không có JetStream và KV; dẫn tới L3. |
| Font | Mọi font đề xuất dùng giấy phép SIL OFL, có đủ dấu tiếng Việt; đã loại Fredoka vì không có tiếng Việt. Apple không cho nhúng San Francisco làm web font, nên thân bài dùng font hệ thống (máy Apple tự hiện SF), còn `ui-rounded` hiện SF Pro Rounded trên máy Apple. |

## 6. Đã soát, giữ nguyên

Những phần dưới đây đã đọc lại theo từng luồng và không thấy cần đổi:
- Ranh giới ẩn danh của confession: liên kết tác giả nằm ở bảng riêng, không bao giờ ra API; test duyệt toàn bộ JSON, sự kiện realtime và push.
- Thuật toán tính quyền theo đúng cách của Discord, quyền hiệu lực tính sẵn trong Valkey.
- Outbox và inbox cho sự kiện, hợp đồng sự kiện có phiên bản.
- Presence đăng ký theo màn hình, đồng bộ nhiều thiết bị bằng `pts`.
- Feed theo `audience_key`, phân trang con trỏ.
- Danh sách service (anh đã chốt "tạm ổn" ở vòng 4): chỉ thêm `settings`.
- Ma trận trường hợp biên: giữ cấu trúc, chỉ thêm dòng mới.
- Lộ trình P0–P5+ và cách điều phối agent.

## 7. Còn để ngỏ có chủ đích

| Điểm | Khi nào chốt | Ai chốt |
|---|---|---|
| Font cho từng vai trò font hiển thị | Câu T1 ở README, trước khi làm màn hình có font hiển thị | Anh |
| Có nâng GitHub Pro không | Câu T2 ở README, lúc dựng repo ở P0 | Anh |
| PostgreSQL 18 hay 19 | P0, trước khi có dữ liệu thật (Plan 1 §4.3) | Claude đề xuất theo tình trạng bản vá, PostGIS và pgBackRest lúc đó; anh duyệt |
| Model và ngưỡng của bộ quét ảnh nhạy cảm | P1, đo trên một bộ ảnh thử (Plan 3 §5.16) | Claude đề xuất kèm số đo; anh duyệt |
| Con số tải mục tiêu cho kiểm thử tải | Sau lần kiểm thử tải đầu tiên (Plan 3 §8, Plan 6 §7.2) | Claude |
| Tên miền `lttcfs.xyz` | Nên mua sớm, ít nhất một tháng trước khi mở cho người dùng, để email không vào thư rác (Plan 3 §4.1) | Anh |
| Giữ ảnh xem một lần thêm 24 giờ sau khi xem để người nhận báo cáo được | Đây là đề xuất mới ở bản này (C12). Nếu anh muốn ảnh bị xoá ngay khi xem như v0.4 thì chỉ cần đặt config về 0, không phải sửa thiết kế. | Anh |

## 8. Lượt bổ sung (02/12/2026, sau góp ý thêm của anh và review của Codex trên PR #1)

Anh gửi thêm một bản review chi tiết, và Codex tự review PR #1. Phần lớn điểm trong bản review đó đã được sửa ở v0.5 (Seq, "một font" và tham chiếu sai ở Plan 7, `archive_timeout`, xác thực WebSocket, SSR với cookie refresh, font kiểu Locket và giấy phép SF, giới hạn chỗ dùng font hiển thị, cấu hình ba lớp và ranh giới của `school_settings`). Những điểm còn đúng với v0.5 được sửa như sau:

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| N1 | Trung bình | Plan 4 §2 ghi bảng của `media` là `media_objects`, `media_variants`, `storage_pools`, `upload_tickets`, còn §5 và Plan 3 dùng `media_assets` (kích thước ảnh nằm trong cột `variants`) và `media_blocklist`. | Thống nhất: `media_assets`, `media_blocklist`, `storage_pools`, `upload_tickets`, có cột cho từng bảng. | Plan 4 §2, §5 |
| N2 | Thấp | RTO là ≤ 2 giờ ở Plan 3 §1 nhưng mục tiêu chuyển máy là ≤ 1 giờ ở Plan 1 §4.4 và Plan 3 §11. | Thống nhất ≤ 1 giờ, đo bằng diễn tập chuyển máy. | Plan 3 §1 |
| N3 | Cao | `media` chạy sharp, ffmpeg và ONNX Runtime nhưng được tính ~90 MB như service thường, ví dụ giới hạn 128 MB: upload ảnh đầu tiên là bị hệ điều hành giết. | Tách hai container từ cùng codebase: `media` (API) và `media-worker` (trần 768 MB, mỗi lần một job, sharp `concurrency(1)`, `stop-first` khi deploy). | Plan 1 §3.3, §4.4; Plan 3 §5.16, §7.5; Plan 4 §12 |
| N4 | Trung bình | Ngân sách RAM lấy ~90 MB mỗi service Node, thấp hơn thực tế (110–140 MB với NestJS, Fastify, Drizzle, OpenTelemetry, client Valkey và NATS). | Tính lại: còn dư ~1,6 GB trên 6 GB (không phải ~2,6 GB); giới hạn 192 MB cho service nghiệp vụ, 320 MB cho `web`; khuyến nghị 8 GB nếu giá chênh ít; đo lại ở P1. | Plan 1 §4.4; Plan 3 §7.5 |
| N5 | Trung bình | Plan 3 §9 nói `docker stack deploy` cập nhật "từng service", nhưng lệnh đó cập nhật mọi service cùng lúc; với start-first, RAM của bản cũ và bản mới cộng dồn. | `deploy.sh` cập nhật lần lượt từng service bằng `docker service update`; `docker stack deploy` chỉ khi file stack đổi. | Plan 3 §9 |
| N6 | Trung bình | Còn phương án dự phòng "build image ngay trên máy chủ production". | Bỏ: không bao giờ build trên máy production, image luôn build trên runner `ci`. | Plan 3 §7.6 |
| N7 | Trung bình | VPS Windows 6 GB chỉ còn ~3,8 GB cho máy ảo, không chạy nổi nguyên cấu hình production khi phải gánh thay. | `ops/env/failover.env`: hạ `shared_buffers`, giới hạn RAM, mỗi service một bản, tạm dừng crawl và upload video; diễn tập chuyển máy dùng đúng file này. | Plan 3 §11; Plan 1 §4.4 |
| N8 | Trung bình | Ghim Node 26, NestJS 12 cùng nhiều module native mà chưa có bước kiểm tra chúng chạy được trên image đã chọn. | Bước "Kiểm tra runtime" đầu P0: build image thử với uWebSockets.js, sharp, argon2, onnxruntime-node, xác nhận bản ổn định thực tế, ghi ADR. | Plan 5 P0 |
| N9 | Trung bình | Khi trường tắt ẩn ảnh khoả thân, ảnh `restricted` có nút "Xem ảnh", nhưng test bất biến lại ghi cứng "API không bao giờ trả URL ảnh `restricted`". | Khi tắt, URL chỉ trả qua endpoint mở ảnh sau khi người xem bấm, không có sẵn trong feed; test bất biến chạy với cả hai giá trị của công tắc. | Plan 3 §5.16; Plan 6 §7.1 |
| N10 | Trung bình | Chưa chốt cách client báo đang "đăng với tư cách" trang tổ chức nào, và ai kiểm tra quyền. | Token chỉ chứa `userId`; header `X-Act-As`, gateway kiểm tra `account_managers`, service ghi cả người thật và tài khoản; confession và chat ẩn danh không nhận header này. | Plan 3 §4.3 |
| N11 | Trung bình | Chưa có cách xác thực khi service gọi service mà không có phiên người dùng (trang công khai, job của worker). | Token dịch vụ sống 60 giây ký bằng khoá riêng của từng service, kiểm tra `aud` và danh sách endpoint nội bộ được phép; có người dùng thì gửi kèm access token gốc. | Plan 3 §4.2 |
| N12 | Trung bình | Relay của outbox chưa nói cách tránh phát trùng khi một service chạy nhiều bản. | `SELECT … FOR UPDATE SKIP LOCKED` theo lô, đánh dấu đã gửi trong cùng giao dịch, `LISTEN/NOTIFY` để thức dậy; `Nats-Msg-Id` và `inbox` chặn trùng nếu vẫn lọt. | Plan 4 §6 |
| N13 | Trung bình | Chưa có quy trình khởi tạo production lần đầu (database, user, trường đầu tiên, role mặc định) và cách chạy migration cho nhiều database. | `ops/scripts/bootstrap-production` chạy lại được; migration chạy theo từng service bằng user của riêng database đó, không dùng superuser. | Plan 4 §4.4; Plan 3 §9; Plan 5 P0 |
| N14 | Thấp | Codex: tiêu chí P3 "file bị xoá ≤ 10 phút sau hạn" mâu thuẫn với việc chờ 1 giờ cho báo cáo gửi sát giờ (lỗi do chính lượt sửa C12 tạo ra). | Tiêu chí mới: không lấy được ngay khi hết hạn; xoá thật trong vòng 2 giờ, trừ bản giữ làm bằng chứng. | Plan 5 P3 |

Một điểm trong bản review được cân nhắc nhưng giữ nguyên: đề xuất gộp cấu hình vào `community` thay vì service `settings` riêng để tiết kiệm RAM. Giữ service riêng vì cấu hình thuộc mọi service chứ không riêng `community`, chỉ `settings` được ghi vào NATS KV, và các service đọc từ KV nên `settings` dừng cũng không ảnh hưởng (ADR-0013). Cái giá là ~130 MB RAM, đã tính trong ngân sách ở N4. Nếu số đo ở P1 cho thấy thiếu RAM, có thể chạy `settings` chung tiến trình với `community` mà không đổi hợp đồng.
