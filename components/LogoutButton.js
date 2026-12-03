"use client";
import Icon from "./icons";
export default function LogoutButton({ className = "btn-ghost", label = "Log out" }) {
  return (
    <button className={className} onClick={async () => {
      // Stop sending this person's lead alerts to this device before logging out
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      } catch {}
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    }}>
      <Icon name="logout" /> {label}
    </button>
  );
}
