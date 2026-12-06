# Component

> `shared/ui` cho component nền dùng ở ≥ 2 tính năng; còn lại ở `features/<tính năng>/components`. Mỗi component có story đủ trạng thái, sáng/tối, 390 và 1280 px (`apps/web/agents.md`). `features/A` không import nội bộ `features/B`.

## Nền (`shared/ui`)

| Component | Props chính | Ghi chú |
|---|---|---|
| `Button` | `variant`, `size`, `state` (`default`, `pending`, `success`, `error`), `pendingLabel` | 7 trạng thái theo states.md §2; giữ bề rộng khi pending |
| `useMutationButton` (hook) | `mutate`, `labels` | Tự chuyển pending/success/error, gắn `Idempotency-Key`, chặn bấm lặp (states.md R1–R3) |
| `TopProgress`, `NetworkBanner` | | Thanh tiến trình khi chuyển route; dải mạng chậm/offline |
| `Sheet` | `open`, `onOpenChange`, `title`, `snap` | Sheet dưới ở 390 px, hộp thoại giữa ở ≥ 1024 px; khoá focus, Esc đóng |
| `Tabs` | `value`, `items`, `onValueChange`, `syncToUrl` | Tab gạch chân; đồng bộ search param khi `syncToUrl` |
| `Chip`, `ChipGroup` | `selected`, `onSelect` | Lọc khoảng thời gian, hạng mục, khối |
| `SegmentedRadio` | `options`, `value` | "Gửi ngay / Cuối khoá", "Bạn xem / Người khác xem" |
| `SettingRow` | `label`, `description`, `control` | Dòng cài đặt dựng từ registry |
| `Avatar` | `src`, `frame`, `size`, `badge` | Khung avatar theo theme hồ sơ |
| `EmptyState`, `ErrorState`, `Skeleton` | | Bắt buộc cho mọi danh sách |
| `Countdown` | `to`, `onDone` | Radio, lưu bút niêm phong; dùng `<time>` |

## Bài và biểu đạt

| Component | Nơi | Props chính |
|---|---|---|
| `PostCard` | `features/post` | `post`, `variant` (`feed`, `detail`) |
| `ConfessionNote` | `features/confession` | `confession` (số, nội dung, đính kèm). Màu tính từ số, không nhận prop màu |
| `ReactionButton` | `shared/ui` | `value`, `onReact`; nhấn giữ mở bảng cảm xúc (interactions.md) |
| `RichText` | `shared/ui` | `text`, `entities`; hiện hashtag và mention thành link từ entity của server, không tự parse lại |
| `ComposerToolbar` | `features/compose` | `kind`, `disabledTools`; nút `#`, `@`, GIF, sticker, emoji, nhạc |
| `ExpressionPicker` | `features/expression` | `tabs` (`gif`, `sticker`, `emoji`), `onPick`; ghi "Powered by GIPHY" ở tab GIF |
| `TrackCard` | `features/expression` | `track`, `size`; nút phát mở trình nhúng Spotify |
| `CreateSheet` | `features/shell` | Danh sách loại tạo lấy từ registry đính kèm và tính năng đang bật |

## Hồ sơ, tài khoản

| Component | Nơi | Props chính |
|---|---|---|
| `ProfileHeader` | `features/profile` | `profile`, `viewer` (`self`, `other`) |
| `ProfileWidget` | `features/profile` | `type`, `data`; dựng theo registry widget |
| `AccountSwitcher` | `features/auth` | Danh sách acc quản lý, `onSwitch`; dùng ở `/me` và menu avatar |
| `ActingAsBar` | `features/shell` | Thanh "Đang dùng …" khi đóng vai |
| `SocialLinks`, `SocialLinksEditor` | `features/profile` | `links`; nút logo tròn theo registry `SocialPlatform`, mở tab mới an toàn |
| `LevelBadge`, `XpBar` | `shared/ui` | `level`, `xpInLevel`, `xpForNext`; huy hiệu cấp cạnh tên, thanh XP trên hồ sơ của mình |
| `LockedFeature` | `shared/ui` | `minLevel`; ổ khoá và "Đạt cấp N để mở" |
| `LandingHero`, `LandingFeatureGrid`, `LandingRadio`, `LandingStats` | `features/landing` | Dữ liệu từ endpoint công khai có cache; chữ từ khoá `web.landing.*` |
| `GuestShell`, `GuestPrompt` | `features/auth` | Khung khách; toast và sheet mời đăng ký theo ngữ cảnh (F11.R5–R6) |
| `GradePicker` | `features/auth` | `value` (`10`, `11`, `12`, `alumni`), `cohort`; khoá tính từ config trường |

## Tính năng mới

| Component | Nơi |
|---|---|
| `GuestbookEntryCard`, `GuestbookComposer`, `RecipientPicker` | `features/guestbook` |
| `RadioHero`, `RadioMessageForm`, `EpisodeList` | `features/radio` |
| `Podium`, `LeaderboardList`, `AchievementGrid`, `EventCard` | `features/achievements` |
| `ShareSheet` | `shared/ui` (story, bài, sao chép link) |
