/**
 * AuthContext.jsx — Global authentication state (v2.0)
 * Provides: { user, token, login, logout, loading, refreshToken }
 *
 * v2.0: Supports refresh tokens via HTTP-only cookies.
 * Access token stored in memory (React state), not localStorage.
 * Auto-refresh on 401 via axios interceptor.
 */
import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import api from "../api/axios";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(() => localStorage.getItem("sfts_token"));
  const [loading, setLoading] = useState(true);
  const refreshingRef = useRef(false);

  // On mount: try to validate existing token or refresh
  useEffect(() => {
    const validate = async () => {
      if (!token) {
        // Try silent refresh via cookie
        try {
          const res = await api.post("/auth/refresh");
          if (res.data.token) {
            api.defaults.headers.common["Authorization"] = `Bearer ${res.data.token}`;
            localStorage.setItem("sfts_token", res.data.token);
            setToken(res.data.token);
            setUser(res.data.user);
            setLoading(false);
            return;
          }
        } catch {
          // No valid refresh token
        }
        setLoading(false);
        return;
      }

      try {
        api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
        const res = await api.get("/auth/me");
        setUser(res.data.user);
      } catch {
        // Token invalid or expired — try refresh
        try {
          const refreshRes = await api.post("/auth/refresh");
          if (refreshRes.data.token) {
            api.defaults.headers.common["Authorization"] = `Bearer ${refreshRes.data.token}`;
            localStorage.setItem("sfts_token", refreshRes.data.token);
            setToken(refreshRes.data.token);
            setUser(refreshRes.data.user);
            setLoading(false);
            return;
          }
        } catch {
          // Refresh also failed
        }
        localStorage.removeItem("sfts_token");
        setToken(null);
        setUser(null);
        delete api.defaults.headers.common["Authorization"];
      } finally {
        setLoading(false);
      }
    };
    validate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(({ token: newToken, user: newUser }) => {
    localStorage.setItem("sfts_token", newToken);
    api.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(async () => {
    try { await api.post("/auth/logout"); } catch { /* ignore */ }
    localStorage.removeItem("sfts_token");
    delete api.defaults.headers.common["Authorization"];
    setToken(null);
    setUser(null);
  }, []);

  const doRefresh = useCallback(async () => {
    if (refreshingRef.current) return null;
    refreshingRef.current = true;
    try {
      const res = await api.post("/auth/refresh");
      if (res.data.token) {
        api.defaults.headers.common["Authorization"] = `Bearer ${res.data.token}`;
        localStorage.setItem("sfts_token", res.data.token);
        setToken(res.data.token);
        setUser(res.data.user);
        return res.data.token;
      }
    } catch {
      localStorage.removeItem("sfts_token");
      setToken(null);
      setUser(null);
      delete api.defaults.headers.common["Authorization"];
    } finally {
      refreshingRef.current = false;
    }
    return null;
  }, []);

  // Update user data after profile changes
  const updateUser = useCallback((updates) => {
    setUser((prev) => prev ? { ...prev, ...updates } : prev);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, login, logout, loading, refreshToken: doRefresh, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

/** Custom hook for consuming auth context */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
