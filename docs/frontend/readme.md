# Đặc tả frontend LTT CFS

> Cập nhật: 07/12/2026 · Trạng thái: đề xuất, chờ chủ dự án chốt hướng `cfs` của design lab.
> Phần chức năng và quy tắc nghiệp vụ ở [`docs/product/`](../product/readme.md); file này chỉ nói **giao diện làm thế nào** trong `apps/web`.

## Cách đọc cho agent

1. Đọc file này và `apps/web/agents.md` (luật của app).
2. Làm một màn: mở [screens.md](screens.md) tìm đúng dòng của màn, rồi mở file tính năng `docs/product/features/<fxx>.md` mà dòng đó trỏ tới. Không đọc cả thư mục.
3. Làm component: [components.md](components.md). Tương tác và a11y dùng chung: [interactions.md](interactions.md).
4. Màu, font, khoảng cách: [visual-language.md](visual-language.md). Route và bố cục khung: [navigation.md](navigation.md).
5. So giao diện với bản mẫu: `node prototypes/design-lab/server.mjs`, mở `http://localhost:4600/concepts/cfs/?s=<màn>&dark=0|1`. Spec bắt buộc về thương hiệu vẫn là `docs/design/explorations/brand-explorer.html`; review đặt hai bản cạnh nhau.

## Thứ bậc nguồn sự thật cho UI

1. Plan 2 (UI) và quy tắc bất biến trong `AGENTS.md`.
2. `docs/product/*` và file này, sau khi chủ dự án duyệt PR; lệch so với Plan 2 ghi ở `docs/product/open-questions.md`.
3. `brand-explorer.html` cho thương hiệu, token, giọng.
4. Bản mẫu design lab cho bố cục, luồng, trạng thái. Không chép code bản mẫu: nó là HTML thuần, chữ tiếng Việt và dữ liệu giả.

## Danh mục

| File | Nội dung |
|---|---|
| [navigation.md](navigation.md) | Kiến trúc thông tin, route tiếng Anh, khung app ở 390 px và 1440 px, mục Tôi |
| [visual-language.md](visual-language.md) | Token, font, giấy note, theme hồ sơ, chỗ lệch Plan 2 |
| [screens.md](screens.md) | Bảng màn: id bản mẫu, route, tính năng, giai đoạn, trạng thái cần có |
| [components.md](components.md) | Component dùng chung, props chính, nơi đặt |
| [states.md](states.md) | Trạng thái chờ: nút đang xử lý, chống bấm lặp, skeleton, mạng chậm, offline, lỗi |
| [interactions.md](interactions.md) | Nhấn giữ cảm xúc, sheet, chuyển acc, optimistic UI, bàn phím, giảm chuyển động |

## Ánh xạ bản mẫu sang code

| Bản mẫu (`prototypes/design-lab/concepts/cfs/`) | `apps/web` |
|---|---|
| `screens[<id>]` trong `app.js` | `app/(app)/.../page.tsx` theo bảng ở screens.md |
| Hàm dựng HTML nhỏ (`track`, `gifTile`, `pickerSheet`…) | Component trong `features/<tính năng>/components` hoặc `shared/ui` nếu dùng ở ≥ 2 tính năng |
| Biến trạng thái toàn cục (`gbTab`, `lbCat`…) | State cục bộ của component hoặc search param (tab nên nằm trên URL) |
| Lớp CSS trong `style.css` | Tailwind + token `@ltt/design-tokens`; không mã màu trực tiếp |
| `X.*` (dữ liệu giả) | Story và fixture Storybook; dữ liệu thật qua `shared/api` → gateway |
