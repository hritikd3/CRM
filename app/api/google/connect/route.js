import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { authUrl, googleConfigured } from "@/lib/google";

/** Admin: start connecting the expert's Google account (opens Google's consent screen). */
export const GET = handler(async (req) => {
  await requireUser({ admin: true });
  if (!googleConfigured()) throw new HttpError(400, "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first");
  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  jar.set("g_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  const redirectUri = new URL("/api/google/callback", req.url).toString();
  return Response.redirect(authUrl(redirectUri, state), 302);
});
