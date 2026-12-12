import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { FileQuestion, ArrowLeft } from "lucide-react"

export default function DashboardNotFound() {
    return (
        <Card className="mx-auto mt-10 max-w-lg">
            <CardContent className="flex flex-col items-center py-12 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <FileQuestion aria-hidden="true" className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold">Registro no encontrado</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">
                    El recurso que buscas no existe o no tienes permiso para verlo.
                </p>
                <Button asChild variant="outline" className="mt-6">
                    <Link href="/">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver al Dashboard
                    </Link>
                </Button>
            </CardContent>
        </Card>
    )
}
