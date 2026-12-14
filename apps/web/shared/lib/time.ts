const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const relative = new Intl.RelativeTimeFormat('vi-VN', { numeric: 'auto' });

/** Ngày giờ đầy đủ cho thuộc tính title và trình đọc màn hình. */
export function fullTime(iso: string) {
  return dateFormat.format(Date.parse(iso));
}

/** "Vừa xong", "5 phút trước"…; quá một tuần thì hiện ngày. */
export function relativeTime(iso: string, now = Date.now()) {
  const time = Date.parse(iso);
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  if (hours < 168) return relative.format(-Math.floor(hours / 24), 'day');
  return dateFormat.format(time);
}

/** Thời gian còn lại tới mốc hết hạn, làm tròn xuống theo phút, giờ, ngày. */
export function timeLeft(iso: string, now = Date.now()) {
  const minutes = Math.floor((Date.parse(iso) - now) / 60_000);
  if (minutes < 1) return 'sắp hết hạn';
  if (minutes < 60) return 'còn ' + minutes + ' phút';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return 'còn ' + hours + ' giờ';
  return 'còn ' + Math.floor(hours / 24) + ' ngày';
}
