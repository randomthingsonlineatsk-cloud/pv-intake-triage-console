/// <reference types="vite/client" />
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import schema from "../../convex/schema"
import { api } from "../../convex/_generated/api"
import { classifyCase } from "../../convex/caseRules"
import { codeTerm } from "../../convex/smd"

const modules = import.meta.glob("../../convex/**/*.*s")

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-01T09:00:00Z")) })
afterEach(() => { vi.useRealTimers() })

const report = {
  productId: "product-a",
  patientSex: "female" as const,
  patientAgeYears: 61,
  eventDescription: "details",
  eventOnsetDate: "2026-11-25",
  reporterName: "Rita",
  reporterType: "healthcare_professional" as const,
  causality: "possible" as const,
  seriousnessCriteria: ["hospitalization"] as ("hospitalization" | "death")[],
}

async function team(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    await ctx.db.insert("companies", { name: "Demo Pharma (original demo)", slug: "demo-pharma", accessToken: "d".repeat(48), isDefault: true, createdByEmail: "system" })
    const companyId = (await ctx.db.query("companies").first())!._id
    await ctx.db.insert("safetyTeamRecipients", { email: "processor@team.test", name: "P", active: true })
    await ctx.db.insert("safetyTeamRecipients", { email: "physician@team.test", name: "M", active: true })
    const p = await ctx.db.insert("users", { email: "processor@team.test" })
    const m = await ctx.db.insert("users", { email: "physician@team.test" })
    return { companyId, p, m }
  })
}

describe("case rules", () => {
  it("codes reported terms with the Study Medical Dictionary", () => {
    expect(codeTerm("Shingles")).toEqual({ pt: "Herpes zoster", soc: "Infections" })
  })
  it("Day 0 is the awareness date; India counts a trial SAE from occurrence", () => {
    const c = classifyCase({ source: "study", seriousnessCriteria: ["hospitalization"], isExpected: false, reporterCausality: "related", patient: { sex: "male" }, reporter: { name: "Dr", email: "" }, eventTerm: "x", specialSituations: [], awareDate: "2026-12-01", onsetDate: "2026-11-25" })
    expect(c.deadlines.map((d) => `${d.authority} ${d.due}`)).toEqual(["FDA 2026-12-16", "EMA 2026-12-16", "CDSCO 2026-12-09"])
  })
})

describe("intake", () => {
  it("an invalid report runs no clock and asks the reporter for the missing information", async () => {
    const t = convexTest(schema, modules)
    const r = await t.mutation(api.ae.create, { ...report, patientSex: "unknown", patientAgeYears: undefined, eventTerm: "seizure", reporterEmail: "v@x.test" })
    expect(r.isExpedited).toBe(false)
    const row = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(row?.validity).toEqual({ valid: false, missing: ["an identifiable patient (age, sex or initials)"], specialOnly: false })
    const asks = await t.run((ctx) => ctx.db.query("followUps").collect())
    expect(asks).toHaveLength(1)
    expect(asks[0].authorEmail).toMatch(/automatic/)
  })

  it("a special situation without an adverse event is recorded, not expedited", async () => {
    const t = convexTest(schema, modules)
    const r = await t.mutation(api.ae.create, { ...report, eventTerm: "", seriousnessCriteria: [], specialSituations: ["pregnancy"], reporterEmail: "s@x.test" })
    const row = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(row?.eventTerm).toMatch(/special situation/)
    expect(row?.validity?.specialOnly).toBe(true)
    await expect(t.mutation(api.ae.create, { ...report, eventTerm: "", reporterEmail: "s2@x.test" })).rejects.toThrow(/special situation/)
  })

  it("an older literature report keeps its own Day 0", async () => {
    const t = convexTest(schema, modules)
    const r = await t.mutation(api.ae.create, { ...report, eventTerm: "seizure", source: "literature", awareDate: "2026-11-20", reporterEmail: "l@x.test" })
    const row = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(row?.deadlines?.[0]).toMatchObject({ authority: "FDA", from: "2026-11-20", due: "2026-12-05" })
  })
})

describe("medical review and follow-up versions", () => {
  it("needs a second person, can make a study case suspected, and locks it", async () => {
    const t = convexTest(schema, modules)
    const { companyId, p, m } = await team(t)
    const processor = t.withIdentity({ subject: `${p}|s1` })
    const physician = t.withIdentity({ subject: `${m}|s2` })
    const r = await t.mutation(api.ae.create, { ...report, source: "study", causality: "unrelated", eventTerm: "seizure", reporterEmail: "i@site.test" })
    const before = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(before?.deadlines?.map((d) => d.authority)).toEqual(["CDSCO"])
    expect((await processor.mutation(api.co.sendToMedicalReview, { companyId, reportId: r.reportId })).ok).toBe(true)
    const self = await processor.mutation(api.co.completeMedicalReview, { companyId, reportId: r.reportId, companyCausality: "probable", comment: "" })
    expect(self.ok).toBe(false)
    expect((await physician.mutation(api.co.completeMedicalReview, { companyId, reportId: r.reportId, companyCausality: "probable", comment: "temporal link" })).ok).toBe(true)
    const after = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(after?.reviewStage).toBe("locked")
    expect(after?.deadlines?.map((d) => d.authority)).toEqual(["FDA", "EMA", "CDSCO"])
  })

  it("a follow-up that completes an invalid case starts its clock on the follow-up date", async () => {
    const t = convexTest(schema, modules)
    const { companyId, p } = await team(t)
    const processor = t.withIdentity({ subject: `${p}|s1` })
    const r = await t.mutation(api.ae.create, { ...report, patientSex: "unknown", patientAgeYears: undefined, eventTerm: "seizure", reporterEmail: "f@x.test", awareDate: "2026-11-26" })
    const out = await processor.mutation(api.co.addFollowUpInfo, { companyId, reportId: r.reportId, receivedDate: "2026-11-30", note: "Reporter replied", patientAgeYears: 47 })
    expect(out.ok).toBe(true)
    const row = await t.run((ctx) => ctx.db.get(r.reportId))
    expect(row?.version).toBe(2)
    expect(row?.validity?.valid).toBe(true)
    expect(row?.deadlines?.[0]).toMatchObject({ from: "2026-11-30", due: "2026-12-15" })
    const v = await processor.query(api.co.caseVersions, { companyId, reportId: r.reportId })
    expect(v.ok && v.versions[0].changes).toEqual([{ field: "patientAgeYears", from: "", to: "47" }])
  })
})
