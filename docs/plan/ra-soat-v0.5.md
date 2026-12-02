# Rà soát Plan 1–7 trước khi duyệt (v0.5)

> Ngày: 02/12/2026 · Phạm vi: Plan 1–7, README, bản xem nhanh màu và font · Kết quả: **107 vấn đề, đã sửa hết** (53 ở lượt rà soát đầu; 14 ở lượt bổ sung sau góp ý thêm của anh và review của Codex trên PR, §8; 40 ở lượt review toàn bộ bằng Codex CLI, §9); còn 10 điểm để ngỏ có chủ đích (§7).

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
| Cao | 12 + 1 + 26 | 39 |
| Trung bình | 23 + 11 + 12 | 46 |
| Thấp | 18 + 2 + 2 | 22 |
| **Cộng** | **107** | **107** |

(Số thứ hai là lượt bổ sung ở §8, số thứ ba là lượt review bằng Codex CLI ở §9.)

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
| Font cho từng vai trò font hiển thị | **Đã chốt 02/12/2026** (T1): Tròn `ui-rounded`/Nunito, Viết tay Patrick Hand, Nổi bật Fraunces | Anh |
| PostgreSQL 18 hay 19 | P0, trước khi có dữ liệu thật (Plan 1 §4.3) | Claude đề xuất theo tình trạng bản vá, PostGIS và pgBackRest lúc đó; anh duyệt |
| Model và ngưỡng của bộ quét ảnh nhạy cảm | P1, đo trên một bộ ảnh thử (Plan 3 §5.16) | Claude đề xuất kèm số đo; anh duyệt |
| Con số tải mục tiêu cho kiểm thử tải | Sau lần kiểm thử tải đầu tiên (Plan 3 §8, Plan 6 §7.2) | Claude |
| Tên miền `lttcfs.xyz` | Nên mua sớm, ít nhất một tháng trước khi mở cho người dùng, để email không vào thư rác (Plan 3 §4.1) | Anh |
| Có giữ VPS Windows không | Không còn ảnh hưởng tới plan (§10). Nếu anh giữ, Claude kiểm tra ảo hoá lồng; không có thì nên huỷ (Plan 3 §7.4) | Anh |
| Repo giữ public hay chuyển private | Plan viết cho repo public (miễn phí Actions, ruleset, CodeQL). Chuyển private vẫn an toàn nhờ tag có chữ ký, chỉ cần áp phần "nếu chuyển private" ở Plan 3 §9 và Plan 6 §6.4 | Anh |
| Giữ 2 vCPU / 4 GB cho toàn trường hay nâng 4 vCPU / 6 GB | Sau bài nghiệm thu ở cuối P1 trên VPS thuê theo giờ cùng gói (Plan 1 §4.4); trên giấy 4 GB thiếu ~261 MiB nên khả năng cao phải nâng (§12) | Claude đo và báo kèm số liệu; anh quyết |
| Cách cấp tư cách thành viên trường ở P1 (link mời hoặc mod trường duyệt, K19) | Đề xuất của Claude ở bản này; anh có thể chọn cách khác, ví dụ tin trường tự khai trong giai đoạn thử nghiệm kín | Anh |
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

## 9. Lượt bổ sung lần 2 (02/12/2026, review toàn bộ bằng Codex CLI)

Theo yêu cầu của anh, Codex CLI được chạy trực tiếp trên máy anh (chế độ chỉ đọc, `codex exec --sandbox read-only`) để review độc lập toàn bộ bản v0.5 gốc (commit `ee6b526`). Codex trả về **40 mục** (26 cao, 12 trung bình, 2 thấp) và kết luận "chưa nên duyệt làm đặc tả cho agent". Claude đã đối chiếu từng mục với bản hiện tại: **cả 40 mục đều đúng**, không mục nào sai. 11 mục đã được sửa một phần ở lượt §8 (commit `98560bf`), nhưng vẫn còn thiếu đúng chỗ Codex chỉ ra, nên cũng được sửa tiếp. Bản gốc của review nằm ở [reviews/codex-cli-v0.5.md](reviews/codex-cli-v0.5.md).

Nhìn chung các lượt rà trước soát tốt tính nhất quán giữa các plan, còn Codex soi sâu hơn vào **những gì xảy ra khi có sự cố hay có người cố tình làm sai**: image bị đẩy đè, runner bị code PR làm bẩn, sao lưu bị tua ngược, NATS mất dữ liệu, cache bị đuổi, hai connector cùng chạy, worker giải mã một ảnh "bom".

### 9.1. Hạ tầng, triển khai, khôi phục

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| K1 | Cao | Chữ ký tag chỉ xác thực commit, không ràng buộc image: tag image trên GHCR có thể bị đẩy đè; khoá tin cậy lại đọc từ chính repo cần kiểm tra. | Manifest phát hành ghim **digest** từng image, nằm trong commit được ký; CI so digest với lần build của `main`; deploy agent chỉ chạy `image@sha256:…`; quay lui dùng manifest cũ; khoá tin cậy ở `/etc/ltt/` trên máy, ngoài repo. | Plan 3 §9, §7.10; Plan 6 §6.1, §6.3; Plan 7 §4 |
| K2 | Cao | Runner chạy code PR cũng build và đẩy image phát hành; daemon Docker và cache tồn tại qua các job; máy dự phòng dùng chung với runner. | Image phát hành build trên runner của GitHub (máy sạch); runner `ci` mỗi job một daemon Docker mới, không có quyền ghi registry; khi Windows nhận production thì dừng, gỡ runner, xoá dữ liệu CI trước khi nạp secret. | Plan 3 §9, §11; Plan 6 §6.4 |
| K3 | Cao | Cập nhật start-first chưa bảo đảm RAM, pool DB và quay lui toàn bộ (98560bf đã chuyển sang cập nhật lần lượt). | Deploy agent chờ từng service hội tụ, kiểm tra RAM trống và kết nối DB trước mỗi service (không đủ thì `stop-first`), smoke lỗi thì quay lui cả bản phát hành theo manifest; PostgreSQL, NATS, Valkey luôn `stop-first` theo runbook. | Plan 3 §7.5, §9; Plan 4 §12 |
| K4 | Cao | Bảng RAM chưa chứng minh "6 GB là đủ": tới ngưỡng 85% chỉ còn rất ít (98560bf đã tính lại ~130 MB/service nhưng vẫn ghi "dư ~1,6 GB"). | Bảng có tổng (~4,5 GB) và ngưỡng 85%: máy 6 GB chỉ còn ~0,6 GB, máy 8 GB còn ~2,3 GB. **Khuyến nghị 8 GB**; 6 GB chỉ giữ khi kiểm thử tải ở P1 (cùng lúc với media, sao lưu, deploy) đạt; đo bảng RAM theo từng container. Câu hỏi T4. | Plan 1 §4.4, §7; Plan 3 §1; Plan 5 P1 |
| K5 | Cao | Cấu hình PostgreSQL vượt ngân sách 1,2 GB (`work_mem` nhân số phiên, autovacuum mặc định dùng `maintenance_work_mem` cho mỗi worker). | `shared_buffers` 640 MB, `work_mem` 4 MB, `maintenance_work_mem` 128 MB, `autovacuum_work_mem` 64 MB × 2 worker, tắt truy vấn song song; ngân sách ~1,3 GB có phép tính; đo ở P1 khi chạy cùng sao lưu, migration, deploy. | Plan 4 §12; Plan 1 §4.4 |
| K6 | Cao | Media worker thiếu giới hạn theo dữ liệu đã giải mã (pixel, khung hình, thời lượng), chưa gắn job với đúng object đã nhận. | Giới hạn 40 megapixel, chỉ khung đầu ảnh động, `ffprobe` trước khi chuyển mã, giới hạn luồng, thời hạn mỗi job, một job nặng mỗi lúc; chữ ký upload gồm dung lượng; worker kiểm tra ETag và dung lượng thật. | Plan 3 §5.11, §13.3; Plan 4 §14.6 |
| K7 | Cao | Máy Windows 6 GB chưa đủ căn cứ để nhận production; WSL2 cũng cần ảo hoá lồng nên không phải phương án thay khi thiếu ảo hoá lồng; WSL2 mặc định chỉ lấy 50% RAM. | Kiểm tra ảo hoá lồng đầu P0; không có thì staging và dự phòng chuyển sang VPS Linux (thuê theo giờ khi cần); `.wslconfig` đặt RAM rõ; danh sách chức năng giữ và tạm dừng khi chạy dự phòng; đo thật trên máy Windows ở lần diễn tập đầu. | Plan 3 §7.4, §11; Plan 1 §7; Plan 5 P0 |
| K8 | Trung bình | RTO chưa có định nghĩa chung (98560bf đã thống nhất 1 giờ). | Đồng hồ chạy từ lúc quyết định chuyển máy tới khi smoke qua tên miền thật đạt và người dùng ghi được; RPO 15 phút cho PostgreSQL; media và sự kiện có cách phục hồi riêng. | Plan 3 §1, §11; Plan 5 P0 |
| K9 | Cao | Giới hạn hàng đợi WAL của pgBackRest bỏ WAL khi đầy mà vẫn báo thành công, làm đứt PITR. | Không đặt `archive-push-queue-max`; cảnh báo theo `pg_stat_archiver` và dung lượng `pg_wal`; runbook "B2 gián đoạn" (chờ, chỉ đọc, sao lưu đầy đủ ngay khi B2 trở lại); diễn tập ở P0. | Plan 3 §10, §11; Plan 4 §14.8; Plan 5 P0 |
| K10 | Cao | Nhật ký xoá nằm trong DB nên bị tua ngược cùng bản sao lưu; khôi phục bản cũ hơn lần xoá thì làm sống lại tài khoản đã xoá. | Mỗi dòng nhật ký chép thêm sang bucket `ops-erasure` trên B2 có khoá chống xoá, ngoài PITR; đối soát từ đó trước khi mở traffic; test bằng bản sao lưu cũ hơn lần xoá. | Plan 3 §5.18, §11; Plan 4 §5, §14.1, §15; Plan 6 §7.1; Plan 5 P1 |
| K11 | Cao | Mất volume NATS làm mất sự kiện đã phát nhưng chưa được xử lý. | Giữ dòng outbox 7 ngày, `inbox` 8 ngày; runbook phát lại outbox; mỗi projection có lệnh dựng lại; sau PITR xoá sạch stream rồi phát lại. | Plan 3 §11; Plan 4 §6, §14.8, §15 |
| K12 | Cao | Runbook chuyển máy thiếu bước xác nhận đã dừng ghi tại một mốc WAL, thiếu cô lập máy cũ; hai connector cùng chạy thì traffic chia về cả máy cũ. | Chặn ghi cả bằng `ops.readOnly` lẫn ở tầng database, dừng worker và lịch, xác nhận LSN cuối đã lên B2, khôi phục đúng tới đó, gỡ chế độ chỉ đọc đã được khôi phục theo; tắt connector cũ rồi mới bật connector mới; máy cũ chết hẳn thì đổi token tunnel trước. | Plan 3 §11, §13.4; Plan 4 §14.8 |
| K13 | Cao | Thiếu trình tự khởi tạo từ máy trắng (secret, NATS, khoá ký, sao lưu đầu tiên, admin bật hai bước); P0 cần sửa config qua API khi chưa có `identity`, `gateway` (98560bf mới có script khởi tạo DB). | §7.10: 14 bước có thứ tự, kiểm tra từng bước, chạy lại từ bước lỗi, cloudflared bật cuối cùng; ở P0 dùng `settings-cli` với token vận hành tạm, xoá khi xong P0. | Plan 3 §7.10; Plan 4 §4.4; Plan 5 P0 |
| K14 | Cao | Migration nhiều DB chưa có hợp đồng: chạy những DB nào, khoá chống chạy chồng, lỗi giữa chừng (98560bf đã chạy theo từng service bằng user riêng). | Manifest ghi DB có migration; khoá tư vấn mỗi DB, khoá file mỗi lần deploy; chỉ migration mở rộng nên lỗi ở DB thứ ba không làm hỏng bản đang chạy; chạy lại bỏ qua DB đã xong; CI nâng từ schema của production và chạy image cũ trên schema mới. | Plan 3 §9; Plan 4 §11, §14.8; Plan 6 §6.1; Plan 7 §4 |

### 9.2. Xác thực, phân quyền, nhất quán dữ liệu

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| K15 | Cao | Service nội bộ chỉ xác minh người dùng, chưa xác minh service gọi; quyền chỉ kiểm tra ở gateway (98560bf đã thêm token dịch vụ). | Quyền chính thức kiểm tra tại service sở hữu dữ liệu, gateway chỉ kiểm tra sớm; ma trận lời gọi nội bộ sinh từ `contracts`. | Plan 3 §4.2, §13.5; Plan 1 §3.4; Plan 2 §8.11 |
| K16 | Cao | WebSocket chưa có vòng đời phiên: lúc token hết hạn, token của người khác, quyền theo từng đăng ký nhận, sự kiện thu hồi. | Bảng trạng thái `unauthenticated` / `authenticated` / `reauth-required` với hạn và mã đóng; không gửi nhận dữ liệu khi thiếu hiệu lực; kiểm tra quyền khi đăng ký và huỷ khi quyền đổi; giới hạn gói và hàng đợi gửi. | Plan 3 §5.6, §13.3; Plan 6 §7.1; Plan 5 P2 |
| K17 | Cao | Danh sách phiên bị thu hồi nằm trong Valkey có chính sách đuổi khoá và tắt lưu đĩa; cache quyền có thể cũ. | Nguồn sự thật ở DB của `identity` + sự kiện; gateway và `realtime` giữ danh sách trong RAM, nạp lại khi khởi động; bỏ khoá `revoked:*` khỏi Valkey; cache quyền xoá theo sự kiện, đường nhạy cảm kiểm tra lại. | Plan 3 §4.2, §7.7; Plan 4 §4.6, §8, §14.1, §14.2; Plan 6 §7.1 |
| K18 | Cao | "Đăng với tư cách" chưa có bảng quyền theo vai trò, chưa tách người thao tác khỏi tài khoản hiển thị (98560bf đã có header `X-Act-As`). | Bảng việc của owner, admin, editor; cột `actor_user_id`; kiểm tra tại thời điểm ghi; trang confession không đi qua cơ chế này. | Plan 4 §4.2, §5, §14.3; Plan 3 §4.3 |
| K19 | Cao | Chưa có căn cứ cấp tư cách thành viên trường ở P1: chọn trường lúc đăng ký có thể bị dùng làm quyền xem nội dung trong trường. | Trường tự khai chỉ để gợi ý; vào trường bằng link mời hoặc mod trường duyệt (`group.join.requireApproval` của nhóm `school`, mặc định bật). Đề xuất của Claude, anh có thể đổi. | Plan 4 §3; Plan 3 §13.4; Plan 2 §8.1 |
| K20 | Cao | Outbox nhiều bản: thứ tự giữa hai bản relay, hiệu ứng ngoài DB (98560bf đã có `SKIP LOCKED`). | Đánh dấu sau khi NATS xác nhận; sự kiện mang `version`, consumer bỏ sự kiện cũ; hiệu ứng ngoài DB có trạng thái và khoá chống trùng; giữ outbox 7 ngày để phát lại. | Plan 4 §6; Plan 7 §4 |
| K21 | Cao | Giữ bằng chứng dựa vào khoảng chờ 1 giờ như thể là bảo đảm; chưa ghim đúng phiên bản bị báo cáo. | Báo cáo chỉ được nhận sau khi service sở hữu nội dung gắn giữ (gọi đồng bộ) và ghim phiên bản; câu `DELETE` của job dọn loại bản đang giữ; theo dõi bản chép sang `evidence/`, cảnh báo khi kẹt. | Plan 3 §5.4, §5.17, §10; Plan 4 §5, §14.3 |
| K22 | Trung bình | Làm mới token nhiều tab thiếu quy tắc phía server (mất response, tab giữ khoá bị đóng). | Bảng quy tắc xoay vòng: trong cửa sổ 30 s, token vừa bị thay trả lại đúng token hiện tại (lưu mã hoá tạm); quá cửa sổ thì thu hồi cả chuỗi; cột `current_hash`, `previous_hash`, `rotated_at`. | Plan 3 §4.2, §13.3; Plan 4 §5, §14.1; Plan 2 §12 |
| K23 | Cao | Bật tài khoản riêng tư còn khoảng hở công khai (projection, cache feed, CDN). | Có hiệu lực ngay ở API bằng kiểm tra lúc đọc; sau đó đổi phạm vi bài, chuyển ảnh, xoá cache, hiện tiến độ; test người lạ ngay sau khi bật. | Plan 3 §13.4; Plan 4 §14.5, §14.9 |
| K24 | Trung bình | CSP có nonce mâu thuẫn với khung app được cache; chưa có chính sách cache theo route; cache offline chưa tách theo tài khoản. | Bỏ nonce, dùng hash sinh lúc build; bảng cache theo loại đường dẫn; dữ liệu offline trong IndexedDB tách theo tài khoản, xoá khi đăng xuất. | Plan 2 §5, §10, §12 |
| K25 | Trung bình | Tài khoản chỉ dùng Google: hai plan chỉ dẫn trái nhau; trang "Người quản trị" cho thêm admin hệ thống trái với "không có API cấp cờ này". | Email đặt lại mật khẩu cho phép đặt mật khẩu lần đầu; xử lý khi trường đã tắt Google; trang "Người quản trị" chỉ xem admin hệ thống. | Plan 3 §4.1; Plan 4 §4.4, §14.1; Plan 2 §8.11 |

### 9.3. Media, ẩn danh, hợp đồng dữ liệu

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| K26 | Cao | URL ký là quyền "ai cầm link cũng mở được": hạn 1 giờ có thể vượt hạn nội dung; "phải đăng nhập mới tải được" không đúng với URL ký; "xem một lần" mất lượt khi mất response. | Hạn URL không vượt hạn nội dung; gỡ hay xoá thì đổi khoá object để URL cũ chết ngay; tải dữ liệu đi qua endpoint kiểm tra phiên rồi chuyển hướng 60 s; "một lần" = một lần mở trên một thiết bị, xin lại được trong 60 s. | Plan 3 §5.4, §5.11, §5.18; Plan 4 §9.3, §14.6, §14.7 |
| K27 | Trung bình | Hạn xoá vật lý tự mâu thuẫn giữa các plan (98560bf đã sửa P3). | Ba mốc: không xem được ngay khi hết hạn, đủ điều kiện xoá sau 1 giờ, xoá xong trong 2 giờ (có cảnh báo); đồng bộ ở Plan 1 §6, Plan 4 §15, Plan 6. | Plan 3 §5.4; Plan 1 §6; Plan 4 §15; Plan 6 §7.1 |
| K28 | Cao | Khử trùng lặp object xung đột với đổi phạm vi và hạn riêng của từng bài. | Bỏ khử trùng lặp object; mỗi nội dung một object; hash chỉ còn dùng để chặn ảnh vi phạm. | Plan 3 §5.4, §5.11; Plan 4 §5, §9, §14.6 |
| K29 | Cao | Bộ quét lỗi thì đặt `sensitive`, nhưng người đã tắt cảnh báo thấy ảnh `sensitive` hiện thẳng. | Trạng thái quét `scan_status` tách khỏi mức nhạy cảm; quét lỗi thì che với mọi người xem kể cả người đã tắt cảnh báo. | Plan 3 §5.16; Plan 4 §5, §14.6; Plan 6 §7.1 |
| K30 | Cao | UUIDv7 của confession lộ thời điểm đăng chính xác, phá việc làm tròn giờ; ảnh dùng chung nối confession với bài thường. | `public_id` ngẫu nhiên cho nội dung ẩn danh, con trỏ mờ; không dùng chung object; nói rõ giới hạn của làm tròn khi đăng ngay; thêm tính năng tuỳ chọn đăng sau khoảng ngẫu nhiên (mặc định tắt). | Plan 3 §3, §5.3, §13.4; Plan 4 §5, §14.4; Plan 6 §7.1 |
| K31 | Trung bình | Chưa có một tên chuẩn cho đính kèm: `post_attachments` và cột `attachments jsonb` cùng tồn tại (98560bf đã thống nhất bảng của `media`). | `post_attachments` là nguồn sự thật, bỏ cột `attachments` khỏi `posts`. | Plan 4 §2, §5 |
| K32 | Trung bình | `messages` phân vùng theo tháng thì khoá duy nhất `client_message_id` chỉ còn duy nhất trong từng tháng. | Chưa phân vùng; khoá duy nhất `(sender_id, client_message_id)` và `(conversation_id, seq)`; khi cần phân vùng thì dùng bảng chống trùng riêng trước. | Plan 4 §2, §5, §14.7 |
| K33 | Trung bình | "Mọi truy vấn lọc `expires_at > now()`" loại luôn bài thường có `expires_at` rỗng. | Điều kiện chung `expires_at IS NULL OR expires_at > now()` trong `db-kit`; index riêng cho job dọn. | Plan 3 §5.4; Plan 4 §5, §10 |

### 9.4. Cấu hình, QA, bản xem nhanh

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| K34 | Trung bình | Quyền ghi bucket `svcstat` tự mâu thuẫn; "tài khoản NATS" chưa rõ là account hay user. | Một account NATS, mỗi service một user; `svcstat` mỗi service chỉ ghi khoá của mình; ma trận quyền có test. | Plan 3 §4.2, §7.7, §13.5; Plan 4 §6 |
| K35 | Cao | Cấu hình an toàn chưa có quy tắc khi giá trị cũ còn trong RAM, chưa chống lần đồng bộ cũ ghi đè lần mới. | `maxStaleSeconds` cho khoá an toàn và công tắc khẩn; ghi KV bằng so-và-đổi theo `version`; `svcstat` theo từng bản; `ops.readOnly` không bao giờ là lớp chặn ghi duy nhất. | Plan 3 §13.4, §13.5; Plan 4 §14.9; Plan 6 §7.4 |
| K36 | Trung bình | Registry thiếu `group.join.inviteLinks`, `group.join.schoolOnly`; tham chiếu số báo cáo "nhạy cảm" trỏ sai mục; tên sự kiện không theo một quy tắc. | Thêm hai khoá; sửa tham chiếu sang §13.3; quy tắc tên logic `<service>.<thực thể>.<hành động>.v<n>` và subject `evt.` + tên, đổi tên các sự kiện lệch; CI kiểm tra tên sự kiện trong tài liệu. | Plan 3 §5.17, §13.4; Plan 4 §6 |
| K37 | Trung bình | Kiểm thử tải P1 có 20% chat trong khi chat ở P2; "10 KB mỗi kết nối" không đo được kiểu chia tổng RSS. | Kịch bản theo giai đoạn (P1: 85% feed, 15% đăng); 10 KB là chi phí biên đo bằng chênh lệch RSS; báo cáo request mỗi giây, RSS tổng, hàng đợi, tốc độ kết nối lại. | Plan 3 §1, §8; Plan 5 P1, P2; Plan 6 §7.2 |
| K38 | Trung bình | Bất biến "không token trên URL" mâu thuẫn với link đặt lại mật khẩu; "có review chéo" không kiểm tra được bằng máy. | Bất biến chỉ áp cho token phiên, link đặt lại được kiểm riêng; định nghĩa dấu review chéo kiểm tra được. | Plan 6 §6.1, §6.2, §7.1; Plan 3 §9 |
| K39 | Thấp | Bản HTML gán màu thẻ confession không theo số #CFS (1286 và 1262 cách nhau 24 nhưng khác màu). | Một hàm `(số mod 6) + 1` gán màu lúc chạy, sửa luôn class tĩnh; Plan 2 ghi rõ quy tắc. Đã kiểm tra bằng trình duyệt. | Bản HTML; Plan 2 §4.1 |
| K40 | Thấp | Link chia sẻ bản xem nhanh có tham số mã hoá lỗi làm trang ngừng khởi tạo. | Đọc từng tham số trong `try`, chỉ nhận giá trị hợp lệ, áp cùng bước kiểm tra cho giá trị đã lưu. Đã thử với link hỏng: không lỗi. | Bản HTML |

Ngoài 40 mục trên, trong lúc sửa Claude tìm thêm và sửa luôn ba chỗ liên quan: Plan 1 §7 còn ghi "dư ~2,6 GB" từ trước lượt §8 (thuộc K4); thiết lập chỉ đọc ở tầng database nằm trong cụm nên sẽ được khôi phục theo sang máy mới, phải gỡ ở đó (thuộc K12); file manifest phát hành do agent chép có thể bị thay digest, nên có job `release-manifest` đối chiếu (thuộc K1).

## 10. Chuyển sang một VPS Linux (02/12/2026)

Sau lượt §9, anh chốt: "chuyển sang dùng Linux là chính, Windows chỉ backup nếu cần". Claude đưa ba phương án (thêm một VPS Linux nhỏ cho staging và dự phòng; không có staging cố định; giữ staging trên Windows). Anh hỏi vì sao không đặt staging và runner thẳng trên máy Linux chính, rồi chọn phương án rẻ nhất với điều kiện CI chạy hoàn toàn trên GitHub mà không phải mua Pro. Repo đang public (kiểm tra qua API của GitHub), nên điều kiện đó thoả.

| Chủ đề | Trước | Sau | Ở đâu |
|---|---|---|---|
| Máy | VPS Linux production + VPS Windows (staging, dự phòng nguội, runner `ci`) | **Một VPS Linux**; VPS thuê theo giờ cho diễn tập và khi máy hỏng; VPS Windows tuỳ chọn | Plan 1 §2, §3.2, §4.4; Plan 3 §7.1 |
| Staging | Thường trực trên Windows, tự deploy theo `main` | Stack `ltt-staging` thu gọn (~1,5 GB) trên cùng máy, chỉ bật khi phát hành, hằng đêm hoặc anh bật tay; chỉ bật khi RAM trống ≥ 2 GB, ngoài giờ cao điểm; tự tắt sau 2 giờ hoặc khi RAM máy > 80%; mạng, volume, secret, tunnel riêng | Plan 1 §4.4; Plan 3 §7.4, §7.8 |
| Phát hành | Staging theo `main`, production theo tag có chữ ký | Tag có chữ ký → **chạy bản đó trên staging trước** (migration, smoke) → tắt staging → production; `--skip-staging` chỉ cho sửa khẩn cấp, chạy tay | Plan 3 §9; Plan 6 §6.3 |
| CI | Job nhẹ trên runner GitHub, job nặng trên runner tự host `ci`, ngân sách phút | Mọi job trên runner chuẩn của GitHub (repo public: miễn phí, 4 vCPU / 16 GB); bỏ runner tự host; thêm thiết lập cho repo public (duyệt workflow của người ngoài, token chỉ đọc, action ghim SHA, không `pull_request_target`); CodeQL và secret scanning | Plan 3 §9; Plan 6 §6.1, §6.4 |
| Bảo vệ `main` | Cần GitHub Pro (câu T2), không thì `main-guard` | Ruleset miễn phí vì repo public; `main-guard` thành lớp thứ hai; T2 không cần nữa | Plan 3 §9; Plan 6 §6.2; README |
| Khôi phục | Máy dự phòng nguội trên Windows với `failover.env`, RTO ≤ 1 giờ | Thuê VPS mới cùng gói, dựng sạch bằng script, khôi phục từ B2; RTO **≤ 4 giờ**, RPO vẫn 15 phút; bỏ `failover.env` | Plan 3 §1, §11 |
| Diễn tập | Trên VPS Windows | Trên VPS thuê theo giờ, huỷ sau khi xong (dưới 1 USD mỗi tháng) | Plan 1 §4.4; Plan 3 §11; Plan 5 P0; Plan 6 §7.1 |
| Chi phí | VPS Linux + VPS Windows + đề xuất GitHub Pro | VPS Linux (8 GB khuyến nghị) + vài giờ VPS thuê theo giờ mỗi tháng | Plan 4 §13 |

Những gì đơn giản đi: không còn kiểm tra ảo hoá lồng, không còn tự lo cách ly runner tự host (daemon Docker mới mỗi job, Tailscale ACL, gỡ runner trước khi máy gánh production), không còn `failover.env` phải đo riêng trên máy yếu hơn, không còn đường `ci-release` khi hết phút.

Đánh đổi đã chấp nhận, ghi lại để không bị quên:

- **RTO dài hơn** (≤ 4 giờ thay vì ≤ 1 giờ), vì không có máy chạy sẵn. Dữ liệu không mất thêm.
- **Staging chung máy với production**: không thử trước được bản nâng Docker hay Ubuntu trên staging (làm trên VPS thuê theo giờ); một lỗi của staging về lý thuyết ảnh hưởng được production, nên có trần RAM, CPU, số tiến trình, tự tắt và chỉ chạy ngoài giờ cao điểm.
- **Máy 6 GB** không đủ chỗ cho staging bên cạnh production; khi đó staging của bản phát hành chạy trên VPS thuê theo giờ. Thêm lý do cho đề xuất 8 GB ở câu T4.
- **Repo public**: mọi file trong repo ai cũng đọc được; plan vốn không đặt bí mật trong repo và an toàn production nằm ở tag có chữ ký, nên chấp nhận được. Nếu chuyển private thì áp phần "nếu chuyển private" ở Plan 3 §9, Plan 6 §6.4.

Nguồn đã kiểm tra: tài liệu GitHub về tính phí Actions (repo public dùng runner chuẩn miễn phí; gói Free cho repo private có hạn mức tính bằng tiền) và thông báo về thay đổi giá Actions năm 2026 (khoản phí cho runner tự host đã hoãn; runner trên repo public vẫn miễn phí).

## 11. Hồ sơ máy theo giai đoạn (02/12/2026, sau review tối ưu cấu hình của Codex CLI)

> Một phần của mục này đã được thay ở §12 (hồ sơ S, web tĩnh, không Valkey, worker ảnh 12 MP, một `cloudflared`, trace 1–5%, `stop-first` khi thiếu RAM, staging trên máy ở hồ sơ L, `compose.ci.yml`). Phần sửa chỗ tính sai (H1–H6) vẫn giữ. Đọc §12 để biết phương án cuối.

Anh nhận xét các tính năng nặng (quét ảnh, video…) đang tạm tắt nên chưa cần máy 4 vCPU / 8 GB, và nhờ hỏi Codex cách tối ưu để giảm cấu hình. Codex CLI chạy trên máy anh, chế độ chỉ đọc, trên commit `fab5859`; nguyên văn ở [reviews/codex-cli-toi-uu-cau-hinh.md](reviews/codex-cli-toi-uu-cau-hinh.md). Codex đề xuất ba mức (2 GB thử kín, 4 GB toàn trường, 6 GB khi bật quét ảnh và video) và khuyên thuê 2 vCPU / 4 GB nếu cần nhận ảnh ngay từ đầu.

### 11.1. Chỗ plan tính sai, đã sửa

| # | Mức | Vấn đề | Đã sửa thế nào | Ở đâu |
|---|---|---|---|---|
| H1 | Cao | Bảng RAM ~4,5 GB trộn mức sử dụng, cấu hình và giới hạn cứng, tính đủ 9 service và `media-worker` 768 MB từ ngày đầu, trong khi P1 chỉ có 7 service nghiệp vụ và chưa cần `realtime`. | Bảng ngân sách theo ba hồ sơ, tính mức dự trù khi phục vụ tải cộng dự phòng cho một tác vụ vận hành. | Plan 1 §4.4 |
| H2 | Cao | Hàng đợi gửi WebSocket 1 MB mỗi kết nối: 500 client chậm có thể giữ tới 500 MB. | 64 KB mỗi kết nối cộng trần 32 MB cho cả tiến trình, đóng client chậm nhất trước. | Plan 3 §5.6, §13.3 |
| H3 | Trung bình | Trần staging "~1,5 GB" không khớp: riêng giới hạn RAM của các service staging đã cộng ra 1,8 GB, chưa tính DB và broker. | Staging mặc định chuyển sang runner GitHub; staging trên máy (chỉ hồ sơ L) có giới hạn mới và CI cộng `limits.memory` để kiểm tra tổng ≤ 1,5 GB. | Plan 3 §7.4 |
| H4 | Trung bình | Công thức RAM PostgreSQL lúc đỉnh tính mỗi phiên một `work_mem`; thực tế một phiên có thể vừa sort vừa hash (`× hash_mem_multiplier`), nên đỉnh cao hơn. | Công thức mới, cấu hình theo hồ sơ (`shared_buffers` 128/256/384 MB…), theo dõi `temp_bytes`. | Plan 4 §12 |
| H5 | Trung bình | Worker 768 MB có thể thấp cho ảnh hợp lệ nặng nhất (bộ đệm RGBA của ảnh 40 MP đã ~153 MB). | Giới hạn ảnh theo hồ sơ (12 MP ở M, 40 MP chỉ ở L 8 GB), worker đầy đủ 1.152 MB ở L. | Plan 3 §5.11, §7.5 |
| H6 | Trung bình | Băm Argon2id ~64 MB mỗi lượt, không giới hạn số lượt cùng lúc: một đợt đăng nhập dồn có thể ăn vài trăm MB. | Tối đa 2 lượt mỗi tiến trình `identity`, hàng đợi ngắn, đầy thì 503; không hạ tham số băm. | Plan 3 §4.1 |

### 11.2. Tối ưu đã áp dụng

- **Hồ sơ máy S / M / L** (`ops/env/profile-*.env`): service của tính năng đang tắt không chạy; tính năng ngoài hồ sơ bị khoá ở cấp hệ thống. Thuê ban đầu hồ sơ M (Plan 1 §4.4).
- **Worker ảnh nhẹ** ở hồ sơ M (không nạp ONNX và ffmpeg, ảnh ≤ 12 MP, chỉ WebP) vẫn làm đủ kiểm tra file và xoá EXIF/GPS; hồ sơ S khoá upload ảnh (Plan 3 §5.11).
- **PostgreSQL và pool kết nối theo hồ sơ** (pool tổng 11 / 26 / 34) (Plan 4 §12).
- **Valkey không chạy ở hồ sơ S**, 64 MB ở M; mọi chỗ dùng Valkey đi qua adapter (Plan 3 §7.7).
- **NATS**: trần cho từng stream, `max_ack_pending` nhỏ; presence tối đa 50 người mỗi kết nối (Plan 3 §7.7, Plan 4 §7.2).
- **Quan sát gọn**: hồ sơ S dùng bộ gửi log nhẹ thay Alloy; trace lấy mẫu đầu request 1–5% thay cho tail sampling (Plan 3 §10).
- **Web tĩnh ở hồ sơ S** (chưa chạy tiến trình Next.js) (Plan 2 §5).
- **Một `cloudflared`** (Plan 3 §7.7); `pgBackRest process-max=1` (Plan 3 §11).
- **Sao lưu đầy đủ, migration và deploy dùng chung một khoá** để không chạy chồng nhau trên máy nhỏ (Plan 3 §9, §11).
- **Staging tạm trên runner GitHub** (job `release-staging` chặn PR phát hành, workflow hằng đêm), thay cho stack staging trên máy vừa chốt ở §10. Runner chuẩn cho repo public có 4 vCPU / 16 GB, mạnh hơn máy production và miễn phí. Stack staging trên máy chỉ còn là tuỳ chọn ở hồ sơ L (Plan 1 §4.4, Plan 3 §7.4, §9, Plan 6 §6.1).

### 11.3. Không áp dụng, hoặc để sau

- **Gộp nhiều service vào một process**: chính Codex cũng không cần nó cho bảng 2 GB; làm yếu khả năng deploy riêng và cách ly lỗi, đi ngược yêu cầu microservices của anh. Không áp dụng.
- **Đổi Docker Swarm sang Compose**: tiết kiệm ước tính chỉ 10–50 MB, mất cập nhật lần lượt và rollback có sẵn. Giữ Swarm.
- **Viết lại service bằng Go hoặc Rust, hoặc đổi runtime**: chỉ làm khi số đo chỉ ra điểm nghẽn cụ thể (đã có ở Plan 1 §4.1, Plan 3 §8 bước 7).
- **zram**: để sau, chỉ thử nếu số đo cho thấy cần; swap không được tính vào ngưỡng RAM.

### 11.4. Đánh đổi cần nhớ

- Cả ba hồ sơ chỉ dư ~85–97 MiB tới ngưỡng 85% sau phần dự phòng, nên ba điều kiện ở Plan 1 §4.4 là bắt buộc: không chạy chồng việc nặng, deploy kiểm tra RAM và `stop-first` khi thiếu, kiểm thử tải trên VPS cùng gói trước khi mở toàn trường. Nếu yêu cầu "API không downtime" phải giữ tuyệt đối khi thiếu RAM, phải hoãn deploy hoặc nâng máy.
- Staging trên runner GitHub không giống hệt máy thật (không có tunnel, CDN thật, cùng cỡ RAM); những thứ đó kiểm tra trên VPS thuê theo giờ trước mỗi lần mở rộng giai đoạn.
- Mọi con số là ngân sách thiết kế, chưa phải số đo của ứng dụng; số đo ở P0–P1 thay thế.

## 12. Hạ cấu hình không hạ chất lượng: phương án cuối (02/12/2026)

Sau §11, anh yêu cầu: "Hạ cấu hình xuống không đồng nghĩa với việc giảm chất lượng code xuống, làm lại để plan luôn là ổn nhất, thảo luận lại với codex và chốt phương án cuối cùng."

Claude rà lại lượt §11 và thấy 7 chỗ máy nhỏ hơn đã kéo theo chất lượng thấp hơn (Q1–Q7 bên dưới), rồi gửi Codex CLI kèm 7 đề xuất sửa (C1–C7) để phản biện. Codex chạy trên máy anh, chế độ chỉ đọc, trên commit `d6ff465`; nguyên văn ở [reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md](reviews/codex-cli-chat-luong-khi-giam-cau-hinh.md). Codex đồng ý cả 7 chỗ (3 chỗ đồng ý một phần), tìm thêm 6 chỗ, chấp nhận C1–C7 kèm bổ sung, và tính lại ngân sách RAM khi không đánh đổi gì.

**Nguyên tắc chốt**: hồ sơ máy chỉ được khác nhau ở giới hạn tài nguyên, tham số số học và worker nặng nào được cấp chỗ. Không được khác nhau ở cách cài đặt, cách render, cơ chế bảo mật, bộ test, quy trình deploy hay SLO. Tính năng chưa bật là quyết định sản phẩm theo giai đoạn, khoá ở cấp hệ thống, vẫn có test ở trạng thái bật.

### 12.1. Chỗ làm giảm chất lượng, đã sửa

| # | Vấn đề ở bản §11 | Sửa thế nào | Ở đâu |
|---|---|---|---|
| Q1 | Hồ sơ S là kiến trúc khác: web xuất tĩnh (mất ISR, route handler), không Valkey (cache và giới hạn tần suất có cách cài đặt thứ hai), không realtime. Code phải chạy hai kiểu, test phải phủ hai kiểu. | **Bỏ hồ sơ S.** Còn M (2 vCPU / 4 GB) và L (4 vCPU / 6 GB), cùng tập thành phần: Next.js standalone, Valkey, realtime, `media-worker` có ở mọi hồ sơ. | Plan 1 §4.4; Plan 2 §5; Plan 3 §7.1, §7.7; Plan 4 §12 |
| Q2 | Chống dò mật khẩu có hai đường: ở S trong DB, ở M/L trong Valkey `allkeys-lru` nên bộ đếm có thể bị đuổi khỏi bộ nhớ. | Một cách ở mọi hồ sơ: bảng `auth_throttle` trong DB của `identity`, đếm theo tài khoản và nguồn, cập nhật nguyên tử, không khoá cứng tài khoản (Turnstile rồi chờ tăng dần), lỗi thì từ chối. Giới hạn tần suất chung vẫn ở Valkey, cộng trần trong process luôn bật. | Plan 3 §4.1, §5.13; Plan 4 §5, §8, §14.1; Plan 6 §7.1 |
| Q3 | Deploy thiếu RAM thì tự hạ xuống `stop-first`, tức tự chấp nhận downtime mà không ai quyết định (có từ trước §11, §11 đưa vào điều kiện vận hành). | Luôn `start-first`; ngân sách chừa chỗ cho bản mới lớn nhất; thiếu RAM hay kết nối DB thì **dừng và báo**. Gián đoạn chỉ khi anh chạy tay `--stop-first`. | Plan 1 §4.4; Plan 3 §9; Plan 4 §14.8 |
| Q4 | Staging trên runner dùng `compose.ci.yml` riêng, khác file stack, giới hạn, secret, mạng của production. | Runner chạy Swarm một node với **đúng** `docker-stack.yml` + `profile-m.env`, cùng công cụ render, cùng giới hạn; so cấu hình đã áp dụng với manifest. Bỏ `compose.ci.yml`; `e2e` dùng cùng stack. | Plan 1 §4.4; Plan 3 §2, §7.4; Plan 6 §6.1 |
| Q5 | Giới hạn ảnh đổi theo máy (12 MP ở M, 40 MP ở L), định dạng đầu ra cũng đổi (AVIF chỉ từ L), video 720p hay 1080p tuỳ RAM. | Một pipeline: 40 MP, video ≤ 15 s / 1080p / 60 fps khi bật, đầu ra WebP ở mọi hồ sơ. ONNX Runtime và ffmpeg chỉ nạp khi bật. RAM của worker tính cho ảnh lớn nhất hợp lệ. | Plan 3 §5.11, §7.5, §13.3; Plan 2 §11; Plan 4 §9.2 |
| Q6 | Gợi ý heap Node cố định 64–96 MB dễ gây GC dày, restart. | Heap chọn theo số đo (RSS, bộ nhớ ngoài heap, thời gian dừng GC, p99). | Plan 3 §6, §7.5 |
| Q7 | Trace lấy mẫu đầu request 1–5% để tiết kiệm RAM, mất cam kết giữ trace của request lỗi, chậm. | Tail sampling trong Alloy có trần bộ nhớ (tối đa 2.000 trace, ~vài chục MB ở 100 request/giây): giữ mọi request lỗi, chậm cộng 10% request thường; tỷ lệ chỉnh theo hạn mức Grafana, không theo RAM. | Plan 3 §7.7, §10 |

### 12.2. Codex tìm thêm, đã sửa

| Vấn đề | Sửa thế nào | Ở đâu |
|---|---|---|
| Một `cloudflared`: bản đó chết hay đang cập nhật thì mất đường vào. | Hai bản ở mọi hồ sơ, cập nhật lần lượt; thử tắt một bản dưới tải ở P0. | Plan 3 §7.7; Plan 5 P0 |
| Hai lượt băm Argon2id (~128 MB) cộng phần nền của `identity` vượt trần chung 160 MB. | `identity` có giới hạn riêng 320 MB; một trần chung cho mọi đường dùng Argon2id; kiểm tra giới hạn tần suất và Turnstile trước khi vào hàng đợi băm. | Plan 3 §4.1, §7.5; Plan 1 §4.4 |
| Hàng đợi WebSocket 64 KB dễ đóng nhầm client bình thường. | Gộp presence, đang gõ trước khi vào hàng đợi; đo `ws_slow_close_total`; kết nối lại có jitter, tin bền luôn đồng bộ đủ. | Plan 3 §5.6 |
| Staging thu gọn trên máy ở hồ sơ L bỏ `media-worker`; xoá cache CDN thật chỉ thử trước mỗi lần mở rộng giai đoạn. | Bỏ hẳn staging trên máy production. Hằng đêm trên runner chạy ma trận tính năng (quét ảnh, video bật) và xoá cache CDN thật trên tài nguyên staging. | Plan 1 §4.4; Plan 3 §7.4; Plan 6 §6.1 |
| Kết quả staging chuyển sang PR nhưng không gắn với điểm xuất phát lúc deploy; cổng mở toàn trường dùng kịch bản chưa có chat; Plan 6 §7.2 vừa đòi chạy chồng vừa đòi chạy tuần tự. | Manifest ghi `source_schema`, deploy agent so với schema đang chạy, khác thì dừng. Mỗi lần mở rộng phạm vi có bài nghiệm thu riêng (toàn trường theo P1, bật chat theo P2, bật quét và video với chúng bật). Tác vụ vận hành chạy **lần lượt** dưới tải, thử chạy chồng chỉ để chứng minh khoá. | Plan 3 §9; Plan 5 P1, P2; Plan 6 §7.2 |
| Tắt quét ảnh bị viết như điều kiện của máy M trong khi P1 vẫn ghi quét ảnh. | Ghi là quyết định sản phẩm theo giai đoạn: code và test xong ở P1, staging hằng đêm chạy với quét bật, bật trên production khi máy ở hồ sơ L. | Plan 1 §4.4; Plan 3 §5.11, §5.16; Plan 5 P1 |
| Pool DB đỉnh 40/48 đã qua ngưỡng cảnh báo 80%. | `max_connections` 56 ở M, 72 ở L; cảnh báo khi vượt 80% kéo dài 5 phút. | Plan 4 §12 |
| Ngân sách M chỉ dư 91 MiB trên giấy, chưa tính hai lượt băm, connector thứ hai, worker cho ảnh 40 MP. | Bảng tính lại, kèm bài nghiệm thu và ngân sách RAM theo service trong `ops/budgets/`, `perf-smoke` chặn hồi quy. | Plan 1 §4.4; Plan 3 §6; Plan 6 §6.1, §4.3 |

### 12.3. Ngân sách RAM khi không đánh đổi, và hệ quả cho máy 4 GB

| | M · 4 GB | L · 6 GB |
|---|---:|---:|
| Đỉnh phục vụ toàn trường (MiB) | 3.442 | 4.147 |
| Cộng dự phòng một tác vụ vận hành | 3.742 | 4.627 |
| Ngưỡng 85% | 3.481 | 5.222 |
| Chênh lệch | **thiếu 261** | **dư 595** |

- Máy **2 vCPU / 4 GB** anh đã thuê **vẫn đúng** cho P0 và thử kín: tải lúc đó nhỏ hơn nhiều so với bảng.
- **Mở toàn trường trên 4 GB** chỉ khi bài nghiệm thu trên VPS cùng gói đạt (Plan 1 §4.4). Trên giấy đang thiếu 261 MiB, nên khả năng cao sẽ phải nâng **4 vCPU / 6 GB** trước khi mở toàn trường. Nâng gói không phải sửa code; nên chọn nhà cung cấp nâng gói tại chỗ được.
- **Bật quét ảnh và video**: lập kế hoạch 8 GB, chỉ giữ 6 GB nếu bài tải có bật chúng đạt.
- Không tắt thành phần, đổi cách cài đặt hay nới giới hạn an toàn để vừa 4 GB.

### 12.4. Giữ nguyên từ §11

Các tối ưu chỉ là tham số và không làm giảm chất lượng vẫn giữ: PostgreSQL nhỏ hơn có theo dõi `temp_bytes` và vacuum, pool nhỏ, Valkey 64 MB có đo hit rate, NATS có trần và outbox thử lại khi đầy, presence 50 người mỗi kết nối (giao diện chỉ đăng ký mục đang hiện), hàng đợi WebSocket có trần, pgBackRest `process-max=1`, khoá chung cho sao lưu, migration và deploy, staging trên runner GitHub thay vì trên máy, không gộp service, giữ Swarm.

