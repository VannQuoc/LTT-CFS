import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { RouteSkeleton } from './route-skeleton';

const meta = {
  title: 'Nền/Đang tải trang',
  component: RouteSkeleton,
} satisfies Meta<typeof RouteSkeleton>;
export default meta;
type Story = StoryObj<typeof meta>;
export const DangTai: Story = {};
