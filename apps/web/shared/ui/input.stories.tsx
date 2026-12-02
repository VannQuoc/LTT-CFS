import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Input } from './input';

const meta = { component: Input, args: { label: 'Email' } } satisfies Meta<
  typeof Input
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { placeholder: 'ban@ltt.edu.vn' } };
export const WithHint: Story = {
  args: { hint: 'Dùng email trường để được xác minh nhanh hơn.' },
};
export const WithError: Story = {
  args: {
    error: 'Email này đã có tài khoản. Đăng nhập hoặc dùng email khác.',
    defaultValue: 'an@ltt.edu.vn',
  },
};
export const Disabled: Story = {
  args: { disabled: true, defaultValue: 'an@ltt.edu.vn' },
};
