import { type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { getAccessToken, getMe } from '@/services/auth';
import {
  type AdminGuardState,
  type AuthenticatedAdminUser,
  resolveAdminGuardState,
} from '@/types/auth';

interface AdminRouteGuardProps {
  children: (adminUser: AuthenticatedAdminUser) => ReactNode;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled AdminGuardState variant: ${String(value)}`);
}

export default function AdminRouteGuard({ children }: AdminRouteGuardProps) {
  const [guardState, setGuardState] = useState<AdminGuardState>(() =>
    getAccessToken() ? { status: 'loading' } : { status: 'unauthenticated' },
  );

  useEffect(() => {
    let active = true;

    async function verifyAdminSession(): Promise<void> {
      if (!getAccessToken()) {
        setGuardState({ status: 'unauthenticated' });
        return;
      }
      setGuardState({ status: 'loading' });
      try {
        const user = await getMe();
        if (!active) return;
        setGuardState(resolveAdminGuardState(user));
      } catch {
        if (!active) return;
        setGuardState({ status: 'unauthenticated' });
      }
    }

    void verifyAdminSession();

    const handleAuthChange = () => {
      void verifyAdminSession();
    };
    window.addEventListener('auth-change', handleAuthChange);
    return () => {
      active = false;
      window.removeEventListener('auth-change', handleAuthChange);
    };
  }, []);

  switch (guardState.status) {
    case 'loading':
      return (
        <main className="min-h-screen bg-[#F5F5F7] px-4 py-12">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="h-10 w-64 animate-pulse rounded-full bg-neutral-200" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-24 animate-pulse rounded-[22px] bg-white p-5 ring-1 ring-black/[0.045]" />
              ))}
            </div>
            <div className="h-72 animate-pulse rounded-[24px] bg-white ring-1 ring-black/[0.045]" />
          </div>
        </main>
      );

    case 'unauthenticated':
      return <Navigate to="/explore" replace />;

    case 'forbidden':
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#F5F5F7] px-4 py-10">
          <section
            role="alert"
            aria-labelledby="admin-forbidden-title"
            className="w-full max-w-lg rounded-[28px] bg-white p-6 text-center ring-1 ring-black/[0.06] shadow-[0_20px_50px_rgba(0,0,0,0.08)] sm:p-8"
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              Không có quyền truy cập
            </p>
            <h1 id="admin-forbidden-title" className="mt-2 text-xl font-bold tracking-tight text-[#1D1D1F]">
              Tài khoản chưa được cấp quyền Quản trị
            </h1>
            <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
              Tài khoản <strong className="text-[#1D1D1F]">{guardState.email}</strong> hiện đang ở vai trò{' '}
              <span className="inline-block rounded-full bg-[#F5F5F7] px-2.5 py-0.5 font-mono text-xs font-semibold text-neutral-800">
                {guardState.role}
              </span>
              . Trang quản trị chỉ dành cho tài khoản có quyền{' '}
              <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-800">
                ADMIN
              </span>
              .
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <Link
                to="/explore"
                className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-[#1D1D1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
              >
                Quay về Khám phá
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-black/[0.045] px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-black/[0.08] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-800"
              >
                Trang chủ
              </Link>
            </div>
          </section>
        </main>
      );

    case 'authorized':
      return <>{children(guardState.user)}</>;

    default:
      return assertNever(guardState);
  }
}
