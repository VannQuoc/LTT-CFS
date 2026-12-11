'use client';

import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { p1Client } from '@/features/auth';
import { FeedItem, noteColors, PostSkeleton } from '@/features/feed';
import type { PostItem } from '@/shared/api/p1-client';
import { Avatar, Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';

const debounceMs = 300;
const searchable = (q: string) => /[\p{L}\p{N}]/u.test(q) && q.length <= 200;

/** Tìm người và bài (có dấu, không dấu, gần đúng) qua hai tuyến gọi song song. */
export function SearchView() {
  const params = useSearchParams();
  const router = useRouter();
  const inputId = useId();
  const initial = params.get('q') ?? '';
  const [text, setText] = useState(initial);
  const [q, setQ] = useState(initial.trim());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = text.trim();
      setQ(next);
      router.replace(
        next ? '/search?q=' + encodeURIComponent(next) : '/search',
        { scroll: false },
      );
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [text, router]);

  const enabled = searchable(q);
  const accounts = useQuery({
    queryKey: ['search', 'accounts', q],
    queryFn: ({ signal }) => p1Client.searchAccounts(q, signal),
    enabled,
  });
  const posts = useQuery({
    queryKey: ['search', 'posts', q],
    queryFn: async ({ signal }) =>
      (await p1Client.searchPosts(q, signal)).map(
        (item) => ({ ...item, mine: false }) as PostItem,
      ),
    enabled,
  });
  const postItems = posts.data ?? [];
  const colors = noteColors(postItems);

  return (
    <main className="page" aria-labelledby="search-title">
      <h1 id="search-title" className="sr-only">
        Tìm kiếm
      </h1>
      <form
        role="search"
        className="search-box"
        onSubmit={(event) => {
          event.preventDefault();
          setQ(text.trim());
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Tìm người, bài viết, hashtag
        </label>
        <MagnifyingGlassIcon size={20} aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          value={text}
          autoFocus
          enterKeyHint="search"
          maxLength={200}
          placeholder="Tìm người, bài viết, #hashtag"
          onChange={(event) => setText(event.target.value)}
        />
        {text && (
          <button
            type="button"
            className="icon-control"
            aria-label="Xoá từ khoá"
            onClick={() => setText('')}
          >
            <XIcon size={18} aria-hidden="true" />
          </button>
        )}
      </form>

      {!enabled && (
        <EmptyState
          icon={<MagnifyingGlassIcon size={24} aria-hidden="true" />}
          title="Tìm trong LTT CFS"
          description="Gõ tên bạn bè, nội dung bài hay hashtag. Không cần gõ dấu."
        />
      )}

      {enabled && (
        <>
          <section aria-labelledby="search-people">
            <h2 id="search-people" className="section-title">
              Mọi người
            </h2>
            {accounts.isPending && <Skeleton className="h-14 w-full" />}
            {accounts.isError && (
              <p className="list-retry">
                Chưa tìm được người.{' '}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void accounts.refetch()}
                >
                  Thử lại
                </Button>
              </p>
            )}
            {accounts.data?.length === 0 && (
              <p className="aside-muted">Không có ai khớp “{q}”.</p>
            )}
            <ul className="people-list">
              {accounts.data?.map((person) => (
                <li key={person.id}>
                  <Link
                    href={'/u/' + encodeURIComponent(person.handle)}
                    className="person-row"
                  >
                    <Avatar name={person.displayName} />
                    <span>
                      <strong>{person.displayName}</strong>
                      <span>@{person.handle}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="search-posts">
            <h2 id="search-posts" className="section-title">
              Bài viết
            </h2>
            {posts.isPending && <PostSkeleton />}
            {posts.isError && (
              <ErrorState
                title="Chưa tìm được bài viết"
                action={
                  <Button
                    variant="secondary"
                    onClick={() => void posts.refetch()}
                  >
                    Thử lại
                  </Button>
                }
              />
            )}
            {posts.data?.length === 0 && (
              <p className="aside-muted">Không có bài nào khớp “{q}”.</p>
            )}
            <div className="post-list">
              {postItems.map((item) => (
                <FeedItem
                  key={item.id}
                  item={item}
                  colorIndex={colors.get(item.id) ?? 0}
                  headingLevel="h3"
                />
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
