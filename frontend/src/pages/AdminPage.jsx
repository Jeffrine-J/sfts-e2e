/**
 * AdminPage.jsx — 3-tab admin panel: Audit Logs / IDS Alerts / Users
 */
import { useState, useEffect, useCallback } from "react";
import api from "../api/axios";
import DataTable from "../components/DataTable";
import AlertBadge from "../components/AlertBadge";

const TABS = ["Audit Logs", "IDS Alerts", "Users"];

// ── Helpers ────────────────────────────────────────────────────
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month:"short", day:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit",
  });
}

function ActionBadge({ action }) {
  const map = {
    upload:        { cls:"badge-success", icon:"⬆" },
    download:      { cls:"badge-info",    icon:"⬇" },
    delete:        { cls:"badge-danger",  icon:"🗑" },
    login:         { cls:"badge-success", icon:"✓" },
    register:      { cls:"badge-neutral", icon:"👤" },
    failed_login:  { cls:"badge-danger",  icon:"✕" },
    admin_block:   { cls:"badge-danger",  icon:"🚫" },
    admin_unblock: { cls:"badge-warning", icon:"🔓" },
    ids_alert:     { cls:"badge-warning", icon:"⚠" },
    logout:        { cls:"badge-neutral", icon:"→" },
  };
  const { cls, icon } = map[action] || { cls:"badge-neutral", icon:"•" };
  return <span className={`badge ${cls}`}>{icon} {action}</span>;
}

// ── Sub-pages ───────────────────────────────────────────────────
function AuditLogsTab() {
  const [data,    setData]    = useState({ logs:[], total:0 });
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);
  const [filter,  setFilter]  = useState({ action:"", search:"" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit:20 });
      if (filter.action) params.append("action", filter.action);
      if (filter.search) params.append("search", filter.search);
      const res = await api.get(`/admin/logs?${params}`);
      setData(res.data);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [page, filter]);

  useEffect(() => { load(); }, [load]);

  const columns = [
    { key:"created_at",  label:"Time",    render:(v) => <span className="font-mono" style={{fontSize:"0.75rem"}}>{fmtDate(v)}</span> },
    { key:"action",      label:"Action",  render:(v) => <ActionBadge action={v} /> },
    { key:"user_email",  label:"User",    render:(v) => v || <span className="text-muted">anon</span> },
    { key:"ip_address",  label:"IP",      render:(v) => <span className="font-mono" style={{fontSize:"0.8rem"}}>{v || "—"}</span> },
    { key:"file_name",   label:"File",    render:(v) => v ? <span title={v}>{v.length > 24 ? v.slice(0,24)+"…" : v}</span> : "—" },
    { key:"metadata",    label:"Details", render:(v) => v ? <span style={{fontSize:"0.75rem", color:"var(--text-muted)"}}>{JSON.stringify(v).slice(0,60)}</span> : "—" },
  ];

  return (
    <div>
      <div style={{ display:"flex", gap:10, marginBottom:20, flexWrap:"wrap" }}>
        <input type="search" className="form-input" placeholder="Search email or IP…"
          style={{maxWidth:240}} value={filter.search} id="log-search"
          onChange={(e) => { setFilter({...filter, search:e.target.value}); setPage(1); }} />
        <select className="form-input" style={{maxWidth:180}} value={filter.action} id="log-action-filter"
          onChange={(e) => { setFilter({...filter, action:e.target.value}); setPage(1); }}>
          <option value="">All Actions</option>
          {["upload","download","delete","login","register","failed_login","admin_block","admin_unblock"].map(a=>(
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>
      <DataTable columns={columns} rows={data.logs} total={data.total}
        page={page} limit={20} onPageChange={setPage} loading={loading}
        emptyText="No audit logs found." />
    </div>
  );
}

function AlertsTab() {
  const [data,     setData]     = useState({ alerts:[], total:0 });
  const [page,     setPage]     = useState(1);
  const [loading,  setLoading]  = useState(true);
  const [resolved, setResolved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/alerts?page=${page}&limit=20&resolved=${resolved}`);
      setData(res.data);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [page, resolved]);

  useEffect(() => { load(); }, [load]);

  const handleResolve = async (id) => {
    try {
      await api.post(`/admin/alerts/${id}/resolve`);
      load();
    } catch (err) { alert(err.message); }
  };

  const columns = [
    { key:"triggered_at", label:"Time",     render:(v) => <span className="font-mono" style={{fontSize:"0.75rem"}}>{fmtDate(v)}</span> },
    { key:"severity",     label:"Severity", render:(v, row) => <AlertBadge severity={v} alertType={row.alert_type} /> },
    { key:"ip_address",   label:"IP",       render:(v) => <span className="font-mono" style={{fontSize:"0.8rem"}}>{v || "—"}</span> },
    { key:"user_email",   label:"User",     render:(v) => v || <span className="text-muted">anon</span> },
    { key:"details",      label:"Details",  render:(v) => <span style={{fontSize:"0.75rem", color:"var(--text-muted)"}}>{JSON.stringify(v).slice(0,80)}</span> },
    { key:"email_sent",   label:"Email",    render:(v) => <span className={`badge ${v?"badge-success":"badge-neutral"}`}>{v?"Sent":"—"}</span> },
    { key:"id",           label:"Action",   render:(v, row) => !row.resolved
        ? <button className="btn btn-ghost btn-sm" id={`resolve-${v}`} onClick={()=>handleResolve(v)}>Resolve</button>
        : <span className="badge badge-neutral">Resolved</span>
    },
  ];

  return (
    <div>
      <div style={{display:"flex", gap:10, marginBottom:20, alignItems:"center"}}>
        <label style={{display:"flex", alignItems:"center", gap:8, fontSize:"0.9rem", cursor:"pointer"}}>
          <input type="checkbox" id="show-resolved" checked={resolved}
            onChange={(e)=>{setResolved(e.target.checked); setPage(1);}} />
          Show resolved alerts
        </label>
        {!resolved && data.total > 0 && (
          <span className="badge badge-danger">⚠ {data.total} active</span>
        )}
      </div>
      <DataTable columns={columns} rows={data.alerts} total={data.total}
        page={page} limit={20} onPageChange={setPage} loading={loading}
        emptyText="No alerts found." />
    </div>
  );
}

function UsersTab() {
  const [data,    setData]    = useState({ users:[], total:0 });
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/users?page=${page}&limit=20`);
      setData(res.data);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const handleBlock = async (id, block) => {
    const action = block ? "block" : "unblock";
    if (!window.confirm(`${action} this user?`)) return;
    try {
      await api.post(`/admin/users/${id}/${action}`);
      load();
    } catch (err) { alert(err.message); }
  };

  const columns = [
    { key:"email",       label:"Email",   render:(v) => <span style={{fontWeight:500}}>{v}</span> },
    { key:"role",        label:"Role",    render:(v) => <span className={`badge ${v==="admin"?"badge-warning":"badge-neutral"}`}>{v}</span> },
    { key:"is_blocked",  label:"Status",  render:(v) => <span className={`badge ${v?"badge-danger":"badge-success"}`}>{v?"Blocked":"Active"}</span> },
    { key:"file_count",  label:"Files",   render:(v) => v || 0 },
    { key:"alert_count", label:"Alerts",  render:(v) => v > 0 ? <span className="text-danger">{v}</span> : 0 },
    { key:"created_at",  label:"Joined",  render:(v) => fmtDate(v) },
    { key:"id",          label:"Actions", render:(v, row) => row.role !== "admin" && (
        <div style={{display:"flex",gap:6}}>
          {row.is_blocked
            ? <button className="btn btn-ghost btn-sm" id={`unblock-${v}`} onClick={()=>handleBlock(v,false)}>Unblock</button>
            : <button className="btn btn-danger btn-sm" id={`block-${v}`}  onClick={()=>handleBlock(v,true)}>Block</button>
          }
        </div>
      ),
    },
  ];

  return (
    <DataTable columns={columns} rows={data.users} total={data.total}
      page={page} limit={20} onPageChange={setPage} loading={loading}
      emptyText="No users found." />
  );
}

// ── Main AdminPage ───────────────────────────────────────────────
export default function AdminPage() {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="page-wrapper">
      <div className="container" style={{ paddingTop:32, paddingBottom:48 }}>
        {/* Header */}
        <div style={{ marginBottom:32 }}>
          <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:8 }}>
            <span style={{ fontSize:"1.8rem" }}>🛡️</span>
            <h1>Admin Dashboard</h1>
          </div>
          <p style={{ color:"var(--text-muted)" }}>
            Monitor audit logs, review IDS alerts, and manage user accounts.
          </p>
        </div>

        {/* Tabs */}
        <div className="glass-card" style={{ overflow:"hidden" }}>
          <div style={{ padding:"0 24px", borderBottom:"1px solid var(--border)" }}>
            <div className="tabs" style={{ border:"none", borderBottom:"none" }}>
              {TABS.map((tab, i) => (
                <button
                  key={tab}
                  id={`admin-tab-${tab.toLowerCase().replace(" ","-")}`}
                  className={`tab-btn ${activeTab === i ? "active" : ""}`}
                  onClick={() => setActiveTab(i)}
                >
                  {["📋","🚨","👥"][i]} {tab}
                </button>
              ))}
            </div>
          </div>

          <div style={{ padding:24 }}>
            {activeTab === 0 && <AuditLogsTab />}
            {activeTab === 1 && <AlertsTab />}
            {activeTab === 2 && <UsersTab />}
          </div>
        </div>
      </div>
    </div>
  );
}
