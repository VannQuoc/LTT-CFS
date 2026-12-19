# Phát hành và quay lui

## Chuẩn bị manifest

1. Chọn SHA trên `main` có workflow `release-images` xanh. Tải artifact `release-manifest` của lần chạy đó. Job đẩy image `sample`, `settings`, `identity`, `content`, `community`, `moderation`, `notification`, `gateway`, `web` và `postgres` lên GHCR và lấy digest từ kết quả push. Migration nằm trong bảy image có database riêng.
2. Tạo PR thêm `ops/releases/vX.Y.Z.json` với nội dung trường `manifest` của artifact. Đối chiếu `source_schema` với lệnh `status` bên dưới. DB mới dùng fingerprint SHA-256 của chuỗi rỗng. Nếu chọn schema nguồn khác mặc định từ artifact, cập nhật `migrations` theo các database có `source_schema` khác `target_schema`, theo thứ tự sample, settings, identity, content, community, moderation. Staging cần một manifest trên `main` có schema đích trùng nguồn để dựng lại. Manifest cũ vẫn hợp lệ làm nguồn khi schema nguồn của service mới là fingerprint rỗng.
3. Chờ cả `release-manifest` và `release-staging` xanh trên PR. Job đầu xác minh image, commit nguồn và schema đích bằng artifact của `main`. Job sau thử đúng digest trên stack hồ sơ M với secret giả, thử từ chối và quay lui. Bật hai check này trong ruleset bảo vệ `main`; PR không chạm manifest trả check xanh hoặc bỏ qua có điều kiện.
4. Chủ repo đặt các package `ltt-cfs-sample`, `ltt-cfs-settings`, `ltt-cfs-identity`, `ltt-cfs-content`, `ltt-cfs-community`, `ltt-cfs-moderation`, `ltt-cfs-notification`, `ltt-cfs-gateway`, `ltt-cfs-web`, `ltt-cfs-postgres` thành public và giữ quyền ghi của workflow `release-images`. Staging PR phải kéo được các package này bằng quyền đọc. Giữ digest của bản đang chạy, bản quay lui và các manifest đang chờ phát hành khi dọn GHCR.

## Ký phát hành

Anh merge PR rồi ký **commit merge trên main** bằng khoá SSH dùng riêng cho phát hành. Giữ khoá riêng trên thiết bị của anh và dùng passphrase hoặc khoá phần cứng. So fingerprint công khai với khoá đã đặt trên VPS.

```sh
git fetch origin main
git config gpg.format ssh
git config user.signingkey /path/to/signing-key
git show <merge-sha>:ops/releases/vX.Y.Z.json
git tag -s vX.Y.Z <merge-sha> -m "Phát hành vX.Y.Z"
git -c gpg.ssh.allowedSignersFile=/path/to/allowed_signers verify-tag vX.Y.Z
git push origin refs/tags/vX.Y.Z
```

Không dùng lại số phiên bản đã đẩy. Chữ ký phủ commit chứa manifest và là thao tác duyệt production. Khoá công khai kiểm tra production nằm tại `/etc/ltt/allowed_signers`. Đổi khoá từ phiên quản trị Tailscale sau khi đối chiếu fingerprint ngoài GitHub. Định dạng `principal keytype base64`, file thuộc root mode 0644, thư mục thuộc root và chỉ admin được ghi.

## Cài agent qua Tailscale

Sau khi chạy bootstrap host và xác minh Docker, cài từ checkout tin cậy vào `/opt/ltt/ops` thuộc root. Giữ checkout của agent cố định khi job lấy tag. Thay script hoặc systemd unit là thao tác bảo trì do quản trị viên thực hiện.

```sh
sudo useradd --system --user-group --home-dir /var/lib/ltt/release --shell /usr/sbin/nologin deploy
sudo usermod -aG docker deploy
sudo install -d -m 0710 -o root -g deploy /etc/ltt /var/lib/ltt
sudo install -d -m 0700 -o deploy -g deploy /var/lib/ltt/release
sudo touch /var/lib/ltt/operation.lock
sudo chown root:deploy /var/lib/ltt/operation.lock
sudo chmod 0660 /var/lib/ltt/operation.lock
sudo -H -u deploy git init --bare /var/lib/ltt/release/repo.git
sudo -H -u deploy git -C /var/lib/ltt/release/repo.git remote add origin https://github.com/VannQuoc/LTT-CFS.git
sudo install -d -m 0755 /opt/ltt/ops/deploy
sudo install -m 0644 ops/deploy/deploy.sh ops/deploy/release.py /opt/ltt/ops/deploy/
sudo install -m 0644 ops/deploy/ltt-deploy.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
```

Nếu repo hoặc package private, dùng Git deploy key chỉ đọc và GHCR credential chỉ đọc cho user `deploy`. Bootstrap chạy Docker bằng root nên cần credential kéo image của root khi package private. Nhập token qua stdin và lưu tại VPS. Quyền Docker của user `deploy` cấp toàn quyền lên Docker daemon của máy, chỉ dùng tài khoản hệ thống này cho agent.

Đặt `RELEASE_TAG=vX.Y.Z` trong `bootstrap.env` rồi chạy [bootstrap production](bootstrap.md). Bootstrap xác minh chữ ký, lấy digest, khởi tạo schema từ manifest và seed release state sau khi stack khỏe. Sau khi hoàn tất nghiệm thu bootstrap, bật timer.

```sh
sudo systemctl enable --now ltt-deploy.timer
sudo journalctl -u ltt-deploy.service -n 80 --no-pager
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
```

Agent kiểm tra tag mới mỗi phút. Agent dùng lock `/var/lib/ltt/operation.lock` với bootstrap, backup và migration chạy tay. Công cụ backup/migration cũng phải dùng `flock` chờ trên cùng inode. Giữ file khoá ở nguyên chỗ khi tác vụ chạy. Có thể đặt `LTT_DEPLOY_RESERVE_PERCENT` và `LTT_DEPLOY_WAIT_SECONDS` trong `/etc/ltt/deploy.env` do root sở hữu. Để gửi Telegram/email, cài hook tùy chọn `/etc/ltt/deploy-notify` thuộc root, có quyền thực thi cho deploy. Hook nhận `ok` hoặc `error` làm đối số và thông báo trên stdin, chạy tối đa 15 giây. Journal lưu trạng thái kể cả khi hook lỗi.

## Bí mật và nâng cấu hình stack

Trước mỗi lần deploy, dùng checkout tin cậy của tag đã ký để kiểm tra cấu hình các service lõi đang có. Chạy trong phiên SSH Tailscale của quản trị.

```sh
cd /opt/ltt/src
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/upgrade-core vX.Y.Z m --check
# Khi báo thiếu env hoặc secret:
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/upgrade-core vX.Y.Z m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/upgrade-core vX.Y.Z m --check
```

Đổi `m` thành `l` theo hồ sơ VPS. Script xác minh tag bằng `release.py verify`, giữ khoá triển khai và đọc stack, production.env, profile cùng `/etc/ltt/bootstrap.env`. Cấp Docker secret còn thiếu theo runbook được in ra rồi chạy lại. Identity production cần đủ cấu hình nhật ký xoá, xem `provision-erasure-ledger` trong [runbook xoá tài khoản](erasure.md).

Script bổ sung env/secret thiếu bằng một lần cập nhật cho mỗi service. Khi env đã có giá trị khác stack, script báo tên biến và giữ giá trị hiện có để quản trị đối chiếu. Slot thu hồi phiên và cờ participant do release agent quản lý được bỏ qua. Chạy lại `--check` đạt rồi mới chạy deploy. Staging thử bỏ `NODE_OPTIONS` trên Sample và dùng cùng lõi so sánh để phát hiện, bổ sung, kiểm lại.

- Đầu vào thủ công gồm credential ký phát hành, token Tunnel, B2, Grafana và Telegram. Google và Turnstile dùng secret riêng khi bật. Bootstrap sinh khoá ký Gateway/Identity, seed NATS, mật khẩu DB/Valkey và ba khoá Identity. Nạp lại các khoá Identity khi khôi phục. [Danh sách file và chế độ quyền](bootstrap.md#đầu-vào-production)
- Hai durable `gateway-revocations-a` và `gateway-revocations-b` do bootstrap cấp. Agent đổi slot cho task mới ở mỗi rollout hoặc rollback digest để task cũ vẫn nhận đủ sự kiện. Cấu hình này dùng một replica Gateway thường trực. Dùng cửa sổ bảo trì khi thay cấu hình stack để tránh hai task dùng chung slot.
- Trước lần phát hành đầu tiên chứa T11.15c, cấp hai Docker secret nhật ký xoá, gắn cấu hình B2 vào Identity và áp cấu hình NATS từ tag đã ký. Deploy agent giữ cấu hình hiện có khi cập nhật image. Làm theo [runbook xoá tài khoản](erasure.md).
- Để bật Resend sau khi phát hành image Identity, cấp và gắn secret cùng địa chỉ gửi trong cửa sổ bảo trì. Làm theo [runbook email Identity](identity-email.md).
- Nếu đã seed VPS từ manifest trước Identity, điều phối bước nâng topology, bổ sung DB, secrets và cập nhật release state trong cửa sổ bảo trì. Agent rollout digest làm việc với manifest có Identity từ lần bootstrap.
- Với VPS đã chạy v0.1.1, chuẩn bị Content theo [runbook Content](content.md) trước lần rollout đầu tiên.

- Với VPS đang chạy Content, cài Community và seed trường theo [runbook Community](community.md) khi phát hành lần đầu có image Community.
- Với VPS đang chạy Content và Community, làm theo [runbook Moderation](moderation.md) khi phát hành lần đầu có image Moderation.

## Dừng và quay lui

- Thiếu RAM hoặc kết nối DB: agent dừng trước service đang xét. Service đã lên bản mới tiếp tục phục vụ. Xem số đo trong journal, xử lý tài nguyên rồi chạy lại service systemd hoặc đợi timer.
- Schema lệch: đọc `status`, lấy schema nguồn thực tế và đưa manifest mới qua staging trước khi ký. Migration đang dở được ghi theo từng DB. Lần chạy sau xác minh lại rồi tiếp tục.
- Rollout hoặc smoke thất bại: agent quay lui các service ứng dụng về digest của manifest trước, tuần tự `start-first`. Schema mở rộng được giữ. Nếu quay lui đang bị chặn do tài nguyên, timer tiếp tục quay lui tại lần chạy sau.
- Quay lui chủ động từ phiên Tailscale dùng lệnh dưới đây. Khoá cũng chờ khi agent hoặc backup đang chạy. Số phiên bản đã dùng vẫn được ghi nhớ, bản sửa phải có tag mới.
- Thay digest PostgreSQL hoặc cấu hình stack vì bảo trì cần một rehearsal riêng. PostgreSQL dùng volume ghi độc quyền và lịch bảo trì theo Plan 3 §9, §12. Luồng rolling hiện dừng trước thay đổi digest PostgreSQL.

```sh
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh rollback
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
```
