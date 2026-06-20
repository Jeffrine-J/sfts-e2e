/**
 * SecurityCenterPage.jsx — Admin view for Audit Logs & IDS Alerts (v2.0)
 */
import { useState, useEffect } from "react";
import api from "../../api/axios";
import DataTable from "../../components/DataTable";
import SearchInput from "../../components/SearchInput";
import { ShieldAlert, History, CheckCircle } from "lucide-react";

export default function SecurityCenterPage() {
  const [activeTab, setActiveTab] = useState("alerts"); // alerts or logs

  // Alerts State
  const [alerts, setAlerts] = useState([]);
  const [alertsTotal, setAlertsTotal] = useState(0);
  const [alertsPage, setAlertsPage] = useState(1);
  const [alertsLoading, setAlertsLoading] = useState(true);

  // Logs State
  const [logs, setLogs] = useState([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsSearch, setLogsSearch] = useState("");

  useEffect(() => {
    if (activeTab === "alerts") fetchAlerts();
    else fetchLogs();
  }, [activeTab, alertsPage, logsPage, logsSearch]); // eslint-disable-line

  const fetchAlerts = async () => {
    setAlertsLoading(true);
    try {
      const res = await api.get(`/admin/alerts?page=${alertsPage}&limit=15&resolved=false`);
      setAlerts(res.data.alerts);
      setAlertsTotal(res.data.total);
    } catch (err) {
      console.error(err);
    } finally {
      setAlertsLoading(false);
    }
  };

  const fetchLogs = async () => {
    setLogsLoading(true);
    try {
      const res = await api.get(`/admin/logs?page=${logsPage}&limit=20${logsSearch ? `&search=${logsSearch}` : ""}`);
      setLogs(res.data.logs);
      setLogsTotal(res.data.total);
    } catch (err) {
      console.error(err);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleResolveAlert = async (id) => {
    try {
      await api.post(`/admin/alerts/${id}/resolve`);
      fetchAlerts();
    } catch (err) {
      alert("Failed to resolve alert");
    }
  };

  const alertCols = [
    { key: "type", label: "Alert Type", render: (_, row) => <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{row.alert_type}</div> },
    { key: "severity", label: "Severity", render: (_, row) => <span className={`badge badge-${row.severity === "high" ? "danger" : "warning"}`}>{row.severity}</span> },
    { key: "user", label: "Target User", render: (_, row) => <div>{row.user_email || "System"}</div> },
    { key: "ip", label: "Source IP", render: (_, row) => <div style={{ fontFamily: "monospace" }}>{row.ip_address}</div> },
    { key: "time", label: "Time", render: (_, row) => new Date(row.triggered_at).toLocaleString() },
    { key: "actions", label: "Actions", style: { textAlign: "right" }, render: (_, row) => (
      <button className="btn btn-success btn-sm" onClick={() => handleResolveAlert(row.id)}>
        <CheckCircle size={14} /> Resolve
      </button>
    )}
  ];

  const logCols = [
    { key: "action", label: "Action", render: (_, row) => <div style={{ fontWeight: 600 }}>{row.action.toUpperCase()}</div> },
    { key: "user", label: "User", render: (_, row) => <div>{row.user_email || "System"}</div> },
    { key: "ip", label: "IP Address", render: (_, row) => <div style={{ fontFamily: "monospace" }}>{row.ip_address}</div> },
    { key: "details", label: "Details", render: (_, row) => {
      if (row.file_name) return `File: ${row.file_name}`;
      if (row.metadata) return JSON.stringify(row.metadata).substring(0, 50) + "...";
      return "—";
    }},
    { key: "time", label: "Time", render: (_, row) => new Date(row.created_at).toLocaleString() },
  ];

  return (
    <div className="fade-in">
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Security Center</h1>
        <p style={{ color: "var(--text-muted)", margin: 0 }}>Monitor Intrusion Detection System alerts and raw audit logs.</p>
      </div>

      <div style={{ display: "flex", gap: "2px", marginBottom: "24px", borderBottom: "1px solid var(--border)" }}>
        <button 
          onClick={() => setActiveTab("alerts")}
          style={{
            padding: "12px 24px", background: "none", border: "none", borderBottom: `2px solid ${activeTab === "alerts" ? "var(--danger)" : "transparent"}`,
            color: activeTab === "alerts" ? "var(--danger)" : "var(--text-secondary)", fontWeight: activeTab === "alerts" ? 600 : 500,
            cursor: "pointer", display: "flex", alignItems: "center", gap: "8px"
          }}
        >
          <ShieldAlert size={18} /> IDS Alerts {alertsTotal > 0 && <span className="badge badge-danger" style={{ padding: "2px 6px", fontSize: "0.7rem" }}>{alertsTotal}</span>}
        </button>
        <button 
          onClick={() => setActiveTab("logs")}
          style={{
            padding: "12px 24px", background: "none", border: "none", borderBottom: `2px solid ${activeTab === "logs" ? "var(--accent)" : "transparent"}`,
            color: activeTab === "logs" ? "var(--accent)" : "var(--text-secondary)", fontWeight: activeTab === "logs" ? 600 : 500,
            cursor: "pointer", display: "flex", alignItems: "center", gap: "8px"
          }}
        >
          <History size={18} /> Audit Logs
        </button>
      </div>

      <div className="glass-card" style={{ padding: "24px" }}>
        {activeTab === "alerts" && (
          <DataTable 
            columns={alertCols} rows={alerts} total={alertsTotal} page={alertsPage} limit={15} 
            onPageChange={setAlertsPage} loading={alertsLoading} emptyText="No active IDS alerts. System is secure."
          />
        )}

        {activeTab === "logs" && (
          <>
            <div style={{ marginBottom: "16px" }}>
              <SearchInput value={logsSearch} onChange={(v) => { setLogsSearch(v); setLogsPage(1); }} placeholder="Search IP or Email..." style={{ maxWidth: "300px" }} />
            </div>
            <DataTable 
              columns={logCols} rows={logs} total={logsTotal} page={logsPage} limit={20} 
              onPageChange={setLogsPage} loading={logsLoading} emptyText="No audit logs found."
            />
          </>
        )}
      </div>
    </div>
  );
}
