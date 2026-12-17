import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import { clearAuthSession, getAccessToken, getMe } from '@/services/auth';
import {
  ACCOUNT_DELETED_EVENT,
  ACCOUNT_LOCKED_EVENT,
  installAuthSessionInterceptor,
} from '@/services/authSessionGuard';

export default function AccountStatusGuard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const lastCheckAtRef = useRef<number>(0);

  useEffect(() => {
    installAuthSessionInterceptor();
  }, []);

  const verifyCurrentSession = useCallback(() => {
    if (!getAccessToken() || lockedMessage) return;
    const now = Date.now();
    if (now - lastCheckAtRef.current < 1500) return;
    lastCheckAtRef.current = now;
    void getMe().catch(() => {
      // Interceptor handles 403 ACCOUNT_LOCKED and 401 ACCOUNT_DELETED
    });
  }, [lockedMessage]);

  useEffect(() => {
    verifyCurrentSession();
  }, [location.pathname, location.search, verifyCurrentSession]);

  useEffect(() => {
    const onFocus = () => verifyCurrentSession();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifyCurrentSession();
      }
    };
    const onLocked = (event: Event) => {
      const custom = event as CustomEvent<{ message?: string }>;
      setLockedMessage(
        custom.detail?.message || 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
      );
    };
    const onDeleted = () => {
      clearAuthSession();
      navigate('/login', { replace: true });
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener(ACCOUNT_LOCKED_EVENT, onLocked);
    window.addEventListener(ACCOUNT_DELETED_EVENT, onDeleted);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener(ACCOUNT_LOCKED_EVENT, onLocked);
      window.removeEventListener(ACCOUNT_DELETED_EVENT, onDeleted);
    };
  }, [navigate, verifyCurrentSession]);

  const handleConfirmLockedLogout = () => {
    clearAuthSession();
    setLockedMessage(null);
    navigate('/', { replace: true });
  };

  if (!lockedMessage) return null;

  return (
    <AppModalShell
      onClose={handleConfirmLockedLogout}
      title="Tài khoản đã bị khóa"
      titleId="account-locked-title"
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end">
          <AppPillButton
            type="button"
            variant="primary"
            size="md"
            onClick={handleConfirmLockedLogout}
          >
            OK
          </AppPillButton>
        </div>
      }
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <Lock size={18} aria-hidden="true" />
        </div>
        <p className="text-sm leading-relaxed text-neutral-700">{lockedMessage}</p>
      </div>
    </AppModalShell>
  );
}
