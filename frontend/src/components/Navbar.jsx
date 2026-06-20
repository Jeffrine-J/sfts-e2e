/**
 * Navbar.jsx — Top navigation bar (v2.0)
 * Adds: profile avatar dropdown, theme toggle, user ID display
 */
import { useState, useRef, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { Sun, Moon, User, Shield, History, Activity, LogOut, ChevronDown, Settings } from "lucide-react";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleLogout = async () => {
    setDropdownOpen(false);
    await logout();
    navigate("/login");
  };

  const initials = user?.fullName
    ? user.fullName.split(" ").map(n => n[0]).join("").slice(0, 2)
    : user?.email?.[0]?.toUpperCase() || "?";

  const isAdmin = user?.role === "admin";
  const isAdminPage = location.pathname.startsWith("/admin");

  return (
    <nav className="navbar" style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "0 24px", height: 64, borderBottom: "1px solid var(--border)",
      position: "sticky", top: 0, zIndex: 100,
      backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
    }}>
      {/* Left: Logo */}
      <Link to={isAdmin ? "/admin" : "/dashboard"} style={{
        textDecoration: "none", display: "flex", alignItems: "center", gap: 10,
      }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: "linear-gradient(135deg, var(--accent), var(--accent-dim))",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "1.1rem", boxShadow: "var(--shadow-glow)",
        }}>🔐</div>
        <span style={{ fontWeight: 700, fontSize: "1rem", color: "var(--text-primary)" }}>
          SFTS<span style={{ color: "var(--accent)" }}>-E2E</span>
        </span>
      </Link>

      {/* Center: Nav links */}
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {isAdmin ? (
          <>
            <NavLink to="/admin" label="Dashboard" active={location.pathname === "/admin"} />
            <NavLink to="/admin/users" label="Users" active={location.pathname.startsWith("/admin/users")} />
            <NavLink to="/admin/sessions" label="Sessions" active={location.pathname === "/admin/sessions"} />
            <NavLink to="/admin/analytics" label="Analytics" active={location.pathname === "/admin/analytics"} />
            <NavLink to="/admin/security" label="Security" active={location.pathname === "/admin/security"} />
            <NavLink to="/dashboard" label="My Files" />
          </>
        ) : (
          <>
            <NavLink to="/dashboard" label="Files" active={location.pathname === "/dashboard"} />
            <NavLink to="/profile" label="Profile" active={location.pathname === "/profile"} />
            <NavLink to="/security-sessions" label="Sessions" active={location.pathname === "/security-sessions"} />
            <NavLink to="/activity-history" label="Activity" active={location.pathname === "/activity-history"} />
            {isAdmin && <NavLink to="/admin" label="Admin Panel" />}
          </>
        )}
      </div>

      {/* Right: Theme + Profile */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button className="theme-toggle" onClick={toggleTheme} title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {user && (
          <div ref={dropdownRef} style={{ position: "relative" }}>
            <button
              onClick={() => setDropdownOpen(!dropdownOpen)}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                background: "var(--bg-input)", border: "1px solid var(--border)",
                borderRadius: "var(--radius-md)", padding: "6px 12px 6px 6px",
                cursor: "pointer", transition: "all 0.15s",
                color: "var(--text-primary)",
              }}
            >
              <div className="avatar avatar-sm" style={{ border: "none" }}>
                {user.profilePhoto ? (
                  <img src={`/api/profile/avatar/${user.profilePhoto}`} alt="" />
                ) : (
                  initials
                )}
              </div>
              <div style={{ textAlign: "left", lineHeight: 1.3, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                  {user.fullName || user.email?.split("@")[0]}
                </span>
                <span style={{ fontSize: "0.65rem", color: "var(--text-muted)" }}>
                  {user.userIdDisplay}
                </span>
              </div>
              <ChevronDown size={14} style={{ color: "var(--text-muted)", transition: "transform 0.2s", transform: dropdownOpen ? "rotate(180deg)" : "none" }} />
            </button>

            {dropdownOpen && (
              <div className="dropdown-menu">
                <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--text-primary)" }}>
                    {user.fullName || user.email}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                    {user.userIdDisplay} · {user.role}
                  </div>
                </div>
                <Link to="/profile" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                  <User size={16} /> Profile
                </Link>
                <Link to="/security-sessions" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                  <Shield size={16} /> Security & Sessions
                </Link>
                <Link to="/login-history" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                  <History size={16} /> Login History
                </Link>
                <Link to="/activity-history" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                  <Activity size={16} /> Activity
                </Link>
                {isAdmin && (
                  <>
                    <div className="dropdown-divider" />
                    <Link to="/admin" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                      <Settings size={16} /> Admin Panel
                    </Link>
                  </>
                )}
                <div className="dropdown-divider" />
                <button className="dropdown-item" onClick={handleLogout} style={{ color: "var(--danger)" }}>
                  <LogOut size={16} /> Sign Out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}

function NavLink({ to, label, active }) {
  return (
    <Link
      to={to}
      style={{
        padding: "8px 14px",
        borderRadius: "var(--radius-sm)",
        fontSize: "0.85rem",
        fontWeight: active ? 600 : 500,
        color: active ? "var(--accent)" : "var(--text-secondary)",
        textDecoration: "none",
        background: active ? "var(--accent-glow)" : "transparent",
        transition: "all 0.15s",
      }}
    >
      {label}
    </Link>
  );
}
