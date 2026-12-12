import { Skeleton } from "@/components/ui/skeleton"

export function TablePageSkeleton({ columns = 6, rows = 6 }: { columns?: number; rows?: number }) {
    return (
        <div className="space-y-6" aria-busy="true" aria-label="Cargando listado">
            <div className="flex items-center justify-between gap-4">
                <div className="space-y-2">
                    <Skeleton className="h-9 w-48" />
                    <Skeleton className="h-4 w-64" />
                </div>
                <Skeleton className="h-9 w-36" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <Skeleton className="h-9 w-72" />
                <div className="flex gap-2">
                    <Skeleton className="h-8 w-20" />
                    <Skeleton className="h-8 w-20" />
                    <Skeleton className="h-8 w-20" />
                </div>
            </div>

            <div className="rounded-lg border">
                <div className="border-b bg-muted/30 p-3 grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                    {Array.from({ length: columns }).map((_, idx) => (
                        <Skeleton key={idx} className="h-4 w-20" />
                    ))}
                </div>
                <div className="divide-y">
                    {Array.from({ length: rows }).map((_, rowIdx) => (
                        <div
                            key={rowIdx}
                            className="p-3 grid gap-3 items-center"
                            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                        >
                            {Array.from({ length: columns }).map((__, colIdx) => (
                                <Skeleton key={colIdx} className="h-4 w-full max-w-[140px]" />
                            ))}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
