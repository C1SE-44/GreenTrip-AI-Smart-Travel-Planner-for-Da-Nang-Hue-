export type AuthoritativeCatalogStatus = 'complete' | 'incomplete' | 'unavailable';

export type SamplePoiStatus = 'active' | 'inactive' | 'missing' | 'unknown';

export interface SamplePoiCheckTarget {
  id: string;
  name?: string;
  role?: 'stop' | 'stay';
  isActive?: boolean;
}

export interface SamplePoiIssue {
  id: string;
  name: string;
  role: 'stop' | 'stay';
  status: 'inactive' | 'missing';
}

export interface SamplePoiCatalogContext {
  status: AuthoritativeCatalogStatus;
  activeIds?: Iterable<string>;
  inactiveIds?: Iterable<string>;
}

export interface SamplePoiAssessment {
  catalogStatus: AuthoritativeCatalogStatus;
  verificationStatus: 'verified' | 'has_unavailable_pois' | 'unverified';
  canSave: boolean;
  inactivePoiIds: string[];
  missingPoiIds: string[];
  issues: SamplePoiIssue[];
  warning: string | null;
}

export interface CatalogPaginationInfo {
  total?: number;
  total_pages?: number;
  has_next?: boolean;
}

export function detectCatalogStatus(input: {
  pagination?: CatalogPaginationInfo | null;
  loadedCount: number;
  hasActiveFilters?: boolean;
  hasError?: boolean;
  isLoading?: boolean;
}): AuthoritativeCatalogStatus {
  if (input.isLoading || input.hasError) {
    return 'unavailable';
  }
  const pagination = input.pagination;
  if (!pagination) {
    return input.loadedCount > 0 ? 'incomplete' : 'unavailable';
  }
  const total = pagination.total;
  if (input.loadedCount === 0 && typeof total === 'number' && total > 0) {
    return 'unavailable';
  }
  if (input.loadedCount === 0 && total === undefined) {
    return 'unavailable';
  }
  if (
    input.hasActiveFilters
    || pagination.has_next === true
    || (typeof pagination.total_pages === 'number' && pagination.total_pages > 1)
    || (typeof total === 'number' && input.loadedCount < total)
  ) {
    return 'incomplete';
  }
  return 'complete';
}

export function assessSamplePoiAvailability(
  targets: readonly SamplePoiCheckTarget[],
  catalog?: SamplePoiCatalogContext,
): SamplePoiAssessment {
  const catalogStatus: AuthoritativeCatalogStatus = catalog?.status ?? 'unavailable';
  const activeSet = new Set<string>(catalog?.activeIds ?? []);
  const inactiveSet = new Set<string>(catalog?.inactiveIds ?? []);

  const issues: SamplePoiIssue[] = [];
  const inactivePoiIds: string[] = [];
  const missingPoiIds: string[] = [];
  let hasUnknown = false;

  const seenIds = new Set<string>();
  for (const target of targets) {
    const id = String(target.id || '').trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const name = target.name?.trim() || id;
    const role = target.role ?? 'stop';

    if (target.isActive === false || inactiveSet.has(id)) {
      inactivePoiIds.push(id);
      issues.push({ id, name, role, status: 'inactive' });
      continue;
    }

    if (catalogStatus === 'complete') {
      if (!activeSet.has(id)) {
        missingPoiIds.push(id);
        issues.push({ id, name, role, status: 'missing' });
      }
      continue;
    }

    if (!activeSet.has(id)) {
      hasUnknown = true;
    }
  }

  if (issues.length > 0) {
    const sampleNames = issues
      .slice(0, 3)
      .map((issue) => issue.name)
      .join(', ');
    const moreSuffix = issues.length > 3 ? ` và ${issues.length - 3} điểm khác` : '';
    return {
      catalogStatus,
      verificationStatus: 'has_unavailable_pois',
      canSave: false,
      inactivePoiIds,
      missingPoiIds,
      issues,
      warning: `Lịch mẫu có ${issues.length} địa điểm đã tạm ngừng hoạt động hoặc không còn trong danh mục (${sampleNames}${moreSuffix}). Không thể lưu gói này khi còn địa điểm không khả dụng.`,
    };
  }

  if (hasUnknown) {
    const warning = catalogStatus === 'incomplete'
      ? 'Danh mục POI hiện chỉ tải một phần hoặc đang lọc nên chưa thể xác minh toàn bộ điểm dừng; hệ thống sẽ kiểm tra lại khi lưu.'
      : 'Chưa thể đối chiếu trạng thái hoạt động của các điểm dừng do danh mục POI chưa sẵn sàng; hệ thống sẽ kiểm tra lại khi lưu.';
    return {
      catalogStatus,
      verificationStatus: 'unverified',
      canSave: true,
      inactivePoiIds,
      missingPoiIds,
      issues,
      warning,
    };
  }

  return {
    catalogStatus,
    verificationStatus: 'verified',
    canSave: true,
    inactivePoiIds,
    missingPoiIds,
    issues,
    warning: null,
  };
}
