import { describe, expect, it } from "vitest"
import { nextProductCode, normalizeProductCode } from "@/lib/products/codes"
import {
    grossPriceFromNet,
    netPriceFromInput,
} from "@/lib/products/pricing"
import { productSchema, updateProductSchema } from "@/lib/validations/product"

describe("productSchema", () => {
    const validProduct = {
        code: "prod-001",
        name: "Diseño web",
        description: "Diseño de una landing page",
        unitPrice: 100,
        taxRate: 16,
        priceMode: "NET" as const,
        active: true,
    }

    it("normaliza el código y aplica los valores por defecto", () => {
        const parsed = productSchema.parse({
            name: "Diseño web",
            unitPrice: 100,
        })

        expect(parsed.code).toBeUndefined()
        expect(parsed.taxRate).toBe(16)
        expect(parsed.priceMode).toBe("NET")
        expect(parsed.active).toBe(true)

        expect(productSchema.parse(validProduct).code).toBe("PROD-001")
    })

    it("rechaza precios y tasas de impuesto inválidos", () => {
        expect(
            productSchema.safeParse({ name: "Producto", unitPrice: -1 }).success
        ).toBe(false)
        expect(
            productSchema.safeParse({
                name: "Producto",
                unitPrice: 100,
                taxRate: 101,
            }).success
        ).toBe(false)
    })

    it("permite reactivar un producto con una actualización parcial", () => {
        const parsed = updateProductSchema.parse({ active: true })
        expect(parsed.active).toBe(true)
        expect(parsed.name).toBeUndefined()
    })
})

describe("nextProductCode", () => {
    it("sugiere el siguiente código consecutivo con tres dígitos", () => {
        expect(nextProductCode([])).toBe("PROD-001")
        expect(nextProductCode(["PROD-001", "PROD-002"])).toBe("PROD-003")
    })

    it("no reutiliza el código de un producto archivado", () => {
        expect(nextProductCode(["PROD-001", "PROD-009"])).toBe("PROD-010")
    })

    it("ignora códigos personalizados y normaliza mayúsculas", () => {
        expect(nextProductCode(["SERVICIO", "prod-004"])).toBe("PROD-005")
        expect(normalizeProductCode("  prod-001 ")).toBe("PROD-001")
    })
})

describe("precios de productos", () => {
    it("convierte un precio con IVA a su importe neto", () => {
        expect(netPriceFromInput(116, 16, "GROSS")).toBe(100)
    })

    it("deriva el precio con IVA a partir del importe neto", () => {
        expect(grossPriceFromNet(100, 16)).toBe(116)
        expect(grossPriceFromNet(100, 0)).toBe(100)
    })
})
