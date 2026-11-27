import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import LeadsView from "@/components/LeadsView";

export default async function Page() {
  const user = await getUser();
  if (!user || user.status !== "active") redirect("/login");
  return <Suspense><LeadsView user={user} /></Suspense>;
}
