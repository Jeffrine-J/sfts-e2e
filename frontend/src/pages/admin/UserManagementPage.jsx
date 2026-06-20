/**
 * UserManagementPage.jsx — Admin user CRUD with search & filters (v2.0)
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../../api/axios";
import DataTable from "../../components/DataTable";
import SearchInput from "../../components/SearchInput";
import ConfirmDialog from "../../components/ConfirmDialog";
import { User, Shield, Search, Power, Trash2, Edit } from "lucide-react";

export default function UserManagementPage() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Modals
  const [blockModal, setBlockModal] = useState({ isOpen: false, user: null });
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, user: null });

  useEffect(() => {
    // Debounce search
    const timer = setTimeout(() => {
      fetchUsers();
    }, 500);
    return () => clearTimeout(timer);
  }, [page, search, roleFilter, statusFilter]); // eslint-disable-line

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page, limit: 20,
        ...(search && { search }),
        ...(roleFilter && { role: roleFilter }),
        ...(statusFilter && { status: statusFilter }),
      });
      const res = await api.get(`/admin/users?${queryParams}`);
      setUsers(res.data.users);
      setTotal(res.data.total);
    } catch (err) {
      setError("Failed to load users.");
    } finally {
      setLoading(false);
    }
  };

  const handleBlockToggle = async () => {
    const { user } = blockModal;
    try {
      if (user.isBlocked) {
        await api.post(`/admin/users/${user.id}/unblock`);
      } else {
        await api.post(`/admin/users/${user.id}/block`);
      }
      fetchUsers();
    } catch (err) {
      setError(err.message || "Failed to update block status.");
    }
  };

  const handleDelete = async () => {
    const { user } = deleteModal;
    try {
      await api.delete(`/admin/users/${user.id}`);
      fetchUsers();
    } catch (err) {
      setError(err.message || "Failed to delete user.");
    }
  };

  const columns = [
    {
      key: "user", label: "User",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div className="avatar avatar-md">
            {row.profilePhoto ? <img src={`/api/profile/avatar/${row.profilePhoto}`} alt="" /> : (row.fullName?.[0] || row.email[0]).toUpperCase()}
          </div>
          <div>
            <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{row.fullName || row.email.split("@")[0]}</div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{row.userIdDisplay} · {row.email}</div>
          </div>
        </div>
      )
    },
    {
      key: "role", label: "Role & Status",
      render: (_, row) => (
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <span className={`badge ${row.role === "admin" ? "badge-info" : "badge-neutral"}`} style={{ width: "fit-content" }}>
            {row.role === "admin" ? <Shield size={12} style={{marginRight:4}}/> : <User size={12} style={{marginRight:4}}/>} 
            {row.role}
          </span>
          {row.isBlocked && <span className="badge badge-danger" style={{ width: "fit-content" }}>Blocked</span>}
        </div>
      )
    },
    {
      key: "usage", label: "Usage",
      render: (_, row) => (
        <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
          <div>{row.fileCount} files</div>
          <div>{(row.storageUsed / (1024*1024)).toFixed(1)} MB</div>
        </div>
      )
    },
    {
      key: "lastLogin", label: "Last Login",
      render: (val) => <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{val ? new Date(val).toLocaleDateString() : "Never"}</span>
    },
    {
      key: "actions", label: "Actions",
      style: { textAlign: "right" },
      render: (_, row) => (
        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
          <Link to={`/admin/users/${row.id}`} className="btn btn-ghost btn-sm" title="View Details">
            <Edit size={14} />
          </Link>
          {row.role !== "admin" && (
            <>
              <button 
                className={`btn btn-sm ${row.isBlocked ? "btn-success" : "btn-warning"}`}
                onClick={() => setBlockModal({ isOpen: true, user: row })}
                title={row.isBlocked ? "Unblock User" : "Block User"}
              >
                <Power size={14} />
              </button>
              <button 
                className="btn btn-danger btn-sm"
                onClick={() => setDeleteModal({ isOpen: true, user: row })}
                title="Delete User"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "24px" }}>
        <div>
          <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>User Management</h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>View and manage all registered users.</p>
        </div>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <div className="glass-card" style={{ padding: "24px" }}>
        {/* Filters */}
        <div style={{ display: "flex", gap: "16px", marginBottom: "24px", flexWrap: "wrap" }}>
          <SearchInput 
            value={search} 
            onChange={(v) => { setSearch(v); setPage(1); }} 
            placeholder="Search by ID, email, name..." 
            style={{ flex: 1, minWidth: "250px" }}
          />
          <select 
            className="form-input" 
            value={roleFilter} 
            onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
            style={{ width: "150px" }}
          >
            <option value="">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          <select 
            className="form-input" 
            value={statusFilter} 
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            style={{ width: "150px" }}
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>

        <DataTable 
          columns={columns}
          rows={users}
          total={total}
          page={page}
          limit={20}
          onPageChange={setPage}
          loading={loading}
          emptyText="No users found matching your filters."
        />
      </div>

      <ConfirmDialog 
        isOpen={blockModal.isOpen}
        onClose={() => setBlockModal({ isOpen: false, user: null })}
        onConfirm={handleBlockToggle}
        title={blockModal.user?.isBlocked ? "Unblock User" : "Block User"}
        message={blockModal.user?.isBlocked 
          ? `Are you sure you want to unblock ${blockModal.user?.email}? They will regain access to their account.`
          : `Are you sure you want to block ${blockModal.user?.email}? They will immediately lose access to their account.`}
        confirmText={blockModal.user?.isBlocked ? "Unblock" : "Block"}
        isDanger={!blockModal.user?.isBlocked}
      />

      <ConfirmDialog 
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, user: null })}
        onConfirm={handleDelete}
        title="Delete User"
        message={`Are you sure you want to delete ${deleteModal.user?.email}? This will soft-delete the account, block access, and revoke all sessions.`}
        confirmText="Delete Account"
        isDanger={true}
      />
    </div>
  );
}
