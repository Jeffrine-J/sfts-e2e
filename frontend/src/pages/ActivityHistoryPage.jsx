/**
 * ActivityHistoryPage.jsx — Timeline and table view of all user activity
 */
import { useState, useEffect } from "react";
import api from "../api/axios";
import DataTable from "../components/DataTable";
import { Clock, List } from "lucide-react";

export default function ActivityHistoryPage() {
  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewMode, setViewMode] = useState("timeline"); // "timeline" or "table"

  useEffect(() => {
    fetchActivity();
  }, [page]);

  const fetchActivity = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/activity?page=${page}&limit=30`);
      setActivities(res.data.activities);
      setTotal(res.data.total);
    } catch (err) {
      setError("Failed to load activity log.");
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      key: "action", label: "Event",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{
            width: 28, height: 28, borderRadius: "50%",
            background: `var(--${row.meta.color}-glow, rgba(0,0,0,0.05))`,
            color: `var(--${row.meta.color})`,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.8rem"
          }}>
            {row.meta.icon}
          </div>
          <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{row.meta.label}</span>
        </div>
      )
    },
    {
      key: "details", label: "Details",
      render: (val) => {
        if (!val || Object.keys(val).length === 0) return <span style={{ color: "var(--text-muted)" }}>—</span>;
        return (
          <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            {val.fileName && <span>File: {val.fileName}</span>}
            {val.updatedFields && <span>Fields: {val.updatedFields.join(", ")}</span>}
            {val.reason && <span>Reason: {val.reason}</span>}
          </div>
        );
      }
    },
    {
      key: "device", label: "Device & IP",
      render: (_, row) => (
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-primary)" }}>{row.device}</div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "monospace" }}>{row.ipAddress}</div>
        </div>
      )
    },
    {
      key: "timestamp", label: "Time",
      render: (val) => <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{new Date(val).toLocaleString()}</span>
    }
  ];

  return (
    <div className="container fade-in" style={{ padding: "32px 24px", maxWidth: "1200px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "24px" }}>
        <div>
          <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Activity Log</h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>A comprehensive history of all actions performed on your account.</p>
        </div>
        <div style={{ display: "flex", background: "var(--bg-input)", padding: "4px", borderRadius: "var(--radius-md)" }}>
          <button 
            className={`btn btn-sm ${viewMode === "timeline" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setViewMode("timeline")}
            style={{ borderRadius: "var(--radius-sm)" }}
          >
            <Clock size={16} /> Timeline
          </button>
          <button 
            className={`btn btn-sm ${viewMode === "table" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setViewMode("table")}
            style={{ borderRadius: "var(--radius-sm)" }}
          >
            <List size={16} /> Table
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <div className="glass-card" style={{ padding: "24px" }}>
        {loading && <div style={{ textAlign: "center", padding: "40px" }}><div className="spinner" /></div>}
        
        {!loading && activities.length === 0 && (
          <div style={{ textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>No activity found.</div>
        )}

        {!loading && activities.length > 0 && viewMode === "timeline" && (
          <div className="timeline">
            {activities.map((act) => (
              <div key={act.id} className="timeline-item">
                <div style={{ 
                  display: "flex", justifyContent: "space-between", alignItems: "flex-start",
                  background: "var(--bg-secondary)", padding: "16px", borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border)"
                }}>
                  <div style={{ display: "flex", gap: "16px" }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: "10px", flexShrink: 0,
                      background: `var(--${act.meta.color}-glow, rgba(0,0,0,0.05))`,
                      color: `var(--${act.meta.color})`,
                      display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.2rem"
                    }}>
                      {act.meta.icon}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "1.05rem", color: "var(--text-primary)", marginBottom: "4px" }}>
                        {act.meta.label}
                      </div>
                      <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "8px" }}>
                        {act.details && act.details.fileName && <span>File: <strong>{act.details.fileName}</strong></span>}
                        {act.details && act.details.updatedFields && <span>Fields updated: {act.details.updatedFields.join(", ")}</span>}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", gap: "12px" }}>
                        <span>📱 {act.device}</span>
                        <span style={{ fontFamily: "monospace" }}>🌐 {act.ipAddress}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                    <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>{new Date(act.timestamp).toLocaleDateString()}</div>
                    <div>{new Date(act.timestamp).toLocaleTimeString()}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && activities.length > 0 && viewMode === "table" && (
          <DataTable 
            columns={columns}
            rows={activities}
            total={total}
            page={page}
            limit={30}
            onPageChange={setPage}
            loading={loading}
          />
        )}
      </div>
    </div>
  );
}
