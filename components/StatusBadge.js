import { statusMeta } from "@/lib/constants";
export default function StatusBadge({ status, className = "" }) {
  const s = statusMeta(status);
  return (
    <span className={`chip ${s.color} ${className}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} /> {s.label}
    </span>
  );
}
