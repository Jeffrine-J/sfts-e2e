/**
 * SecuritySessionsPage.jsx — View and manage active sessions + JWT
 */
import { useState, useEffect } from "react";
import api from "../api/axios";
import DataTable from "../components/DataTable";
import ConfirmDialog from "../components/ConfirmDialog";
import { Laptop, Smartphone, Globe, ShieldAlert, Key, Eye, EyeOff, Copy, Trash2, Power } from "lucide-react";

export default function SecuritySessionsPage() {
  const [sessions, setSessions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revokeModal, setRevokeModal] = useState({ isOpen: false, sessionId: null });
  const [revokeAllModal, setRevokeAllModal] = useState(false);
  const [showJwt, setShowJwt] = useState(false);
  const [jwtData, setJwtData] = useState(null);

  useEffect(() => {
    fetchSessions();
  }, [page]);

  const fetchSessions = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/sessions?page=${page}&limit=10`);
      setSessions(res.data.sessions);
      setTotal(res.data.total);
      
      // Fetch current session JWT details if not already loaded
      if (!jwtData) {
        const currentSession = res.data.sessions.find(s => s.isCurrent);
        if (currentSession) {
          const detailRes = await api.get(`/sessions/${currentSession.id}`);
          setJwtData(detailRes.data.session.decodedClaims);
        }
      }
    } catch (err) {
      setError("Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async () => {
    try {
      await api.delete(`/sessions/${revokeModal.sessionId}`);
      fetchSessions();
    } catch (err) {
      setError(err.message || "Failed to terminate session.");
    }
  };

  const handleRevokeAll = async () => {
    try {
      await api.delete("/sessions"); // revokes all except current
      fetchSessions();
    } catch (err) {
      setError(err.message || "Failed to terminate sessions.");
    }
  };

  const getDeviceIcon = (deviceStr) => {
    const d = deviceStr?.toLowerCase() || "";
    if (d.includes("mobile") || d.includes("iphone") || d.includes("android")) return <Smartphone size={18} />;
    return <Laptop size={18} />;
  };

  const columns = [
    {
      key: "device", label: "Device & Browser",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: 36, height: 36, borderRadius: "8px", background: "var(--bg-input)",
            display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)"
          }}>
            {getDeviceIcon(row.device)}
          </div>
          <div>
            <div style={{ fontWeight: 600, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
              {row.device || "Unknown Device"} 
              {row.isCurrent && <span className="badge badge-success" style={{ padding: "2px 6px", fontSize: "0.65rem" }}>Current</span>}
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{row.browser} on {row.os}</div>
          </div>
        </div>
      )
    },
    {
      key: "location", label: "Location & IP",
      render: (_, row) => (
        <div>
          <div style={{ color: "var(--text-primary)", fontSize: "0.9rem" }}>{row.location}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontFamily: "monospace" }}>{row.ipAddress}</div>
        </div>
      )
    },
    {
      key: "status", label: "Status",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span className={`status-dot ${row.status}`}></span>
          <span style={{ textTransform: "capitalize", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            {row.status}
          </span>
        </div>
      )
    },
    {
      key: "lastActiveAt", label: "Last Active",
      render: (val) => <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{new Date(val).toLocaleString()}</span>
    },
    {
      key: "actions", label: "",
      style: { textAlign: "right" },
      render: (_, row) => (
        !row.isCurrent && row.isActive && (
          <button 
            className="btn btn-danger btn-sm" 
            onClick={() => setRevokeModal({ isOpen: true, sessionId: row.id })}
            title="Terminate Session"
          >
            <Power size={14} /> Terminate
          </button>
        )
      )
    }
  ];

  const currentToken = localStorage.getItem("sfts_token");

  return (
    <div className="container fade-in" style={{ padding: "32px 24px", maxWidth: "1200px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "24px" }}>
        <div>
          <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Security & Sessions</h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>Manage your active sessions and security tokens.</p>
        </div>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr", gap: "24px", marginBottom: "32px" }}>
        {/* Current JWT Card */}
        <div className="glass-card" style={{ padding: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <h2 style={{ fontSize: "1.2rem", margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
              <Key size={20} className="text-accent" /> Active Access Token
            </h2>
            <div style={{ display: "flex", gap: "8px" }}>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowJwt(!showJwt)}>
                {showJwt ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Reveal</>}
              </button>
              <button 
                className="btn btn-ghost btn-sm" 
                onClick={() => { navigator.clipboard.writeText(currentToken); alert("Copied to clipboard"); }}
              >
                <Copy size={14} /> Copy
              </button>
            </div>
          </div>

          <div style={{ 
            background: "var(--bg-input)", padding: "16px", borderRadius: "8px", 
            fontFamily: "monospace", fontSize: "0.85rem", color: "var(--text-secondary)",
            wordBreak: "break-all", border: "1px solid var(--border)", position: "relative"
          }}>
            {!showJwt ? (
              <div style={{ filter: "blur(4px)", userSelect: "none" }}>
                eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJhYmNkZSIsImVtYWlsIjoidXNlckBleGFtcGxlLmNvbSIsImlhdCI6MTYyMDAwMDAwMCwiZXhwIjoxNjIwMDAzNjAwfQ.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
              </div>
            ) : currentToken}
          </div>

          {jwtData && (
            <div style={{ marginTop: "16px" }}>
              <h3 style={{ fontSize: "0.9rem", marginBottom: "8px", color: "var(--text-primary)" }}>Decoded Claims:</h3>
              <pre style={{ 
                background: "var(--bg-secondary)", padding: "12px", borderRadius: "8px", 
                fontSize: "0.8rem", color: "var(--text-secondary)", overflowX: "auto", margin: 0 
              }}>
                {JSON.stringify(jwtData, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Sessions Table */}
      <div className="glass-card" style={{ padding: "24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Active Devices & Sessions</h2>
          <button 
            className="btn btn-danger btn-sm" 
            onClick={() => setRevokeAllModal(true)}
            disabled={sessions.filter(s => s.isActive && !s.isCurrent).length === 0}
          >
            <ShieldAlert size={14} /> Terminate All Other Sessions
          </button>
        </div>

        <DataTable 
          columns={columns}
          rows={sessions}
          total={total}
          page={page}
          limit={10}
          onPageChange={setPage}
          loading={loading}
          emptyText="No sessions found."
        />
      </div>

      <ConfirmDialog 
        isOpen={revokeModal.isOpen}
        onClose={() => setRevokeModal({ isOpen: false, sessionId: null })}
        onConfirm={handleRevoke}
        title="Terminate Session?"
        message="This will immediately log out the selected device. Any unsaved work on that device may be lost."
        confirmText="Terminate"
      />

      <ConfirmDialog 
        isOpen={revokeAllModal}
        onClose={() => setRevokeAllModal(false)}
        onConfirm={handleRevokeAll}
        title="Terminate All Other Sessions?"
        message="This will immediately log out all other devices currently signed into your account. Your current session will remain active."
        confirmText="Terminate All"
      />
    </div>
  );
}
