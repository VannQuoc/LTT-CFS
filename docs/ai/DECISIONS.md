# DECISIONS — quyết định có chủ đích

> Những chỗ code hoặc cấu hình **trông lạ nhưng cố ý**. Đọc tiêu đề trong `handoff-start`; đọc chi tiết trước khi đụng vùng liên quan.
> Không refactor ngược một mục ở đây chỉ vì "trông lạ". Muốn đổi: chứng minh điều kiện "Đừng đảo ngược khi" không còn đúng và hỏi chủ dự án (skill `owner-question`).
> Quyết định kiến trúc lớn viết ADR trong `docs/adr/`; mục ở đây chỉ tóm tắt và trỏ tới. Mục mới thêm ở cuối, số tăng dần.

## D-001 · Skill: bản gốc ở .agents/skills, bản sao sinh tự động cho Claude, không symlink
- **Ngày**: 2026-12-02
- **Quyết định**: skill dùng chung chỉ viết ở `.agents/skills/`; `.claude/skills/` là bản sao do `tools/agent-kit/skills.mjs sync` sinh ra, có commit, CI báo đỏ nếu lệch.
- **Vì sao**: Codex đọc `.agents/skills`, Claude Code thì không (issue anthropics/claude-code#31005). Repo cấm symlink (Plan 1 §4.4 mục 4); máy chủ dự án có `core.symlinks=false`, Developer Mode tắt; clone trên cloud cũng phải dùng được ngay.
- **Đừng đảo ngược khi**: Claude Code chưa đọc `.agents/skills` natively hoặc repo còn phải chạy trên Windows không có symlink.
- **Nguồn**: docs/plan/reviews/codex-cli-agent-kit.md (D2); Plan 7 §7

## D-002 · MCP khởi động qua tools/agent-kit/mcp-launch.mjs với phiên bản ghim
- **Ngày**: 2026-12-02
- **Quyết định**: `.mcp.json` và `.codex/config.toml` gọi `node tools/agent-kit/mcp-launch.mjs <server>` thay vì gọi thẳng `npx`/`uvx`/`serena`.
- **Vì sao**: trên Windows `npx`/`uvx` là file `.cmd`, phải bọc `cmd /c` còn Linux thì không; một file cấu hình dùng chung cho hai hệ điều hành cần một lệnh chạy được ở cả hai. Script cũng ghim phiên bản và chặn Postgres MCP nối DB ngoài localhost.
- **Đừng đảo ngược khi**: còn dùng chung một file cấu hình MCP cho Windows và Linux.
- **Nguồn**: Plan 7 §7; docs/process/mcp.md

## D-003 · Postgres MCP Pro ở chế độ restricted, không dùng server Postgres chính thức
- **Ngày**: 2026-12-02
- **Quyết định**: database MCP là `postgres-mcp` (Crystal DBA) với `--access-mode=restricted`, chỉ DB dev cục bộ, role chỉ đọc, tắt sẵn.
- **Vì sao**: `@modelcontextprotocol/server-postgres` đã archive (05/2025) và chế độ chỉ đọc bị vượt bằng nhiều câu lệnh có `COMMIT;`.
- **Đừng đảo ngược khi**: chưa có server chính thức được vá và duy trì.
- **Nguồn**: Plan 7 §7; docs/plan/reviews/codex-cli-agent-kit.md (D6)

## D-004 · Hồ sơ máy chỉ khác tài nguyên, không khác cách cài đặt
- **Ngày**: 2026-12-02
- **Quyết định**: hồ sơ M (2 vCPU / 4 GB) và L (4 vCPU / 6 GB) chỉ khác giới hạn tài nguyên, tham số số học và worker nặng nào được cấp chỗ; mọi thành phần chạy ở mọi hồ sơ.
- **Vì sao**: chủ dự án: "Hạ cấu hình xuống không đồng nghĩa với việc giảm chất lượng code xuống". Hai cách cài đặt cho một việc làm tăng gấp đôi bề mặt lỗi và test.
- **Đừng đảo ngược khi**: luôn giữ; không thêm nhánh code, cơ chế bảo mật hay quy trình deploy theo hồ sơ máy.
- **Nguồn**: docs/plan/ra-soat-v0.5.md §12; Plan 1 §4.4

## D-005 · Chống dò mật khẩu đếm trong DB của identity, không trong Valkey
- **Ngày**: 2026-12-02
- **Quyết định**: bảng `auth_throttle` trong DB của `identity`, không khoá cứng tài khoản, lỗi thì từ chối.
- **Vì sao**: Valkey được phép đuổi khoá và có thể khởi động lại, làm mất bộ đếm; khoá cứng cho phép kẻ xấu khoá tài khoản người khác.
- **Đừng đảo ngược khi**: Valkey vẫn chạy chế độ đuổi khoá hoặc không bền.
- **Nguồn**: Plan 3 §4.1, §5.13; Plan 4 §5

## D-006 · Deploy luôn start-first; thiếu RAM thì dừng và báo, không tự hạ stop-first
- **Ngày**: 2026-12-02
- **Quyết định**: service không giữ dữ liệu cập nhật `start-first`; thiếu RAM hay kết nối DB thì deploy agent dừng và báo. Gián đoạn chỉ khi chủ dự án chạy tay `--stop-first`. Ngoại lệ có chủ đích: `media-worker` và thành phần có dữ liệu dùng `stop-first`.
- **Vì sao**: tự hạ xuống stop-first là tự chấp nhận downtime mà không ai quyết định.
- **Đừng đảo ngược khi**: luôn giữ.
- **Nguồn**: Plan 3 §7.2, §9; ra-soat-v0.5.md §12 (Q3)

## D-007 · Chưa dùng Beads; trạng thái việc ở GitHub Issues, trạng thái phiên ở docs/ai
- **Ngày**: 2026-12-02
- **Quyết định**: không cài Beads (`bd`) trong kit v1.0; xét lại ở P1.
- **Vì sao**: Beads trùng vai với GitHub Issues + Projects (nguồn sự thật cho việc cần làm, Plan 5 §4.2) và `docs/ai/`, thành ba nơi ghi trạng thái; `bd init` tự sửa AGENTS.md và cài hook; thêm kho Dolt phải đồng bộ trên Windows lẫn cloud. Chủ dự án chọn hoãn.
- **Đừng đảo ngược khi**: chưa chạy từ 3 agent song song trở lên, hoặc GitHub Issues vẫn đủ để điều phối phụ thuộc.
- **Nguồn**: docs/plan/reviews/codex-cli-agent-kit.md (D6); Plan 7 §7

## D-008 · Plugin caveman bật cho mọi phiên Claude trong repo
- **Ngày**: 2026-12-02
- **Quyết định**: khai báo plugin `caveman@caveman` (JuliusBrussee/caveman, ghim tag `v5.1.0`) ở `.claude/settings.json`, tự bật mỗi phiên và mỗi subagent của Claude; đặt `CAVEMAN_DEFAULT_MODE=caveman` để cả phiên không tương tác (`claude -p`, SDK) cũng bật; tắt telemetry bằng `CAVEMAN_TELEMETRY=0` và `DO_NOT_TRACK=1`.
- **Vì sao**: chủ dự án chọn bật cho cả repo để tiết kiệm token. Theo luật của chính skill, caveman chỉ rút gọn lời nói trong chat, giữ ngôn ngữ của người dùng (tiếng Việt), và viết bình thường mọi thứ lưu lại ngoài chat: code, comment, commit, tài liệu, issue, PR, `docs/ai`.
- **Đừng đảo ngược khi**: chủ dự án chưa đổi ý. Không chạy `/caveman-compress` trên `AGENTS.md`, `CLAUDE.md`, `docs/`, skill: các file đó là luật, phải giữ câu đầy đủ. Tắt trong một phiên: nói "stop caveman"; tắt hẳn trên máy mình: `claude plugin disable caveman@caveman --scope local` (ghi vào `.claude/settings.local.json`; không có `--scope local` thì lệnh sửa `.claude/settings.json` của cả nhóm).
- **Nguồn**: lựa chọn của chủ dự án trên thẻ quyết định ngày 02/12/2026; `.claude/skills/third-party.md`

## D-009 · Nối snapshot với watch NATS KV bằng version
- **Ngày**: 2026-12-02
- **Quyết định**: mở watch trước khi đọc lịch sử KV và gộp dữ liệu chồng lấn bằng version của PostgreSQL. Khi kết nối lại, lặp lại cả hai bước. Xoá giá trị ghi đè bằng một KV PUT chứa tombstone có version.
- **Vì sao**: thay đổi trong lúc đọc lịch sử vẫn có mặt trong watch. Tombstone tồn tại qua lần mất kết nối và ngăn bản ghi cũ khôi phục giá trị đã xoá.
- **Đừng đảo ngược khi**: snapshot và watch còn là hai thao tác riêng hoặc lần đồng bộ NATS có thể chạy lại theo thứ tự đảo.
- **Nguồn**: Plan 3 §13.5, Plan 4 §6.

## D-010 · Adapter PostgreSQL dùng Drizzle và node-postgres
- **Ngày**: 2026-12-02
- **Quyết định**: Chủ dự án duyệt `pg` và `@types/pg` 8.23.1 trong `db-kit`. Mỗi service dùng URL và ngân sách pool riêng, tính cả kết nối LISTEN.
- **Vì sao**: Dùng chung adapter cho SQL, giao dịch và thông báo sau commit.
- **Đừng đảo ngược khi**: Chưa duyệt đổi driver hoặc ngân sách kết nối.
- **Nguồn**: Yêu cầu P0 ngày 02/12/2026, Plan 4 §12.

## D-011 · Outbox lùi lịch thử lại cho từng sự kiện lỗi
- **Ngày**: 2026-12-02
- **Quyết định**: Khi giải mã hoặc phát một dòng thất bại, relay đặt `retry_after` theo khoảng poll đã cấu hình, báo lỗi và tiếp tục các dòng khác. Xác nhận phát thành công mới ghi `published_at`. Hai service áp dụng migration `0001_outbox_retry.sql` trước khi chạy relay mới.
- **Vì sao**: Một lỗi cố định ở đầu hàng không làm kẹt cả lô. Sự kiện lỗi vẫn nằm trong outbox và vẫn được thử lại sau khi relay khởi động lại.
- **Đừng đảo ngược khi**: Chưa có cơ chế khác giữ sự kiện lỗi qua lần khởi động lại và để sự kiện hợp lệ tiếp tục được phát.
- **Nguồn**: Review PR #6, Plan 4 §6, Plan 3 §7.7.

## D-012 · NATS P0 dùng NKey riêng và inbox riêng
- **Ngày**: 2026-12-02
- **Quyết định**: Account APP dùng NKey tĩnh theo từng danh tính. Swarm cấp seed qua secret, server chỉ cấu hình khoá công khai và subject được phép. Mỗi service xác thực bằng seed dùng prefix inbox gắn với khoá công khai.
- **Vì sao**: Hạn chế quyền publish theo service và cách ly phản hồi request/reply trong cùng account. Client vẫn hỗ trợ file JWT credentials đã có.
- **Đừng đảo ngược khi**: Chưa có mô hình credential khác giữ được quyền theo từng service và cách ly inbox.
- **Nguồn**: Plan 3 §7.7, Plan 4 §6, kiểm tra `tools/check-nats.mjs`.

## D-013 · Manifest tách bản build khỏi duyệt phát hành và ghi fingerprint schema
- **Ngày**: 2026-12-02
- **Quyết định**: Artifact của main ghi digest từ kết quả push. PR đối chiếu các digest rồi staging với schema nguồn. VPS chỉ đọc manifest từ tag SSH đã xác minh. Mỗi fingerprint gồm SHA-256 của danh sách tên và checksum migration theo thứ tự trong từng DB. Agent ghi tiến độ để tiếp tục migration và giữ digest cũ cho quay lui ứng dụng.
- **Vì sao**: Khoá tin cậy ngoài repo và digest cố định giữ nguyên bản đã duyệt khi tag registry bị đẩy đè. Fingerprint nhận diện cả thay đổi mới lẫn lịch sử migration bị sửa.
- **Đừng đảo ngược khi**: Luồng rolling chỉ cập nhật ứng dụng. Digest PostgreSQL đi qua khung bảo trì vì task dùng volume ghi độc quyền.
- **Nguồn**: Plan 3 §7.4, §9 và Plan 6 §6.3.

## D-014 · Bootstrap ghi riêng smoke test và diễn tập khôi phục ban đầu
- **Ngày**: 2026-12-02
- **Quyết định**: Bootstrap mặc định chạy sao lưu full đầu tiên và kiểm WAL lên B2 ở bước 5, chạy smoke test ở bước 13. Khi diễn tập được tiếp tục, đối số `--restore-drill` mở bước `13-restore` với trạng thái riêng.
- **Vì sao**: Cần triển khai và xác minh sao lưu lần đầu trong thời gian chủ dự án tạm hoãn diễn tập, đồng thời giữ khả năng chạy diễn tập riêng sau smoke test.
- **Đừng đảo ngược khi**: Quyết định tạm hoãn còn hiệu lực. Chỉ chạy diễn tập ban đầu với dữ liệu tổng hợp.
- **Nguồn**: Plan 3 §7.10, §11 và quyết định tạm hoãn ngày 02/12 trong `docs/tasks/readme.md`.

## D-015 · Token dịch vụ dùng kid của bootstrap và đọc JWKS hiện hành
- **Ngày**: 2026-12-02
- **Quyết định**: Token Ed25519 có kiểu `service+jwt`. Khi xác minh, tính lại `kid` theo tên service trong `sub` và fingerprint khóa như bootstrap. Tra đúng mục `keys/signing` qua direct get trên mỗi lần xác minh.
- **Vì sao**: Gắn khóa với bên gọi để khóa của service khác không thể ký thay. Đọc bản hiện hành để việc gỡ khóa có hiệu lực ở lần xác minh tiếp theo. Quyền direct get giới hạn đến đúng mục JWKS.
- **Đừng đảo ngược khi**: Bootstrap còn phát JWKS theo quy tắc này. Nếu tối ưu đường đọc, cần giữ hiệu lực xoay và gỡ khóa.
- **Nguồn**: Plan 3 §4.2, §7.7 và `ops/scripts/bootstrap-keys.py`.

## D-016 · Giữ khóa ân hạn refresh trong registry
- **Ngày**: 2026-12-03
- **Quyết định**: Giữ `auth.session.refreshGraceSeconds` cho T11.5. Plan 3 §4.2 gọi cùng tham số là `auth.refreshReuseSeconds`.
- **Vì sao**: Giữ tương thích với registry đã phát hành và dữ liệu cấu hình theo tên khóa hiện có.
- **Đừng đảo ngược khi**: Registry vẫn dùng khóa này. Việc đổi tên cần kế hoạch tương thích và chủ dự án duyệt.
- **Nguồn**: Quyết định chủ dự án ngày 03/12/2026, Plan 3 §4.2 và `packages/contracts/src/settings/auth.config.ts`.

## D-017 · Turnstile theo email và thời gian chờ theo IP
- **Ngày**: 2026-12-03
- **Quyết định**: Bộ đếm theo email và IP dùng HMAC với khóa riêng của Identity. Cả hai bộ đếm có thể yêu cầu Turnstile, còn thời gian chờ tăng dần áp dụng theo IP.
- **Vì sao**: Một nguồn dò nhiều email vẫn bị hạn chế. Người dùng đến từ nguồn khác có thể hoàn thành Turnstile nếu email của họ đang bị dò.
- **Đừng đảo ngược khi**: Thêm đăng nhập qua Gateway hoặc thay đổi ngưỡng. IP phải do Gateway xác định từ kết nối đáng tin cậy.
- **Nguồn**: Plan 3 §4.1, §5.13, Plan 4 §5, §14.1 và D-005.

## D-018 · Chốt hạn replay tại lần xoay refresh
- **Ngày**: 2026-12-03
- **Quyết định**: Lấy `auth.session.refreshGraceSeconds` khi xoay và lưu `grace_until` tối đa đến hạn phiên. Mã hóa token kế nhiệm bằng AES-256-GCM gắn với mã phiên. Job dọn xóa bản mã khi đến hạn và giữ bản băm trước đó để phát hiện dùng lại. Cùng giao dịch thu hồi ghi yêu cầu gửi cảnh báo theo mã họ phiên.
- **Vì sao**: Lần thử lại và job dọn dùng cùng mốc. Đổi cấu hình áp dụng cho lượt xoay mới; việc gửi cảnh báo có thể thử lại độc lập.
- **Đừng đảo ngược khi**: Mở rộng chạy nhiều replica. Các replica cần dùng cùng khóa AES trong cửa sổ ân hạn, và cổng gửi mail cần chống trùng theo mã họ phiên.
- **Nguồn**: Plan 3 §4.2, Plan 4 §5–6 và D-016.

## D-019 · Giữ nguồn thu hồi và khóa cũ theo hạn access token tối đa
- **Ngày**: 2026-12-03
- **Quyết định**: Snapshot và bộ nhớ Gateway dùng trần vòng đời access token. Lần tra trực tiếp xem mã phiên thiếu là đã thu hồi. Xoay khóa dùng mục `keys/signing` hiện có với cập nhật theo revision. Operator công bố khóa mới, dùng `kid` trả về để chuyển tất cả replica ký, rồi giữ khóa cũ ít nhất một vòng đời tối đa tính từ lần ký cũ cuối cùng.
- **Vì sao**: Giảm TTL cấu hình vẫn phải bảo vệ token đã cấp với TTL dài hơn. Cập nhật theo revision bảo toàn các khóa dịch vụ khi nhiều thao tác xoay diễn ra đồng thời.
- **Đừng đảo ngược khi**: Đấu nối T10.5 và T11.12. Consumer bền phải được cấp trước khi nạp snapshot. Giữ quyền ghi JWKS ở operator và chỉ chuyển khóa riêng bằng Docker secret.
- **Nguồn**: Plan 3 §4.2, T10.3, T11.7 và D-015.

## D-020 · Gửi thư reset sau phản hồi và thu hồi các link khi đổi mật khẩu
- **Ngày**: 2026-12-03
- **Quyết định**: Yêu cầu đặt lại mật khẩu ghi công việc theo mã tài khoản và phiên bản thông tin xác thực. Tác vụ gửi mới tạo bí mật 256 bit, lưu bản băm và dùng mã chọn ngẫu nhiên để tra cứu trước khi so sánh thời gian hằng. Link còn hạn tiếp tục dùng được cho đến lần đổi mật khẩu thành công.
- **Vì sao**: Phản hồi không chờ nhà cung cấp mail. Yêu cầu gửi lại không vô hiệu hóa một link đã đến hộp thư. Thu hồi mọi link và phiên cùng giao dịch đổi mật khẩu.
- **Đừng đảo ngược khi**: Nối mail thật ở T11.12. Công việc gửi, log và outbox không chứa bí mật của link. Cảnh báo đổi mật khẩu có mã giao thư ổn định để nhà cung cấp chống trùng khi thử lại.
- **Nguồn**: Plan 3 §4.1, Plan 6 §4.3, T11.10.

## D-021 · Ràng buộc OIDC với trình duyệt, phiên và cờ trường
- **Ngày**: 2026-12-03
- **Quyết định**: Google OIDC dùng state một lần ràng buộc với cookie trình duyệt và mã phiên khi liên kết. Dùng `sub` làm khóa danh tính và chỉ liên kết qua phiên còn hiệu lực. Cờ hệ thống điều khiển việc mở luồng. Tài khoản thuộc trường chỉ tiếp tục khi từng trường của tài khoản bật tường minh.
- **Vì sao**: Cùng email không chứng minh sở hữu tài khoản có sẵn. Quyết định của trường vẫn có hiệu lực khi cờ hệ thống bật.
- **Đừng đảo ngược khi**: Nối T11.12. Gateway lấy ràng buộc trình duyệt từ cookie Secure, HttpOnly, SameSite=Lax. Lấy trường từ nguồn sở hữu quan hệ thành viên và đọc giá trị trường đặt tường minh. Che query callback khỏi log, tách access token người dùng khỏi token dịch vụ và dọn state hết hạn theo lô.
- **Nguồn**: Plan 3 §4.1, Plan 4 §14.1, yêu cầu chủ dự án cho T11.9.

## D-022 · Lưu xác thực hai bước theo phiên và chặn dùng lại mã
- **Ngày**: 2026-12-03
- **Quyết định**: Xác nhận thiết lập TOTP trong cùng phiên đăng nhập còn mới. Lưu bí mật bằng AES-256-GCM và lưu bản băm từng mã khôi phục. Cập nhật bộ đếm TOTP hoặc đánh dấu mã khôi phục đã dùng cùng giao dịch với mốc MFA của phiên. Làm mới access token giữ nguyên mốc MFA.
- **Vì sao**: Mã có một lần sử dụng trên toàn tài khoản. Phiên chưa xác minh chỉ có quyền thường. Thao tác nhạy cảm cần mốc còn hạn để tránh dùng lại một xác thực cũ.
- **Đừng đảo ngược khi**: Nối T11.12 và T10.8. Gateway tự suy ra quyền theo không gian và độ nhạy của thao tác, rồi kiểm tra assurance trước khi cấp quyền. Giữ khóa TOTP riêng, đọc từ `MFA_ENCRYPTION_KEY_FILE`. TOTP đáp ứng lựa chọn MFA trong P1. Passkey cần duyệt thêm thư viện khi triển khai.
- **Nguồn**: Plan 3 §4.1, Plan 4 §14.1, T11.11.

## D-023 · Mỗi tiến trình Gateway đang chạy có consumer thu hồi riêng
- **Ngày**: 2026-12-03
- **Quyết định**: Cấp durable riêng cho mỗi tiến trình Gateway chạy đồng thời, kể cả khi rollout start-first. Gateway chỉ coi luồng đã bắt kịp khi JetStream xác nhận không còn thông điệp chờ gửi hoặc chờ ACK.
- **Vì sao**: Pull consumer dùng chung sẽ chia sự kiện giữa các bộ nhớ thu hồi. Kiểm hàng chờ cùng nhịp pull giúp giữ được tín hiệu ở cả lúc có tải và lúc stream rảnh.
- **Đừng đảo ngược khi**: Các tiến trình còn giữ bộ nhớ thu hồi riêng. Mỗi tiến trình phải tiếp tục nhận đủ sự kiện.
- **Nguồn**: Plan 3 §4.2, D-006, D-019 và `docs/architecture/gateway-auth.md`.

## D-024 · Trần cục bộ của Gateway chạy trước và sau xác thực
- **Ngày**: 2026-12-03
- **Quyết định**: Trần IP và tổng lượt chạy trước khi đọc body và xác thực. Trần người dùng chạy sau khi đã xác thực. Cả hai bước luôn bật. Một script Lua kiểm và tính lượt Valkey cho cả IP và người dùng.
- **Vì sao**: Giới hạn tải xác thực khi Valkey chậm hoặc đuổi khóa. Tính cả hai khóa trong cùng lệnh để một yêu cầu bị chặn bởi người dùng không tiêu hạn mức phân tán của IP.
- **Đừng đảo ngược khi**: Còn dùng Valkey làm bộ đếm chia sẻ. Giữ giới hạn số khóa cục bộ và tách thời hạn chờ Valkey khỏi HTTP upstream.
- **Nguồn**: Plan 3 §5.13, T10.7 và `docs/architecture/gateway-auth.md`.

## D-025 · Định danh kỹ thuật dùng tiếng Anh, chữ hiển thị dùng tiếng Việt
- **Ngày**: 2026-12-03
- **Quyết định**: Đường dẫn trang web, đường API, tên file và thư mục, định danh trong code, khoá config, khoá tính năng, tên sự kiện, mã lỗi và tên nhánh mới dùng tiếng Anh. Chữ người dùng nhìn thấy, comment, tài liệu và mô tả commit vẫn viết tiếng Việt. Các trang T18 đổi từ `/dang-nhap`, `/dang-ky`, `/cai-dat/thiet-bi` sang `/login`, `/register`, `/settings/devices`.
- **Vì sao**: Chủ dự án yêu cầu ngày 2026-12-03. Slug tiếng Việt không dấu khó đọc, dễ lệch cách viết và khó bảo trì. Plan 2 cũng đã dùng đường dẫn tiếng Anh (`/feed`, `/messages`).
- **Đừng đảo ngược khi**: Muốn có URL tiếng Việt cho SEO. Khi đó thêm bản đổi hướng hoặc bí danh ở tầng web, không đổi tên định danh gốc.
- **Nguồn**: Yêu cầu của chủ dự án trong thread dự án, Plan 2.

## D-026 · Hai slot thu hồi phiên cho Gateway trong Swarm
- **Ngày**: 2026-12-03
- **Quyết định**: Cấp sẵn `gateway-revocations-a` và `gateway-revocations-b` trong JetStream. Với một replica Gateway thường trực, agent đổi slot cùng digest khi rollout hoặc rollback start-first.
- **Vì sao**: Task cũ và task mới cần đọc đủ cùng một luồng thu hồi. Hai consumer cấp trước giữ quyền NATS giới hạn vào đúng subject INFO, NEXT và ACK.
- **Đừng đảo ngược khi**: Còn dùng bộ nhớ thu hồi riêng theo tiến trình. Số replica lớn hơn một hoặc rollout cấu hình ngoài release agent cần cấp slot theo số task có thể cùng chạy.
- **Nguồn**: D-006, D-023, `ops/deploy/release.py`, `ops/nats/server.conf`.

## D-027 · Kiểm quyền quản trị hệ thống trực tiếp tại Identity
- **Ngày**: 2026-12-03
- **Quyết định**: `systemAdmin` dùng cờ `platform_admin` ở Identity. Gateway kiểm cờ và bằng chứng MFA còn hạn theo phiên trước khi chuyển tiếp. Thao tác cấp hoặc thu cờ thu hồi phiên trong cùng giao dịch với outbox.
- **Vì sao**: Token cũ có thể còn hạn sau khi quyền đổi. Identity biết trạng thái mới nhất và có thể buộc tài khoản đăng nhập, xác thực lại.
- **Đừng đảo ngược khi**: Token access có thể sống lâu hơn quyền được cấp hoặc bằng chứng MFA.
- **Nguồn**: Plan 4 §4.4, D-022, `docs/api/p1-slice.md`.

## D-028 · Thêm Content ở 0 replica trước khi deploy
- **Ngày**: 2026-12-03
- **Quyết định**: Thao tác qua Tailscale chuẩn bị service, DB và ACL Content. Release agent kích hoạt replica sau khi schema đã khớp manifest. Rollback về manifest P0 giảm replica về 0 và giữ lịch sử migration.
- **Vì sao**: VPS v0.1.1 đã có release state và topology đang chạy. Bước chuẩn bị chỉ cần thêm tài nguyên của Content và cập nhật ACL NATS.
- **Đừng đảo ngược khi**: Còn hỗ trợ nâng từ manifest trước Content hoặc quay lui về v0.1.1.
- **Nguồn**: `ops/runbooks/content.md` và `ops/deploy/release.py`.

## D-029 · Lưu lựa chọn giao diện P1 trong Identity
- **Ngày**: 2026-12-03
- **Quyết định**: Lát cắt này lưu riêng giao diện trong `users.appearance_preferences` của Identity và dùng registry hệ thống để kiểm danh sách màu, font khi ghi. Đọc trả giá trị đã lưu kể cả khi danh sách hiện tại thay đổi.
- **Vì sao**: Endpoint theo tài khoản có thể đọc và ghi trong cùng ranh giới với phiên. Việc thay đổi danh sách preset không sửa ngầm lựa chọn đã lưu.
- **Đừng đảo ngược khi**: Web đang dựa vào hai tuyến preferences của lát cắt. Nếu chuyển sang luồng cài đặt người dùng tổng quát của Plan 3 §13.5, cần chuyển dữ liệu và giữ hợp đồng công khai.
- **Nguồn**: Yêu cầu của chủ dự án và `docs/api/p1-slice.md`.

## D-030 · Hiển thị confession trong lúc DTO P1 chưa có số thứ tự
- **Ngày**: 2026-12-03
- **Quyết định**: Thẻ confession lấy màu từ phần cuối UUID ổn định qua hàm token. Bài mẫu công khai có số mẫu, còn bảng tin dùng nhãn “Confession”.
- **Vì sao**: DTO lát cắt chỉ trả ID, thời gian, nội dung, cờ ẩn danh và quyền xoá. Suy ra số thứ tự từ UUID sẽ tạo mã không có trong dữ liệu nguồn.
- **Đừng đảo ngược khi**: Hợp đồng chính thức chưa có số #CFS. Khi có, dùng số đó cho nhãn và màu ở mọi màn hình.
- **Nguồn**: `docs/api/p1-slice.md` và Plan 2 §4.1.

## D-031 · Cookie giao diện render trước và Identity quyết định sau đăng nhập
- **Ngày**: 2026-12-03
- **Quyết định**: Layout gốc dùng cookie chỉ chứa bốn lựa chọn đã giới hạn để gắn các thuộc tính giao diện khi render. Sau đăng nhập, GET preferences từ Identity cập nhật bộ đệm. PUT được xếp tuần tự và chỉ ghi giá trị đã được server xác nhận vào bộ đệm. Khách sửa bản cục bộ riêng.
- **Vì sao**: HTML cần đúng giao diện ngay từ lần tải đầu. Dùng cookie tránh thêm script nội tuyến và giữ Identity là nguồn chính thức giữa các thiết bị.
- **Đừng đảo ngược khi**: Chưa có cơ chế render trước khi vẽ tương đương. Các trang HTML hiện render theo từng yêu cầu vì đọc cookie ở layout gốc.
- **Nguồn**: Yêu cầu chủ dự án 03/12/2026, `docs/api/p1-slice.md`, Plan 2 §3.2 và §12.

## D-032 · Trigger tách tác giả confession và backfill trong cùng migration
- **Ngày**: 2026-12-04
- **Quyết định**: Trigger BEFORE INSERT/UPDATE tách tác giả và cấp UUID v4 cho bài ẩn danh do image cũ ghi. Migration vừa backfill vừa thêm CHECK. C1 lưu UUID nil trong `posts.author_id` của bài ẩn danh và giữ UUID v7 trong phản hồi. Gateway C1 chấp nhận cả UUID v7 lẫn UUID v4. C1b mới trả `public_id` cho bài ẩn danh và ràng buộc phiên bản UUID theo loại bài.
- **Vì sao**: UUID nil giữ phép so sánh `author_id = actor` của v0.2.0 trả boolean khi triển khai start-first hoặc quay lui. Image cũ trả 404 khi chủ bài xoá confession trong giai đoạn này. Agent deploy cập nhật Content trước Gateway và quay lui theo thứ tự ngược lại. Tách hai bản phát hành để Gateway cũ vẫn đọc được phản hồi từ Content C1, còn Gateway C1 đọc được phản hồi từ Content v0.2.0. Bảng còn ít dữ liệu vì hệ thống mới chạy từ 03/12/2026, nên backfill trong cùng giao dịch.
- **Đừng đảo ngược khi**: Chỉ bật phản hồi UUID v4 khi mọi Gateway có thể chạy đều đã nhận UUID v4. Chỉ đổi UUID nil thành NULL ở bản thu gọn sau khi không còn khả năng chạy image cũ hơn C1. Khi bảng `posts` đủ lớn, xem lại cách backfill theo lô theo Plan 4 §11.
- **Nguồn**: Claude điều phối quyết định ngày 04/12/2026, chờ chủ dự án duyệt qua PR. Plan 3 §3 và §5.3, Plan 4 §5, §11 và §14.4.

## D-033 · Gắn khoá con trỏ vào Content trước khi phát hành C2
- **Ngày**: 2026-12-04
- **Quyết định**: `provision-content` cấp và gắn secret cùng biến môi trường vào service hiện hữu trước khi đẩy tag C2. Dùng tag đã ký của bản đang chạy để qua bước xác minh. Stack khai báo cùng cấu hình cho cài mới và staging.
- **Vì sao**: Deploy agent cập nhật image. Service phải có khoá trước khi image C2 bắt đầu chạy. Image v0.2.0 bỏ qua biến chưa khai báo.
- **Đừng đảo ngược khi**: Còn nâng cấp từ topology chưa gắn `content_cursor_key` qua deploy agent hiện tại.
- **Nguồn**: Quyết định bổ sung C2 ngày 04/12/2026 và `ops/runbooks/content.md`.

## D-034 · Đếm cảm xúc khi đọc thay vì gộp ghi qua Valkey
- **Ngày**: 2026-12-04
- **Quyết định**: Đếm cảm xúc khi đọc bằng `count(*)` và `GROUP BY kind`, dùng chỉ mục `(target_type, target_id, kind)`.
- **Vì sao**: Content chưa có kết nối Valkey. Mỗi người ghi hàng cảm xúc riêng nên không có hàng số đếm bị tranh chấp.
- **Đừng đảo ngược khi**: Chưa có số đo p95 vượt ngân sách. Khi vượt, thực hiện gộp ghi qua Valkey theo Plan 3 §5.1.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 3 §5.1, §5.2.

## D-035 · Thứ tự bit quyền, quyền kế thừa và quy tắc VIEW_SPACE
- **Ngày**: 2026-12-04
- **Quyết định**: Registry gán 30 cờ theo vị trí 0–29, chừa bit dấu 63 và chỉ thêm cờ tới bit 62. Tập tương tác gồm các cờ 1–7 và tập cấp trường gồm các cờ 21–28. Tập kế thừa gồm ghim bài, quản lý bài và bình luận, đuổi, cấm và giới hạn thành viên. Chủ nhóm và quản trị viên bỏ qua ghi đè. Với các thành viên khác, áp dụng ghi đè theo thứ tự @everyone, vai trò, thành viên. Quyền trong không gian về 0 nếu thiếu `VIEW_SPACE`. Timeout gỡ các cờ tương tác. Nhóm ngoài cấp trường loại các cờ cấp trường. Sau đó gộp quyền quản lý từ từng nhóm tổ tiên.
- **Vì sao**: Vị trí bit ổn định giữ tương thích dữ liệu PostgreSQL và chuỗi JSON. Quy tắc `VIEW_SPACE` giữ riêng quyền đọc, đồng thời cho phép người điều phối quản lý nhóm con.
- **Đừng đảo ngược khi**: Giữ nguyên vị trí và ý nghĩa của mọi bit đã cấp. Chỉ đổi tập kế thừa qua PR có chủ dự án duyệt.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.4, §4.5.

## D-036 · Tạo tài khoản cá nhân khi dùng lần đầu, handle cũ giữ theo config
- **Ngày**: 2026-12-04
- **Quyết định**: GET hồ sơ lần đầu tạo tài khoản cá nhân với UUIDv7 riêng và `user_id` duy nhất. Handle ban đầu là `u` và 10 ký tự base32 ngẫu nhiên, thử tối đa 5 lần khi đụng tên. Tên hiển thị ban đầu là handle. Handle cũ được giữ theo `community.handle.reserveDays`, mặc định 30 ngày. Chỉ chủ cũ được lấy lại trong hạn và tra tên đã đổi trả 404. Avatar thuộc T14.
- **Vì sao**: Luồng tạo khi cần hoạt động trước khi có sự kiện Identity. Giữ tên cũ hạn chế mạo danh. Mention vẫn lưu ID.
- **Đừng đảo ngược khi**: Giữ UUID tài khoản tách khỏi UUID người dùng và khóa giao dịch khi đổi handle hoặc chuyển chủ trang. UUID của người quản lý chưa được xác minh qua Identity. T12.2 dành quyền tạo trang cho quản trị hệ thống và luồng seed bootstrap. Chủ CLB có luồng riêng ở T12.3/T12.4.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.2, §14.1.

## D-037 · Role mặc định, không gian mặc định và mã mời của nhóm
- **Ngày**: 2026-12-04
- **Quyết định**: Registry theo loại nhóm cấp vai trò mặc định và quyền đăng trong Thông báo. Nhóm mới có Công khai, Thành viên và Thông báo. Tra tính năng với ID trường, ID nhóm và loại nhóm, trong đó `custom` ánh xạ sang `independent`. Chủ nhóm con mặc định là người tạo hoặc UUID được chỉ định. Trường có thể chưa có chủ. Khởi tạo nhóm và tư cách thành viên của chủ trong cùng giao dịch.
- **Vì sao**: Registry giữ phép gán quyền nhất quán. Khoá nhóm trước khi khoá đơn hoặc mã mời giữ nhất quán giữa duyệt đơn, rời nhóm và nhận mã đồng thời.
- **Đừng đảo ngược khi**: Mã mời dùng 12 ký tự từ bảng chữ cái đã chốt, sinh bằng lấy mẫu loại bỏ để chia đều xác suất và chỉ lưu SHA-256. Mọi mã không dùng được trả cùng 404. Tham gia nhóm trường luôn qua duyệt hoặc mã mời theo Plan 4 §3.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §3, §4.3, §4.7, §14.2.

## D-038 · Thứ bậc khi quản lý role, thành viên và nhật ký nhóm
- **Ngày**: 2026-12-04
- **Quyết định**: Chủ nhóm được quản lý mọi thứ bậc. Thành viên khác phải có role cao nhất cao hơn đối tượng khi quản lý thành viên và chỉ quản lý role dưới role cao nhất của mình. `ADMINISTRATOR` vẫn theo thứ bậc và cho phép chỉnh `@everyone`. Tạo role ở vị trí role cao nhất của người tạo và dịch các role từ vị trí đó trở lên. Chủ nhóm tạo role ở trên cùng.
- **Vì sao**: Khoá nhóm trước khi đọc quyền và ghi nhật ký cùng giao dịch giữ cho thứ tự role, ghi đè, thành viên và lịch sử nhất quán khi có yêu cầu đồng thời.
- **Đừng đảo ngược khi**: Áp dụng quyền ghi đè trong không gian và kiểm tra cả hai mặt nạ. Cấm thành viên xoá role, tag, timeout và huỷ đơn chờ. Tag và huy hiệu không cấp quyền. Trường chỉ cấp huy hiệu nhóm cho trang của nhóm thuộc trường. Nhật ký chỉ lưu chi tiết là ID, chuỗi quyền và số. Timeout vượt trần cấu hình trả `p1.invalid_request`.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.1, §4.5, §14.2.

## D-039 · Quan hệ theo dõi, bạn bè, chặn và tắt tiếng
- **Ngày**: 2026-12-04
- **Quyết định**: Người dùng theo dõi tài khoản có năng lực nhận lượt theo dõi. Tài khoản cá nhân riêng tư duyệt lượt mới và giữ nguyên lượt đã hoạt động. Bạn bè lưu một hàng cho mỗi cặp người dùng, hai yêu cầu ngược chiều tự chấp nhận. Chặn gỡ cả lượt theo dõi, tình bạn và lời mời giữa hai người trong cùng giao dịch. Tắt tiếng áp dụng một chiều với mọi loại tài khoản.
- **Vì sao**: Khóa giao dịch theo thứ tự cố định bảo vệ dữ liệu khi hai bên thao tác đồng thời. Số đếm tính khi đọc theo chỉ mục như D-034.
- **Đừng đảo ngược khi**: Khi không đọc được `privacy.privateAccount`, xử lý như tài khoản riêng tư. Theo dõi hoặc kết bạn qua một lượt chặn trả 404. Tra cứu handle của người chặn trả 404 cho người bị chặn. API quan hệ chỉ trả cờ chặn của chính người xem. Danh sách theo dõi của tài khoản riêng tư chỉ mở cho chủ và người theo dõi đã được duyệt.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.2, §14.5.

## D-040 · Sự kiện quyền và tập khoá người xem sinh bằng trigger
- **Ngày**: 2026-12-05
- **Quyết định**: Trigger sau câu lệnh lấy các hàng thay đổi, tăng phiên bản riêng theo nhóm hoặc người dùng và ghi outbox trong cùng giao dịch. Sự kiện quyền gộp mỗi nhóm, chia tối đa 500 người mỗi lô và dùng mảng rỗng cho phạm vi toàn nhóm. Hai tuyến `SERVICE` chỉ nhận token của Gateway hoặc Content.
- **Vì sao**: Ghi cùng giao dịch bảo đảm mọi đường ghi đều tạo sự kiện và việc hoàn tác gỡ cả thay đổi lẫn sự kiện. Community tính kết quả từ truy vấn có chỉ mục theo yêu cầu. Cache trong tiến trình và Valkey ở service tiêu thụ được hoãn so với Plan 4 §4.6.
- **Đừng đảo ngược khi**: Community là nơi tính quyền và tập khoá. Phần cache ở service tiêu thụ đổi khi: gateway hoặc content bắt đầu gọi các truy vấn này.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.6, Plan 3 §5.1.

## D-041 · Community là service tuỳ chọn theo manifest như Content; seed bằng CLI
- **Ngày**: 2026-12-05
- **Quyết định**: Bật Community khi manifest có digest tương ứng. Trên VPS hiện có, provision chạy migration bằng digest đã ký, chuyển NATS sang `ltt_nats_auth_p2` rồi bật một replica. Deploy agent xác minh fingerprint đích và digest Community đã provision. CLI seed trường, hai trang và hai huy hiệu trong một giao dịch. UUID nil là `granted_by` khi bỏ qua chủ trang.
- **Vì sao**: Manifest cũ vẫn triển khai được. Cài lần đầu, chạy lại seed và quay lui về manifest cũ đều giữ được dữ liệu.
- **Đừng đảo ngược khi**: Bản quay lui trước Community đưa service về 0 replica. Giữ schema, secret và quyền NATS để bản sau có thể dùng lại.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §4.4 bước 11.

## D-042 · Xoá tài khoản: chờ, huỷ, xoá theo lịch và đối soát sau khôi phục
- **Ngày**: 2026-12-05
- **Quyết định**: Dùng phiên mới để yêu cầu xoá và thu hồi toàn bộ phiên trong giao dịch. Người dùng có thể đăng nhập lại, đọc hạn qua tuyến riêng và huỷ khi còn chờ. Trong thời gian chờ, người dùng có thể đặt lại mật khẩu để đăng nhập lại, và quyền đặt lại mật khẩu chấm dứt khi tài khoản đã xoá. Job khoá tài khoản đến hạn bằng `SKIP LOCKED`, xoá dữ liệu định danh, giữ ID gốc và ghi sự kiện xoá cùng nhật ký có phiên bản qua outbox. CLI đối soát trước khi mở lại lưu lượng sau khi khôi phục và hỗ trợ đầu vào JSONL.
- **Vì sao**: Giữ hợp đồng đăng nhập và `GET me` hiện có. ID gốc cần cho các service đối soát và cho nhật ký xoá. Dấu thu hồi gồm ID phiên và thời điểm thu hồi giúp Gateway nhận biết token cũ sau khi hàng phiên đã xoá.
- **Đừng đảo ngược khi**: Tiếp tục giữ khả năng đăng nhập trong trạng thái chờ. Khi đối soát, các mục đã có trong nhật ký ngoài cơ sở dữ liệu không phát lại sự kiện nhật ký. Consumer xoá xuyên service theo D-043.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §14.1, §15, Plan 3 §5.18.
- **Sổ nhật ký trên B2**: Identity ghi mỗi sự kiện nhật ký qua durable `identity-erasure-ledger` vào bucket `ops-erasure` (tên thật `ltt-ops-erasure-meomeo` vì tên bucket B2 duy nhất toàn cầu), dùng phiên bản trong khoá object và khoá COMPLIANCE tới thời điểm sự kiện cộng `identity.erasure.ledgerRetentionDays` (mặc định 120 ngày). Chỉ ACK sau khi PUT thành công. Khi khôi phục, CLI kiểm tra toàn bộ object, sắp theo thời điểm và phiên bản, rồi đối soát trước khi mở lưu lượng. Phiên bản đọc từ khoá giúp tiếp tục đếm đúng khi các object cũ đã hết hạn.

## D-043 · Xoá tài khoản xuyên service: ẩn danh hoá, chuyển quyền chủ, báo xong và phát lại
- **Ngày**: 2026-12-05
- **Quyết định**: Content xoá bài công khai và reaction theo đích, giữ confession và bình luận ẩn danh sau khi xoá liên kết tác giả. Bình luận công khai còn lại dùng UUID nil với tên «Người dùng đã xoá» và không có quyền tác giả. Community chọn chủ nhóm theo vị trí cao nhất của vai trò có `ADMINISTRATOR`, rồi thời điểm gia nhập sớm nhất và UUID nhỏ nhất. Nếu không có, dùng chủ trường đủ điều kiện và thêm thành viên khi cần. Nếu vẫn không có, để chủ nhóm trống. Trang nâng người quản lý được thêm sớm nhất, rồi UUID nhỏ nhất, hoặc để trống toàn bộ quản lý.
- **Vì sao**: Giữ nội dung ẩn danh và ngữ cảnh thảo luận, đồng thời dọn liên kết hồ sơ và quyền của tài khoản đã xoá. Giữ lịch sử lời mời và thu hồi lời mời còn hiệu lực. Giữ ID tác nhân và đối tượng trong nhật ký kiểm toán theo Plan 4 §15. Lần chuyển chủ do xoá dùng UUID nil làm tác nhân hệ thống. Các bộ đếm phiên bản Community được giữ để thứ tự sự kiện làm mất hiệu lực cache luôn tăng.
- **Đừng đảo ngược khi**: Content và Community báo xong bằng sự kiện qua outbox trong giao dịch dọn dữ liệu. Identity phát lại theo lô sau khoảng cấu hình khi thiếu báo cáo. Settings tham gia khi có `user_prefs` (T17), rồi Media, Chat và Notification khi triển khai. `apply-nats` lấy ACL và cấu hình consumer từ tag đã xác minh và định danh Docker config bằng băm nội dung. Hiện chưa có tuyến quản trị gán lại chủ nhóm hoặc trang đang trống.
- **Nguồn**: Claude điều phối quyết định, chờ chủ dự án duyệt qua PR. Plan 4 §14, §14.1 và §15.

## D-044 · Quyền Settings, cài đặt cá nhân và xuất cấu hình

- **Ngày**: 2026-12-05
- **Quyết định**: Settings hỏi Identity về phiên và MFA hiện tại. Khi sửa cấp trường hoặc nhóm, Settings gọi tuyến quyền của Community với `includeScope=true` để lấy loại nhóm và trường cha từ nguồn có thẩm quyền. Tuyến đọc khoá người xem giữ các bên gọi như D-040. Đường đọc lịch sử P0 dùng token vận hành qua loopback để bootstrap và smoke test. API ghi dùng JWT và ghi phiên bản trong body, có thể gửi cùng `If-Match`.
- **Vì sao**: Cùng danh tính và quyền được xác minh tại Gateway và service đích. Trường khác có khoá cùng tên vẫn không giới hạn nhóm ngoài trường đó. Một hàng cá nhân dùng chung cho các không gian, còn phản hồi có thể tính giá trị hiệu lực riêng từng không gian.
- **Đừng đảo ngược khi**: Cài đặt cá nhân đi vào một khoá KV theo người dùng. Đường ghi thành công khi KV đã có phiên bản, còn outbox đối soát nếu chậm hoặc lỗi. Xoá dùng khoá giao dịch cùng đường đồng bộ, giữ dấu ID đã xoá và kiểm tra inbox để chạy lặp an toàn. Lịch sử giữ thay đổi quản trị. File xuất chỉ chứa giá trị ghi đè và trạng thái khoá hệ thống theo định dạng có phiên bản.
- **Nguồn**: T17, Plan 3 §13, Plan 4 §14.9, D-040 và D-043. Đã tra Context7 cho `@nats-io/kv` 3.5.0. Chủ dự án đã duyệt khai báo trực tiếp `yaml@2.9.1` trong T17b. Đã tra Context7 cho phiên bản này.
- **Bổ sung T17b**: Nhập dùng định dạng 1 ở một phạm vi mỗi lần. Bản xem trước gắn với người tạo và phạm vi, lưu băm tệp và diff có phiên bản. Xác nhận kiểm quyền và MFA mới, khoá bản xem trước và áp dụng cả diff cùng lịch sử và outbox trong một giao dịch. Identity chỉ trả thêm `freshMfa` khi bên gọi gửi `includeFreshMfa=true`.

## D-045 · Mã hồ sơ được giữ khi thử lại việc ghim bằng chứng

- **Ngày**: 2026-12-05
- **Quyết định**: Lưu mã hồ sơ chờ trước khi gọi Content. Khi Content xác nhận đã giữ hoặc nội dung không còn, mở hồ sơ và ghi báo cáo, sự kiện trong cùng giao dịch. Xoá người báo cáo bỏ liên kết và ghi chú, giữ hồ sơ cùng loại báo cáo.
- **Vì sao**: Nếu mất phản hồi từ Content hoặc giao dịch cuối không ghi được, yêu cầu thử lại dùng cùng mã để Content có thể nhận diện lần ghim trước. Giao dịch xoá dùng chung khoá người báo cáo với luồng ghi để tránh gắn lại người đã xoá.
- **Đừng đảo ngược khi**: Giữ hồ sơ chờ ngoài hàng đợi, giữ sự kiện mở không kèm danh tính và chỉ ghi nhận báo cáo sau bước giữ đồng bộ. T13b dùng phạm vi của bài từ Content để phân tuyến hồ sơ trường và nhóm. Phạm vi `NULL` áp dụng cho bài cũ và các bài có đích ở cấp hệ thống (D-051).
- **Nguồn**: T16a, Plan 3 §5.17, Plan 4 §15 và D-043.

## D-046 · Quyền đóng vai tài khoản tổ chức tại Gateway và Content

- **Ngày**: 2026-12-07
- **Quyết định**: Dùng tuyến SERVICE riêng cho vai trò quản lý và sự kiện `community.manager.changed.v1` để giữ nguyên payload quyền theo nhóm. Gateway kiểm tra sớm `MANAGE_ROLES` cho các tuyến ghi đè không gian. Content hỏi lại Community khi tạo, sửa hoặc xoá bài của trang.
- **Vì sao**: Phân biệt quyền theo cặp người dùng và tài khoản với quyền theo nhóm và không gian. Cache cục bộ nhận sự kiện trực tiếp trên từng Gateway, với TTL tối đa 5 giây khi lỡ sự kiện. Hợp đồng bài giữ nguyên hình dạng phản hồi.
- **Đừng đảo ngược khi**: Áp dụng vai trò editor với đúng người đã đăng trong điều kiện SQL. Giữ ID trang trong `author_id` để image cũ không nhận người đăng là chủ bài cá nhân. Dùng tuyến nội bộ riêng khi xoá bài của trang để Content phiên bản cũ không xử lý nhầm thành xoá bài cá nhân. Xoá tài khoản gỡ liên kết kiểm toán, giữ bài của trang. Dùng lịch sử phiên bản hiện có khi sửa bài.
- **Nguồn**: T10.8, Plan 3 §4.3, Plan 4 §4.2 và §4.6.

## D-047 · Nhắc tên lưu theo tài khoản và định tuyến trong Content

- **Ngày**: 2026-12-07
- **Quyết định**: Giữ ID tài khoản và các handle gốc theo từng nội dung. Consumer nhận ID tham chiếu và hỏi Content qua tuyến SERVICE hiện có. Content tra Community theo lô để lấy tên hiện tại và kiểm tra chặn.
- **Vì sao**: Handle có thể đổi hoặc được cấp lại. Liên kết cũ giữ đúng tài khoản. Sự kiện và thông báo giữ kín danh tính tác giả ẩn danh.
- **Đừng đảo ngược khi**: Giữ tham chiếu của tài khoản còn xuất hiện xuyên qua lần sửa, kiểm tra quyền ngay khi định tuyến và dùng khoá theo người nhận với dấu xoá tối thiểu để chặn ghi muộn sau erasure.
- **Nguồn**: T15c, Plan 3 §5.2, Plan 4 §14.

## D-048 · Bản xuất riêng tư chứa nội dung ẩn danh của chính chủ

- **Ngày**: 2026-12-07
- **Quyết định**: Bản xuất chứa bài và bình luận ẩn danh do chính chủ đăng, với `anonymous: true` và ID công khai. Mỗi service chọn trường dữ liệu theo chủ sở hữu. Dùng tiền tố `exports/` trong bucket `media-private`.
- **Vì sao**: Chủ tài khoản có thể sao lưu phần dữ liệu của mình. Tránh nối nội dung ẩn danh với danh tính tài khoản khác hoặc đưa ID nội bộ của nội dung ẩn danh vào file.
- **Đừng đảo ngược khi**: Chỉ Identity cấp URL tải sau kiểm phiên mới và đúng chủ. Dùng tên object xác định từ mã lần xuất và tên service. Khi huỷ, ghi dấu huỷ trước khi xoá file để chặn ghi muộn.
- **Nguồn**: T11.14, Plan 3 §5.18, Plan 4 §9.3 và §15. [Vận hành bản xuất](../../ops/runbooks/data-export.md).
## D-049 · Đưa đánh giá giáo viên và bản đồ lên trước P4

- **Ngày**: 2026-12-07
- **Quyết định**: Đưa đánh giá giáo viên và bản đồ lên trước P4 theo yêu cầu chủ dự án 2026-12-07. Tin trường, TKB, crawler vẫn ở P4.
- **Vì sao**: Mở tiện ích theo từng trường cho nhóm học sinh dùng sớm.
- **Đừng đảo ngược khi**: Giữ ranh giới sở hữu dữ liệu của Campus và phát hành theo manifest có cờ trường.
- **Nguồn**: Yêu cầu C1 của chủ dự án, Plan 1 §3, Plan 2 §8, Plan 4 §5.

## D-050 · Phạm vi trường và định danh đánh giá Campus

- **Ngày**: 2026-12-07
- **Quyết định**: Campus kiểm tư cách thành viên và cờ quyền ở Community. Đánh giá giáo viên dùng UUIDv4 công khai, lưu tác giả riêng và giữ chế độ ẩn danh khi sửa. Bằng chứng ghim phiên bản bằng UUIDv4. Vị trí lọc khoảng cách đi trong thân yêu cầu. Ghim do người dùng đặt thuộc danh sách riêng.
- **Vì sao**: Giảm khả năng nối thời điểm hoặc định danh đánh giá ẩn danh. Dữ liệu dùng chung theo trường, còn danh sách và ghi chú thuộc chính chủ.
- **Đừng đảo ngược khi**: Campus chỉ tham gia bản xuất mới khi manifest có service. Bản xuất đã tạo giữ lựa chọn ban đầu. Ảnh quán cấp URL qua Media sau kiểm quyền trường.
- **Nguồn**: Plan 3 §3, §5.3 và §5.18, Plan 4 §14–15, quyết định D-048.

## D-051 · Phạm vi bài viết, số confession và kiểm tra quyền khi đọc

- **Ngày**: 2026-12-08
- **Quyết định**: Bài cũ giữ phạm vi NULL và khoá `public`. Confession cũ giữ trạng thái chưa cấp số vì thiếu dữ liệu trường đáng tin cậy. Confession mới lấy số trong giao dịch theo trường đích hoặc trường duy nhất của người viết confession công khai. Bài công khai và bài dành cho người theo dõi vào cấp hệ thống. Bài nhóm công khai cho phép người cùng trường chưa tham gia nhóm xem. Bài có không gian yêu cầu quyền xem tại không gian.
- **Vì sao**: Bản chụp Community áp dụng việc thu hồi ngay, kể cả khi outbox chưa phát sự kiện. Consumer giữ bản chiếu theo phiên bản cho thay đổi thành viên, theo dõi và chặn. C1b dùng UUID v4 công khai cho confession và UUID v7 trong con trỏ mã hoá.
- **Đừng đảo ngược khi**: Giữ việc đọc quyền hiện hành tới khi có cơ chế đồng bộ bảo đảm thu hồi ngay. Cập nhật Community, Gateway, Moderation và cấp quyền consumer NATS trước Content.
- **Nguồn**: T13b, Plan 3 §5.1–5.3, Plan 4 §4.6 và §14.3, D-040, D-045.

## D-052 · Chặn không lọc nội dung ẩn danh

- **Ngày**: 2026-12-11
- **Quyết định**: Feed và bình luận chỉ ẩn nội dung **có tên** của người bị chặn hoặc người chặn mình. Confession, bài ẩn danh và bình luận ẩn danh vẫn hiện như bình thường với cả hai phía.
- **Vì sao**: Nếu chặn cũng lọc nội dung ẩn danh, người dùng chỉ cần chặn một người rồi xem confession nào biến mất là biết người đó viết gì (lộ danh tính qua kênh phụ). AGENTS.md cấm lộ người đăng ẩn danh ở bất kỳ đâu.
- **Đừng đảo ngược khi**: Chưa có cơ chế không tạo kênh suy luận. Tính năng "Ẩn confession từ người này" của Plan 4 dòng 424 làm sau, chỉ áp cho confession đăng **sau** thời điểm chặn và cần chủ dự án duyệt thiết kế.
- **Nguồn**: Review T13b của Claude; Plan 4 §14 dòng 424.

## D-053 · Hashtag, bài đã lưu và tìm kiếm theo quyền hiện hành

- **Chủ dự án duyệt**: 2026-12-14. Sửa mục 2 theo D-062. Nhóm bật khám phá xuất hiện trong tìm kiếm cho người dùng đã đăng nhập, với trường dữ liệu công khai. Danh sách khám phá của trường dùng tư cách thành viên trường hiện hành.

- **Ngày**: 2026-12-11
- **Quyết định**: Lập chỉ mục hashtag trong giao dịch tạo/sửa bài và tính thịnh hành theo trường đã ghi nhận cùng quyền đọc của người xem. Dùng con trỏ feed cho hashtag, gắn con trỏ mục lưu với chủ tài khoản. Bản xuất mục lưu chỉ mang ID công khai và thời điểm lưu.
- **Vì sao**: Dùng lại điều kiện quyền đọc T13b cho mọi đường đọc bài. Bản đầu chỉ hiện nhóm cho thành viên có quyền xem. D-062 bổ sung kết quả công khai cho nhóm bật khám phá. Mỗi service tìm trên DB riêng với `unaccent`, full-text và `pg_trgm`; Gateway cung cấp các tuyến theo loại để giao diện tải song song.
- **Đừng đảo ngược khi**: Luôn áp dụng D-052 và bỏ dấu hiệu sở hữu khỏi kết quả tìm bài. Giữ từ điển bỏ dấu cố định khi dùng chỉ mục biểu thức hoặc xây lại chỉ mục khi đổi từ điển.
- **Nguồn**: T13c, F02, Plan 2 §8.2, Plan 3 §5.14, Plan 4 §10, D-051, D-052.

## D-054 · Hồ sơ, liên kết xem trước và mã mời đăng ký

- **Chủ dự án duyệt**: 2026-12-14. Sửa mục 2 theo D-062. Cờ mặc định tắt. Khi bật theo trường của mã, xác minh email khởi động luồng cấp tư cách thành viên trường.

- **Ngày**: 2026-12-11
- **Quyết định**: Community kiểm hồ sơ theo cài đặt từng người, tư cách thành viên và chặn hai chiều. Content áp dụng quyền đọc bài cùng điều kiện có tên trước khi phân trang. Gateway giữ ảnh đúng mục đích tại Media trước khi Community ghi ID.
- **Quyết định về chia sẻ**: Community giữ bản băm token theo tài khoản tạo liên kết, gắn với ID ổn định của tài nguyên. Gateway đọc lại bản xem trước từ service sở hữu mỗi lượt. Khách có hạn theo IP và nhận `noindex`. Confession dùng ID công khai và cần cờ trường.
- **Quyết định về đăng ký**: Gateway kiểm tư cách thành viên của người mời, Identity giới hạn số mã theo người và trường. Mã được tiêu thụ trong giao dịch tạo tài khoản và giữ luồng OTP. Cấp tư cách thành viên trường qua mã cần bật cờ D-062.
- **Vì sao**: Đọc lại dữ liệu từ service sở hữu giúp áp dụng quyền hiện hành và thu hồi ngay. Giữ việc tiêu thụ mã cùng giao dịch tạo tài khoản tránh mất mã khi yêu cầu đăng ký thất bại.
- **Đừng đảo ngược khi**: Không đưa bài ẩn danh vào phép lọc theo chủ hồ sơ. Chỉ xuất dữ liệu khách từ DTO riêng. Tách quyền gia nhập trường khỏi việc xác minh mã ở Identity.
- **Nguồn**: F04a, F11, Plan 2 §6, Plan 4 §3 và §14.1, D-036, D-051, D-052.

## D-055 · Web đọc API bằng schema nới lỏng và tự chọn màu giấy confession

- **Ngày**: 2026-12-11
- **Quyết định**: `apps/web/shared/api/p1-client.ts` dùng `z.object` (bỏ qua trường lạ) thay vì `strictObject` của `packages/contracts`, và luôn biến `author` của confession, bình luận ẩn danh thành `null` khi parse. Màu giấy confession lấy từ số `#CFS` (hoặc ID công khai khi chưa có số), danh sách lệch một màu khi hai note liền nhau trùng màu. Dữ liệu dùng TanStack Query, sheet dùng Vaul, toast dùng Sonner tự style (Plan 2 §5).
- **Vì sao**: Backend thêm trường theo kiểu chỉ thêm (hashtags, saved…); client strict sẽ vỡ ngay khi server mới hơn web. DTO chưa có `note_color` (F03.R2) nên client phải tự chọn màu.
- **Đừng đảo ngược khi**: Contracts chưa có bản schema nới lỏng cho client. Khi Content trả `noteColor`, dùng giá trị đó thay cho số `#CFS`.
- **Nguồn**: docs/api/p1-slice.md, content-discovery.md, profiles-and-guest.md (nhánh backend); F03.R2; Plan 2 §4.4, §5.

## D-056 · Quán ăn dạng danh sách trước bản đồ, đánh giá ghi tên chưa hiện tên

- **Ngày**: 2026-12-11
- **Quyết định**: `/food` ra mắt dạng danh sách có lọc (gần tôi, đang mở, giá, loại) và nút chỉ đường mở Google Maps hoặc Apple Maps. Vị trí quán khi đề xuất lấy từ vị trí hiện tại của máy hoặc toạ độ dán vào. Đánh giá thầy cô và quán không ẩn danh hiện "Học sinh trong trường" thay cho tên.
- **Vì sao**: Plan 2 §5 chọn MapLibre GL + PMTiles trên R2 nhưng chưa có tệp PMTiles; dùng nguồn bản đồ bên ngoài sẽ gửi vị trí người xem ra ngoài. Campus chỉ trả `authorId`, Community chưa có tuyến tra tên theo nhiều ID.
- **Đừng đảo ngược khi**: Chưa có PMTiles tự host. Khi Campus trả tên hiển thị hoặc có tuyến tra tên, thay nhãn chung bằng tên thật (vẫn không bao giờ cho đánh giá ẩn danh).
- **Nguồn**: docs/api/campus.md, Plan 2 §5 và §8.7, D-050.

## D-057 · Trang cài đặt quản trị dựng từ registry, cây nhóm là dữ liệu giao diện

- **Ngày**: 2026-12-12
- **Quyết định**: `apps/web/features/admin` vẽ mọi khoá config và tính năng từ `GET /api/admin/settings/{platform|school/:id}`: điều khiển chọn theo schema JSON (số có khoảng và đơn vị, công tắc, chọn, danh sách, đối tượng, có thể tắt), lưu nhiều khoá qua bảng khác biệt. Nhóm lớn (6 nhóm) và nhãn nhóm con (đoạn giữa của tên khoá) nằm ở `model/catalog.ts`; khi registry gửi `group`, `groupLabel`, `category` thì dùng giá trị của server. Mục chưa xếp rơi vào nhóm "Khác" thay vì bị ẩn. Menu khai báo điều kiện quyền cho từng mục.
- **Vì sao**: Chủ dự án yêu cầu admin chỉnh được từng thông số, không set cứng; registry đã có nhãn, mô tả, khoảng hợp lệ nên web không cần biết từng khoá. Registry chưa có nhóm con nên web tạm giữ bảng nhãn.
- **Đừng đảo ngược khi**: Chưa có `groupLabel`/`category` trên wire (T16a). Khi có, xoá bảng nhãn nhóm con trong catalog; test `settings-model.test.ts` báo khi một khoá mới chưa có nhãn hoặc phải rơi về ô JSON.
- **Nguồn**: Plan 2 §8.11, Plan 3 §13, docs/api/settings.md.

## D-058 · Đăng thay trang là lựa chọn theo tab, chỉ áp vào bài viết

- **Ngày**: 2026-12-12
- **Quyết định**: Trang đang "đóng vai" lưu trong `sessionStorage` theo người dùng (`features/auth/model/management.ts`), chỉ có hiệu lực khi trang còn trong `accounts` của phạm vi quản lý. Web chỉ gửi `X-Act-As` khi tạo bài viết không ẩn danh; confession luôn đăng bằng chính mình và ẩn danh. Khu quản lý mở cho ai có ít nhất một trường, nhóm hoặc trang trong phạm vi quản lý; menu và trang dựng theo cờ quyền trả về.
- **Vì sao**: Gateway chỉ nhận `X-Act-As` ở tạo, sửa bài và xoá bài của trang, từ chối ở tuyến khác; gửi header cho mọi yêu cầu sẽ làm hỏng các tuyến còn lại. Giữ theo tab để không vô tình đăng dưới tên trang ở thiết bị khác.
- **Đừng đảo ngược khi**: Gateway chưa nhận `X-Act-As` ở tuyến khác (bình luận, cảm xúc). Khi mở rộng, thêm header ở đúng tuyến đó trong client.
- **Nguồn**: docs/api/admin-settings.md (nhánh backend T16a), F10 R1, Plan 2 §8.11.

## D-059 · Gửi email thông báo qua Identity và áp dụng tùy chọn nhắc tên

- **Chủ dự án duyệt**: 2026-12-14.

- **Ngày**: 2026-12-11
- **Quyết định**: Notification giữ hàng đợi theo sự kiện, đọc `uprefs` rồi gọi tuyến SERVICE của Identity bằng mã người nhận. Identity tra địa chỉ khi gửi, giữ sổ chặn HMAC và dùng chung hạn mức với thư giao dịch. Thư bảo mật và OTP có dự phòng trong hạn mức ngày và vẫn áp dụng chặn địa chỉ đã dội hoặc báo thư rác.
- **Vì sao**: Identity đã sở hữu địa chỉ, khoá gửi và đường thư giao dịch. Giữ xử lý chặn tại Identity cho phép kiểm tra chung ngay cả khi Notification chưa được bật trong manifest. Queue, log dịch vụ và nội dung thư thông báo không chứa thông tin tác giả hay nội dung bài.
- **Đừng đảo ngược khi**: Xác minh HMAC trên byte gốc và ghi ID webhook trong cùng giao dịch với sổ chặn. Gateway chuyển token hủy nhận cho Identity xác minh, rồi gọi Settings để cập nhật đúng một khóa và đồng bộ `uprefs`. Community kết hợp tùy chọn nhắc tên với quan hệ hiện hành trước khi Content tạo liên kết.
- **Nguồn**: T15d, F09 §2–4, Plan 3 §5.12, D-044, RFC 8058, tài liệu Resend và Svix. Context7 trả tài liệu Resend hiện hành khi truy vấn bản SDK 6.42.0.

## D-060 · Cây quản trị và cấu hình vận hành

- **Chủ dự án duyệt**: 2026-12-14. Quyền kiểm duyệt chỉ cấp quyền nghiệp vụ kiểm duyệt. Quyền cây và registry phải kiểm tra riêng ở đúng cấp. Quản trị trường cần quyền hệ thống riêng để mở cài đặt cấp hệ thống.

- **Ngày**: 2026-12-12
- **Quyết định**: Settings dựng cây từ metadata của cùng bộ mục trả qua registry đang có. Gateway hỗ trợ hậu tố `/registry` cho platform và school. Phạm vi quản lý lấy từ phiên và tính quyền hiện hành tại Community. Giữ ghi lịch sử cùng giao dịch cập nhật.
- **Vì sao**: Cùng nguồn schema giúp web dựng biểu mẫu và cây theo phạm vi. Giá trị email theo từng người giữ quyền từ chối kể cả khi admin đổi mặc định hệ thống. Identity chụp nội dung thư khi giữ lượt gửi để thử lại ổn định.
- **Đừng đảo ngược khi**: Hậu tố registry dùng chung quyền và handler. Chỉ đưa tham số sản phẩm vào registry và giữ bí mật ngoài cây. Mở ngoại lệ thư bảo mật qua cấu hình rủi ro cao, mặc định tắt.
- **Bổ sung (T16b)**: Cây quản trị dùng cùng metadata cho các tham số vận hành bổ sung. Kiểm tra kiến trúc quét mọi service và chỉ chấp nhận literal đã ghi giá trị, số lần xuất hiện và lý do trong danh mục ngoại lệ. Xem [rà soát toàn backend](../api/admin-settings.md#rà-toàn-bộ-backend-t16b).
- **Nguồn**: T16a, T16b, yêu cầu chủ dự án, Plan 3 §13, D-044, D-059, RFC 8292.

## D-061 · Danh sách quy tắc của kiểm duyệt

- **Ngày**: 2026-12-14
- **Quyết định**: Settings quản lý `moderation.rules` ở cấp hệ thống và trường. Giá trị trường thay toàn bộ mặc định, nhóm thuộc trường kế thừa danh sách trường. Moderation xác định phạm vi từ nội dung hoặc hồ sơ và kiểm tra mã đang bật tại lúc ghi.
- **Vì sao**: Cùng một danh sách phục vụ người báo cáo và người xử lý, có lịch sử sửa đổi qua Settings. Hồ sơ giữ mã quy tắc cùng tiêu đề tại thời điểm quyết định.
- **Đừng đảo ngược khi**: Quyền theo đích và phạm vi của trường tiếp tục được kiểm tra. Giữ dạng yêu cầu cũ trong thời gian hai phiên bản triển khai song song.
- **Nguồn**: T16c, Plan 3 §5.17 và §13, D-060.

## D-062 · Khám phá nhóm và mã mời cấp tư cách thành viên trường

- **Ngày**: 2026-12-14
- **Quyết định**: Community lưu `discoverability` và `joinPolicy` của nhóm. Nhóm mới lấy mặc định hệ thống từ registry. Nhóm cũ mặc định ẩn và giữ luồng tham gia trước đây tới khi chỉnh chính sách. Người có `MANAGE_GROUP` được sửa. Người có `APPROVE_JOIN_REQUESTS` được duyệt đơn trong phạm vi.
- **Quyết định về mã mời**: Identity lấy cờ cấp trường khi tiêu thụ mã và ghi ý định cùng giao dịch đăng ký. Xác minh email đưa sự kiện vào outbox. Community kiểm trường và người mời còn đủ điều kiện trước khi cấp thành viên, xử lý lặp an toàn và giữ trạng thái cấm, xoá.
- **Vì sao**: Danh sách công khai có thể hiển thị nhóm cho người chưa tham gia trong khi quyền đọc nội dung tiếp tục do hệ thống phân quyền quyết định. Community sở hữu tư cách thành viên, Identity sở hữu trạng thái xác minh.
- **Đừng đảo ngược khi**: Cấp durable consumer cùng migration trước khi bật cờ. Giữ kiểm tra thành viên và dấu xoá tại Community khi xử lý sự kiện nhận lại.
- **Nguồn**: T16d, chủ dự án, D-053, D-054, D-060.

## D-063 · Hội thoại, biên nhận và thông tin riêng tư

- **Ngày**: 2026-12-14
- **Quyết định**: Messaging cấp `seq` cùng giao dịch ghi tin dưới khóa hội thoại. Mã client duy nhất theo người gửi. UUIDv8 dẫn xuất từ người gửi và mã client để giữ cùng một chỗ ảnh qua lần thử lại. Biên nhận gộp trong bộ nhớ từng replica rồi ghi giá trị lớn nhất vào PostgreSQL. Client gửi lại biên nhận khi kết nối lại.
- **Vì sao**: Trình tự tin ổn định qua nhiều replica. Community sở hữu kiểm tra quan hệ. Messaging chỉ tiết lộ nội dung qua lượt đọc có quyền. Notification tra đối tượng nhận thông báo từ trạng thái mới nhất.
- **Đừng đảo ngược khi**: Sự kiện và log giữ định danh cùng số thứ tự. Đọc ảnh kiểm quyền hội thoại và trạng thái thu hồi trước khi xin URL. Cấp consumer xóa/xuất và migration trước khi đưa Messaging vào manifest.
- **Nguồn**: T20, Plan 3 §5.5–5.6, Plan 4 §5–6 và §14.7, D-060.

## D-064 · Vé một lần, đồng bộ pts và tín hiệu ngoại tuyến

- **Ngày**: 2026-12-14
- **Quyết định**: Realtime dùng uWebSockets.js 20.72.0. Gateway xác thực người xin vé, Realtime xác thực phiên và đổi vé một lần trong Valkey. Messaging ghi `pts` theo từng người cùng giao dịch outbox. JetStream chuyển tín hiệu định danh đến các replica có người nhận và xử lý riêng yêu cầu push ngoại tuyến.
- **Vì sao**: Client có thể đồng bộ sau khi đổi replica ngay cả khi tín hiệu trực tiếp bị mất. Presence đọc lease theo lô cho danh sách màn hình cục bộ. Notification dùng cùng cơ chế lựa chọn kênh, giới hạn và giờ yên lặng cho push.
- **Đừng đảo ngược khi**: Truyền vé trong frame, kiểm tra quyền trước khi cấp audience và giữ nội dung tin trong tuyến HTTP của Messaging. Dùng mốc tải lại nếu quyền đọc hoặc lịch sử đồng bộ thay đổi.
- **Nguồn**: T21, Plan 1, Plan 3 §5.6, Plan 4 §6, ADR-0002 và D-060.

## D-065 · Trang khách dựng phía client, thông báo không đoán đích, cài đặt cá nhân chỉ hiện khoá server có

- **Ngày**: 2026-12-12
- **Quyết định**: (1) `/s/[token]` đọc `GET /api/community/guest-shares/:token` từ trình duyệt, không gửi token hay cookie, có `noindex` và `no-referrer`; confession luôn bỏ tác giả ngay khi parse. Nút chia sẻ thử tạo link khách trước, lỗi thì chép link trong app và nói rõ người nhận phải đăng nhập. (2) Thông báo dựng câu chữ theo registry loại (`features/notifications/kinds.ts`), không bao giờ nêu tên người thực hiện; chỉ gắn link khi `objectId` chắc chắn là bài (`comment`) hay trang của mình (`follow`); loại lạ hiện câu chung. Số chưa đọc tải lại khi mở trang hoặc quay lại tab, không hỏi định kỳ. (3) `/settings/notifications` và `/settings/privacy` chỉ hiện khoá có trong `effective` của `GET /api/settings/me/preferences`; đổi là lưu ngay, 409 thì đọc lại rồi gửi lại đúng một lần. Mặc định nằm ở registry, web chỉ giữ nhãn.
- **Vì sao**: Web chưa có địa chỉ gateway phía server nên chưa dựng SSR được; thông báo không lưu người thực hiện và `reply`, `reaction`, `mention` có thể trỏ tới bình luận nên đoán đích sẽ ra 404; khoá chưa có trên server thì không nên cho người dùng chỉnh.
- **Đừng đảo ngược khi**: Chưa có biến môi trường gateway phía server cho web (SSR, F11 R3) hoặc thông báo chưa mang ID bài cha của bình luận. Có thì chuyển trang khách sang server và gắn link cho các loại còn lại.
- **Nguồn**: docs/api/profiles-and-guest.md, notification.md, notification-email.md (nhánh backend PR #45), docs/api/settings.md.

## D-066 · Nhắn tin dùng realtime khi có, hỏi định kỳ khi mất kết nối

- **Ngày**: 2026-12-14
- **Quyết định**: `apps/web/features/realtime` giữ một WebSocket mỗi tab (`/ws`): xin vé `POST /api/v1/realtime/tickets`, gửi `auth`, xin vé lại khi `auth.expiring`/`auth.required`, kết nối lại có backoff, dừng khi mã `4403`. Áp dụng frame theo `pts` (bỏ trùng, có khoảng trống thì gọi `/api/v1/realtime/sync`); lần nối đầu chỉ lấy mốc. Frame chỉ báo để màn hình đọc lại qua HTTP. Khi không `live` (mất kết nối hoặc dữ liệu thử), khung chat hỏi `after=<seq cuối>` mỗi 4 giây và hộp thư 20 giây, chỉ khi tab đang hiện. Chỉ báo đã xem khi đoạn chat `active`. Tên, avatar lấy từ `peer` và `participants` (T20b); nút Nhắn tin trên hồ sơ mở chat bằng `accountId`. Đang gõ không nêu ai gõ.
- **Vì sao**: Frame và trang đồng bộ không mang nội dung (docs/api/realtime.md); giữ đường hỏi định kỳ để chat vẫn chạy khi WebSocket bị chặn hay đang kết nối lại.
- **Đừng đảo ngược khi**: Server chưa đẩy nội dung qua frame. Nhịp hỏi và nhịp `typing` phía client là tạm, không phải tham số vận hành; server vẫn giới hạn bằng `realtime.typing.intervalSeconds`.
- **Nguồn**: docs/api/messaging.md, docs/api/realtime.md, packages/contracts messaging-wire.ts, realtime-wire.ts (nhánh backend PR #45, 05d4ea6).

## D-067 · Story, ảnh xem một lần và bài tự xoá ở web

- **Ngày**: 2026-12-14
- **Quyết định**: Dải story trên đầu bảng tin và mục Story trong sheet Tạo chỉ hiện khi `GET /api/v1/stories` trả được; 404 nghĩa là `release.stories` đang tắt nên ẩn cả hai. Trình xem `/stories/[accountId]` toàn màn hình (chạm trái/phải, giữ để dừng, vuốt xuống, phím mũi tên, Esc), ảnh hiện 5 giây, video chạy theo độ dài tệp, xem hết thì sang người kế tiếp còn story chưa xem. `/stories/new` tải ảnh (nén WebP trên máy) hoặc MP4 nguyên tệp với purpose `story`, chữ phủ 4 kiểu và 3 nền, người xem Mọi người hoặc Bạn thân. Bạn thân chọn từ `/api/community/me/friends` và lưu bằng `accountIds`. Ảnh xem một lần chỉ có ở hội thoại trực tiếp đang hoạt động: bật nút số 1 rồi chọn ảnh, tải với purpose `view_once`; người nhận bấm mới gọi `open-once`, ảnh hiện trong hộp thoại toàn màn hình, đóng là không mở lại. Bài viết và confession có lựa chọn Tự xoá (`expiry`), thẻ bài hiện thời gian còn lại.
- **Vì sao**: API T30 (docs/api/stories.md) không có tuyến đọc cờ tính năng cho người dùng nên dùng phản hồi 404 để ẩn lối vào. Story, người xem, bạn thân chỉ trả mã nên web đọc thêm các trường `author`, `profile`, `accounts`, `mediaType`, `viewOnceState` dạng tùy chọn, thiếu thì hiện tên chung hoặc đoán loại tệp. Bạn thân gửi `accountIds` vì danh sách bạn bè chỉ có mã tài khoản.
- **Đừng đảo ngược khi**: Backend chưa thêm các trường trên (đã đề xuất cho T30). Nhịp 5 giây, ngưỡng giữ và vuốt của trình xem là nhịp phía client, không phải tham số vận hành. Nhãn mức tự xoá là mặc định của `content.post.expiryHours`; thay bằng số giờ của server khi có tuyến công khai.
- **Nguồn**: docs/api/stories.md, packages/contracts story-wire.ts, messaging-wire.ts, p1-wire.ts (nhánh backend, fa00727), Plan 2 §8.6.


## D-068 · Nền bản đồ quán ăn tự host bằng PMTiles, duyệt quán và vùng nhìn ở trang quản trị

- **Ngày**: 2026-12-14
- **Quyết định**: Bản đồ quán dùng MapLibre GL 6 đọc file PMTiles (cắt từ bản dựng OpenStreetMap hằng ngày của Protomaps) qua giao thức `pmtiles://`, style dựng phía client bằng `@protomaps/basemaps` (tiếng Việt, ẩn lớp `pois`), font và sprite từ `protomaps/basemaps-assets`. Tất cả nằm trên bucket công khai; URL đặt ở config `campus.map.basemap` (cấp nền tảng và trường) và Campus trả kèm `GET /map`. URL rỗng thì web giữ danh sách như trước. Vùng giới hạn kéo đọc từ header PMTiles; vùng nhìn mặc định vẫn là `school_maps.viewport`. MapLibre chỉ tải khi màn hình hiện bản đồ (`next/dynamic`, `setWorkerUrl` trỏ file worker do bundler phát hành). `/food` có nút Danh sách/Bản đồ, trang quán có bản đồ nhỏ, `/food/suggest` chạm hoặc kéo ghim để điền toạ độ (ô toạ độ giữ lại làm đường thay thế). Trang `/admin/school/[schoolId]/places` cho người có `MODERATE_PLACES` duyệt đề xuất và người có `MANAGE_CAMPUS_DATA` đặt vùng nhìn. `tools/basemap/build.mjs` tạo bộ nền theo vùng; runbook `ops/runbooks/basemap.md`.
- **Vì sao**: Plan 2 §5 chọn MapLibre + PMTiles trên R2; gọi tile server bên thứ ba sẽ lộ vùng người dùng đang xem. `@protomaps/basemaps` là style chính thức cho schema tiles của Protomaps, tự viết style dài hàng nghìn dòng dễ lệch schema. Đề xuất quán trước đây chưa có giao diện duyệt nên không đi hết vòng.
- **Đừng đảo ngược khi**: Chưa có nguồn tiles tự host khác. Không thêm Google Maps hay tile server công khai vào style. Nếu số D trùng với nhánh backend khi gộp thì đổi số, giữ nội dung.
- **Nguồn**: Plan 2 §5, Plan 5 P4 (bản đồ ≤ 3 s trên 4G), docs/api/campus.md, ops/runbooks/basemap.md, maplibre-gl 6.22.0, pmtiles 4.5.0, @protomaps/basemaps 5.7.2, go-pmtiles 1.31.2.

## D-069 · Campus tự tạo nền bản đồ theo vùng admin chọn, Media chỉ cấp URL tải lên

- **Ngày**: 2026-12-14
- **Quyết định**: Admin trường (`MANAGE_CAMPUS_DATA`) tạo nền bản đồ ở mục "Nền bản đồ" của trang `/admin/school/[schoolId]/places`. Campus lưu yêu cầu ở `basemap_builds`, tiến trình nền nhận từng bản (`FOR UPDATE SKIP LOCKED`, `lease` chống lượt chạy treo ghi đè), đọc bản dựng Protomaps mới nhất bằng thư viện `pmtiles` qua HTTP Range, tự ghi PMTiles v3 (`infrastructure/pmtiles.ts`: gzip, khử trùng, run length, thư mục lá khi gốc quá 16 KiB), lấy font và sprite rồi PUT thẳng lên bucket công khai bằng URL do Media cấp (`/internal/v1/media/basemap/uploads`, chỉ Campus gọi, đúng thư mục `basemap/<school>/<build>/`, `If-None-Match: *`). `school_basemaps` giữ bản đang bật; `GET /map` dùng URL của bản đó thay cho `campus.map.basemap`. Nguồn, font, giới hạn ô, số bản giữ lại ở `campus.map.build` (cấp nền tảng), dung lượng file ở `media.basemap.maxFileMB`. `tools/basemap/build.mjs` giữ làm đường dự phòng.
- **Vì sao**: Chủ dự án chọn "máy chủ tự tạo theo vùng chọn" để tự làm hết trong trang quản trị, không cần chạy script. Khoá bucket chỉ ở Media, nên Campus chỉ xin URL ký sẵn; dữ liệu bản đồ không đi qua Media. Tự ghi PMTiles vì thư viện `pmtiles` chỉ đọc, còn go-pmtiles là CLI, không nên đưa binary vào image service.
- **Đừng đảo ngược khi**: Không để Campus giữ khoá bucket; không cho trình duyệt học sinh gọi máy chủ bản đồ bên thứ ba. Nếu số D trùng với nhánh khác khi gộp thì đổi số, giữ nội dung.
- **Nguồn**: docs/api/campus.md, ops/runbooks/basemap.md, đặc tả PMTiles v3, pmtiles 4.5.0.
- **Bổ sung (T42m)**: Lưu lịch sử kích hoạt theo trường và nhật ký chỉnh bản đồ. Quay lui bằng cách kích hoạt lại ID bản dựng còn giữ. Khi tắt bản dựng, dùng nền mặc định từ registry. Campus xác minh header PMTiles trước khi tải lên.

## D-070 · Story, ảnh xem một lần và thời hạn đọc nội dung

- **Ngày**: 2026-12-14
- **Quyết định**: Story dùng bản ghi có hạn của Content, dải riêng và quyền người xem riêng. Media-worker kiểm tra MP4 do trình duyệt đã nén (D-073). Ảnh xem một lần chỉ mở trong hội thoại trực tiếp đã chấp nhận và ghi nhận phiên mở đầu tiên. Moderation giữ bản chụp media độc lập giữa lúc xem và lúc dọn.
- **Vì sao**: Story dùng lại khoá và giao dịch giữ bằng chứng của bài viết. Dải story đọc tập lượt xem PostgreSQL theo lô. Ảnh tạm luôn dùng kho riêng và hạn URL ký bị chặn theo hạn nội dung.
- **Đừng đảo ngược khi**: Tách điều kiện đọc đúng hạn khỏi tác vụ xoá. Gửi DM tương tác qua quyền Messaging hiện có. Mốc giờ trên bài ẩn danh giữ cùng quy tắc không tiết lộ giờ đăng chính xác.
- **Nguồn**: T30, Plan 2 §8.6, Plan 3 §5.4, §5.11, §5.17 và D-060.

## D-071 · Thời khoá biểu theo lớp, phiên bản theo ngày hiệu lực

- **Ngày**: 2026-12-14
- **Quyết định**: Campus nhận lưới, CSV UTF-8 và XLSX theo mẫu trường. Media giữ file gốc riêng. Duyệt đề xuất trong Campus trước khi công bố lịch. Community xác nhận thành viên lớp. Thông báo chỉ mang ID.
- **Vì sao**: CSV và XLSX dùng chung bước kiểm tra tên cột, kiểu giá trị và tiết trùng. Chủ dự án duyệt `read-excel-file` 9.3.27 (MIT) cho T40b. Ngày hiệu lực cho phép công bố trước mà lịch hiện hành vẫn đúng.
- **Đừng đảo ngược khi**: Giữ bản gốc riêng và xoá liên kết tác giả theo luồng xoá tài khoản. Kiểm cấu trúc ZIP, dung lượng giải nén, công thức và liên kết ngoài trong worker trước khi đọc nội dung XLSX. Nâng Media trước khi bật XLSX.
- **Nguồn**: T40 và T40b, Plan 2 §8.7, Plan 3 §5.10–5.11, docs/api/timetable.md, [read-excel-file 9.3.27](https://www.npmjs.com/package/read-excel-file/v/9.3.27).

## D-072 · Tin trường và nguồn thu thập do trường cấu hình

- **Ngày**: 2026-12-14
- **Quyết định**: Campus quản lý tin chính thức và tin thu thập, xác minh quyền quản lý tài khoản trường qua Community. Bộ tải dùng HTTPS, kiểm tra robots.txt, giới hạn theo origin, cố định địa chỉ DNS công khai và bỏ chuyển hướng. Tin thu thập mặc định qua duyệt.
- **Vì sao**: Một danh sách giúp tìm tin trường cùng nguồn gốc. Lưu bản tóm tắt và liên kết để dẫn về nguồn, chống trùng theo băm URL trong trường.
- **Đừng đảo ngược khi**: Giữ kiểm tra địa chỉ ở lúc kết nối và giới hạn dung lượng phản hồi khi mở rộng kiểu nguồn.
- **Nguồn**: T41, RFC 9309, docs/api/school-news.md.

## D-073 · Bỏ FFmpeg phía server ở giai đoạn đầu

- **Ngày**: 2026-12-14
- **Quyết định**: Chủ dự án bỏ FFmpeg khỏi image Media giai đoạn đầu. Trình duyệt nén MP4 H.264/AAC, bỏ metadata và tạo poster riêng trước khi tải. Media-worker kiểm tra cấu trúc và giới hạn MP4 bằng JavaScript, còn Sharp xử lý ảnh poster. Từ chối các hộp hoặc khoá GPS, XMP hay metadata người dùng nhận diện được.
- **Vì sao**: FFmpeg làm image Media vượt ngân sách 200 MB ở PR #50. Giữ hồ sơ máy M nhẹ. Điện thoại yếu có thể nén lâu hơn. Server chỉ phát hiện được các dạng GPS mà bộ kiểm tra nhận diện, nên phía gửi vẫn phải bỏ metadata khi mã hoá.
- **Đừng đảo ngược khi**: Cân nhắc lại khi tăng quy mô, chuyển hồ sơ L hoặc cần chuyển mã hay quét video phía server. Đưa FFmpeg vào image `media-worker` riêng theo Plan 1, với ngân sách dung lượng riêng do chủ dự án duyệt.
- **Nguồn**: T30c, quyết định chủ dự án ngày 2026-12-14, Plan 1 mục Media, docs/api/stories.md, [danh mục hộp ISO-BMFF](https://mp4ra.org/registered-types/boxes) và [mã codec](https://mp4ra.org/registered-types/codecs).

## D-074 · Web tự nén video story bằng WebCodecs (mediabunny) và tải poster riêng

- **Ngày**: 2026-12-14
- **Quyết định**: Khi chọn video ở `/stories/new`, web tải `mediabunny` (chỉ lúc đó, `import()` động), giải mã từng khung, xoay và thu nhỏ để cạnh dài không quá giới hạn, bỏ bớt khung để không quá fps tối đa, cắt phần quá độ dài, rồi mã hoá lại H.264 (`avc1`) + AAC-LC vào MP4 thường (`ftyp`, `moov`, `mdat`, `fastStart: 'in-memory'`). Không chép thẻ, tên track, ngôn ngữ hay metadata nào nên không có `udta`, `meta`, GPS, XMP. Khung đầu thành poster JPEG, tải với purpose `story` như ảnh; story gửi `mediaId` + `posterMediaId`. Bitrate lấy phần nhỏ hơn của giới hạn trung bình và dung lượng tệp (có hệ số an toàn), quá nặng thì nén lại tối đa hai lần với bitrate thấp hơn. Trình duyệt không mã hoá được AAC (Firefox, Chrome trên Linux) thì bỏ tiếng và báo người dùng. Giới hạn đọc từ `GET /api/media/story-video-options` (đề xuất cho backend); thiếu tuyến, `enabled` sai hoặc thiếu trường thì chỉ cho đăng ảnh.
- **Vì sao**: D-073 bỏ FFmpeg phía server; server chỉ kiểm tra. WebCodecs dùng bộ mã hoá phần cứng của điện thoại nên nhanh và không phải tải hàng chục MB như ffmpeg.wasm. Dùng pipeline mức thấp (`CanvasSink` → `VideoSampleSource`) thay cho `Conversion` vì `Conversion` chép tên track gốc vào `trak/udta/name`.
- **Đừng đảo ngược khi**: Server vẫn chưa nén video. Không chuyển sang `Conversion` nếu nó còn chép metadata. Hệ số an toàn bitrate, chu kỳ khung khoá 2 giây và 96 kbit/s cho tiếng là thông số của bộ nén, không phải tham số vận hành. Nếu số D trùng với nhánh khác khi gộp thì đổi số, giữ nội dung.
- **Nguồn**: docs/api/stories.md (nhánh backend, D-073), mediabunny 1.66.7 (mã nguồn `isobmff-boxes.js`, `conversion.js`).
