import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { Button } from './button';
import { ConfirmDialog } from './confirm-dialog';

const meta = {
  title: 'Nền/Hộp xác nhận',
  component: ConfirmDialog,
} satisfies Meta<typeof ConfirmDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

function ConfirmExample() {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setConfirmed(false);
          setOpen(true);
        }}
      >
        Xoá confession
      </Button>
      {open && (
        <ConfirmDialog
          title="Xoá confession này?"
          description="Bài sẽ biến mất khỏi bảng tin. Bạn không thể hoàn tác."
          confirmLabel="Xoá confession"
          onClose={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false);
            setConfirmed(true);
          }}
        />
      )}
      {confirmed && <p role="status">Đã xoá confession.</p>}
    </>
  );
}

export const XacNhan: Story = {
  args: {
    title: '',
    description: '',
    confirmLabel: '',
    onClose: () => {},
    onConfirm: () => {},
  },
  render: () => <ConfirmExample />,
};
