import { API_BASE_URL } from '../lib/api';

export const ACCOUNT_LOCKED_EVENT = 'greentrip:account-locked';
export const ACCOUNT_DELETED_EVENT = 'greentrip:account-deleted';

let installed = false;

function isAuthPublicEndpoint(url: string): boolean {
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/signup') ||
    url.includes('/auth/google') ||
    url.includes('/auth/check-email') ||
    url.includes('/auth/verify-otp') ||
    url.includes('/auth/forgot-password') ||
    url.includes('/auth/reset-password')
  );
}

function hasStoredSession(): boolean {
  if (typeof localStorage === 'undefined' || typeof sessionStorage === 'undefined') {
    return false;
  }
  return Boolean(localStorage.getItem('access_token') || sessionStorage.getItem('access_token'));
}

function isLockedMessage(detail: string): boolean {
  const lower = detail.toLowerCase();
  return (
    lower.includes('bị khóa') ||
    lower.includes('không ở trạng thái hoạt động') ||
    lower.includes('locked') ||
    lower.includes('inactive') ||
    lower.includes('disabled') ||
    lower.includes('suspended')
  );
}

function isDeletedAccountMessage(detail: string): boolean {
  const lower = detail.toLowerCase();
  return (
    lower.includes('không tồn tại') ||
    lower.includes('đã thu hồi') ||
    lower.includes('not found')
  );
}

export function installAuthSessionInterceptor(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  installed = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await originalFetch(input, init);
    try {
      const requestUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (
        (response.status === 401 || response.status === 403) &&
        requestUrl.includes(API_BASE_URL) &&
        !isAuthPublicEndpoint(requestUrl) &&
        hasStoredSession()
      ) {
        const cloned = response.clone();
        const body = (await cloned.json().catch(() => null)) as { detail?: unknown } | null;
        const detail = typeof body?.detail === 'string' ? body.detail : '';

        if (response.status === 403 && isLockedMessage(detail)) {
          window.dispatchEvent(
            new CustomEvent(ACCOUNT_LOCKED_EVENT, {
              detail: { message: detail || 'Tài khoản của bạn đã bị khóa bởi quản trị viên.' },
            }),
          );
        } else if (response.status === 401 && isDeletedAccountMessage(detail)) {
          window.dispatchEvent(
            new CustomEvent(ACCOUNT_DELETED_EVENT, {
              detail: { message: detail || 'Tài khoản không còn tồn tại hoặc đã bị xóa.' },
            }),
          );
        }
      }
    } catch {
      // Never break the underlying fetch response if inspection fails
    }
    return response;
  };
}
