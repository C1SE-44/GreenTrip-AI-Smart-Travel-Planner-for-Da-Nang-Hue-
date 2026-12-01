export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  '/api'
).replace(/\/$/, '');

export const IS_DEVELOPMENT = import.meta.env.DEV;
export const DEFAULT_API_TIMEOUT_MS = 20_000;

export type ApiErrorCode =
  | 'TIMEOUT'
  | 'ABORTED'
  | 'NETWORK'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'VALIDATION'
  | 'SERVER'
  | 'UNKNOWN';

export interface ApiError extends Error {
  status?: number;
  detail?: string;
  code?: ApiErrorCode;
  requestId?: string;
}

export interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
  idempotencyKey?: string;
}

function classifyHttpStatus(status: number): ApiErrorCode {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 422) return 'VALIDATION';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'SERVER';
  return 'UNKNOWN';
}

export async function fetchJson<T>(path: string, init?: FetchJsonOptions): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const token =
    typeof localStorage !== 'undefined' && typeof sessionStorage !== 'undefined'
      ? localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
      : null;

  const { timeoutMs = DEFAULT_API_TIMEOUT_MS, idempotencyKey, signal: externalSignal, ...requestInit } = init ?? {};
  const headers = new Headers(requestInit.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (idempotencyKey && !headers.has('X-Idempotency-Key')) {
    headers.set('X-Idempotency-Key', idempotencyKey);
  }

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  let response: Response;
  try {
    response = await fetch(url, {
      ...requestInit,
      headers,
      signal: controller.signal,
    });
  } catch (rawError) {
    if (timedOut) {
      const error = new Error('Yêu cầu quá thời gian chờ. Vui lòng thử lại.') as ApiError;
      error.code = 'TIMEOUT';
      throw error;
    }
    if (externalSignal?.aborted || (rawError instanceof Error && rawError.name === 'AbortError')) {
      const error = new Error('Yêu cầu đã bị hủy.') as ApiError;
      error.name = 'AbortError';
      error.code = 'ABORTED';
      throw error;
    }
    const error = new Error('Không thể kết nối đến máy chủ. Kiểm tra mạng và thử lại.') as ApiError;
    error.code = 'NETWORK';
    throw error;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }

  if (!response.ok) {
    let detail: string | undefined;
    let requestId = response.headers?.get?.('X-Request-ID') || undefined;
    try {
      const body = await response.json() as { detail?: unknown; request_id?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
      else if (Array.isArray(body.detail)) {
        detail = body.detail
          .map((item) => item && typeof item === 'object' && 'msg' in item ? String(item.msg) : '')
          .filter(Boolean)
          .join(' ');
      }
      if (!requestId && typeof body.request_id === 'string') {
        requestId = body.request_id;
      }
    } catch {
      // Keep the status-based fallback when the server doesn't return JSON.
    }
    const error = new Error(detail || `Request failed with status ${response.status}`) as ApiError;
    error.status = response.status;
    error.detail = detail;
    error.code = classifyHttpStatus(response.status);
    if (requestId) error.requestId = requestId;
    throw error;
  }

  return (await response.json()) as T;
}
