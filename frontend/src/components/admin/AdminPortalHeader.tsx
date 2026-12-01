import { LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { clearAuthSession } from '@/services/auth';
import type { AuthenticatedAdminUser } from '@/types/auth';

interface AdminPortalHeaderProps {
  adminUser: AuthenticatedAdminUser;
  activePage: 'destinations' | 'users';
  onRefresh?: () => void;
  refreshing?: boolean;
}

export default function AdminPortalHeader({
  adminUser,
  activePage,
  onRefresh,
  refreshing = false,
}: AdminPortalHeaderProps) {
  const navigate = useNavigate();
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-[40px] items-center rounded-xl px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
      isActive ? 'bg-emerald-50 text-emerald-900' : 'text-neutral-700 hover:bg-neutral-100'
    }`;

  const handleLogout = () => {
    clearAuthSession();
    navigate('/login', { replace: true });
  };

  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-neutral-900 sm:text-lg">GreenTrip AI Admin</h1>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                {adminUser.role}
              </span>
            </div>
            <p className="truncate text-xs text-neutral-600">{adminUser.email}</p>
          </div>
        </div>
        <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-1">
          <NavLink to="/admin/users" end className={linkClass} aria-current={activePage === 'users' ? 'page' : undefined}>
            Users
          </NavLink>
          <NavLink to="/admin/destinations" end className={linkClass} aria-current={activePage === 'destinations' ? 'page' : undefined}>
            Destinations
          </NavLink>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Làm mới
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
