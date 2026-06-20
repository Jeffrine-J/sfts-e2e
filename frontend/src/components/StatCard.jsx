/**
 * StatCard.jsx — Analytics metric display
 */
export default function StatCard({ title, value, icon, trend, color = "accent" }) {
  return (
    <div className="stat-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "8px", fontWeight: 500 }}>
            {title}
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700, color: "var(--text-primary)" }}>
            {value}
          </div>
          {trend && (
            <div style={{
              fontSize: "0.75rem", marginTop: "8px",
              color: trend.startsWith("+") ? "var(--success)" : "var(--danger)",
              display: "flex", alignItems: "center", gap: "4px"
            }}>
              {trend.startsWith("+") ? "↑" : "↓"} {trend}
            </div>
          )}
        </div>
        <div style={{
          width: "48px", height: "48px", borderRadius: "12px",
          background: `var(--${color}-glow, rgba(0,0,0,0.05))`,
          color: `var(--${color})`, display: "flex",
          alignItems: "center", justifyContent: "center"
        }}>
          {icon}
        </div>
      </div>
    </div>
  );
}
