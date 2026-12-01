/// <reference types="vite/client" />
import { convexTest } from "convex-test"
import { describe, expect, it } from "vitest"
import schema from "../../convex/schema"
import { api } from "../../convex/_generated/api"
import { parseRsiFile, parseCcsiFile, rsiInForce } from "../../convex/referenceInfo"
import rsiText from "./fixtures/rsi-ostrevia.json?raw"
import ccsiText from "./fixtures/ccsi-ostrevia.json?raw"

const modules = import.meta.glob("../../convex/**/*.*s")

const report = {
  patientAgeYears: 50,
  patientSex: "male" as const,
  eventDescription: "details",
  reporterName: "Dr Rao",
  reporterType: "healthcare_professional" as const,
  causality: "related" as const,
  seriousnessCriteria: ["hospitalization"] as ("hospitalization" | "death")[],
}

async function companyWith(t: ReturnType<typeof convexTest>, reference: unknown) {
  return await t.run(async (ctx) => {
    const companyId = await ctx.db.insert("companies", { name: "Halcyon Demo", slug: "halcyon-demo", accessToken: "x".repeat(48), isDefault: false, createdByEmail: "lead@team.test" })
    await ctx.db.insert("safetyTeamRecipients", { email: "lead@team.test", name: "Lead", active: true, companyId })
    const productId = await ctx.db.insert("companyProducts", { companyId, name: "lumiravostat (Ostrevia)", description: "trial product", knownEvents: [], reference })
    const userId = await ctx.db.insert("users", { email: "lead@team.test" })
    return { companyId, productId, userId }
  })
}

describe("reference files", () => {
  it("reads the Protocol Builder RSI file and picks the version in force by region", () => {
    const eu = parseRsiFile(rsiText, "EU")
    expect(eu.versions.map((v) => v.edition)).toEqual([2, 3])
    expect(rsiInForce(eu, "2026-01-10")?.edition).toBe(2)
    expect(rsiInForce(parseRsiFile(rsiText, "US"), "2026-01-10")?.edition).toBe(3)
    expect(() => parseRsiFile(ccsiText, "EU")).toThrow(/not an RSI file/)
  })

  it("reads the Labelling Workbench CCSI file", () => {
    const c = parseCcsiFile(ccsiText)
    expect(c.productName).toBe("Ostrevia (lumiravostat)")
    expect(c.version).toBe("3.0")
    expect(() => parseCcsiFile(rsiText)).toThrow(/not a CCSI file/)
  })

  it("judges a trial report against the RSI in force on its onset date and freezes the basis", async () => {
    const t = convexTest(schema, modules)
    const { companyId, productId } = await companyWith(t, parseRsiFile(rsiText, "EU"))
    const trial = { ...report, companyId, productId, source: "study" as const, studyId: "HRP-301" }
    const before = await t.mutation(api.ae.create, { ...trial, eventTerm: "URTI", eventOnsetDate: "2026-01-10", reporterEmail: "a@site.test" })
    const after = await t.mutation(api.ae.create, { ...trial, eventTerm: "nasopharyngitis", eventOnsetDate: "2026-03-01", reporterEmail: "b@site.test" })
    const authorities = async (id: typeof before.reportId) => (await t.run((ctx) => ctx.db.get(id)))?.deadlines?.map((d) => `${d.authority} ${d.days}`)
    // edition 2 had no URTI: a SUSAR for the FDA and the EMA; India takes every trial SAE in 14 days
    expect(await authorities(before.reportId)).toEqual(["FDA 15", "EMA 15", "CDSCO 14"])
    // edition 3 lists URTI, and nasopharyngitis codes to the same SMD preferred term
    expect(await authorities(after.reportId)).toEqual(["CDSCO 14"])
    const row = await t.run((ctx) => ctx.db.get(before.reportId))
    expect(row?.referenceBasis).toMatch(/edition 2/)
    const fatal = await t.mutation(api.ae.create, { ...trial, eventTerm: "ALT increased", eventOnsetDate: "2026-03-01", reporterEmail: "c@site.test", seriousnessCriteria: ["death"] })
    expect(await authorities(fatal.reportId)).toEqual(["FDA 7", "EMA 7", "CDSCO 14"])
  })

  it("judges a marketed product's report against the CCSI", async () => {
    const t = convexTest(schema, modules)
    const { companyId, productId } = await companyWith(t, parseCcsiFile(ccsiText))
    const listed = await t.mutation(api.ae.create, { ...report, companyId, productId, eventTerm: "shingles", eventOnsetDate: "2026-09-01", reporterEmail: "d@site.test" })
    const unlisted = await t.mutation(api.ae.create, { ...report, companyId, productId, eventTerm: "seizure", eventOnsetDate: "2026-09-01", reporterEmail: "e@site.test" })
    const of = async (id: typeof listed.reportId) => (await t.run((ctx) => ctx.db.get(id)))?.deadlines?.map((d) => d.authority)
    expect(await of(listed.reportId)).toEqual(["EMA"])
    expect(await of(unlisted.reportId)).toEqual(["FDA", "EMA", "CDSCO"])
  })

  it("a team member imports an RSI file as a new product; others cannot", async () => {
    const t = convexTest(schema, modules)
    const { companyId, userId } = await companyWith(t, undefined)
    const member = t.withIdentity({ subject: `${userId}|session` })
    const out = await member.mutation(api.co.importReference, { companyId, kind: "rsi", text: rsiText, region: "IN" })
    expect(out.ok).toBe(true)
    if (out.ok) expect(out.summary).toMatch(/India: edition 2 from 2025-02-14; edition 3 from 2026-02-10/)
    const list = await member.query(api.co.products, { companyId })
    expect(list.ok && list.products.some((p) => p.reference?.kind === "rsi")).toBe(true)
    const stranger = await t.mutation(api.co.importReference, { companyId, kind: "ccsi", text: ccsiText })
    expect(stranger.ok).toBe(false)
  })
})
