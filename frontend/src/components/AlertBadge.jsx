/**
 * AlertBadge.jsx — Color-coded IDS severity badge
 */
export default function AlertBadge({ severity, alertType }) {
  const config = {
    CRITICAL: { cls: "badge-danger",  icon: "🚨", label: "Critical" },
    HIGH:     { cls: "badge-danger",  icon: "🔴", label: "High" },
    MEDIUM:   { cls: "badge-warning", icon: "🟠", label: "Medium" },
    LOW:      { cls: "badge-info",    icon: "🔵", label: "Low" },
  };

  const typeLabels = {
    excessive_downloads:  "Excessive Downloads",
    login_failures:       "Login Failures",
    file_upload_burst:    "Upload Burst",
    large_file_anomaly:   "Large File",
    blocked_user_attempt: "Blocked User",
  };

  const { cls, icon, label } = config[severity] || config.MEDIUM;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
      <span className={`badge ${cls}`}>{icon} {label}</span>
      {alertType && (
        <span style={{ fontSize:"0.72rem", color:"var(--text-muted)" }}>
          {typeLabels[alertType] || alertType}
        </span>
      )}
    </div>
  );
}
