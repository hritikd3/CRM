import { cookies } from "next/headers";
import { getUser } from "@/lib/auth";
import { connectWithCode } from "@/lib/google";

/** Google sends the admin back here after they allow access. */
export async function GET(req) {
  const url = new URL(req.url);
  const back = (msg, ok = false) => Response.redirect(new URL(`/settings?google=${ok ? "ok" : encodeURIComponent(msg)}#meetings`, req.url), 302);
  const user = await getUser();
  if (!user || user.role !== "admin" || user.status !== "active") return back("Log in as an admin and try again");
  const jar = await cookies();
  const state = jar.get("g_oauth_state")?.value;
  jar.delete("g_oauth_state");
  if (url.searchParams.get("error")) return back("Google access was not allowed");
  if (!state || state !== url.searchParams.get("state")) return back("The sign-in link expired. Try again");
  try {
    const r = await connectWithCode(url.searchParams.get("code"), new URL("/api/google/callback", req.url).toString());
    if (r.missing.length) return back("Some permissions were unticked. Connect again and allow all of them");
    return back("", true);
  } catch (e) {
    return back(e.message || "Couldn't connect Google");
  }
}
