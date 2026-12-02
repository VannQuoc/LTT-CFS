import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Button } from './button';
import { Skeleton } from './skeleton';
import { EmptyState, ErrorState } from './state';

const meta = {
  title: 'Trạng thái màn hình',
  component: EmptyState,
} satisfies Meta<typeof EmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: {
    title: 'Chưa có bài viết nào',
    description: 'Bài viết của bạn bè và nhóm sẽ hiện ở đây.',
    action: <Button variant="secondary">Tìm nhóm</Button>,
  },
};

export const Error: Story = {
  args: { title: '' },
  render: () => (
    <ErrorState
      title="Không tải được bảng tin"
      description="Mạng đang yếu. Kiểm tra kết nối rồi thử lại."
      action={<Button variant="secondary">Thử lại</Button>}
    />
  ),
};

export const Loading: Story = {
  args: { title: '' },
  render: () => (
    <div className="flex flex-col gap-3" aria-label="Đang tải">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full" />
        <Skeleton className="h-4 w-32" />
      </div>
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  ),
};
