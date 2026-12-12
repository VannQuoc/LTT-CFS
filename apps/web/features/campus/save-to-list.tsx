'use client';

import {
  BookmarkSimpleIcon,
  CaretRightIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import { campusClient } from '@/features/auth';
import type { SavedDraft, SavedList } from '@/shared/api/campus-client';
import { Button, Skeleton } from '@/shared/ui';

export const listsKey = (schoolId: string) =>
  ['campus', schoolId, 'saved'] as const;
/** Theo `campus.api.limits.name` mặc định. */
export const maxListName = 160;

/** Nút "Lưu" mở sheet chọn danh sách riêng (chỉ bạn thấy) để thêm mục vào. */
export function SaveToList({
  schoolId,
  draft,
}: {
  schoolId: string;
  draft: SavedDraft;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<BookmarkSimpleIcon size={16} aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        Lưu
      </Button>
      <SaveSheet
        open={open}
        onOpenChange={setOpen}
        schoolId={schoolId}
        draft={draft}
      />
    </>
  );
}

function SaveSheet({
  open,
  onOpenChange,
  schoolId,
  draft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schoolId: string;
  draft: SavedDraft;
}) {
  const router = useRouter();
  const nameId = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const lists = useQuery({
    queryKey: listsKey(schoolId),
    queryFn: ({ signal }) =>
      campusClient.savedLists(schoolId, undefined, signal),
    enabled: open,
  });

  const save = useMutation({
    mutationFn: async (target: SavedList | { name: string }) => {
      const list =
        'id' in target
          ? target
          : await campusClient.createList(schoolId, target.name);
      await campusClient.addSavedItem(schoolId, list.id, draft);
      return list;
    },
    onSuccess: async (list) => {
      await queryClient.invalidateQueries({ queryKey: listsKey(schoolId) });
      onOpenChange(false);
      setName('');
      toast.success('Đã lưu vào “' + list.name + '”', {
        action: {
          label: 'Xem',
          onClick: () => router.push('/lists/' + list.id),
        },
      });
    },
    onError: () => toast.error('Chưa lưu được. Thử lại sau.'),
  });

  const items = lists.data ?? [];
  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">Lưu vào danh sách</Drawer.Title>
          <p className="page-hint">Danh sách chỉ mình bạn xem được.</p>
          {lists.isPending ? (
            <Skeleton className="h-24 w-full" />
          ) : lists.isError ? (
            <p className="form-error">Chưa tải được danh sách của bạn.</p>
          ) : (
            items.length > 0 && (
              <ul className="sheet-list">
                {items.map((list) => (
                  <li key={list.id}>
                    <button
                      type="button"
                      className="sheet-option"
                      disabled={save.isPending}
                      onClick={() => save.mutate(list)}
                    >
                      <span className="sheet-option-icon">
                        <BookmarkSimpleIcon size={22} aria-hidden="true" />
                      </span>
                      <span className="sheet-option-text">
                        <strong>{list.name}</strong>
                      </span>
                      <CaretRightIcon size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              const value = name.trim() || (items.length ? '' : 'Đã lưu');
              if (value) save.mutate({ name: value });
            }}
          >
            <label htmlFor={nameId} className="sr-only">
              Tên danh sách mới
            </label>
            <input
              id={nameId}
              className="field-input"
              value={name}
              maxLength={maxListName}
              onChange={(event) => setName(event.target.value)}
              placeholder={items.length ? 'Danh sách mới' : 'Đã lưu'}
            />
            <Button
              type="submit"
              size="sm"
              pending={save.isPending}
              icon={<PlusIcon size={16} aria-hidden="true" />}
            >
              Tạo và lưu
            </Button>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
