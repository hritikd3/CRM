import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import TeamView from "@/components/TeamView";

export default async function Page() {
  const user = await getUser();
  if (!user || user.status !== "active") redirect("/login");
  if (user.role !== "admin") redirect("/leads");
  return <TeamView me={user} />;
}
