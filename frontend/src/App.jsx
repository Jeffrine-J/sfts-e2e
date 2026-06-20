/**
 * App.jsx — Main application router (v2.0)
 */
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";

// Components
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";

// Public Pages
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";

// User Pages
import DashboardPage from "./pages/DashboardPage";
import ProfilePage from "./pages/ProfilePage";
import SecuritySessionsPage from "./pages/SecuritySessionsPage";
import LoginHistoryPage from "./pages/LoginHistoryPage";
import ActivityHistoryPage from "./pages/ActivityHistoryPage";

// Admin Pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import UserManagementPage from "./pages/admin/UserManagementPage";
import UserDetailsPage from "./pages/admin/UserDetailsPage";
import SessionMonitoringPage from "./pages/admin/SessionMonitoringPage";
import AnalyticsPage from "./pages/admin/AnalyticsPage";
import SecurityCenterPage from "./pages/admin/SecurityCenterPage";

// Icons for Admin Sidebar
import { LayoutDashboard, Users, Activity, ShieldAlert, Monitor } from "lucide-react";

/** Private Route Guard */
function PrivateRoute({ adminOnly = false }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="container" style={{ padding: "40px", textAlign: "center" }}><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== "admin") return <Navigate to="/dashboard" replace />;

  return <Outlet />;
}

/** Layout with Navbar */
function MainLayout() {
  return (
    <>
      <Navbar />
      <Outlet />
    </>
  );
}

/** Admin Layout with Sidebar */
function AdminLayout() {
  const sidebarItems = [
    { type: "section", label: "Overview" },
    { path: "/admin", label: "Dashboard", icon: <LayoutDashboard size={18} />, exact: true },
    { path: "/admin/analytics", label: "Analytics", icon: <Activity size={18} /> },
    { type: "divider" },
    { type: "section", label: "Management" },
    { path: "/admin/users", label: "Users", icon: <Users size={18} /> },
    { path: "/admin/sessions", label: "Sessions", icon: <Monitor size={18} /> },
    { type: "divider" },
    { type: "section", label: "Security" },
    { path: "/admin/security", label: "Security Center", icon: <ShieldAlert size={18} /> },
  ];

  return (
    <div className="sidebar-layout">
      <Sidebar items={sidebarItems} />
      <div className="sidebar-content fade-in" style={{ padding: "32px 24px", maxWidth: "1200px", margin: "0 auto", width: "100%" }}>
        <Outlet />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route element={<MainLayout />}>
              <Route element={<PrivateRoute />}>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/security-sessions" element={<SecuritySessionsPage />} />
                <Route path="/login-history" element={<LoginHistoryPage />} />
                <Route path="/activity-history" element={<ActivityHistoryPage />} />
              </Route>

              {/* Admin Routes */}
              <Route path="/admin" element={<PrivateRoute adminOnly />}>
                <Route element={<AdminLayout />}>
                  <Route index element={<AdminDashboard />} />
                  <Route path="users" element={<UserManagementPage />} />
                  <Route path="users/:id" element={<UserDetailsPage />} />
                  <Route path="sessions" element={<SessionMonitoringPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="security" element={<SecurityCenterPage />} />
                </Route>
              </Route>
            </Route>
            
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
