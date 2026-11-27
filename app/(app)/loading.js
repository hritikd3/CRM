import { Skeleton } from "@/components/Feedback";

/** Shown instantly while a page (Dashboard, Leads, Team, Settings) is loading. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="space-y-2"><Skeleton className="h-7 w-40" /><Skeleton className="h-4 w-64" /></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="card p-4 space-y-2.5"><Skeleton className="h-3 w-20" /><Skeleton className="h-6 w-12" /></div>)}
      </div>
      <div className="card divide-y divide-zinc-100">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-4">
            <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-28" /></div>
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
