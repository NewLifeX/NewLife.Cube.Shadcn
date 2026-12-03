import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './layouts/Layout';
import Login from './pages/login/Login';
import Register from './pages/login/Register';
import ForgotPassword from './pages/login/ForgotPassword';
import Activate from './pages/activate/Activate';
import Home from './pages/home/Home';
import Profile from './pages/profile/Profile';
import ProfileSecurity from './pages/profile/ProfileSecurity';
import DynamicPage from './pages/dynamic/DynamicPage';
import Toaster from './components/ui/toaster';
import { useAppStore } from './stores/app';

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
          <Route path="*" element={<DynamicPage />} />
        </Route>
      </Routes>
      <Toaster />
    </div>
  );
}
