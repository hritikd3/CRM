import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import MeetingsView from "@/components/MeetingsView";

export const metadata = { title: "Expert calls" };

export default async function Page({ searchParams }) {
  const user = await getUser();
  if (!user || user.status !== "active") redirect("/login");
  const { lead } = await searchParams;
  return <MeetingsView user={user} leadId={lead && /^\d+$/.test(lead) ? lead : null} />;
}
