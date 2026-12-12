'use client';

import {
  BookmarkSimpleIcon,
  CaretRightIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { campusClient } from '@/features/auth';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import { listsKey, maxListName } from './save-to-list';
import { BackBar, CampusError, SchoolGate } from './use-school';

/** Danh sách lưu riêng của bạn: thầy cô, quán và ghim tự đặt. */
export function SavedLists() {
  return (
    <main className="page" aria-labelledby="lists-title">
      <BackBar
        title="Danh sách của tôi"
        titleId="lists-title"
        fallback="/explore"
      />
      <SchoolGate>{(schoolId) => <Lists schoolId={schoolId} />}</SchoolGate>
    </main>
  );
}

function Lists({ schoolId }: { schoolId: string }) {
  const nameId = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const lists = useQuery({
    queryKey: listsKey(schoolId),
    queryFn: ({ signal }) =>
      campusClient.savedLists(schoolId, undefined, signal),
  });
  const create = useMutation({
    mutationFn: (value: string) => campusClient.createList(schoolId, value),
    onSuccess: async () => {
      setName('');
      await queryClient.invalidateQueries({ queryKey: listsKey(schoolId) });
    },
    onError: () => toast.error('Chưa tạo được danh sách.'),
  });

  return (
    <>
      <p className="page-hint">Chỉ mình bạn xem được các danh sách này.</p>
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) create.mutate(name.trim());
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
          placeholder="Ví dụ: Quán ăn sáng, Ôn thi Hoá"
        />
        <Button
          type="submit"
          size="sm"
          pending={create.isPending}
          disabled={!name.trim()}
          icon={<PlusIcon size={16} aria-hidden="true" />}
        >
          Tạo
        </Button>
      </form>
      {lists.isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : lists.isError ? (
        <CampusError
          error={lists.error}
          onRetry={() => void lists.refetch()}
          missing="Chưa có danh sách lưu"
        />
      ) : lists.data.length === 0 ? (
        <EmptyState
          icon={<BookmarkSimpleIcon size={28} aria-hidden="true" />}
          title="Chưa có danh sách nào"
          description="Bấm “Lưu” ở trang thầy cô hoặc quán để gom lại một chỗ."
        />
      ) : (
        <ul className="row-list">
          {lists.data.map((list) => (
            <li key={list.id}>
              <Link href={'/lists/' + list.id} className="item-row">
                <span className="item-avatar is-food" aria-hidden="true">
                  <BookmarkSimpleIcon size={22} />
                </span>
                <span className="item-text">
                  <strong>{list.name}</strong>
                </span>
                <CaretRightIcon size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
