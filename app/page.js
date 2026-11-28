import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.status !== "active") redirect("/pending");
  redirect(user.role === "admin" || user.role === "manager" ? "/dashboard" : "/leads");
}
