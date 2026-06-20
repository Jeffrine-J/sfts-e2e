/**
 * SessionMonitoringPage.jsx — Admin view of all active sessions
 */
import { useState, useEffect } from "react";
import api from "../../api/axios";
import DataTable from "../../components/DataTable";
import ConfirmDialog from "../../components/ConfirmDialog";
import { Laptop, Smartphone, Power, ShieldAlert } from "lucide-react";

export default function SessionMonitoringPage() {
  const [sessions, setSessions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [revokeModal, setRevokeModal] = useState({ isOpen: false, session: null });

  useEffect(() => {
    fetchSessions();
  }, [page]);

  const fetchSessions = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/sessions?page=${page}&limit=20`);
      setSessions(res.data.sessions);
      setTotal(res.data.total);
    } catch (err) {
      setError("Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async () => {
    try {
      await api.delete(`/admin/sessions/${revokeModal.session.id}`);
      fetchSessions();
    } catch (err) {
      setError(err.message || "Failed to terminate session.");
    }
  };

  const getDeviceIcon = (deviceStr) => {
    const d = deviceStr?.toLowerCase() || "";
    if (d.includes("mobile") || d.includes("iphone") || d.includes("android")) return <Smartphone size={16} />;
    return <Laptop size={16} />;
  };

  const columns = [
    {
      key: "user", label: "User",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div className="avatar avatar-sm">
            {row.profilePhoto ? <img src={`/api/profile/avatar/${row.profilePhoto}`} alt="" /> : row.email[0].toUpperCase()}
          </div>
          <div>
            <div style={{ fontWeight: 500, color: "var(--text-primary)", fontSize: "0.9rem" }}>{row.email}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{row.userId}</div>
          </div>
        </div>
      )
    },
    {
      key: "device", label: "Device & Browser",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <div style={{ color: "var(--text-secondary)" }}>{getDeviceIcon(row.device)}</div>
          <div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-primary)" }}>{row.device || "Unknown"}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{row.browser}</div>
          </div>
        </div>
      )
    },
    {
      key: "location", label: "Location & IP",
      render: (_, row) => (
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-primary)" }}>{row.location}</div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "monospace" }}>{row.ipAddress}</div>
        </div>
      )
    },
    {
      key: "times", label: "Activity",
      render: (_, row) => (
        <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
          <div>Issued: {new Date(row.createdAt).toLocaleString()}</div>
          <div>Active: {row.lastActiveAt ? new Date(row.lastActiveAt).toLocaleTimeString() : "N/A"}</div>
        </div>
      )
    },
    {
      key: "actions", label: "Actions",
      style: { textAlign: "right" },
      render: (_, row) => (
        <button 
          className="btn btn-danger btn-sm" 
          onClick={() => setRevokeModal({ isOpen: true, session: row })}
          title="Force Terminate"
        >
          <Power size={14} /> Terminate
        </button>
      )
    }
  ];

  return (
    <div className="fade-in">
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Session Monitoring</h1>
        <p style={{ color: "var(--text-muted)", margin: 0 }}>View and manage active sessions across all users.</p>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <div className="glass-card" style={{ padding: "24px" }}>
        <DataTable 
          columns={columns}
          rows={sessions}
          total={total}
          page={page}
          limit={20}
          onPageChange={setPage}
          loading={loading}
          emptyText="No active sessions found."
        />
      </div>

      <ConfirmDialog 
        isOpen={revokeModal.isOpen}
        onClose={() => setRevokeModal({ isOpen: false, session: null })}
        onConfirm={handleRevoke}
        title="Terminate User Session"
        message={`Are you sure you want to forcibly terminate this session for ${revokeModal.session?.email}? They will be logged out immediately.`}
        confirmText="Terminate Session"
        isDanger={true}
      />
    </div>
  );
}
