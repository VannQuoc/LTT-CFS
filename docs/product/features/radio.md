# F07 · LTT Radio

> Trạng thái: đề xuất, cần RFC · Giai đoạn: P5+ · Service chủ: campus (module `radio`), media (TTS, lưu file âm thanh, Spotify), AI gọi từ campus qua cổng tích hợp · Bản mẫu: `?s=radio`

## 1. Mục tiêu

Mỗi tuần một số radio, công chiếu **Chủ nhật 20:00**. Trong tuần, học sinh gửi lời nhắn kèm bài hát muốn tặng. Cuối tuần, AI soạn kịch bản từ các lời nhắn đã duyệt, TTS đọc thành giọng dẫn, ghép với danh sách bài hát.

## 2. Luồng một số

1. **Nhận lời nhắn** từ lúc số trước kết thúc tới `radio.submissionCutoff` (ví dụ thứ Bảy 22:00).
2. **Duyệt**: mod radio chọn lời nhắn (lọc tự động trước như confession).
3. **Soạn**: job gọi AI soạn kịch bản theo mẫu (mở đầu, các đoạn đọc lời nhắn, giới thiệu bài, kết). Người phụ trách sửa kịch bản trong mục Quản lý.
4. **Thu giọng**: TTS sinh từng đoạn giọng; lưu ở media.
5. **Công chiếu** 20:00: client phát lần lượt đoạn giọng và hiện bài hát kế tiếp bằng trình nhúng Spotify (người nghe tự bấm phát, Q07). Có bình luận trực tiếp.
6. **Nghe lại** sau công chiếu.

## 3. Quy tắc

- **R1** Giờ phát, hạn gửi, số lời nhắn tối đa mỗi số là config, không hardcode.
- **R2** Lời nhắn gồm: nội dung (≤ `radio.message.maxChars`), "gửi tặng" (tên tuỳ ý hoặc `@handle` của người đồng ý nhận), bài hát (F05), công tắc ẩn tên.
- **R3** Ẩn tên: kịch bản AI chỉ nhận nội dung, không nhận tên người gửi; AI được dặn không đoán danh tính. Người phụ trách cũng không thấy người gửi ẩn danh.
- **R4** Kịch bản AI luôn qua người duyệt trước khi TTS. Nội dung AI và giọng TTS có nhãn "Giọng đọc AI".
- **R5** Mỗi người tối đa `radio.message.maxPerWeek` lời nhắn mỗi số; trạng thái hiện trong "Lời nhắn của bạn": chờ duyệt, được chọn, không được chọn, đã phát.
- **R6** "Nhắc tôi" đăng ký thông báo trước giờ phát `radio.reminderMinutes` phút.
- **R7** Không ghép nhạc thương mại vào file âm thanh của mình (Q07).

## 4. Dữ liệu và sự kiện

`radio_episodes(id, number, premiere_at, status, script, segments[])`, `radio_messages(id, episode_id, author_id, body, dedicate_to, track_id, anonymous, status)`. Sự kiện: `campus.radio.episode.published.v1` (notification gửi nhắc), `campus.radio.message.selected.v1`.

## 5. Khoá config và bí mật

`radio.schedule` (thứ, giờ, múi giờ), `radio.submissionCutoff`, `radio.message.maxChars`, `radio.message.maxPerWeek`, `radio.episode.maxMessages`, `radio.reminderMinutes`, `radio.ai.model`, `radio.tts.voice`. Bí mật: khoá nhà cung cấp AI và TTS ở biến môi trường của campus/media. Tính năng: `radio`, `radio.ai`.

## 6. Câu hỏi mở

Q07, Q15. Chọn nhà cung cấp AI và TTS (giọng tiếng Việt) là quyết định riêng cần chủ dự án duyệt vì có chi phí.
