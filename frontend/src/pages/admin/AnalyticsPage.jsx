/**
 * AnalyticsPage.jsx — Detailed analytics with Recharts (v2.0)
 */
import { useState, useEffect } from "react";
import api from "../../api/axios";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { TrendingUp, Activity, ShieldAlert, Database } from "lucide-react";

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    try {
      const res = await api.get("/admin/analytics");
      setData(res.data.charts);
    } catch (err) {
      setError("Failed to load analytics data.");
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  const formatMonth = (dateStr) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  };

  if (loading) return <div className="container" style={{ padding: "40px", textAlign: "center" }}><div className="spinner" /></div>;

  return (
    <div className="fade-in">
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>Platform Analytics</h1>
        <p style={{ color: "var(--text-muted)", margin: 0 }}>Detailed time-series analysis of system activity.</p>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      {data && (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          
          {/* User Growth */}
          <div className="glass-card" style={{ padding: "24px" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}>
              <TrendingUp size={20} className="text-accent" /> User Growth (Last 12 Months)
            </h2>
            <div style={{ width: "100%", height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.userGrowth}>
                  <defs>
                    <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="var(--accent)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={formatMonth} stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border)", borderRadius: "8px", color: "var(--text-primary)" }}
                    labelFormatter={formatMonth}
                  />
                  <Area type="monotone" dataKey="count" name="New Users" stroke="var(--accent)" strokeWidth={3} fillOpacity={1} fill="url(#colorUsers)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Login Activity */}
          <div className="glass-card" style={{ padding: "24px" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Activity size={20} className="text-info" /> Authentication Activity (Last 30 Days)
            </h2>
            <div style={{ width: "100%", height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.loginActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={formatDate} stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border)", borderRadius: "8px", color: "var(--text-primary)" }}
                    labelFormatter={formatDate}
                  />
                  <Legend />
                  <Bar dataKey="successful" name="Successful Logins" fill="var(--success)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed Logins" fill="var(--danger)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
            {/* File Activity */}
            <div className="glass-card" style={{ padding: "24px" }}>
              <h2 style={{ fontSize: "1.2rem", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}>
                <Database size={20} className="text-warning" /> File Transfers
              </h2>
              <div style={{ width: "100%", height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.fileActivity}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={formatDate} stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border)", borderRadius: "8px", color: "var(--text-primary)" }}
                      labelFormatter={formatDate}
                    />
                    <Legend />
                    <Area type="monotone" dataKey="uploads" name="Uploads" stroke="var(--warning)" fill="transparent" strokeWidth={2} />
                    <Area type="monotone" dataKey="downloads" name="Downloads" stroke="var(--info)" fill="transparent" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Security Events */}
            <div className="glass-card" style={{ padding: "24px" }}>
              <h2 style={{ fontSize: "1.2rem", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}>
                <ShieldAlert size={20} className="text-danger" /> Security Events (IDS)
              </h2>
              <div style={{ width: "100%", height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.securityEvents}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={formatDate} stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border)", borderRadius: "8px", color: "var(--text-primary)" }}
                      labelFormatter={formatDate}
                    />
                    <Bar dataKey="count" name="IDS Alerts" fill="var(--danger)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
