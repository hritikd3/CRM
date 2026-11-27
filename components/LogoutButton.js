"use client";
import Icon from "./icons";
export default function LogoutButton({ className = "btn-ghost", label = "Log out" }) {
  return (
    <button className={className} onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}>
      <Icon name="logout" /> {label}
    </button>
  );
}
