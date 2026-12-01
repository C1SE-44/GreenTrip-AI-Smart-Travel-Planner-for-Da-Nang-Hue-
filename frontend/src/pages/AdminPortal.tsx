import { Navigate, Route, Routes } from 'react-router-dom';
import AdminDashboardPage from '@/pages/AdminDashboardPage';
import AdminUsersPage from '@/pages/AdminUsersPage';
import type { AuthenticatedAdminUser } from '@/types/auth';

interface AdminPortalProps {
  adminUser: AuthenticatedAdminUser;
}

export default function AdminPortal({ adminUser }: AdminPortalProps) {
  return (
    <Routes>
      <Route index element={<Navigate to="destinations" replace />} />
      <Route path="destinations" element={<AdminDashboardPage adminUser={adminUser} />} />
      <Route path="users" element={<AdminUsersPage adminUser={adminUser} />} />
      <Route path="*" element={<Navigate to="/admin/destinations" replace />} />
    </Routes>
  );
}
