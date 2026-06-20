/**
 * RegisterPage.jsx — Premium registration experience (v2.0)
 */
import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { Mail, Lock, UserPlus, AlertCircle, User } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { theme } = useTheme();

  // Redirect if already logged in
  useEffect(() => {
    if (user) {
      if (user.role === "admin") navigate("/admin", { replace: true });
      else navigate("/dashboard", { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await api.post("/auth/register", { email, password, fullName });
      login({ token: res.data.token, user: res.data.user });
      navigate("/profile"); // send them to profile page first time
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "24px",
      background: theme === "dark" 
        ? "radial-gradient(circle at top left, rgba(0, 168, 130, 0.1), transparent 40%), var(--bg-primary)"
        : "radial-gradient(circle at top left, rgba(0, 168, 130, 0.05), transparent 40%), var(--bg-primary)"
    }}>
      <div className="glass-card fade-in" style={{
        width: "100%", maxWidth: "460px", padding: "40px",
        boxShadow: "var(--shadow-lg), 0 0 40px rgba(0, 168, 130, 0.1)",
        border: "1px solid var(--accent-border)",
        position: "relative", overflow: "hidden"
      }}>
        {/* Decorative Top Bar */}
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: "linear-gradient(90deg, var(--accent), var(--accent-dim))" }} />

        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16, margin: "0 auto 16px",
            background: "linear-gradient(135deg, var(--accent), var(--accent-dim))",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "2rem", boxShadow: "var(--shadow-glow)"
          }}>🛡️</div>
          <h1 style={{ fontSize: "1.8rem", margin: "0 0 8px", color: "var(--text-primary)" }}>Create Account</h1>
          <p style={{ color: "var(--text-muted)", margin: 0, fontSize: "0.95rem" }}>Join the Secure File Transfer System</p>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "24px", display: "flex", alignItems: "center", gap: 10 }}>
            <AlertCircle size={18} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <div style={{ position: "relative" }}>
              <User size={18} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: 42 }}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="John Doe"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Email Address *</label>
            <div style={{ position: "relative" }}>
              <Mail size={18} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
              <input
                type="email"
                className="form-input"
                style={{ paddingLeft: 42 }}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Password *</label>
            <div style={{ position: "relative" }}>
              <Lock size={18} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
              <input
                type="password"
                className="form-input"
                style={{ paddingLeft: 42 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                minLength={8}
              />
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "6px" }}>
              Must contain 8+ chars, uppercase, number, and special character.
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: "8px", height: "48px", fontSize: "1rem" }}>
            {loading ? <span className="spinner" style={{ width: 20, height: 20, borderWidth: 2 }} /> : <><UserPlus size={18} /> Create Account</>}
          </button>
        </form>

        <div style={{ textAlign: "center", marginTop: "32px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
          Already have an account? <Link to="/login" style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "none" }}>Sign in</Link>
        </div>
      </div>
    </div>
  );
}
