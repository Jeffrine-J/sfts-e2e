/**
 * FileUploadZone.jsx — Drag-and-drop file upload with progress
 */
import { useState, useCallback, useRef } from "react";
import api from "../api/axios";

const MAX_MB = 500;
const MAX_BYTES = MAX_MB * 1024 * 1024;

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function FileUploadZone({ onUploadSuccess }) {
  const [dragging,  setDragging]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress,  setProgress]  = useState(0);
  const [error,     setError]     = useState("");
  const [success,   setSuccess]   = useState("");
  const inputRef = useRef(null);

  const uploadFile = useCallback(async (file) => {
    setError(""); setSuccess(""); setProgress(0);

    if (file.size > MAX_BYTES) {
      setError(`File too large. Maximum size is ${MAX_MB} MB.`);
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await api.post("/files/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => {
          if (e.total) setProgress(Math.round((e.loaded / e.total) * 100));
        },
      });
      setSuccess(`✓ "${file.name}" encrypted and uploaded.`);
      setProgress(100);
      onUploadSuccess?.(res.data.file);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      setTimeout(() => { setProgress(0); setSuccess(""); }, 3000);
    }
  }, [onUploadSuccess]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, [uploadFile]);

  const handleFileInput = (e) => {
    const file = e.target.files[0];
    if (file) uploadFile(file);
    e.target.value = ""; // reset
  };

  return (
    <div>
      {/* Drop Zone */}
      <div
        id="upload-zone"
        onClick={() => !uploading && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={{
          border: `2px dashed ${dragging ? "var(--accent)" : "var(--border)"}`,
          borderRadius: "var(--radius-lg)",
          padding: "48px 24px",
          textAlign: "center",
          cursor: uploading ? "wait" : "pointer",
          transition: "all 0.2s ease",
          background: dragging ? "var(--accent-glow)" : "var(--bg-input)",
          boxShadow: dragging ? "var(--shadow-glow)" : "none",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          style={{ display:"none" }}
          onChange={handleFileInput}
          disabled={uploading}
          id="file-input"
        />

        {uploading ? (
          <div>
            <div style={{ fontSize:"2.5rem", marginBottom:12 }}>🔐</div>
            <div style={{ fontWeight:600, color:"var(--accent)", marginBottom:8 }}>
              Encrypting & Uploading…
            </div>
            <div style={{ fontSize:"0.85rem", color:"var(--text-muted)", marginBottom:16 }}>
              {progress}%
            </div>
            <div className="progress-bar" style={{ maxWidth:300, margin:"0 auto" }}>
              <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize:"3rem", marginBottom:12 }}>
              {dragging ? "📥" : "☁️"}
            </div>
            <div style={{ fontWeight:600, fontSize:"1rem", color:"var(--text-primary)", marginBottom:6 }}>
              {dragging ? "Drop to encrypt & upload" : "Drag & drop a file here"}
            </div>
            <div style={{ color:"var(--text-muted)", fontSize:"0.85rem", marginBottom:16 }}>
              or click to browse · Max {MAX_MB} MB
            </div>
            <div style={{ display:"flex", justifyContent:"center", gap:8, flexWrap:"wrap" }}>
              <span className="badge badge-success">🔒 AES-256-GCM</span>
              <span className="badge badge-info">RSA-2048 Key Wrap</span>
              <span className="badge badge-neutral">SHA-256 Verified</span>
            </div>
          </div>
        )}
      </div>

      {/* Size indicator */}
      <div style={{
        marginTop:8, display:"flex", justifyContent:"space-between",
        fontSize:"0.75rem", color:"var(--text-muted)"
      }}>
        <span>All files are encrypted end-to-end before storage</span>
        <span>Max: {MAX_MB} MB</span>
      </div>

      {/* Feedback */}
      {error   && <div className="alert alert-error   mt-4">{error}</div>}
      {success && <div className="alert alert-success mt-4">{success}</div>}
    </div>
  );
}
