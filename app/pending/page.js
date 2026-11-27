import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

export default async function Pending() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.status === "active") redirect("/");
  const disabled = user.status === "disabled";
  return (
    <div className="min-h-dvh grid place-items-center px-4">
      <div className="card p-8 max-w-sm text-center space-y-3">
        <div className="mx-auto size-12 rounded-full bg-amber-50 text-amber-600 grid place-items-center text-xl">⏳</div>
        <h1 className="text-lg font-semibold">{disabled ? "Account disabled" : "Waiting for approval"}</h1>
        <p className="text-sm text-zinc-500">
          {disabled
            ? "Your admin has disabled this account. Contact them if this is a mistake."
            : `Hi ${user.name.split(" ")[0]}, your account is created. Ask your admin to approve it, then refresh this page.`}
        </p>
        <div className="flex gap-2 justify-center pt-2">
          <a href="/" className="btn-primary">Refresh</a>
          <LogoutButton className="btn-outline" />
        </div>
      </div>
    </div>
  );
}
