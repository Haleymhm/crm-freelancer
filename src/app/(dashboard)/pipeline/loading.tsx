import { Skeleton } from "@/components/ui/skeleton"

export default function PipelineLoading() {
    return (
        <div className="flex h-[calc(100vh-5rem)] min-h-[600px] flex-col gap-4" aria-busy="true" aria-label="Cargando pipeline">
            <div className="flex items-center justify-between">
                <Skeleton className="h-7 w-44" />
                <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            <div className="flex items-center justify-between border-b pb-3">
                <Skeleton className="h-9 w-64" />
                <Skeleton className="h-9 w-40" />
            </div>
            <div className="flex-1 overflow-x-auto">
                <div className="grid h-full min-w-[1280px] grid-cols-6 gap-3">
                    {Array.from({ length: 6 }).map((_, col) => (
                        <div key={col} className="flex flex-col gap-2 rounded-xl bg-slate-100/80 p-2.5">
                            <Skeleton className="h-6 w-32" />
                            <Skeleton className="h-28 w-full rounded-lg" />
                            <Skeleton className="h-28 w-full rounded-lg" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
