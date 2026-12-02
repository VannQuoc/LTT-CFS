import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { PaperPlaneTiltIcon, TrashIcon } from '@phosphor-icons/react';
import { Button } from './button';

const meta = {
  component: Button,
  args: { children: 'Gửi confession' },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Secondary: Story = {
  args: { variant: 'secondary', children: 'Lưu nháp' },
};
export const Ghost: Story = {
  args: { variant: 'ghost', children: 'Xem thêm' },
};
export const Danger: Story = {
  args: {
    variant: 'danger',
    children: 'Xoá bài',
    icon: <TrashIcon size={20} />,
  },
};
export const WithIcon: Story = {
  args: { icon: <PaperPlaneTiltIcon size={20} /> },
};
export const Pending: Story = {
  args: { pending: true, children: 'Đang gửi confession' },
};
export const Disabled: Story = { args: { disabled: true } };
export const Small: Story = { args: { size: 'sm', children: 'Theo dõi' } };
export const LongVietnamese: Story = {
  args: {
    children:
      'Yêu cầu xem xét lại quyết định kiểm duyệt của người quản trị nhóm',
  },
};
