'use client';

import {
  CheckCircleIcon,
  FlagIcon,
  GraduationCapIcon,
  MapTrifoldIcon,
  SlidersHorizontalIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  useActingAccount,
  useAdminAccess,
  useManagementScopes,
} from '@/features/auth';
import type { ManagedGroup } from '@/shared/api/p1-client';
import { Avatar, Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { AdminOverview } from './admin-views';
import { queueHref } from './moderation/model';

/** Nhãn cho những quyền admin hay hỏi; quyền khác hiện theo số lượng. */
const flagLabels: Record<string, string> = {
  ADMINISTRATOR: 'Toàn quyền',
  MANAGE_SCHOOL_SETTINGS: 'Cài đặt trường',
  MODERATE_REPORTS: 'Kiểm duyệt báo cáo',
  SANCTION_USERS: 'Xử lý vi phạm',
  VIEW_ANONYMOUS_AUTHOR: 'Xem tác giả ẩn danh',
  MANAGE_CAMPUS_DATA: 'Dữ liệu Campus',
  MODERATE_PLACES: 'Duyệt quán',
  POST_OFFICIAL_NEWS: 'Đăng tin chính thức',
  GRANT_BADGES: 'Trao huy hiệu',
  MANAGE_CHILD_GROUPS: 'Quản lý nhóm con',
  MANAGE_GROUP: 'Cài đặt nhóm',
  MANAGE_ROLES: 'Vai và quyền',
  MANAGE_SPACES: 'Không gian',
  MANAGE_TAGS: 'Tag',
  MANAGE_POSTS: 'Quản lý bài',
  MANAGE_COMMENTS: 'Quản lý bình luận',
  APPROVE_JOIN_REQUESTS: 'Duyệt thành viên',
  INVITE_MEMBERS: 'Mời thành viên',
  KICK_MEMBERS: 'Mời ra khỏi nhóm',
  BAN_MEMBERS: 'Cấm thành viên',
  TIMEOUT_MEMBERS: 'Hạn chế tương tác',
  VIEW_AUDIT_LOG: 'Xem nhật ký',
  PIN_POSTS: 'Ghim bài',
};
const groupTypeLabels: Record<string, string> = {
  school: 'Trường',
  grade: 'Khối',
  class: 'Lớp',
  club: 'CLB',
  custom: 'Nhóm',
};
const accountTypeLabels: Record<string, string> = {
  school_page: 'Trang trường',
  group_page: 'Trang nhóm, lớp',
  confession_page: 'Trang confession',
  personal: 'Tài khoản',
};
const roleLabels: Record<string, string> = {
  owner: 'Chủ trang',
  admin: 'Quản trị trang',
  editor: 'Biên tập',
};

/** `/admin`: admin hệ thống thấy tổng quan, người khác vào thẳng phần của mình. */
export function AdminHome() {
  const { access } = useAdminAccess();
  return access.system ? <AdminOverview /> : <ManageView />;
}

function Flags({ group }: { group: ManagedGroup }) {
  const known = group.flags.filter((flag) => flagLabels[flag]);
  return (
    <ul className="manage-flags" aria-label="Quyền của bạn">
      {known.map((flag) => (
        <li key={flag} className="badge">
          {flagLabels[flag]}
        </li>
      ))}
    </ul>
  );
}

/** "Quản lý của tôi": trang mình đăng thay được, trường và nhóm mình quản lý (F10). */
export function ManageView() {
  const scopes = useManagementScopes();
  const { access } = useAdminAccess();
  const { acting, setActing } = useActingAccount();

  return (
    <>
      <header className="admin-page-head">
        <h1>Quản lý của tôi</h1>
        <p>
          Những trang, trường và nhóm bạn đang quản lý. Chọn một trang để đăng
          bài dưới tên trang đó; muốn đổi lại thì bấm “Dùng tên của tôi”.
        </p>
      </header>
      {scopes.isError ? (
        <ErrorState
          title="Chưa tải được phạm vi quản lý"
          description="Kiểm tra kết nối rồi thử lại."
          action={
            <Button variant="secondary" onClick={() => void scopes.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : scopes.isPending ? (
        <div className="settings-loading">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="manage-sections">
          <section aria-labelledby="manage-accounts">
            <h2 id="manage-accounts" className="admin-section-title">
              Đăng với tư cách
            </h2>
            {access.accounts.length === 0 ? (
              <p className="setting-description">
                Bạn chưa quản lý trang nào. Chủ trang thêm bạn làm người quản lý
                thì trang sẽ hiện ở đây.
              </p>
            ) : (
              <ul className="manage-list">
                <li data-active={acting ? undefined : true}>
                  <UserCircleIcon size={40} aria-hidden="true" />
                  <div className="manage-text">
                    <p className="manage-name">Tên của tôi</p>
                    <p className="setting-description">
                      Bài viết hiện tên tài khoản cá nhân.
                    </p>
                  </div>
                  {acting ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setActing(null);
                        toast.success('Đã chuyển về tên của bạn.');
                      }}
                    >
                      Dùng tên của tôi
                    </Button>
                  ) : (
                    <span className="badge badge-accent">
                      <CheckCircleIcon size={12} aria-hidden="true" /> Đang dùng
                    </span>
                  )}
                </li>
                {access.accounts.map((page) => {
                  const active = acting?.id === page.id;
                  return (
                    <li key={page.id} data-active={active ? true : undefined}>
                      <Avatar name={page.name} />
                      <div className="manage-text">
                        <p className="manage-name">{page.name}</p>
                        <p className="setting-description">
                          {accountTypeLabels[page.type] ?? page.type} ·{' '}
                          {roleLabels[page.role] ?? page.role}
                        </p>
                      </div>
                      {active ? (
                        <span className="badge badge-accent">
                          <CheckCircleIcon size={12} aria-hidden="true" /> Đang
                          dùng
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => {
                            setActing(page.id);
                            toast.success(
                              'Bài viết mới sẽ đăng dưới tên ' +
                                page.name +
                                '.',
                            );
                          }}
                        >
                          Đăng với tư cách này
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {(scopes.data?.schools.length ?? 0) > 0 && (
            <section aria-labelledby="manage-schools">
              <h2 id="manage-schools" className="admin-section-title">
                Trường
              </h2>
              <ul className="manage-list">
                {scopes.data!.schools.map((school) => (
                  <li key={school.id}>
                    <GraduationCapIcon size={32} aria-hidden="true" />
                    <div className="manage-text">
                      <p className="manage-name">{school.name}</p>
                      <Flags group={school} />
                    </div>
                    {access.moderation.some(({ id }) => id === school.id) && (
                      <ProgressLink
                        className="inline-action"
                        href={queueHref({
                          tier: 'school',
                          scopeId: school.id,
                        })}
                      >
                        <FlagIcon size={16} aria-hidden="true" /> Kiểm duyệt
                      </ProgressLink>
                    )}
                    {access.campus.some(({ id }) => id === school.id) && (
                      <ProgressLink
                        className="inline-action"
                        href={'/admin/school/' + school.id + '/places'}
                      >
                        <MapTrifoldIcon size={16} aria-hidden="true" /> Quán và
                        bản đồ
                      </ProgressLink>
                    )}
                    {access.schoolSettings.some(
                      ({ id }) => id === school.id,
                    ) && (
                      <ProgressLink
                        className="inline-action"
                        href={'/admin/school/' + school.id + '/settings'}
                      >
                        <SlidersHorizontalIcon size={16} aria-hidden="true" />{' '}
                        Cài đặt trường
                      </ProgressLink>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(scopes.data?.groups.length ?? 0) > 0 && (
            <section aria-labelledby="manage-groups">
              <h2 id="manage-groups" className="admin-section-title">
                Nhóm
              </h2>
              <ul className="manage-list">
                {scopes.data!.groups.map((group) => (
                  <li key={group.id}>
                    <UsersThreeIcon size={32} aria-hidden="true" />
                    <div className="manage-text">
                      <p className="manage-name">
                        {group.name}{' '}
                        <span className="badge">
                          {groupTypeLabels[group.type] ?? group.type}
                        </span>
                      </p>
                      <Flags group={group} />
                    </div>
                    {access.groupModeration.some(
                      ({ id }) => id === group.id,
                    ) && (
                      <ProgressLink
                        className="inline-action"
                        href={queueHref({ tier: 'group', scopeId: group.id })}
                      >
                        <FlagIcon size={16} aria-hidden="true" /> Kiểm duyệt
                      </ProgressLink>
                    )}
                    {access.groupSettings.some(({ id }) => id === group.id) && (
                      <ProgressLink
                        className="inline-action"
                        href={'/admin/group/' + group.id + '/settings'}
                      >
                        <SlidersHorizontalIcon size={16} aria-hidden="true" />{' '}
                        Cài đặt nhóm
                      </ProgressLink>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!access.accounts.length &&
            !scopes.data?.schools.length &&
            !scopes.data?.groups.length && (
              <EmptyState
                title="Bạn chưa quản lý trường, nhóm hay trang nào"
                description="Khi được giao vai quản lý, mục tương ứng sẽ hiện ở đây."
              />
            )}
        </div>
      )}
    </>
  );
}
