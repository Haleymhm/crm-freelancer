import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDateTime } from "@/lib/utils"
import { InteractionBadge } from "@/components/interacciones/interaction-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"

interface Interaction {
    id: string
    type: "EMAIL" | "LLAMADA" | "REUNION" | "NOTA" | "WHATSAPP"
    subject?: string | null
    notes?: string | null
    client?: { id?: string; name: string; type?: string } | null
    deal?: { id?: string; title: string } | null
    interactionDate: string | Date
}

interface RecentActivitiesProps {
    interactions: Interaction[]
}

export function RecentActivities({ interactions }: RecentActivitiesProps) {
    if (interactions.length === 0) {
        return (
            <Card>
                <CardHeader>
                    <CardTitle>Actividad Reciente</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground text-center py-4">
                        No hay actividad reciente
                    </p>
                </CardContent>
            </Card>
        )
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Actividad Reciente</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="space-y-4">
                    {interactions.map((interaction) => {
                        const clientName = interaction.client?.name ?? "—"

                        return (
                            <div key={interaction.id} className="flex items-start gap-3">
                                <Avatar className="h-8 w-8 shrink-0">
                                    <AvatarFallback className="text-xs bg-primary/10 text-primary">
                                        {interaction.type.charAt(0)}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <InteractionBadge type={interaction.type} />
                                        {interaction.subject && (
                                            <span className="text-sm font-medium truncate">
                                                {interaction.subject}
                                            </span>
                                        )}
                                    </div>
                                    {interaction.notes && (
                                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                                            {interaction.notes}
                                        </p>
                                    )}
                                    <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1">
                                        {interaction.client?.id ? (
                                            <Link
                                                href={`/clientes/${interaction.client.id}`}
                                                className="hover:underline text-foreground/80"
                                            >
                                                {clientName}
                                            </Link>
                                        ) : (
                                            <span>{clientName}</span>
                                        )}
                                        {interaction.deal && (
                                            <>
                                                <span>·</span>
                                                {interaction.deal.id ? (
                                                    <Link
                                                        href={`/pipeline/${interaction.deal.id}`}
                                                        className="hover:underline text-primary"
                                                    >
                                                        {interaction.deal.title}
                                                    </Link>
                                                ) : (
                                                    <span>{interaction.deal.title}</span>
                                                )}
                                            </>
                                        )}
                                    </p>
                                </div>
                                <span className="text-xs text-muted-foreground shrink-0">
                                    {formatDateTime(interaction.interactionDate)}
                                </span>
                            </div>
                        )
                    })}
                </div>
            </CardContent>
        </Card>
    )
}
