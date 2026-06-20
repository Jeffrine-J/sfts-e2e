/**
 * UserDetailsPage.jsx — Detailed view of a single user (admin)
 */
import { useState, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import DataTable from "../../components/DataTable";
import ConfirmDialog from "../../components/ConfirmDialog";
import { User, Mail, Hash, Shield, Power, Trash2, Key, ChevronLeft, Calendar, FileKey, Activity, MapPin, Map } from "lucide-react";

export default function UserDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("overview");

  // Modals
  const [blockModal, setBlockModal] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [forceLogoutModal, setForceLogoutModal] = useState(false);
  const [resetModal, setResetModal] = useState(false);
  const [tempPassword, setTempPassword] = useState("");

  useEffect(() => {
    fetchUserDetails();
  }, [id]);

  const fetchUserDetails = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/users/${id}`);
      setData(res.data);
    } catch (err) {
      setError("Failed to load user details.");
    } finally {
      setLoading(false);
    }
  };

  const handleBlockToggle = async () => {
    try {
      if (data.user.isBlocked) await api.post(`/admin/users/${id}/unblock`);
      else await api.post(`/admin/users/${id}/block`);
      fetchUserDetails();
    } catch (err) {
      setError(err.message || "Failed to toggle block status.");
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/admin/users/${id}`);
      navigate("/admin/users");
    } catch (err) {
      setError(err.message || "Failed to delete user.");
    }
  };

  const handleForceLogout = async () => {
    try {
      await api.post(`/admin/users/${id}/force-logout`);
      fetchUserDetails();
    } catch (err) {
      setError(err.message || "Failed to force logout.");
    }
  };

  const handleResetPassword = async () => {
    try {
      const res = await api.post(`/admin/users/${id}/reset-password`);
      setTempPassword(res.data.temporaryPassword);
    } catch (err) {
      setError(err.message || "Failed to reset password.");
    }
  };

  if (loading) return <div className="container" style={{ padding: "40px", textAlign: "center" }}><div className="spinner" /></div>;
  if (!data) return <div className="container" style={{ padding: "40px", textAlign: "center" }}>User not found.</div>;

  const { user, security, files, statistics } = data;

  const sessionCols = [
    { key: "device", label: "Device", render: (_, row) => <span>{row.device} / {row.browser}</span> },
    { key: "location", label: "Location", render: (_, row) => <span>{row.location} ({row.ip_address})</span> },
    { key: "status", label: "Status", render: (_, row) => <span>{row.is_active ? "Active" : "Inactive"}</span> },
    { key: "created", label: "Created", render: (_, row) => <span>{new Date(row.created_at).toLocaleString()}</span> },
  ];

  return (
    <div className="fade-in">
      <div style={{ marginBottom: "24px", display: "flex", alignItems: "center", gap: "16px" }}>
        <Link to="/admin/users" className="btn btn-ghost" style={{ padding: "8px" }}><ChevronLeft size={20} /></Link>
        <div>
          <h1 style={{ marginBottom: "4px", fontSize: "1.8rem", display: "flex", alignItems: "center", gap: "12px" }}>
            {user.fullName || user.email}
            {user.isBlocked && <span className="badge badge-danger">Blocked</span>}
            <span className={`badge ${user.role === "admin" ? "badge-info" : "badge-neutral"}`}>{user.role}</span>
          </h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>{user.userIdDisplay}</p>
        </div>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}
      
      {tempPassword && (
        <div className="alert alert-success mb-4" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <strong>Password Reset Successful!</strong>
          <div>Temporary Password: <code style={{ background: "rgba(0,0,0,0.1)", padding: "4px 8px", borderRadius: "4px" }}>{tempPassword}</code></div>
          <div>Please provide this to the user securely. They should change it upon their next login.</div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: "2px", marginBottom: "24px", borderBottom: "1px solid var(--border)" }}>
        {["overview", "security", "files"].map(tab => (
          <button 
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: "12px 24px", background: "none", border: "none", borderBottom: `2px solid ${activeTab === tab ? "var(--accent)" : "transparent"}`,
              color: activeTab === tab ? "var(--accent)" : "var(--text-secondary)", fontWeight: activeTab === tab ? 600 : 500,
              cursor: "pointer", textTransform: "capitalize"
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: "24px" }}>
          <div className="glass-card" style={{ padding: "32px" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}><User size={20} /> Personal Info</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Full Name</div><div style={{ fontWeight: 500 }}>{user.fullName || "—"}</div></div>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Username</div><div style={{ fontWeight: 500 }}>{user.username || "—"}</div></div>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Email</div><div style={{ fontWeight: 500 }}>{user.email}</div></div>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Phone</div><div style={{ fontWeight: 500 }}>{user.phoneNumber || "—"}</div></div>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Location</div><div style={{ fontWeight: 500 }}>{[user.city, user.state, user.country].filter(Boolean).join(", ") || "—"}</div></div>
              <div><div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginBottom: "4px" }}>Joined</div><div style={{ fontWeight: 500 }}>{new Date(user.createdAt).toLocaleDateString()}</div></div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            <div className="glass-card" style={{ padding: "24px" }}>
              <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Actions</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <button className={`btn ${user.isBlocked ? "btn-success" : "btn-warning"}`} onClick={() => setBlockModal(true)} style={{ width: "100%", justifyContent: "center" }}>
                  <Power size={16} /> {user.isBlocked ? "Unblock User" : "Block User"}
                </button>
                <button className="btn btn-primary" onClick={() => setResetModal(true)} style={{ width: "100%", justifyContent: "center" }}>
                  <Key size={16} /> Reset Password
                </button>
                <button className="btn btn-danger" onClick={() => setForceLogoutModal(true)} style={{ width: "100%", justifyContent: "center" }}>
                  <Shield size={16} /> Force Logout All Devices
                </button>
                <div className="dropdown-divider" style={{ margin: "8px 0" }} />
                <button className="btn btn-ghost" onClick={() => setDeleteModal(true)} style={{ color: "var(--danger)", width: "100%", justifyContent: "center" }}>
                  <Trash2 size={16} /> Delete Account
                </button>
              </div>
            </div>

            <div className="glass-card" style={{ padding: "24px" }}>
              <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Usage Stats</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-muted)" }}>Storage</span> <span>{(statistics.storageUsed / (1024*1024)).toFixed(2)} MB</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-muted)" }}>Uploads</span> <span>{statistics.uploadCount}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-muted)" }}>Downloads</span> <span>{statistics.downloadCount}</span></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "security" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="glass-card" style={{ padding: "24px" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "16px" }}>Active Sessions</h2>
            <DataTable columns={sessionCols} rows={security.sessions.filter(s => s.is_active)} />
          </div>
          <div className="glass-card" style={{ padding: "24px" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "16px" }}>Recent Login History</h2>
            <DataTable 
              columns={[
                { key: "time", label: "Time", render: (_, row) => new Date(row.login_time).toLocaleString() },
                { key: "ip", label: "IP Address", render: (_, row) => row.ip_address },
                { key: "status", label: "Status", render: (_, row) => <span className={row.success ? "text-success" : "text-danger"}>{row.success ? "Success" : `Failed (${row.failure_reason})`}</span> },
              ]} 
              rows={security.loginHistory.slice(0, 10)} 
            />
          </div>
        </div>
      )}

      {activeTab === "files" && (
        <div className="glass-card" style={{ padding: "24px" }}>
          <h2 style={{ fontSize: "1.2rem", marginBottom: "16px" }}>User Files</h2>
          <DataTable 
            columns={[
              { key: "name", label: "File Name", render: (_, row) => row.original_name },
              { key: "size", label: "Size", render: (_, row) => (row.size_bytes / 1024).toFixed(1) + " KB" },
              { key: "uploaded", label: "Uploaded", render: (_, row) => new Date(row.created_at).toLocaleString() },
              { key: "status", label: "Status", render: (_, row) => row.deleted_at ? <span className="badge badge-danger">Deleted</span> : <span className="badge badge-success">Active</span> },
            ]} 
            rows={files.items} 
          />
        </div>
      )}

      {/* Modals */}
      <ConfirmDialog isOpen={blockModal} onClose={() => setBlockModal(false)} onConfirm={handleBlockToggle} title={user.isBlocked ? "Unblock User" : "Block User"} message={user.isBlocked ? "Allow this user to log in again?" : "Prevent this user from logging in?"} confirmText={user.isBlocked ? "Unblock" : "Block"} isDanger={!user.isBlocked} />
      <ConfirmDialog isOpen={deleteModal} onClose={() => setDeleteModal(false)} onConfirm={handleDelete} title="Delete User" message="Are you sure? This cannot be undone." confirmText="Delete" isDanger={true} />
      <ConfirmDialog isOpen={forceLogoutModal} onClose={() => setForceLogoutModal(false)} onConfirm={handleForceLogout} title="Force Logout All Devices" message="This will invalidate all current sessions for this user." confirmText="Force Logout" isDanger={true} />
      <ConfirmDialog isOpen={resetModal} onClose={() => setResetModal(false)} onConfirm={handleResetPassword} title="Reset Password" message="This will generate a new random password for the user and invalidate their current one." confirmText="Reset Password" isDanger={true} />
    </div>
  );
}
