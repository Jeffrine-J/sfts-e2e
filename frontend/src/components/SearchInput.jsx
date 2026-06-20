/**
 * SearchInput.jsx — Search bar with icon
 */
import { Search } from "lucide-react";

export default function SearchInput({ value, onChange, placeholder = "Search...", style }) {
  return (
    <div style={{ position: "relative", ...style }}>
      <Search
        size={16}
        style={{
          position: "absolute", left: "12px", top: "50%",
          transform: "translateY(-50%)", color: "var(--text-muted)"
        }}
      />
      <input
        type="text"
        className="form-input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ paddingLeft: "36px" }}
      />
    </div>
  );
}
