import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Avatar } from './avatar';

const meta = { component: Avatar } satisfies Meta<typeof Avatar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Initials: Story = { args: { name: 'Nguyễn Thị Ánh Dương' } };
export const Online: Story = { args: { name: 'Trần Bảo', online: true } };
export const Anonymous: Story = { args: { anonymous: true } };
export const Large: Story = { args: { name: 'Lê Minh', size: 'lg' } };
