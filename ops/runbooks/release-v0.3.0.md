# Nâng VPS từ v0.2.0 lên v0.3.0

Bản v0.3.0 lần đầu đưa lên VPS bảy service: Community, Moderation, Notification, Media, Campus, Messaging, Realtime, cùng nhật ký xoá tài khoản trên B2. Trang này gom các runbook riêng thành một thứ tự chạy duy nhất. Chi tiết từng bước nằm ở runbook được trỏ tới. Mọi lệnh chạy qua SSH Tailscale (`ssh ltt-vps-ts`), từ checkout tin cậy tại tag `v0.3.0`.

Trạng thái trước khi nâng (đã kiểm `deploy.sh status` ngày 15/12/2026): `active` là `v0.2.0`, `pending` là `null`, schema khớp `source_schema` của `ops/releases/v0.3.0.json`.

## A. Chuẩn bị ngoài VPS (làm trước, không cần cửa sổ bảo trì)

1. **R2 cho Media**: hai bucket (công khai có tên miền CDN, riêng tư tắt truy cập công khai), lifecycle và CORS theo [runbook Media](media.md). Khoá R2 đọc, ghi, sao chép, xoá trên hai bucket. Token Cloudflare có quyền Cache Purge trên zone CDN.
2. **Kho xuất dữ liệu** cho Campus và Messaging: thông tin S3 theo [hợp đồng kho xuất](data-export.md), chỉ quyền trên tiền tố `exports/`.
3. **B2 nhật ký xoá**: bucket private có Object Lock và application key riêng theo [runbook xoá tài khoản](erasure.md#cấp-kho-nhật-ký-b2).
4. **Resend** (không bắt buộc cho đợt test): làm sau theo [runbook email Identity](identity-email.md).

## B. Ký tag

1. Dừng timer và kiểm tra không còn lượt deploy dở:

   ```sh
   sudo systemctl stop ltt-deploy.timer
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
   ```

2. Merge PR manifest, ký commit merge thành `v0.3.0` và đẩy tag theo [runbook phát hành](release.md#ký-phát-hành). Timer đang tắt nên agent chưa tự deploy.
3. Trên VPS, lấy checkout tin cậy tại tag ở `/opt/ltt/src` (root sở hữu, tài khoản `deploy` đọc được; thư mục home không dùng được vì script gọi agent bằng tài khoản `deploy`), kiểm chữ ký bằng agent rồi cập nhật agent:

   ```sh
   sudo git clone --branch v0.3.0 https://github.com/VannQuoc/LTT-CFS.git /opt/ltt/src
   cd /opt/ltt/src
   sudo install -m 0644 ops/deploy/release.py ops/deploy/deploy.sh /opt/ltt/ops/deploy/
   sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh verify v0.3.0
   ```

## C. Secret và cấu hình trên VPS

1. Nhật ký xoá B2 (**bắt buộc**: Identity với `APP_ENV=production` không khởi động nếu thiếu kho này): `sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-erasure-ledger <file-key-id> <file-app-key>` ([erasure.md](erasure.md)).
2. Media: đặt `r2_access_key_id`, `r2_secret_access_key`, `cloudflare_media_token` trong `/etc/ltt/bootstrap-secrets/` (root, `0600`) và tạo `/etc/ltt/media.env` ([media.md](media.md)).
3. Tạo Swarm secret `campus_export_store` và `messaging_export_store` (JSON theo [data-export.md](data-export.md)), nhập qua stdin, không để giá trị trong lịch sử shell.

## D. NATS rồi cấp phát từng service, theo đúng thứ tự

Thay `m` bằng `l` nếu máy là hồ sơ L.

```sh
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-content v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/apply-nats v0.3.0
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-community v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-moderation v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-notification v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-media v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-campus v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-messaging v0.3.0 m
sudo --preserve-env=SSH_CONNECTION bash ops/scripts/provision-realtime v0.3.0 m
```

Sau `provision-community`, seed trường và hai trang chính thức theo bước 4 của [runbook Community](community.md). Lệnh seed giới hạn heap 48 MB vì chạy chung giới hạn RAM với Community. Staging đo đỉnh khoảng 149/160 MB.

Mỗi script dừng với thông báo tiếng Việt nếu thiếu điều kiện. Sửa điều kiện rồi chạy lại cùng lệnh. Các script chạy lại an toàn.

`provision-content` gắn hai khoá mà Content bản mới bắt buộc (`content_signing_key`, `content_cursor_key`) vào service đang chạy.

## D2. Gắn cấu hình mới cho service đã chạy từ v0.2.0

Deploy agent chỉ đổi image và giữ nguyên env, secret của service đang chạy. Staging dựng mới từ stack nên không thấy bước này. Settings bản mới bắt buộc khoá ký nội bộ (thiếu thì rollout hỏng ngay ở Settings). Gateway cần địa chỉ các service mới để chuyển tiếp API. Bản đang chạy bỏ qua biến mới nên làm trước deploy an toàn.

```sh
sudo docker service update --detach=false --secret-add source=settings_signing_key,target=settings_signing_key --env-add SERVICE_SIGNING_KEY_FILE=/run/secrets/settings_signing_key ltt_settings
sudo docker service update --detach=false --env-add MEDIA_ORIGIN=http://media:3000 --env-add CONTENT_MODERATION_RELEASE_ENABLED=true ltt_content
sudo docker service update --detach=false --env-add CAMPUS_ORIGIN=http://campus:3000 --env-add MODERATION_ORIGIN=http://moderation:3000 --env-add NOTIFICATION_ORIGIN=http://notification:3000 --env-add MEDIA_ORIGIN=http://media:3000 ltt_gateway
```

## E. Deploy và bật timer

Lần nâng ngày 15/12/2026 thiếu bước D2: `v0.3.0` hỏng ở Settings, agent quay lui về `v0.2.0` sau khi migration đã chạy. Agent không nhận lại số phiên bản đã thử, nên bản sửa là `v0.3.1` cùng image, với `source_schema` bằng `target_schema` của `v0.3.0` và không có migration. `v0.3.1` lại hỏng ở Identity vì chưa cấp kho nhật ký xoá B2 (bước C1), nên bản chạy được là `v0.3.2`, vẫn cùng image và schema. Thay `v0.3.0` bằng `v0.3.2` trong lệnh deploy.

```sh
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh deploy v0.3.0
sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status
sudo systemctl start ltt-deploy.timer
```

`status` phải báo `active` là `v0.3.0` và `pending` là `null`. Nếu deploy dừng, agent tự quay lui. Đọc `journalctl -u ltt-deploy.service` và xử lý theo [runbook phát hành](release.md#dừng-và-quay-lui).

## F. Thiết lập trong trang quản trị

1. Khoá `safety.scanner.enabled` ở mức hệ thống thành tắt trước khi mở tải ảnh.
2. Bật dần các công tắc `release.*` cho trường thí điểm: Campus, Messaging, Realtime, Stories. Để `release.storyVideo` tắt cho tới khi thử xong nén video trên trình duyệt.
3. Tạo nền bản đồ quanh trường ở mục Nền bản đồ của trang quản trị quán, sau khi CORS và cache của bucket đã đúng theo [runbook nền bản đồ](basemap.md).

## G. Thử nhanh trên server thật

Đăng ký, vào trường, đăng confession ẩn danh, bình luận, tải ảnh, nhắn tin hai tài khoản (kiểm `/ws` qua realtime), đăng story ảnh, nhận thông báo. Sau đó mới mời nhóm nhỏ vào.
