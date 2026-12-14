# Nền bản đồ tự host

Bản đồ quán ăn dùng MapLibre GL đọc một file PMTiles (dữ liệu OpenStreetMap của vùng quanh trường) cùng font và sprite, tất cả đặt trên bucket R2 công khai. Trình duyệt không gọi máy chủ bản đồ bên thứ ba nào, nên vùng người dùng đang xem không lộ ra ngoài. Quán, đánh giá và ảnh vẫn nằm ở Campus; nền bản đồ chỉ là lớp hình bên dưới.

Khi chưa có bản nào đang bật và `campus.map.basemap` còn để trống, web chỉ hiện danh sách quán và ô nhập toạ độ.

## 0. Cách chính: tạo ngay trong trang quản trị

1. Làm bước 2 bên dưới (CORS và cache của bucket công khai) một lần.
2. Vào Quản trị → Quán và bản đồ → trường → mục "Nền bản đồ". Chọn vùng (quanh một điểm với bán kính 2 đến 5 km, bốn cạnh, hoặc khung bản đồ đang thấy), chọn mức chi tiết rồi bấm "Tạo nền bản đồ".
3. Campus tự lấy bản dựng OpenStreetMap mới nhất của Protomaps, font, sprite và tải lên bucket ở `basemap/<schoolId>/<buildId>/` qua URL do Media cấp. Thường xong dưới một phút; trạng thái tự cập nhật.
4. Bấm "Xem trước" để kiểm, rồi "Bật". Muốn quay lui thì bật bản cũ hoặc bấm "Tắt".

Nguồn dữ liệu, font, giới hạn số ô, số bản giữ lại nằm ở Cài đặt → `campus.map.build` (cấp nền tảng); dung lượng mỗi file ở `media.basemap.maxFileMB`. Campus cần ra Internet tới `build.protomaps.com` và `raw.githubusercontent.com` (mạng `app` của Swarm không phải mạng nội bộ nên đã đi được). Bản dựng lỗi ghi mã lỗi, trang quản trị dịch sang lời.

Các bước 1, 3, 4 dưới đây là cách dự phòng bằng tay khi máy chủ không ra được Internet.

## 1. Tạo bộ nền bản đồ (dự phòng)

Chạy trên máy có Node 26 và Internet (không cần Docker, không cần khoá nào):

```sh
node tools/basemap/build.mjs --name ltt --center <vĩ độ>,<kinh độ> --radius-km 3
```

- Lấy toạ độ trường bằng cách nhấp chuột phải vào cổng trường trên một bản đồ bất kỳ. Bán kính 3 km phủ các quán học sinh hay đi; vùng 6 × 6 km ở zoom 15 thường chỉ vài MB.
- Muốn vùng chữ nhật thì dùng `--bbox <tây>,<nam>,<đông>,<bắc>`.
- Script tự lấy bản dựng OpenStreetMap mới nhất của Protomaps (`build.protomaps.com`), tải `go-pmtiles` (kiểm SHA-256 theo `checksums.txt`) và font, sprite từ `protomaps/basemaps-assets`. Xem mọi tuỳ chọn bằng `--help`.
- Kết quả ở `dist/basemap/<tên>-<ngày>/`, có `manifest.json` ghi vùng, nguồn và SHA-256 từng file. Thư mục `dist/` không vào git.

## 2. Cấu hình bucket công khai (một lần)

1. CORS: Cloudflare → R2 → bucket công khai → Settings → CORS policy, dán [public-cors.json](../r2/public-cors.json). Nếu bucket đã có quy tắc thì thêm phần tử này vào mảng. Thiếu CORS thì bản đồ báo "Chưa tải được bản đồ".
2. Cache ở Cloudflare: mặc định Cloudflare không cache đuôi `.pmtiles` và `.pbf`. Tạo Cache Rule cho tên miền CDN của media với điều kiện đường dẫn bắt đầu bằng `/basemap/`, chọn "Eligible for cache" và giữ TTL theo header gốc. Có cache thì bản đồ mở dưới 3 giây trên 4G (tiêu chí P4).

Xem [lịch sử kích hoạt và nhật ký quản trị](../../docs/api/basemap-admin.md) để tìm ID bản dựng cần quay lui.
3. Tạo một R2 API token "Object Read & Write" chỉ cho bucket công khai để tải lên. Không dùng lại khoá của service media.

## 3. Tải lên (dự phòng)

Dùng [rclone](https://rclone.org/) (Windows: `winget install Rclone.Rclone`). Tạo remote một lần bằng `rclone config`: kiểu `s3`, provider `Cloudflare`, nhập Access Key, Secret và endpoint `https://<account-id>.r2.cloudflarestorage.com`. Rồi chạy:

```sh
rclone copy dist/basemap/ltt-20261214 r2:<bucket-công-khai>/basemap/ltt-20261214 \
  --s3-no-check-bucket \
  --header-upload "Cache-Control: public, max-age=31536000, immutable"
```

Mỗi lần dựng lại là một thư mục mới theo ngày, nên được cache lâu dài mà không cần xoá cache.

Kiểm tra: lệnh sau phải trả `206 Partial Content` và có `access-control-allow-origin`.

```sh
curl -sI -H "Origin: https://lttcfs.xyz" -H "Range: bytes=0-126" \
  https://<tên-miền-cdn>/basemap/ltt-20261214/tiles.pmtiles
```

## 4. Bật trên web (dự phòng)

Trang quản trị → Cài đặt → Tiện ích học đường → Bản đồ → **Nền bản đồ** (`campus.map.basemap`), đặt ở cấp nền tảng hoặc riêng từng trường:

```json
{
  "tilesUrl": "https://<tên-miền-cdn>/basemap/ltt-20261214/tiles.pmtiles",
  "assetsUrl": "https://<tên-miền-cdn>/basemap/ltt-20261214",
  "maxZoom": 19,
  "focusZoom": 17
}
```

`maxZoom` là mức phóng tối đa (trên mức zoom của file, MapLibre phóng to từ dữ liệu zoom 15). `focusZoom` là mức zoom khi mở bản đồ vào một quán hoặc khi chọn vị trí. Vùng nhìn mặc định khi mở trang quán ăn là vùng nhìn của trường (`PUT /api/v1/campus/:schoolId/map/viewport`, quyền `MANAGE_CAMPUS_DATA`); chưa đặt thì dùng tâm của file PMTiles.

## 5. Cập nhật và quay lui

Dựng lại vài tháng một lần hoặc khi đường quanh trường đổi nhiều: chạy lại bước 1 và 3, đổi hai URL ở bước 4 sang thư mục mới. Giữ thư mục cũ ít nhất một tuần để quay lui bằng cách trả URL cũ, rồi mới xoá.

## Bản quyền

Dữ liệu là sản phẩm phái sinh của OpenStreetMap theo giấy phép ODbL. Bản đồ luôn hiện ghi công "© OpenStreetMap"; không tắt dòng này.
