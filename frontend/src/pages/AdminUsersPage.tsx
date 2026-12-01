import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Search, Trash2, UsersRound } from 'lucide-react';
import AdminPortalHeader from '@/components/admin/AdminPortalHeader';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { deleteAdminUser, getAdminUsers, type AdminUserItem } from '@/services/adminService';
import type { AuthenticatedAdminUser } from '@/types/auth';

interface AdminUsersPageProps {
  adminUser: AuthenticatedAdminUser;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
}

export default function AdminUsersPage({ adminUser }: AdminUsersPageProps) {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAdminUsers({ q: appliedSearch, page, limit: 20 });
      setUsers(result.items);
      setTotal(result.total);
      setTotalPages(result.total_pages);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải danh sách người dùng.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSuccessMessage(null);
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    setSuccessMessage(null);
    try {
      const result = await deleteAdminUser(deleteTarget.user_id);
      setDeleteTarget(null);
      setSuccessMessage(result.message);
      if (users.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        await loadUsers();
      }
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : 'Không thể xóa tài khoản lúc này.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <AdminPortalHeader adminUser={adminUser} activePage="users" onRefresh={() => void loadUsers()} refreshing={loading} />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-800">
              <UsersRound className="h-5 w-5" aria-hidden="true" />
              <p className="text-sm font-semibold">Quản lý tài khoản</p>
            </div>
            <h2 className="mt-1 text-xl font-bold">Người dùng ({total})</h2>
            <p className="mt-1 text-sm text-neutral-600">Chỉ hiển thị thông tin cơ bản; mật khẩu, token và hồ sơ riêng tư không được trả về.</p>
            <p className="mt-1 text-sm text-neutral-600">Xóa tài khoản sẽ xóa lịch trình và địa điểm đã lưu. Không thể xóa tài khoản Admin hoặc tài khoản đang đăng nhập.</p>
          </div>
          <form onSubmit={submitSearch} className="flex w-full gap-2 sm:max-w-md">
            <label className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                aria-label="Tìm theo tên hoặc email"
                placeholder="Tìm tên hoặc email"
                className="min-h-[44px] w-full rounded-xl border border-neutral-300 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </label>
            <button type="submit" className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
              Tìm
            </button>
          </form>
        </section>

        <section aria-label="Danh sách người dùng" className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
          {loading ? (
            <div className="space-y-3 p-5" aria-label="Đang tải danh sách người dùng" aria-busy="true">
              {[0, 1, 2, 3, 4].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-neutral-100" />)}
            </div>
          ) : error ? (
            <div className="p-8 text-center" role="alert">
              <p className="font-semibold text-rose-800">{error}</p>
              <button type="button" onClick={() => void loadUsers()} className="mt-3 min-h-[40px] rounded-xl border border-rose-300 px-4 text-sm font-semibold text-rose-800 hover:bg-rose-50">Thử tải lại</button>
            </div>
          ) : users.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-semibold text-neutral-800">Không tìm thấy tài khoản phù hợp.</p>
              {appliedSearch ? <button type="button" onClick={() => { setSearchInput(''); setAppliedSearch(''); setPage(1); }} className="mt-3 min-h-[40px] rounded-xl border border-neutral-300 px-4 text-sm font-medium hover:bg-neutral-50">Xóa tìm kiếm</button> : null}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                  <thead className="bg-neutral-50 text-xs uppercase tracking-wide text-neutral-600">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Tên hiển thị</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Email</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Vai trò</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Trạng thái</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Ngày đăng ký</th>
                      <th scope="col" className="px-5 py-3 text-right font-semibold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {users.map((user) => {
                      const isProtected = user.user_id === adminUser.user_id || user.role.trim().toUpperCase() === 'ADMIN';
                      return (
                        <tr key={user.user_id}>
                          <td className="px-5 py-4 font-medium text-neutral-900">{user.full_name || 'Chưa cập nhật'}</td>
                          <td className="px-5 py-4 text-neutral-700">{user.email}</td>
                          <td className="px-5 py-4"><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-800">{user.role}</span></td>
                          <td className="px-5 py-4 text-neutral-700">{user.status}</td>
                          <td className="px-5 py-4 text-neutral-700">{formatDate(user.created_at)}</td>
                          <td className="px-5 py-4 text-right">
                            <button
                              type="button"
                              disabled={isProtected || deleteBusy}
                              title={isProtected ? 'Không thể xóa tài khoản Admin hoặc tài khoản đang đăng nhập.' : undefined}
                              aria-label={`Xóa tài khoản ${user.full_name || user.email}`}
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(user);
                              }}
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Xóa
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-neutral-200 px-5 py-3 text-sm text-neutral-700">
                  <span>Trang {page} / {totalPages}</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="min-h-[40px] rounded-lg border border-neutral-300 px-3 font-medium disabled:opacity-50">Trước</button>
                    <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="min-h-[40px] rounded-lg border border-neutral-300 px-3 font-medium disabled:opacity-50">Sau</button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      </main>
      {successMessage ? (
        <div role="status" className="fixed bottom-5 right-5 z-40 max-w-md rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-lg">
          {successMessage}
        </div>
      ) : null}
      {deleteTarget ? (
        <ConfirmDeleteModal
          title="Xóa tài khoản người dùng?"
          description={`Bạn sắp xóa vĩnh viễn tài khoản “${deleteTarget.full_name || 'Chưa cập nhật'}” (${deleteTarget.email}). Lịch trình, địa điểm yêu thích, bộ sưu tập và OTP của tài khoản cũng sẽ bị xóa. Thao tác này không thể hoàn tác.`}
          confirmLabel="Xóa tài khoản"
          confirmingLabel="Đang xóa tài khoản…"
          busy={deleteBusy}
          error={deleteError}
          onCancel={() => {
            if (!deleteBusy) {
              setDeleteTarget(null);
              setDeleteError(null);
            }
          }}
          onConfirm={confirmDeleteUser}
        />
      ) : null}
    </div>
  );
}
