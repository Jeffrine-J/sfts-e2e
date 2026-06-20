/**
 * LoginHistoryPage.jsx — Paginated login history table
 */
import { useState, useEffect } from "react";
import api from "../api/axios";
import DataTable from "../components/DataTable";
import { Laptop, Smartphone, CheckCircle, XCircle } from "lucide-react";

export default function LoginHistoryPage() {
  const [history, setHistory] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchHistory();
  }, [page]);

  const fetchHistory = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/login-history?page=${page}&limit=15`);
      setHistory(res.data.history);
      setTotal(res.data.total);
    } catch (err) {
      setError("Failed to load login history.");
    } finally {
      setLoading(false);
    }
  };

  const getDeviceIcon = (deviceStr) => {
    const d = deviceStr?.toLowerCase() || "";
    if (d.includes("mobile") || d.includes("iphone") || d.includes("android")) return <Smartphone size={16} />;
    return <Laptop size={16} />;
  };

  const columns = [
    {
      key: "loginTime", label: "Date & Time",
      render: (val) => (
        <div>
          <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>{new Date(val).toLocaleDateString()}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{new Date(val).toLocaleTimeString()}</div>
        </div>
      )
    },
    {
      key: "device", label: "Device / Browser",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <div style={{ color: "var(--text-secondary)" }}>{getDeviceIcon(row.device)}</div>
          <div>
            <div style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>{row.device || "Unknown Device"}</div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{row.browser} on {row.os}</div>
          </div>
        </div>
      )
    },
    {
      key: "location", label: "Location & IP",
      render: (_, row) => (
        <div>
          <div style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>{row.location}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontFamily: "monospace" }}>{row.ipAddress}</div>
        </div>
      )
    },
    {
      key: "status", label: "Status",
      render: (_, row) => (
        row.success ? (
          <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--success)" }}>
            <CheckCircle size={16} /> <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>Success</span>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--danger)" }}>
            <XCircle size={16} /> 
            <div>
              <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>Failed</span>
              <div style={{ fontSize: "0.75rem" }}>{row.failureReason}</div>
            </div>
          </div>
        )
      )
    }
  ];

  return (
    <div className="container fade-in" style={{ padding: "32px 24px", maxWidth: "1200px" }}>
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Login History</h1>
        <p style={{ color: "var(--text-muted)", margin: 0 }}>A record of all sign-in attempts for your account.</p>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <div className="glass-card" style={{ padding: "24px" }}>
        <DataTable 
          columns={columns}
          rows={history}
          total={total}
          page={page}
          limit={15}
          onPageChange={setPage}
          loading={loading}
          emptyText="No login history found."
        />
      </div>
    </div>
  );
}
