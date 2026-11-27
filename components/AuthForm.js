"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { BusyButton } from "./Feedback";

const APP = process.env.NEXT_PUBLIC_APP_NAME || "Lead Desk";

export default function AuthForm({ mode }) {
  const signup = mode === "signup";
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const { user } = await api(`/api/auth/${signup ? "signup" : "login"}`, { method: "POST", body: form });
      window.location.href = user.status !== "active" ? "/pending" : user.role === "admin" ? "/dashboard" : "/leads";
    } catch (e) {
      setErr(e.message); setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh grid place-items-center px-4 py-10 bg-gradient-to-b from-brand-50 to-[#f7f7f8]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5 justify-center">
          <div className="size-9 rounded-xl bg-brand-600 text-white grid place-items-center font-bold">{APP[0]}</div>
          <span className="text-lg font-semibold tracking-tight">{APP}</span>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h1>
            <p className="text-sm text-zinc-500 mt-1">
              {signup ? "Your admin will approve your account before you see leads." : "Log in to see your leads."}
            </p>
          </div>
          {signup && (
            <>
              <div><label className="label">Full name</label><input className="input" value={form.name} onChange={set("name")} required autoComplete="name" /></div>
              <div><label className="label">Phone (optional)</label><input className="input" value={form.phone} onChange={set("phone")} type="tel" autoComplete="tel" /></div>
            </>
          )}
          <div><label className="label">Email</label><input className="input" value={form.email} onChange={set("email")} type="email" required autoComplete="email" /></div>
          <div><label className="label">Password</label><input className="input" value={form.password} onChange={set("password")} type="password" required minLength={6} autoComplete={signup ? "new-password" : "current-password"} /></div>
          {err && <p className="text-sm text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{err}</p>}
          <BusyButton className="btn-primary w-full py-2.5" busy={busy} busyLabel={signup ? "Creating account…" : "Logging in…"}>{signup ? "Sign up" : "Log in"}</BusyButton>
        </form>
        <p className="text-center text-sm text-zinc-500 mt-4">
          {signup ? "Already have an account? " : "New to the team? "}
          <Link className="text-brand-600 font-medium hover:underline" href={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Sign up"}</Link>
        </p>
      </div>
    </div>
  );
}
