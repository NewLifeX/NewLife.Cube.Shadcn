import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './layouts/Layout';
import Login from './pages/login/Login';
import Register from './pages/login/Register';
import ForgotPassword from './pages/login/ForgotPassword';
import Activate from './pages/activate/Activate';
import Home from './pages/home/Home';
import Profile from './pages/profile/Profile';
import ProfileSecurity from './pages/profile/ProfileSecurity';
import ProfileTenants from './pages/profile/ProfileTenants';
import DynamicPage from './pages/dynamic/DynamicPage';
import NotifyCenter from './pages/notify/NotifyCenter';
import RolePermission from './pages/admin/RolePermission';
import UserRoles from './pages/admin/UserRoles';
import SettingsCenter from './pages/admin/SettingsCenter';
import FileManager from './pages/admin/FileManager';
import OpsTools from './pages/admin/OpsTools';
import TenantMembers from './pages/admin/TenantMembers';
import AuditLogs from './pages/admin/AuditLogs';
import UserDetail from './pages/admin/UserDetail';
import { ForbiddenPage, NotFoundPage, OfflinePage, RateLimitedPage, ServerErrorPage, useRetryAfter } from './pages/status/StatusPages';
import Toaster from './components/ui/toaster';
import { useAppStore } from './stores/app';

/** 429 页：从查询串读取 Retry-After */
function RateLimitedRoute() {
  const retryAfter = useRetryAfter();
  return <RateLimitedPage retryAfter={retryAfter} />;
}

export default function App() {
  const darkMode = useAppStore((s) => s.darkMode);

  return (
    <div className={darkMode ? 'dark' : ''}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/activate" element={<Activate />} />
        <Route path="/" element={<Layout />}>
          <Route index element={<Navigate to="/home" replace />} />
          <Route path="home" element={<Home />} />
          <Route path="profile" element={<Profile />} />
          <Route path="profile/security" element={<ProfileSecurity />} />
          <Route path="profile/tenants" element={<ProfileTenants />} />
          <Route path="notify" element={<NotifyCenter />} />
          <Route path="admin/role-permission" element={<RolePermission />} />
          <Route path="admin/user-roles" element={<UserRoles />} />
          <Route path="admin/settings" element={<SettingsCenter />} />
          <Route path="admin/files" element={<FileManager />} />
          <Route path="admin/ops" element={<OpsTools />} />
          <Route path="admin/tenant-members" element={<TenantMembers />} />
          <Route path="admin/audit-logs" element={<AuditLogs />} />
          <Route path="Admin/User/Detail" element={<UserDetail />} />
          <Route path="Admin/User/Detail/:id" element={<UserDetail />} />
          <Route path="403" element={<ForbiddenPage />} />
          <Route path="404" element={<NotFoundPage />} />
          <Route path="429" element={<RateLimitedRoute />} />
          <Route path="500" element={<ServerErrorPage />} />
          <Route path="offline" element={<OfflinePage />} />
          <Route path="*" element={<DynamicPage />} />
        </Route>
      </Routes>
      <Toaster />
    </div>
  );
}
