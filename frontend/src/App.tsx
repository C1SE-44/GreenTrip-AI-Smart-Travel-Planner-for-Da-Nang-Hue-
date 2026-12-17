import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import Navbar from '@/components/layout/Navbar';
const VerifyEmailPage = lazy(() => import('@/pages/VerifyEmailPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const PrivacyPolicyPage = lazy(() => import('@/pages/PrivacyPolicyPage'));
const ExplorePage = lazy(() => import('@/pages/ExplorePage'));
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const AdminDashboardPage = lazy(() => import('@/pages/AdminDashboardPage'));
import AdminRouteGuard from '@/components/admin/AdminRouteGuard';
import NotFoundPage from '@/pages/NotFoundPage';
import { SavedPlacesProvider } from '@/context/SavedPlacesContext';
import WorkspaceLoadingState from '@/components/ui/WorkspaceLoadingState';
import AccountStatusGuard from '@/components/auth/AccountStatusGuard';

function App() {
  return (
    <BrowserRouter>
      <AccountStatusGuard />
      <SavedPlacesProvider>
      <Suspense fallback={<WorkspaceLoadingState label="Đang mở GreenTrip…" fullScreen />}>
      <Routes>
        {/* Landing Page & Auth Modal Overlay Routes */}
        <Route
          path="/"
          element={
            <>
              <Navbar />
              <LandingPage />
            </>
          }
        />
        <Route
          path="/login"
          element={
            <>
              <Navbar />
              <LandingPage />
            </>
          }
        />
        <Route
          path="/register"
          element={
            <>
              <Navbar />
              <LandingPage />
            </>
          }
        />
        <Route
          path="/onboarding"
          element={
            <>
              <Navbar />
              <LandingPage />
            </>
          }
        />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/privacy"
          element={
            <>
              <Navbar />
              <PrivacyPolicyPage />
            </>
          }
        />


        {/* Explore page - Now has its own Sidebar layout */}
        <Route path="/home" element={<ExplorePage initialView="home" />} />
        <Route path="/explore" element={<ExplorePage initialView="explore" />} />
        <Route path="/saved" element={<ExplorePage initialView="saved" />} />
        <Route path="/chat" element={<ExplorePage initialView="chat" />} />
        <Route path="/profile" element={<ExplorePage initialView="profile" />} />

        {/* Trip Planner page (canonical route /planner; redirect legacy /my-trips and /trips) */}
        <Route path="/planner" element={<ExplorePage initialView="trips" />} />
        <Route path="/my-trips" element={<Navigate to="/planner" replace />} />
        <Route path="/trips" element={<ExplorePage initialView="trips" />} />

        {/* Protected RBAC Admin Portal */}
        <Route
          path="/admin"
          element={
            <AdminRouteGuard>
              {(adminUser) => <AdminDashboardPage adminUser={adminUser} />}
            </AdminRouteGuard>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      </SavedPlacesProvider>
    </BrowserRouter>
  );
}

export default App;
