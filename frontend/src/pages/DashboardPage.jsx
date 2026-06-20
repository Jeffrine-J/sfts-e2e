/**
 * DashboardPage.jsx — My Files overview (v2.0)
 */
import { useState, useEffect, useRef } from "react";
import api from "../api/axios";
import DataTable from "../components/DataTable";
import ConfirmDialog from "../components/ConfirmDialog";
import { UploadCloud, Download, Trash2, File as FileIcon, HardDrive } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function DashboardPage() {
  const { user } = useAuth();
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  const [deleteModal, setDeleteModal] = useState({ isOpen: false, fileId: null, fileName: "" });

  useEffect(() => {
    fetchFiles();
  }, []);

  const fetchFiles = async () => {
    setLoading(true);
    try {
      const res = await api.get("/files");
      setFiles(res.data.files);
    } catch (err) {
      setError("Failed to load files.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = "";

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    setUploadProgress(0);
    setError("");

    try {
      await api.post("/files/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (ev) => {
          if (ev.total) setUploadProgress(Math.round((ev.loaded * 100) / ev.total));
        },
      });
      fetchFiles(); // reload list
    } catch (err) {
      setError(err.message || "Upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDownload = async (file) => {
    try {
      const res = await api.get(`/files/${file.id}/download`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", file.originalName);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError("Download failed. The file may be corrupted or you lack permissions.");
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/files/${deleteModal.fileId}`);
      fetchFiles();
    } catch (err) {
      setError(err.message || "Failed to delete file.");
    }
  };

  const formatSize = (bytes) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024, sizes = ["Bytes", "KB", "MB", "GB"], i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const totalStorage = files.reduce((acc, f) => acc + f.sizeBytes, 0);

  const columns = [
    {
      key: "name", label: "File Name",
      render: (_, row) => (
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <FileIcon size={18} className="text-accent" />
          <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{row.originalName}</span>
        </div>
      )
    },
    { key: "size", label: "Size", render: (_, row) => formatSize(row.sizeBytes) },
    { key: "date", label: "Uploaded At", render: (_, row) => new Date(row.createdAt).toLocaleString() },
    {
      key: "actions", label: "Actions", style: { textAlign: "right" },
      render: (_, row) => (
        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
          <button className="btn btn-ghost btn-sm" onClick={() => handleDownload(row)} title="Download (Decrypted)">
            <Download size={16} /> Download
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => setDeleteModal({ isOpen: true, fileId: row.id, fileName: row.originalName })} title="Delete File">
            <Trash2 size={16} /> Delete
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="container fade-in" style={{ padding: "32px 24px", maxWidth: "1200px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "24px" }}>
        <div>
          <h1 style={{ marginBottom: "8px", fontSize: "1.8rem" }}>My Files</h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>Securely upload, store, and download your encrypted files.</p>
        </div>
        <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
            <HardDrive size={16} /> <strong>{formatSize(totalStorage)}</strong> Used
          </div>
          <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <><UploadCloud size={18} /> Upload File</>}
          </button>
          <input type="file" ref={fileInputRef} style={{ display: "none" }} onChange={handleUpload} />
        </div>
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      {uploading && (
        <div className="glass-card mb-4" style={{ padding: "16px 24px", display: "flex", alignItems: "center", gap: "16px" }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "0.85rem" }}>
              <span>Uploading & Encrypting...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="progress-bar">
              <div className="progress-bar-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          </div>
        </div>
      )}

      <div className="glass-card" style={{ padding: "24px" }}>
        <DataTable 
          columns={columns}
          rows={files}
          loading={loading}
          emptyText="No files found. Upload a file to get started."
        />
      </div>

      <ConfirmDialog 
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, fileId: null, fileName: "" })}
        onConfirm={handleDelete}
        title="Delete File"
        message={`Are you sure you want to delete "${deleteModal.fileName}"? This action cannot be undone.`}
        confirmText="Delete File"
        isDanger={true}
      />
    </div>
  );
}
