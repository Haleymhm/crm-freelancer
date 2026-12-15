import type { Metadata } from "next"
import { requireStaff } from "@/lib/admin/access"

export const metadata: Metadata = {
    title: "Administración",
    robots: { index: false, follow: false },
}

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    await requireStaff()
    return <div className="space-y-6">{children}</div>
}
