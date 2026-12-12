import type { DealStage } from "@prisma/client"

export interface StageConfig {
    value: DealStage
    label: string
    shortLabel: string
    color: string
    badgeClass: string
}

export const DEAL_STAGES: StageConfig[] = [
    {
        value: "PROSPECTO",
        label: "Prospección",
        shortLabel: "Prospecto",
        color: "bg-yellow-500",
        badgeClass: "border-yellow-200 bg-yellow-50 text-yellow-800",
    },
    {
        value: "CONTACTADO",
        label: "Contactado",
        shortLabel: "Contactado",
        color: "bg-blue-500",
        badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
    },
    {
        value: "PROPUESTA_ENVIADA",
        label: "Propuesta Enviada",
        shortLabel: "Propuesta",
        color: "bg-purple-500",
        badgeClass: "border-purple-200 bg-purple-50 text-purple-800",
    },
    {
        value: "NEGOCIACION",
        label: "Negociación",
        shortLabel: "Negociación",
        color: "bg-orange-500",
        badgeClass: "border-orange-200 bg-orange-50 text-orange-800",
    },
    {
        value: "CERRADO_GANADO",
        label: "Cerrado Ganado",
        shortLabel: "Ganado",
        color: "bg-green-500",
        badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    },
    {
        value: "CERRADO_PERDIDO",
        label: "Cerrado Perdido",
        shortLabel: "Perdido",
        color: "bg-red-500",
        badgeClass: "border-red-200 bg-red-50 text-red-800",
    },
]

export const DEAL_STAGE_MAP: Record<DealStage, StageConfig> = DEAL_STAGES.reduce(
    (acc, stage) => {
        acc[stage.value] = stage
        return acc
    },
    {} as Record<DealStage, StageConfig>
)
