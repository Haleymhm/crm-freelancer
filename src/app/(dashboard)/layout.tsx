import { Sidebar } from "@/components/sidebar"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const session = await auth()

    if (!session?.user?.id) {
        redirect("/login")
    }

    return (
        <div className="flex min-h-screen flex-col md:h-screen md:flex-row bg-background">
            <Sidebar />
            <main className="flex-1 min-w-0 overflow-y-auto">
                <div className="container mx-auto p-4 sm:p-6">
                    {children}
                </div>
            </main>
        </div>
    )
}
