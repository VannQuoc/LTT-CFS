import type { AuthFailure } from '../api/auth-client';

/**
 * Câu báo lỗi theo Plan 2 §3.8: nói chuyện gì xảy ra và làm gì tiếp. Đăng nhập sai
 * luôn là một câu chung để không lộ email nào có tài khoản (Plan 2 §8.1).
 */
export function failureMessage(failure: AuthFailure): string {
  switch (failure.code) {
    case 'identity.invalid_credentials':
      return 'Email hoặc mật khẩu không đúng.';
    case 'identity.invalid_request':
      return 'Thông tin chưa hợp lệ. Kiểm tra lại các ô bên trên.';
    case 'identity.registration_disabled':
      return 'Trường đang tạm đóng đăng ký tài khoản mới. Bạn quay lại sau nhé.';
    case 'identity.challenge_required':
      return 'Cần xác minh bạn không phải máy trước khi tiếp tục. Tải lại trang rồi thử lần nữa.';
    case 'identity.rate_limited':
      return `Bạn thử hơi nhiều lần. Chờ ${waitText(failure.retryAfterSeconds)} rồi thử lại.`;
    case 'identity.hash_busy':
    case 'identity.unavailable':
      return `Hệ thống đang bận. Thử lại sau ${waitText(failure.retryAfterSeconds)}.`;
    case 'identity.invalid_reset_token':
      return 'Liên kết đặt lại mật khẩu đã hết hạn hoặc đã dùng rồi. Xin liên kết mới nhé.';
    case 'identity.invalid_session':
      return 'Phiên đăng nhập đã hết hạn. Bạn đăng nhập lại nhé.';
    case 'identity.session_not_found':
      return 'Thiết bị này đã đăng xuất từ trước.';
    case 'network':
      return 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.';
    default:
      return 'Có lỗi chưa rõ nguyên nhân. Thử lại sau ít phút.';
  }
}

function waitText(seconds: number | undefined) {
  if (!seconds || seconds < 1) return 'ít giây';
  if (seconds < 60) return `${seconds} giây`;
  return `${Math.ceil(seconds / 60)} phút`;
}
