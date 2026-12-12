import { P1Error } from '@/shared/api/p1-client';

/** Câu báo lỗi nói chuyện gì xảy ra và làm gì tiếp (Plan 2 §3.8). */
export function settingsErrorMessage(cause: unknown) {
  if (!(cause instanceof P1Error))
    return 'Chưa kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  switch (cause.code) {
    case 'p1.reauth_required':
    case 'reauth_required':
      return 'Cần xác thực hai lớp lại trước khi đổi cài đặt. Đăng xuất, đăng nhập lại bằng mã xác thực rồi thử lại.';
    case 'p1.conflict':
    case 'conflict':
      return 'Có người vừa đổi cài đặt này hoặc cấp trên vừa khoá. Đã tải lại giá trị mới nhất, bạn xem lại rồi lưu.';
    case 'confirmation_required':
      return 'Cài đặt rủi ro cao cần lý do. Nhập lý do rồi lưu lại.';
    case 'invalid_value':
      return 'Có giá trị nằm ngoài khoảng cho phép. Kiểm tra các ô báo đỏ.';
    case 'parent_locked':
      return 'Cấp trên đã khoá cài đặt này nên cấp này không đổi được.';
    case 'requirements_unavailable':
      return 'Chưa đủ điều kiện để bật (ví dụ chưa cấu hình nhà cung cấp).';
    case 'setting_not_lockable':
      return 'Cài đặt này không khoá được cho cấp dưới.';
    case 'invalid_import_yaml':
    case 'invalid_import_size':
      return 'Tệp chưa đúng định dạng YAML cài đặt hoặc quá lớn.';
    case 'import_applied':
    case 'import_constraint_changed':
      return 'Bản xem trước đã cũ. Nhập lại tệp để xem khác biệt mới.';
    case 'unknown_setting':
      return 'Tệp có khoá không còn tồn tại trong registry.';
  }
  if (cause.status === 401 || cause.status === 403)
    return 'Phiên này chưa đủ quyền. Kiểm tra quyền hoặc đăng nhập lại.';
  if (cause.status === 409)
    return 'Dữ liệu vừa thay đổi. Đã tải lại, bạn xem lại rồi lưu.';
  return 'Chưa lưu được. Thử lại sau ít phút.';
}
