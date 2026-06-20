/**
 * DataTable.jsx — Sortable, paginated table with empty state
 */
export default function DataTable({
  columns,
  rows,
  total,
  page,
  limit,
  onPageChange,
  loading,
  emptyText = "No records found.",
}) {
  const totalPages = Math.ceil(total / limit);

  return (
    <div>
      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={col.style}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} style={{ textAlign:"center", padding:"40px" }}>
                  <div style={{ display:"flex", justifyContent:"center" }}>
                    <div className="spinner" />
                  </div>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} style={{ textAlign:"center", padding:"40px", color:"var(--text-muted)" }}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={row.id || idx} className="fade-in">
                  {columns.map((col) => (
                    <td key={col.key}>
                      {col.render ? col.render(row[col.key], row) : (row[col.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{
          display:"flex", alignItems:"center", justifyContent:"space-between",
          padding:"16px 0", borderTop:"1px solid var(--border)", marginTop:8
        }}>
          <span style={{ fontSize:"0.8rem", color:"var(--text-muted)" }}>
            Showing {Math.min((page - 1) * limit + 1, total)}–{Math.min(page * limit, total)} of {total}
          </span>
          <div style={{ display:"flex", gap:8 }}>
            <button
              className="btn btn-ghost btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              ← Prev
            </button>
            <span style={{ padding:"6px 12px", fontSize:"0.85rem", color:"var(--text-secondary)" }}>
              {page} / {totalPages}
            </span>
            <button
              className="btn btn-ghost btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
