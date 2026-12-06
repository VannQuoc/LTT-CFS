# F07 · LTT Radio

> Trạng thái: đề xuất, cần RFC · Giai đoạn: P5+ · Service chủ: campus (module `radio`), media (TTS, lưu file âm thanh, Spotify), AI gọi từ campus qua cổng tích hợp · Bản mẫu: `?s=radio`

## 1. Mục tiêu

Mỗi tuần một số radio, công chiếu **Chủ nhật 20:00**. Trong tuần, học sinh gửi lời nhắn kèm bài hát muốn tặng. Cuối tuần, AI soạn kịch bản từ các lời nhắn đã duyệt, TTS đọc thành giọng dẫn, server **ghép giọng dẫn và bài hát thành một file âm thanh liền mạch** (đã chốt Q07).

## 2. Luồng một số

1. **Nhận lời nhắn** từ lúc số trước kết thúc tới `radio.submissionCutoff` (ví dụ thứ Bảy 22:00).
2. **Duyệt**: mod radio chọn lời nhắn (lọc tự động trước như confession).
3. **Soạn**: job gọi AI soạn kịch bản theo mẫu (mở đầu, các đoạn đọc lời nhắn, giới thiệu bài, kết). Người phụ trách sửa kịch bản trong mục Quản lý.
4. **Thu giọng**: TTS sinh từng đoạn giọng; lưu ở media.
5. **Ghép** (mục 3a): một file duy nhất, kèm mốc thời gian từng đoạn.
6. **Công chiếu** 20:00: mọi người nghe cùng một file, vị trí phát đồng bộ theo giờ công chiếu (vào trễ thì nghe tiếp từ đoạn đang phát). Có bình luận trực tiếp; danh sách bài hiện theo mốc thời gian.
7. **Nghe lại** sau công chiếu, tua theo đoạn.

## 3. Quy tắc

- **R1** Giờ phát, hạn gửi, số lời nhắn tối đa mỗi số là config, không hardcode.
- **R2** Lời nhắn gồm: nội dung (≤ `radio.message.maxChars`), "gửi tặng" (tên tuỳ ý hoặc `@handle` của người đồng ý nhận), bài hát (F05), công tắc ẩn tên.
- **R3** Ẩn tên: kịch bản AI chỉ nhận nội dung, không nhận tên người gửi; AI được dặn không đoán danh tính. Người phụ trách cũng không thấy người gửi ẩn danh.
- **R4** Kịch bản AI luôn qua người duyệt trước khi TTS. Nội dung AI và giọng TTS có nhãn "Giọng đọc AI".
- **R5** Mỗi người tối đa `radio.message.maxPerWeek` lời nhắn mỗi số; trạng thái hiện trong "Lời nhắn của bạn": chờ duyệt, được chọn, không được chọn, đã phát.
- **R6** "Nhắc tôi" đăng ký thông báo trước giờ phát `radio.reminderMinutes` phút.
- **R7** Chỉ ghép bài có **nguồn hợp pháp** (mục 3b); bài không có nguồn thì không ghép, TTS vẫn đọc lời nhắn và danh sách bài gắn link "Nghe trên Spotify".

## 3a. Ghép thành một file

Thứ tự mẫu: `TTS mở đầu` → `TTS lời nhắn 1` → `bài 1` → `TTS chuyển tiếp` → `TTS lời nhắn 2` → `bài 2` → … → `TTS lời kết`.

- Job ghép chạy ở worker của campus (hoặc media), dùng ffmpeg trong image: chuẩn hoá âm lượng (loudness), crossfade `radio.mix.crossfadeMs` giữa đoạn, hạ nền nhạc khi giọng đọc chồng lên (ducking) nếu bật, xuất một file (Opus hoặc AAC) và bảng mốc thời gian `segments[]`.
- Bản thô và file cuối lưu ở bucket riêng tư của media; nghe qua URL ký ngắn hạn, không qua cache CDN công khai.
- Ghép lại được khi người phụ trách sửa kịch bản; mỗi lần ghép là một phiên bản, công chiếu dùng phiên bản đã duyệt.

## 3b. Nguồn nhạc (Q07)

**Không tải bài từ Spotify** hay dịch vụ nghe nhạc nào: điều khoản nhà phát triển Spotify cấm tải, lưu, ghép nội dung, và phát lại công khai cần giấy phép tác quyền. Spotify chỉ dùng để tìm bài, lấy tên, ảnh bìa và link.

Nguồn nhạc là một registry `RadioMusicSource`, mỗi bài trong số radio phải trỏ tới một nguồn có giấy phép ghi rõ:

| Nguồn | Mô tả |
|---|---|
| `royalty-free` | Thư viện nhạc miễn phí bản quyền có giấy phép cho phép phát lại (mặc định) |
| `school-upload` | Bài do CLB, học sinh tự sáng tác hoặc cover có quyền, tải lên kèm cam kết quyền, mod duyệt |
| `licensed` | Bài thương mại, chỉ bật khi trường có giấy phép (ví dụ qua VCPMC) |

Lời nhắn chọn bài trên Spotify: người phụ trách khớp sang bài có nguồn trong registry; không có thì xử lý theo R7.

Chủ dự án muốn thêm một nguồn tải bài theo yêu cầu (ví dụ yt-dlp) và nhận rủi ro bản quyền (Q07, 07/12/2026). Agent không viết nguồn này; pipeline chỉ nhận file âm thanh từ một `RadioMusicSource` bất kỳ qua cùng một giao diện (`resolve(trackRef) → audio file + license note`), nên nguồn mới cắm vào không cần sửa lõi.

## 4. Dữ liệu và sự kiện

`radio_episodes(id, number, premiere_at, status, script, segments[])`, `radio_messages(id, episode_id, author_id, body, dedicate_to, track_id, anonymous, status)`. Sự kiện: `campus.radio.episode.published.v1` (notification gửi nhắc), `campus.radio.message.selected.v1`.

## 5. Khoá config và bí mật

`radio.schedule` (thứ, giờ, múi giờ), `radio.submissionCutoff`, `radio.message.maxChars`, `radio.message.maxPerWeek`, `radio.episode.maxMessages`, `radio.reminderMinutes`, `radio.mix.crossfadeMs`, `radio.mix.ducking`, `radio.mix.format`, `radio.ai.model`, `radio.tts.voice`. Bí mật: khoá nhà cung cấp AI và TTS ở biến môi trường của campus/media. Tính năng: `radio`, `radio.ai`.

## 6. Câu hỏi mở

Q07, Q15. Chọn nhà cung cấp AI và TTS (giọng tiếng Việt) là quyết định riêng cần chủ dự án duyệt vì có chi phí.
