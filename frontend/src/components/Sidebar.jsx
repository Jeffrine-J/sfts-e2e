/**
 * Sidebar.jsx — Reusable sidebar navigation component
 */
import { Link, useLocation } from "react-router-dom";

export default function Sidebar({ items, title }) {
  const location = useLocation();

  return (
    <div className="sidebar">
      {title && <div className="sidebar-section">{title}</div>}
      {items.map((item, i) => {
        if (item.type === "divider") {
          return <div key={`div-${i}`} className="dropdown-divider" style={{ margin: "12px 0" }} />;
        }
        if (item.type === "section") {
          return <div key={`sec-${i}`} className="sidebar-section">{item.label}</div>;
        }

        const isActive = location.pathname === item.path || (item.exact === false && location.pathname.startsWith(item.path));

        return (
          <Link
            key={item.path}
            to={item.path}
            className={`sidebar-link ${isActive ? "active" : ""}`}
          >
            {item.icon} {item.label}
          </Link>
        );
      })}
    </div>
  );
}
