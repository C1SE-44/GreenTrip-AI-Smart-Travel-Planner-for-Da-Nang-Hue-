export interface FetchTripPdfOptions {
  apiBaseUrl: string;
  token: string | null;
  fallbackTitle?: string;
  fetchImpl?: typeof fetch;
}

export interface TripPdfDownloadResult {
  blob: Blob;
  filename: string;
}

const UNSAFE_FILENAME_CHARS_RE = /[<>:"/\\|?*]+/g;

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? '_' : value[i];
  }
  return out;
}

function sanitizeDownloadFilename(candidate: string): string {
  const cleaned = stripControlChars(candidate)
    .replace(UNSAFE_FILENAME_CHARS_RE, '_')
    .replace(/[\s_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  const base = cleaned || 'GreenTrip_Itinerary.pdf';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function extractPdfFilename(
  contentDisposition: string | null | undefined,
  fallbackTitle?: string,
): string {
  if (contentDisposition) {
    // Prefer RFC 5987 UTF-8 filename* when present
    const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
        if (decoded) return sanitizeDownloadFilename(decoded);
      } catch {
        // Fall back to ASCII filename= below
      }
    }

    const asciiMatch = contentDisposition.match(/filename\s*=\s*"([^"\r\n]+)"|filename\s*=\s*([^;\r\n]+)/i);
    const rawAscii = (asciiMatch?.[1] || asciiMatch?.[2] || '').trim();
    if (rawAscii) {
      return sanitizeDownloadFilename(rawAscii);
    }
  }

  const cleanFallback = (fallbackTitle || '')
    .replace(UNSAFE_FILENAME_CHARS_RE, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 80);
  return sanitizeDownloadFilename(`GreenTrip_${cleanFallback || 'Itinerary'}.pdf`);
}

async function readErrorDetail(response: Response): Promise<string | null> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) return null;
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail.trim();
    if (body.detail && typeof body.detail === 'object' && 'message' in body.detail) {
      const msg = (body.detail as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) return msg.trim();
    }
  } catch {
    // Ignore non-JSON error payloads
  }
  return null;
}

export async function fetchTripPdfBlob(
  tripId: string,
  options: FetchTripPdfOptions,
): Promise<TripPdfDownloadResult> {
  const normalizedTripId = tripId.trim();
  if (!normalizedTripId) {
    throw new Error('Không xác định được mã chuyến đi để xuất PDF.');
  }
  if (!options.token) {
    throw new Error('Vui lòng đăng nhập để xuất lịch trình PDF.');
  }

  const baseUrl = options.apiBaseUrl.replace(/\/$/, '');
  const url = `${baseUrl}/my-trips/${encodeURIComponent(normalizedTripId)}/export`;
  const fetchFn = options.fetchImpl ?? fetch;

  const response = await fetchFn(url, {
    method: 'GET',
    headers: {
      Accept: 'application/pdf',
      Authorization: `Bearer ${options.token}`,
    },
  });

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    if (response.status === 401) {
      throw new Error(detail || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xuất PDF.');
    }
    if (response.status === 403) {
      throw new Error(detail || 'Bạn không có quyền xuất PDF cho chuyến đi này.');
    }
    if (response.status === 404) {
      throw new Error(detail || 'Chuyến đi chưa được lưu trên máy chủ nên chưa thể xuất PDF.');
    }
    throw new Error(detail || `Không thể xuất lịch trình PDF (mã lỗi ${response.status}).`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/pdf')) {
    throw new Error('Máy chủ không trả về tệp PDF hợp lệ.');
  }

  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new Error('Tệp PDF trống. Vui lòng thử lại.');
  }

  const filename = extractPdfFilename(
    response.headers.get('content-disposition'),
    options.fallbackTitle,
  );
  return { blob, filename };
}

export function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ tải tệp trực tiếp.');
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = sanitizeDownloadFilename(filename);
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
