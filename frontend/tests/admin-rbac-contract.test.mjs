import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const typesAuthPath = path.resolve('src/types/auth.ts');
const adminServicePath = path.resolve('src/services/adminService.ts');
const adminGuardPath = path.resolve('src/components/admin/AdminRouteGuard.tsx');
const adminHeaderPath = path.resolve('src/components/admin/AdminPortalHeader.tsx');
const adminPagePath = path.resolve('src/pages/AdminDashboardPage.tsx');
const adminUsersPagePath = path.resolve('src/pages/AdminUsersPage.tsx');
const adminPortalPath = path.resolve('src/pages/AdminPortal.tsx');
const navbarPath = path.resolve('src/components/layout/Navbar.tsx');
const appPath = path.resolve('src/App.tsx');

test('Admin RBAC frontend files adhere strictly to Matt Pocock zero-any contract', () => {
  for (const filePath of [typesAuthPath, adminServicePath, adminGuardPath, adminPagePath, adminUsersPagePath]) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.ok(!/\bany\b/.test(content), `${path.basename(filePath)} must never use 'any'`);
  }

  const guardSrc = fs.readFileSync(adminGuardPath, 'utf8');
  assert.ok(guardSrc.includes('assertNever'), 'AdminRouteGuard must enforce exhaustive union handling');
  assert.ok(guardSrc.includes("case 'forbidden':"), 'AdminRouteGuard must handle HTTP 403 forbidden explicitly');

  const appSrc = fs.readFileSync(appPath, 'utf8');
  assert.ok(appSrc.includes('path="/admin/*"') && appSrc.includes('<AdminRouteGuard>'), '/admin routes must be wrapped in AdminRouteGuard');
  const guard = fs.readFileSync(adminGuardPath, 'utf8');
  assert.ok(guard.includes('getMe()'), 'direct entry and reload must resolve the current user from the backend');
  assert.ok(guard.includes("case 'unauthenticated':") && guard.includes("case 'forbidden':"), 'the route guard must distinguish 401 and 403 states');
  assert.ok(guard.includes("case 'error':"), 'backend availability errors must have a retry state');
});

test('adminService and types/auth declare explicit runtime parsers and guard state transitions', () => {
  const typesSrc = fs.readFileSync(typesAuthPath, 'utf8');
  const serviceSrc = fs.readFileSync(adminServicePath, 'utf8');
  const pageSrc = fs.readFileSync(adminPagePath, 'utf8');

  assert.ok(typesSrc.includes('export function isUserRole('), 'isUserRole type guard must exist');
  assert.ok(typesSrc.includes('export function resolveAdminGuardState('), 'resolveAdminGuardState helper must exist');
  assert.ok(serviceSrc.includes('export function parseAdminOverview('), 'parseAdminOverview validator must exist');
  assert.ok(serviceSrc.includes('export function parseAdminPoiList('), 'parseAdminPoiList validator must exist');
  assert.ok(serviceSrc.includes('export function parseAdminPoiPatchResponse('), 'parseAdminPoiPatchResponse validator must exist');
  assert.ok(pageSrc.includes('satisfies readonly'), 'AdminDashboardPage static configs must use satisfies');
});

test('Admin portal exposes users and full destination management through typed services', () => {
  const serviceSrc = fs.readFileSync(adminServicePath, 'utf8');
  const destinationPage = fs.readFileSync(adminPagePath, 'utf8');
  const usersPage = fs.readFileSync(adminUsersPagePath, 'utf8');
  assert.ok(serviceSrc.includes('`/admin/users${suffix}`'), 'Admin users endpoint must be used');
  assert.ok(serviceSrc.includes("'/admin/destination-options'"), 'Destination form must load reference data');
  assert.ok(serviceSrc.includes('createAdminPoi') && serviceSrc.includes('updateAdminPoi') && serviceSrc.includes('deleteAdminPoi'));
  assert.ok(destinationPage.includes('ConfirmDeleteModal'), 'Destination archive needs a confirmation dialog');
  assert.ok(destinationPage.includes('confirmLabel="Archive"') && destinationPage.includes('${deleteTarget.name}'), 'Archive must confirm the destination name');
  assert.ok(destinationPage.includes('averageVisitMinutes') && destinationPage.includes('average_visit_minutes'), 'Destination forms must send the database-required visit duration');
  assert.ok(destinationPage.includes('Thêm điểm đến') && destinationPage.includes('Chi tiết điểm đến'));
  assert.ok(usersPage.includes('Ngày đăng ký') && usersPage.includes('Không thể tải danh sách'));
  assert.ok(serviceSrc.includes('deleteAdminUser') && serviceSrc.includes('`/admin/users/${encodeURIComponent(userId)}`'));
  assert.ok(usersPage.includes('ConfirmDeleteModal') && usersPage.includes('Xóa tài khoản'));
  assert.ok(usersPage.includes('Lịch trình, địa điểm yêu thích, bộ sưu tập'));
});

test('Admin login uses the backend role and the Admin shell stays focused on Admin pages', () => {
  const navbarSrc = fs.readFileSync(navbarPath, 'utf8');
  const headerSrc = fs.readFileSync(adminHeaderPath, 'utf8');
  const portalSrc = fs.readFileSync(adminPortalPath, 'utf8');

  assert.ok(navbarSrc.includes('await getMe()'), 'successful authentication must load the user role from /auth/me');
  assert.ok(navbarSrc.includes("user.role === 'ADMIN' && user.status.trim().toUpperCase() === 'ACTIVE'"), 'only active admins must land in the Admin portal');
  assert.ok(navbarSrc.includes('void redirectAfterAuthentication()'), 'login and registration auth callbacks must resolve the backend role');
  assert.ok(navbarSrc.includes("path === '/admin' || path.startsWith('/admin/')"), 'regular users must not be returned to an Admin route');
  assert.ok(headerSrc.includes('GreenTrip AI Admin'));
  assert.ok(headerSrc.includes('Users') && headerSrc.includes('Destinations') && headerSrc.includes('Log out'));
  assert.ok(headerSrc.includes('clearAuthSession()'), 'Admin logout must clear the shared auth session');
  assert.ok(portalSrc.includes('Navigate to="destinations"'), '/admin must open Destinations by default');
});
