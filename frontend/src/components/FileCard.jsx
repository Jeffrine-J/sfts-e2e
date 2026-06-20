/**
 * FileCard.jsx — Individual file card with metadata, download, delete
 */
import { useState } from "react";
import api from "../api/axios";

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function getFileIcon(name = "") {
  const ext = name.split(".").pop()?.toLowerCase();
  const icons = {
    pdf: "📄", doc: "📝", docx: "📝", txt: "📋",
    jpg: "🖼️", jpeg: "🖼️", png: "🖼️", gif: "🖼️",
    mp4: "🎬", mp3: "🎵", wav: "🎵",
    zip: "📦", rar: "📦", gz: "📦",
    js: "⚡", py: "🐍", json: "📊",
    csv: "📊", xlsx: "📊",
  };
  return icons[ext] || "📁";
}

export default function FileCard({ file, onDelete }) {
  const [downloading, setDownloading] = useState(false);
  const [deleting,    setDeleting]    = useState(false);
  const [error,       setError]       = useState("");

  const handleDownload = async () => {
    setDownloading(true);
    setError("");
    try {
      const res = await api.get(`/files/${file.id}/download`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data]);
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = file.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${file.originalName}"? This cannot be undone.`)) return;
    setDeleting(true);
    setError("");
    try {
      await api.delete(`/files/${file.id}`);
      onDelete(file.id);
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  };

  return (
    <div className="glass-card fade-in" style={{ padding:"20px" }}>
      {/* Header */}
      <div style={{ display:"flex", gap:14, marginBottom:14, alignItems:"flex-start" }}>
        <div style={{
          fontSize:"2rem", width:48, height:48,
          display:"flex", alignItems:"center", justifyContent:"center",
          background:"var(--bg-input)", borderRadius:"var(--radius-sm)",
          flexShrink:0,
        }}>
          {getFileIcon(file.originalName)}
        </div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{
            fontWeight:600, fontSize:"0.95rem",
            color:"var(--text-primary)",
            whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis",
          }} title={file.originalName}>
            {file.originalName}
          </div>
          <div style={{ fontSize:"0.8rem", color:"var(--text-muted)", marginTop:2 }}>
            {formatBytes(file.sizeBytes)} · {formatDate(file.createdAt)}
          </div>
        </div>
      </div>

      {/* Encrypted Badge */}
      <div style={{ display:"flex", gap:6, marginBottom:14, flexWrap:"wrap" }}>
        <span className="badge badge-success">🔒 AES-256-GCM</span>
        <span className="badge badge-info">RSA-2048</span>
      </div>

      {/* SHA-256 Hash */}
      {file.sha256Hash && (
        <div style={{
          background:"var(--bg-input)", borderRadius:6,
          padding:"8px 10px", marginBottom:14,
          fontSize:"0.7rem", color:"var(--text-muted)",
          fontFamily:"monospace", overflow:"hidden",
          textOverflow:"ellipsis", whiteSpace:"nowrap",
        }} title={`SHA-256: ${file.sha256Hash}`}>
          SHA-256: {file.sha256Hash.slice(0, 24)}…
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="alert alert-error" style={{ marginBottom:12, fontSize:"0.8rem" }}>
          ⚠️ {error}
        </div>
      )}

      {/* Actions */}
      <div style={{ display:"flex", gap:8 }}>
        <button
          id={`download-${file.id}`}
          className="btn btn-primary btn-sm"
          style={{ flex:1 }}
          onClick={handleDownload}
          disabled={downloading}
        >
          {downloading ? <><div className="spinner" style={{width:14,height:14}}/> Decrypting…</> : "⬇ Download"}
        </button>
        <button
          id={`delete-${file.id}`}
          className="btn btn-danger btn-sm"
          onClick={handleDelete}
          disabled={deleting}
          title="Delete file"
        >
          {deleting ? <div className="spinner" style={{width:14,height:14}}/> : "🗑"}
        </button>
      </div>
    </div>
  );
}
