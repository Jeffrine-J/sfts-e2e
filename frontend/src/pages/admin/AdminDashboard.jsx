/**
 * AdminDashboard.jsx — Overview of the entire system (v2.0)
 */
import { useState, useEffect } from "react";
import api from "../../api/axios";
import StatCard from "../../components/StatCard";
import { Users, UserX, Monitor, FileKey, UploadCloud, DownloadCloud, HardDrive, ShieldAlert, Key } from "lucide-react";

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    try {
      const res = await api.get("/admin/analytics");
      setData(res.data.cards);
    } catch (err) {
      setError("Failed to load analytics dashboard.");
    } finally {
      setLoading(false);
    }
  };

  const formatStorage = (bytes) => {
    if (!bytes) return "0 MB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  if (loading) return <div className="container" style={{ padding: "40px", textAlign: "center" }}><div className="spinner" /></div>;

  return (
    <div className="fade-in">
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Admin Dashboard</h1>
        <p style={{ color: "var(--text-muted)", margin: 0 }}>System overview and high-level metrics.</p>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      {data && (
        <div style={{ display: "flex", flexDirection: "column", gap: "32px" }}>
          
          {/* User Metrics */}
          <div>
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px", color: "var(--text-primary)" }}>User Metrics</h2>
            <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
              <StatCard title="Total Users" value={data.totalUsers} icon={<Users size={24} />} color="info" />
              <StatCard title="Active Users" value={data.activeUsers} icon={<Monitor size={24} />} color="success" />
              <StatCard title="Blocked Users" value={data.blockedUsers} icon={<UserX size={24} />} color="danger" />
              <StatCard title="Online (Active Sessions)" value={data.onlineUsers} icon={<Monitor size={24} />} color="accent" />
            </div>
          </div>

          {/* Storage & Transfer */}
          <div>
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px", color: "var(--text-primary)" }}>Storage & Transfer</h2>
            <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
              <StatCard title="Total Files" value={data.totalFiles} icon={<FileKey size={24} />} color="info" />
              <StatCard title="Total Storage Used" value={formatStorage(data.storageUsed)} icon={<HardDrive size={24} />} color="warning" />
              <StatCard title="Uploads (Today)" value={data.uploadsToday} icon={<UploadCloud size={24} />} color="success" />
              <StatCard title="Downloads (Today)" value={data.downloadsToday} icon={<DownloadCloud size={24} />} color="accent" />
            </div>
          </div>

          {/* Security & Sessions */}
          <div>
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px", color: "var(--text-primary)" }}>Security & Authentication</h2>
            <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
              <StatCard title="Active Sessions" value={data.activeSessions} icon={<Monitor size={24} />} color="accent" />
              <StatCard title="JWT Tokens Issued" value={data.jwtTokensIssued} icon={<Key size={24} />} color="info" />
              <StatCard title="Failed Logins (Today)" value={data.failedLogins} icon={<UserX size={24} />} color="danger" />
              <StatCard title="Unresolved IDS Alerts" value={data.idsAlerts} icon={<ShieldAlert size={24} />} color="danger" />
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
