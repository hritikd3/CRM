import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import Shell from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }) {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.status !== "active") redirect("/pending");
  return <Shell user={user}>{children}</Shell>;
}
