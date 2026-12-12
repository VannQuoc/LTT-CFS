'use client';

import {
  ChalkboardTeacherIcon,
  ForkKnifeIcon,
  MapPinIcon,
  PencilSimpleIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { campusClient } from '@/features/auth';
import type { SavedItem } from '@/shared/api/campus-client';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import { directionLinks, parseCoordinates } from './format';
import { placesKey } from './place-list';
import { listsKey, maxListName } from './save-to-list';
import { teacherKey } from './teacher-detail';
import { BackBar, CampusError, SchoolGate } from './use-school';

export function SavedListDetail({ id }: { id: string }) {
  return (
    <main className="page" aria-labelledby="list-title">
      <SchoolGate>
        {(schoolId) => <List schoolId={schoolId} id={id} />}
      </SchoolGate>
    </main>
  );
}

function List({ schoolId, id }: { schoolId: string; id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const renameId = useId();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const key = [...listsKey(schoolId), id] as const;
  const list = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      campusClient.savedList(schoolId, id, undefined, signal),
  });

  // Mục chỉ có ID; tên thầy cô và quán đọc từ trang chi tiết (dùng chung cache).
  const items = list.data?.items ?? [];
  const details = useQueries({
    queries: items.map((item) =>
      item.type === 'teacher'
        ? {
            queryKey: teacherKey(schoolId, item.targetId!),
            queryFn: ({ signal }: { signal: AbortSignal }) =>
              campusClient.teacher(schoolId, item.targetId!, undefined, signal),
            staleTime: 5 * 60_000,
          }
        : item.type === 'place'
          ? {
              queryKey: [...placesKey(schoolId), 'detail', item.targetId],
              queryFn: ({ signal }: { signal: AbortSignal }) =>
                campusClient.place(schoolId, item.targetId!, signal),
              staleTime: 5 * 60_000,
            }
          : {
              queryKey: ['noop', item.id],
              queryFn: () => null,
              enabled: false,
            },
    ),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: listsKey(schoolId) });
  const rename = useMutation({
    mutationFn: (name: string) => campusClient.renameList(schoolId, id, name),
    onSuccess: async () => {
      setRenaming(null);
      await invalidate();
    },
    onError: () => toast.error('Chưa đổi tên được.'),
  });
  const removeList = useMutation({
    mutationFn: () => campusClient.deleteList(schoolId, id),
    onSuccess: async () => {
      await invalidate();
      toast.success('Đã xoá danh sách');
      router.push('/lists');
    },
    onError: () => toast.error('Chưa xoá được danh sách.'),
  });
  const removeItem = useMutation({
    mutationFn: (itemId: string) =>
      campusClient.deleteSavedItem(schoolId, id, itemId),
    onSuccess: () => invalidate(),
    onError: () => toast.error('Chưa bỏ được mục này.'),
  });

  if (list.isPending)
    return (
      <>
        <BackBar title="Danh sách" titleId="list-title" fallback="/lists" />
        <Skeleton className="h-40 w-full" />
      </>
    );
  if (list.isError)
    return (
      <>
        <BackBar title="Danh sách" titleId="list-title" fallback="/lists" />
        <CampusError
          error={list.error}
          onRetry={() => void list.refetch()}
          missing="Không tìm thấy danh sách này"
        />
      </>
    );

  return (
    <>
      <BackBar
        title={list.data.name}
        titleId="list-title"
        fallback="/lists"
        action={
          <span className="bar-actions">
            <button
              type="button"
              className="icon-control"
              aria-label="Đổi tên danh sách"
              onClick={() => setRenaming(list.data.name)}
            >
              <PencilSimpleIcon size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-control"
              aria-label="Xoá danh sách"
              onClick={() => setConfirm(true)}
            >
              <TrashIcon size={20} aria-hidden="true" />
            </button>
          </span>
        }
      />
      {renaming !== null && (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (renaming.trim()) rename.mutate(renaming.trim());
          }}
        >
          <label htmlFor={renameId} className="sr-only">
            Tên mới
          </label>
          <input
            id={renameId}
            className="field-input"
            value={renaming}
            maxLength={maxListName}
            autoFocus
            onChange={(event) => setRenaming(event.target.value)}
          />
          <Button type="submit" size="sm" pending={rename.isPending}>
            Lưu
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setRenaming(null)}
          >
            Huỷ
          </Button>
        </form>
      )}
      {items.length === 0 ? (
        <EmptyState
          title="Danh sách trống"
          description="Bấm “Lưu” ở trang thầy cô hoặc quán, hoặc thêm ghim bên dưới."
        />
      ) : (
        <ul className="row-list">
          {items.map((item, index) => {
            const detail = details[index]?.data as
              { name: string } | null | undefined;
            return (
              <li key={item.id} className="saved-row">
                <ItemLink item={item} name={detail?.name} />
                <button
                  type="button"
                  className="icon-control"
                  aria-label="Bỏ khỏi danh sách"
                  disabled={removeItem.isPending}
                  onClick={() => removeItem.mutate(item.id)}
                >
                  <TrashIcon size={18} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <AddPin schoolId={schoolId} listId={id} onAdded={invalidate} />
      {confirm && (
        <ConfirmDialog
          title="Xoá danh sách này?"
          description="Các mục trong danh sách cũng bị xoá. Thầy cô và quán vẫn còn nguyên."
          confirmLabel="Xoá"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            removeList.mutate();
          }}
        />
      )}
    </>
  );
}

function ItemLink({ item, name }: { item: SavedItem; name?: string }) {
  if (item.type === 'pin' && item.coordinates) {
    return (
      <a
        href={directionLinks(item.coordinates).google}
        target="_blank"
        rel="noopener noreferrer"
        className="item-row"
      >
        <span className="item-avatar is-food" aria-hidden="true">
          <MapPinIcon size={22} />
        </span>
        <span className="item-text">
          <strong>{item.label}</strong>
          <span>{item.note ?? 'Ghim của bạn · mở chỉ đường'}</span>
        </span>
      </a>
    );
  }
  const teacher = item.type === 'teacher';
  return (
    <Link
      href={(teacher ? '/teachers/' : '/food/') + item.targetId}
      className="item-row"
    >
      <span
        className={teacher ? 'item-avatar' : 'item-avatar is-food'}
        aria-hidden="true"
      >
        {teacher ? (
          <ChalkboardTeacherIcon size={22} />
        ) : (
          <ForkKnifeIcon size={22} />
        )}
      </span>
      <span className="item-text">
        <strong>{name ?? (teacher ? 'Thầy cô' : 'Quán')}</strong>
        <span>{item.note ?? (teacher ? 'Thầy cô' : 'Quán ăn')}</span>
      </span>
    </Link>
  );
}

function AddPin({
  schoolId,
  listId,
  onAdded,
}: {
  schoolId: string;
  listId: string;
  onAdded: () => Promise<void>;
}) {
  const labelId = useId();
  const placeId = useId();
  const [label, setLabel] = useState('');
  const [where, setWhere] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () =>
      campusClient.addSavedItem(schoolId, listId, {
        type: 'pin',
        label: label.trim(),
        coordinates: parseCoordinates(where)!,
      }),
    onSuccess: async () => {
      setLabel('');
      setWhere('');
      await onAdded();
    },
    onError: () => setError('Chưa thêm được ghim.'),
  });
  return (
    <details className="add-pin">
      <summary>
        <MapPinIcon size={18} aria-hidden="true" /> Thêm ghim riêng
      </summary>
      <form
        className="settings-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!label.trim()) return setError('Đặt tên cho ghim.');
          if (!parseCoordinates(where))
            return setError(
              'Dán toạ độ dạng 10.0341, 105.7835 hoặc link Google Maps.',
            );
          setError(null);
          add.mutate();
        }}
      >
        <div className="field">
          <label htmlFor={labelId} className="field-label">
            Tên ghim
          </label>
          <input
            id={labelId}
            className="field-input"
            value={label}
            maxLength={maxListName}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Ví dụ: Chỗ gửi xe"
          />
        </div>
        <div className="field">
          <label htmlFor={placeId} className="field-label">
            Toạ độ hoặc link bản đồ
          </label>
          <input
            id={placeId}
            className="field-input"
            value={where}
            onChange={(event) => setWhere(event.target.value)}
            placeholder="10.0341, 105.7835"
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="sm" pending={add.isPending}>
          Thêm ghim
        </Button>
      </form>
    </details>
  );
}
