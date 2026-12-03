import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import TimeView from "@/components/TimeView";

export default async function Page() {
  const user = await getUser();
  if (!user || user.status !== "active") redirect("/login");
  if (user.role !== "admin" && user.role !== "manager") redirect("/leads");
  return <TimeView me={user} />;
}
