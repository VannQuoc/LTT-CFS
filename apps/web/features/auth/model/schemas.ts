import {
  identityLogin,
  identityRegistration,
  settingsRegistry,
} from '@ltt/contracts';
import { z } from 'zod';

/**
 * Gợi ý độ dài mật khẩu lấy từ giá trị mặc định trong registry. Server vẫn là nơi
 * kiểm tra thật theo cấu hình đang chạy; client chỉ báo sớm cho người dùng.
 */
export const passwordMinLength =
  settingsRegistry['auth.passwordPolicy.minLength'].default;

const message = {
  email: 'Email chưa đúng định dạng. Kiểm tra lại giúp bạn nhé.',
  password: `Mật khẩu cần ít nhất ${passwordMinLength} ký tự.`,
  passwordRequired: 'Nhập mật khẩu để tiếp tục.',
  displayName: 'Nhập tên bạn muốn mọi người thấy.',
  birthDate: 'Chọn ngày sinh của bạn.',
  schoolName: 'Nhập tên trường của bạn.',
} as const;

// Dùng lại hình dạng của hợp đồng HTTP; chỉ siết thêm thông báo cho form.
export const registerFormSchema = identityRegistration
  .omit({ challengeToken: true })
  .extend({
    email: z.email(message.email),
    password: z
      .string()
      .refine(
        (value) => [...value].length >= passwordMinLength,
        message.password,
      ),
    displayName: z.string().trim().min(1, message.displayName).max(60),
    birthDate: z.iso.date(message.birthDate),
    schoolName: z.string().trim().min(1, message.schoolName).max(120),
    // Khối và lớp (Community A2) đều tuỳ chọn; để trống thì không gửi lên.
    grade: z
      .enum(['', '10', '11', '12'])
      .transform((value) =>
        value ? (Number(value) as 10 | 11 | 12) : undefined,
      )
      .optional(),
    // Chọn từ danh sách lớp của trường (khi server có danh sách trường mở đăng ký).
    classId: z
      .string()
      .transform((value) => (value ? value : undefined))
      .optional(),
    className: z
      .string()
      .trim()
      .max(100)
      .transform((value) => (value ? value : undefined))
      .optional(),
    phone: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined)),
  });

export const loginFormSchema = identityLogin
  .omit({ challengeToken: true, device: true })
  .extend({
    email: z.email(message.email),
    password: z.string().min(1, message.passwordRequired),
  });

export const forgotFormSchema = z.object({ email: z.email(message.email) });
export const resetFormSchema = z
  .object({
    password: registerFormSchema.shape.password,
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, {
    path: ['confirm'],
    message: 'Hai mật khẩu chưa giống nhau.',
  });

export type ForgotForm = z.output<typeof forgotFormSchema>;
export type ResetForm = z.output<typeof resetFormSchema>;
export type RegisterFormInput = z.input<typeof registerFormSchema>;
export type RegisterForm = z.output<typeof registerFormSchema>;
export type LoginForm = z.output<typeof loginFormSchema>;
