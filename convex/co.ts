import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import type { MutationCtx, QueryCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { internal } from "./_generated/api"
import { reportValidator, taskValidator, alertValidator } from "./ae"
import { FORBIDDEN, companyRecipients, companyReports, listCompanyProducts, memberAccess, reportInCompany } from "./companyLib"
import { followUpValidator, forbiddenResult, invalidResult, recordReply, sendFollowUp } from "./followups"
import { processEscalations } from "./escalations"
import { describeReference, parseCcsiFile, parseRsiFile, type ProductReference } from "./referenceInfo"
import { assess, codeOf, NO_EVENT, todayUtc } from "./ae"
import { resolveProduct } from "./companyLib"
import { diffFields, isDate, type WhoUmc } from "./caseRules"
import { changeValidator, seriousnessValidator, sexValidator, whoUmcValidator } from "./caseFields"

// Every endpoint here takes a companyId and checks the caller is a signed-in,
// active member of THAT company before touching anything. Records are only
// ever reached through that company's own reports, so one company can never
// read or change another's data.

const FEED_SIZE = 200
const STATUS = v.union(v.literal("new"), v.literal("in_review"), v.literal("reported"), v.literal("closed"))
const ok = v.object({ ok: v.literal(true) })
const forbidden = forbiddenResult

async function ownReport(ctx: Pick<QueryCtx, "db">, company: Doc<"companies">, reportId: Id<"aeReports">) {
  const report = await ctx.db.get(reportId)
  return report && reportInCompany(report, company) ? report : null
}

export const dashboard = query({
  args: { companyId: v.id("companies") },
  returns: v.union(
    v.object({ ok: v.literal(true), reports: v.array(reportValidator), tasks: v.array(taskValidator), alerts: v.array(alertValidator) }),
    forbidden,
  ),
  handler: async (ctx, { companyId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const reports = await companyReports(ctx, access.company, FEED_SIZE)
    const tasks: Doc<"tasks">[] = []
    const alerts: Doc<"alerts">[] = []
    for (const r of reports) {
      tasks.push(...(await ctx.db.query("tasks").withIndex("by_reportId", (q) => q.eq("reportId", r._id)).collect()))
      alerts.push(...(await ctx.db.query("alerts").withIndex("by_reportId", (q) => q.eq("reportId", r._id)).collect()))
    }
    return { ok: true as const, reports, tasks, alerts }
  },
})

export const completeTask = mutation({
  args: { companyId: v.id("companies"), taskId: v.id("tasks"), done: v.boolean() },
  returns: v.union(ok, forbidden),
  handler: async (ctx, { companyId, taskId, done }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const task = await ctx.db.get(taskId)
    if (!task || !(await ownReport(ctx, access.company, task.reportId))) return FORBIDDEN
    await ctx.db.patch(taskId, { done })
    return { ok: true as const }
  },
})

export const updateReportStatus = mutation({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports"), status: STATUS },
  returns: v.union(ok, forbidden),
  handler: async (ctx, { companyId, reportId, status }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const report = await ownReport(ctx, access.company, reportId)
    if (!report) return FORBIDDEN
    if (report.status !== status) {
      await ctx.db.patch(reportId, { status })
      await ctx.db.insert("auditLog", { reportId, actorEmail: access.email, action: "status_change", fromValue: report.status, toValue: status })
    }
    return { ok: true as const }
  },
})

export const retryAlert = mutation({
  args: { companyId: v.id("companies"), alertId: v.id("alerts") },
  returns: v.union(ok, forbidden),
  handler: async (ctx, { companyId, alertId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const alert = await ctx.db.get(alertId)
    if (!alert || !(await ownReport(ctx, access.company, alert.reportId))) return FORBIDDEN
    await ctx.db.patch(alertId, { status: "pending", error: undefined })
    await ctx.scheduler.runAfter(0, internal.ae.dispatchAlert, { alertId })
    return { ok: true as const }
  },
})

export const auditLog = query({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports") },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      entries: v.array(v.object({ _id: v.id("auditLog"), _creationTime: v.number(), actorEmail: v.string(), action: v.string(), fromValue: v.optional(v.string()), toValue: v.optional(v.string()) })),
    }),
    forbidden,
  ),
  handler: async (ctx, { companyId, reportId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok || !(await ownReport(ctx, access.company, reportId))) return FORBIDDEN
    const entries = await ctx.db.query("auditLog").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).order("desc").take(50)
    return { ok: true as const, entries }
  },
})

// ---- follow-ups ------------------------------------------------------------

export const followUps = query({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports") },
  returns: v.union(v.object({ ok: v.literal(true), items: v.array(followUpValidator) }), forbidden),
  handler: async (ctx, { companyId, reportId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok || !(await ownReport(ctx, access.company, reportId))) return FORBIDDEN
    const items = await ctx.db.query("followUps").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).order("asc").take(100)
    return { ok: true as const, items }
  },
})

export const sendFollowUpToReporter = mutation({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports"), message: v.string() },
  returns: v.union(ok, forbidden, invalidResult),
  handler: async (ctx, { companyId, reportId, message }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const report = await ownReport(ctx, access.company, reportId)
    if (!report) return FORBIDDEN
    return await sendFollowUp(ctx, access.email, report, message)
  },
})

export const logReporterReply = mutation({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports"), message: v.string() },
  returns: v.union(ok, forbidden, invalidResult),
  handler: async (ctx, { companyId, reportId, message }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    if (!(await ownReport(ctx, access.company, reportId))) return FORBIDDEN
    return await recordReply(ctx, access.email, reportId, message)
  },
})

export const runReminders = mutation({
  args: { companyId: v.id("companies") },
  returns: v.union(v.object({ ok: v.literal(true), escalated: v.number() }), forbidden),
  handler: async (ctx, { companyId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    return { ok: true as const, escalated: await processEscalations(ctx, Date.now(), access.company) }
  },
})

// ---- team ------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const recipientValidator = v.object({ _id: v.id("safetyTeamRecipients"), _creationTime: v.number(), email: v.string(), name: v.string(), active: v.boolean() })
const teamResult = v.union(ok, v.object({ ok: v.literal(false), code: v.union(v.literal("FORBIDDEN"), v.literal("INVALID"), v.literal("DUPLICATE"), v.literal("LAST_MEMBER")), message: v.string() }))

export const team = query({
  args: { companyId: v.id("companies") },
  returns: v.union(v.object({ ok: v.literal(true), members: v.array(recipientValidator) }), forbidden),
  handler: async (ctx, { companyId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const members = (await companyRecipients(ctx, access.company)).filter((r) => r.active)
    return { ok: true as const, members: members.map(({ _id, _creationTime, email, name, active }) => ({ _id, _creationTime, email, name, active })) }
  },
})

export const addMember = mutation({
  args: { companyId: v.id("companies"), email: v.string(), name: v.string() },
  returns: teamResult,
  handler: async (ctx, { companyId, email: rawEmail, name }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const email = rawEmail.trim().toLowerCase()
    if (!EMAIL_RE.test(email)) return { ok: false as const, code: "INVALID" as const, message: "Enter a valid email address." }
    const members = await companyRecipients(ctx, access.company)
    const existing = members.find((m) => m.email === email)
    if (existing?.active) return { ok: false as const, code: "DUPLICATE" as const, message: "That person is already on the team." }
    if (existing) {
      await ctx.db.patch(existing._id, { active: true, name: name.trim() || existing.name })
      return { ok: true as const }
    }
    if (members.filter((m) => m.active).length >= 25) return { ok: false as const, code: "INVALID" as const, message: "A demo team can have up to 25 members." }
    await ctx.db.insert("safetyTeamRecipients", { email, name: name.trim() || email, active: true, companyId: access.company._id })
    return { ok: true as const }
  },
})

export const removeMember = mutation({
  args: { companyId: v.id("companies"), id: v.id("safetyTeamRecipients") },
  returns: teamResult,
  handler: async (ctx, { companyId, id }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const members = (await companyRecipients(ctx, access.company)).filter((m) => m.active)
    if (!members.some((m) => m._id === id)) return FORBIDDEN
    if (members.length <= 1) return { ok: false as const, code: "LAST_MEMBER" as const, message: "At least one team member must remain, or nobody could sign back in." }
    await ctx.db.patch(id, { active: false })
    return { ok: true as const }
  },
})

// ---- products --------------------------------------------------------------

const MAX_PRODUCTS = 20
const productValidator = v.object({
  id: v.string(), name: v.string(), description: v.string(), knownEvents: v.array(v.string()), editable: v.boolean(),
  reference: v.optional(v.object({ kind: v.union(v.literal("rsi"), v.literal("ccsi")), summary: v.string(), inn: v.optional(v.string()) })),
})

export const products = query({
  args: { companyId: v.id("companies") },
  returns: v.union(v.object({ ok: v.literal(true), products: v.array(productValidator) }), forbidden),
  handler: async (ctx, { companyId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const list = await listCompanyProducts(ctx, access.company)
    return {
      ok: true as const,
      products: list.map((p) => ({
        id: p.id, name: p.name, description: p.description, knownEvents: p.knownEvents, editable: !access.company.isDefault,
        ...(p.reference ? { reference: { kind: p.reference.kind, summary: describeReference(p.reference), ...(p.reference.inn ? { inn: p.reference.inn } : {}) } } : {}),
      })),
    }
  },
})

export const addProduct = mutation({
  args: { companyId: v.id("companies"), name: v.string(), description: v.string(), knownEvents: v.string() },
  returns: teamResult,
  handler: async (ctx, { companyId, name, description, knownEvents }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    if (access.company.isDefault) return { ok: false as const, code: "INVALID" as const, message: "The original demo company's products are fixed." }
    const cleanName = name.trim()
    if (cleanName.length < 2 || cleanName.length > 80) return { ok: false as const, code: "INVALID" as const, message: "Use a product name between 2 and 80 characters." }
    const events = [...new Set(knownEvents.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))]
    if (events.length > 40 || events.some((e) => e.length > 80)) return { ok: false as const, code: "INVALID" as const, message: "List up to 40 events, each under 80 characters." }
    const existing = await ctx.db.query("companyProducts").withIndex("by_companyId", (q) => q.eq("companyId", companyId)).collect()
    if (existing.length >= MAX_PRODUCTS) return { ok: false as const, code: "INVALID" as const, message: `A demo company can have up to ${MAX_PRODUCTS} products.` }
    await ctx.db.insert("companyProducts", { companyId, name: cleanName, description: description.trim().slice(0, 300), knownEvents: events })
    return { ok: true as const }
  },
})

export const removeProduct = mutation({
  args: { companyId: v.id("companies"), productId: v.id("companyProducts") },
  returns: teamResult,
  handler: async (ctx, { companyId, productId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const product = await ctx.db.get(productId)
    if (!product || product.companyId !== companyId) return FORBIDDEN
    await ctx.db.delete(productId)
    return { ok: true as const }
  },
})

// ---- reference safety information from other apps --------------------------

const importResult = v.union(
  v.object({ ok: v.literal(true), productId: v.id("companyProducts"), summary: v.string(), created: v.boolean() }),
  v.object({ ok: v.literal(false), code: v.union(v.literal("FORBIDDEN"), v.literal("INVALID")), message: v.string() }),
)
const invalidMsg = (message: string) => ({ ok: false as const, code: "INVALID" as const, message })

// Imports an RSI file (Protocol Builder) or a CCSI file (Labelling Workbench).
// With productId it replaces that product's reference; without, it adds a
// product named from the file.
export const importReference = mutation({
  args: {
    companyId: v.id("companies"),
    kind: v.union(v.literal("rsi"), v.literal("ccsi")),
    text: v.string(),
    region: v.optional(v.union(v.literal("US"), v.literal("EU"), v.literal("IN"))),
    productId: v.optional(v.id("companyProducts")),
  },
  returns: importResult,
  handler: async (ctx, a) => {
    const access = await memberAccess(ctx, a.companyId)
    if (!access.ok) return FORBIDDEN
    if (access.company.isDefault) return invalidMsg("The original demo company's products are fixed. Create your own company to import reference files.")
    let ref: ProductReference
    try {
      ref = a.kind === "rsi" ? parseRsiFile(a.text, a.region ?? "EU") : parseCcsiFile(a.text)
    } catch (e) {
      return invalidMsg(e instanceof Error ? e.message : "The file could not be read.")
    }
    const terms = ref.kind === "rsi" ? [...new Set(ref.versions.flatMap((v) => v.terms.map((t) => t.term.toLowerCase())))].slice(0, 40) : []
    const summary = describeReference(ref)
    if (a.productId) {
      const p = await ctx.db.get(a.productId)
      if (!p || p.companyId !== a.companyId) return FORBIDDEN
      await ctx.db.patch(a.productId, { reference: ref, ...(terms.length ? { knownEvents: terms } : {}) })
      return { ok: true as const, productId: a.productId, summary, created: false }
    }
    const existing = await ctx.db.query("companyProducts").withIndex("by_companyId", (q) => q.eq("companyId", a.companyId)).collect()
    if (existing.length >= MAX_PRODUCTS) return invalidMsg(`A demo company can have up to ${MAX_PRODUCTS} products.`)
    const description = ref.kind === "rsi"
      ? `Investigational product${ref.code ? ` ${ref.code}` : ""}. Expectedness from the Investigator's Brochure RSI in force on the onset date.`
      : `Marketed product. Listedness from CCSI ${ref.version}.`
    const productId = await ctx.db.insert("companyProducts", { companyId: a.companyId, name: ref.productName, description, knownEvents: terms, reference: ref })
    return { ok: true as const, productId, summary, created: true }
  },
})

export const clearReference = mutation({
  args: { companyId: v.id("companies"), productId: v.id("companyProducts") },
  returns: teamResult,
  handler: async (ctx, { companyId, productId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const product = await ctx.db.get(productId)
    if (!product || product.companyId !== companyId) return FORBIDDEN
    await ctx.db.patch(productId, { reference: undefined })
    return { ok: true as const }
  },
})

// ---- case handling: medical review and follow-up versions ------------------

const caseResult = v.union(ok, v.object({ ok: v.literal(false), code: v.union(v.literal("FORBIDDEN"), v.literal("INVALID")), message: v.string() }))
const invalidCase = (message: string) => ({ ok: false as const, code: "INVALID" as const, message })

type Report = Doc<"aeReports">
type Over = { seriousnessCriteria?: Report["seriousnessCriteria"]; eventTerm?: string; patientAgeYears?: number; patientSex?: Report["patientSex"]; patientInitials?: string; companyCausality?: WhoUmc; awareDate?: string }

/** Re-runs the classification of a case with some facts changed. */
async function reassess(ctx: Pick<QueryCtx, "db">, company: Doc<"companies">, r: Report, over: Over) {
  const product = (await resolveProduct(ctx, company, r.productId)) ?? { knownEvents: [] }
  const eventTerm = over.eventTerm ?? (r.eventTerm === NO_EVENT ? "" : r.eventTerm)
  return assess(product, {
    seriousnessCriteria: over.seriousnessCriteria ?? r.seriousnessCriteria,
    causality: r.causality,
    eventTerm,
    onsetDate: r.eventOnsetDate,
    source: r.source ?? "spontaneous",
    companyCausality: over.companyCausality ?? r.companyCausality,
    patientAgeYears: over.patientAgeYears ?? r.patientAgeYears,
    patientSex: over.patientSex ?? r.patientSex,
    patientInitials: over.patientInitials ?? r.patientInitials,
    reporterName: r.reporterName,
    reporterEmail: r.reporterEmail,
    specialSituations: r.specialSituations ?? [],
    awareDate: over.awareDate ?? r.awareDate ?? new Date(r._creationTime).toISOString().slice(0, 10),
  })
}

async function urgentTaskIfNew(ctx: MutationCtx, r: Report, a: Awaited<ReturnType<typeof reassess>>) {
  if (r.isExpedited || !a.isExpedited) return
  await ctx.db.insert("tasks", {
    reportId: r._id,
    title: `Now expedited: submit ${a.deadlines.filter((d) => d.days <= 15).map((d) => `${d.authority} by ${d.due}`).join(", ")} — ${r.productName}`,
    dueAt: a.expeditedDueAt,
    priority: "urgent",
    done: false,
  })
}

const classificationPatch = (a: Awaited<ReturnType<typeof reassess>>) => ({
  isSerious: a.isSerious, isExpected: a.isExpected, isExpedited: a.isExpedited, expeditedDueAt: a.expeditedDueAt,
  referenceBasis: a.referenceBasis, validity: a.validity, deadlines: a.deadlines, suspectedWhy: a.suspectedWhy,
})

// Step 1 of the four-eyes review: the case processor sends a complete case to medical review.
export const sendToMedicalReview = mutation({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports") },
  returns: caseResult,
  handler: async (ctx, { companyId, reportId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const r = await ownReport(ctx, access.company, reportId)
    if (!r) return FORBIDDEN
    if ((r.reviewStage ?? "entered") !== "entered") return invalidCase("This case is already in medical review or locked.")
    if (r.validity && !r.validity.valid && !r.validity.specialOnly) return invalidCase(`Not yet a valid case: obtain ${r.validity.missing.join(" and ")} first.`)
    await ctx.db.patch(reportId, { reviewStage: "medical_review", processedBy: access.email })
    await ctx.db.insert("auditLog", { reportId, actorEmail: access.email, action: "sent_to_medical_review", fromValue: "entered", toValue: "medical_review" })
    return { ok: true as const }
  },
})

// Step 2: a second person, the medical reviewer, gives the company's WHO-UMC
// causality assessment. The case is re-classified (the company can make a case
// suspected, never less suspected than the reporter said) and locked.
export const completeMedicalReview = mutation({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports"), companyCausality: whoUmcValidator, comment: v.string() },
  returns: caseResult,
  handler: async (ctx, { companyId, reportId, companyCausality, comment }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok) return FORBIDDEN
    const r = await ownReport(ctx, access.company, reportId)
    if (!r) return FORBIDDEN
    if (r.reviewStage !== "medical_review") return invalidCase("Send the case to medical review first.")
    if (r.processedBy === access.email) return invalidCase("The medical review must be done by a second person, not the one who processed the case.")
    const a = await reassess(ctx, access.company, r, { companyCausality })
    await ctx.db.patch(reportId, { ...classificationPatch(a), companyCausality, reviewedBy: access.email, reviewComment: comment.trim().slice(0, 1000), reviewStage: "locked" })
    await urgentTaskIfNew(ctx, r, a)
    await ctx.db.insert("auditLog", { reportId, actorEmail: access.email, action: "medical_review", fromValue: r.companyCausality, toValue: companyCausality })
    await ctx.db.insert("auditLog", { reportId, actorEmail: access.email, action: "case_locked", fromValue: "medical_review", toValue: "locked" })
    return { ok: true as const }
  },
})

// A follow-up updates the same case as a new version. If it completes an
// invalid case, or makes a non-serious case serious, Day 0 moves to the date the
// follow-up was received. The case goes back to processing for review.
export const addFollowUpInfo = mutation({
  args: {
    companyId: v.id("companies"),
    reportId: v.id("aeReports"),
    receivedDate: v.string(),
    note: v.string(),
    seriousnessCriteria: v.optional(v.array(seriousnessValidator)),
    eventTerm: v.optional(v.string()),
    patientAgeYears: v.optional(v.number()),
    patientSex: v.optional(sexValidator),
    patientInitials: v.optional(v.string()),
  },
  returns: caseResult,
  handler: async (ctx, a) => {
    const access = await memberAccess(ctx, a.companyId)
    if (!access.ok) return FORBIDDEN
    const r = await ownReport(ctx, access.company, a.reportId)
    if (!r) return FORBIDDEN
    const today = todayUtc()
    if (!isDate(a.receivedDate) || a.receivedDate > today) return invalidCase("Give the date the follow-up was received (yyyy-mm-dd, not in the future).")
    const after = {
      seriousnessCriteria: a.seriousnessCriteria,
      eventTerm: a.eventTerm?.trim() || undefined,
      patientAgeYears: a.patientAgeYears,
      patientSex: a.patientSex,
      patientInitials: a.patientInitials?.trim().slice(0, 10) || undefined,
    }
    const before = { seriousnessCriteria: r.seriousnessCriteria, eventTerm: r.eventTerm === NO_EVENT ? "" : r.eventTerm, patientAgeYears: r.patientAgeYears, patientSex: r.patientSex, patientInitials: r.patientInitials }
    const changes = diffFields(before, after)
    const note = a.note.trim().slice(0, 2000)
    if (!changes.length && !note) return invalidCase("Nothing changed: enter the new information or a note.")
    const probe = await reassess(ctx, access.company, r, after)
    const becameValid = !!r.validity && !r.validity.valid && probe.validity.valid
    const becameSerious = !r.isSerious && probe.isSerious
    const res = becameValid || becameSerious ? await reassess(ctx, access.company, r, { ...after, awareDate: a.receivedDate }) : probe
    const version = (r.version ?? 1) + 1
    const term = after.eventTerm
    const coded = term ? codeOf(term) : null
    await ctx.db.patch(a.reportId, {
      ...classificationPatch(res),
      ...(after.seriousnessCriteria ? { seriousnessCriteria: after.seriousnessCriteria } : {}),
      ...(term ? { eventTerm: term, eventPt: coded?.pt, eventSoc: coded?.soc } : {}),
      ...(after.patientAgeYears !== undefined ? { patientAgeYears: after.patientAgeYears } : {}),
      ...(after.patientSex ? { patientSex: after.patientSex } : {}),
      ...(after.patientInitials ? { patientInitials: after.patientInitials } : {}),
      ...(becameValid || becameSerious ? { awareDate: a.receivedDate } : {}),
      version,
      reviewStage: "entered",
      lastEscalationStage: undefined,
    })
    await ctx.db.insert("caseVersions", { reportId: a.reportId, version, receivedDate: a.receivedDate, actorEmail: access.email, note, changes })
    await urgentTaskIfNew(ctx, r, res)
    await ctx.db.insert("auditLog", { reportId: a.reportId, actorEmail: access.email, action: "follow_up_version", fromValue: `version ${version - 1}`, toValue: `version ${version}${becameValid ? " (now a valid case; Day 0 " + a.receivedDate + ")" : becameSerious ? " (now serious; Day 0 " + a.receivedDate + ")" : ""}` })
    return { ok: true as const }
  },
})

export const caseVersions = query({
  args: { companyId: v.id("companies"), reportId: v.id("aeReports") },
  returns: v.union(
    v.object({ ok: v.literal(true), versions: v.array(v.object({ _id: v.id("caseVersions"), _creationTime: v.number(), version: v.number(), receivedDate: v.string(), actorEmail: v.string(), note: v.string(), changes: v.array(changeValidator) })) }),
    forbidden,
  ),
  handler: async (ctx, { companyId, reportId }) => {
    const access = await memberAccess(ctx, companyId)
    if (!access.ok || !(await ownReport(ctx, access.company, reportId))) return FORBIDDEN
    const rows = await ctx.db.query("caseVersions").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).order("asc").take(50)
    return { ok: true as const, versions: rows.map(({ _id, _creationTime, version, receivedDate, actorEmail, note, changes }) => ({ _id, _creationTime, version, receivedDate, actorEmail, note, changes })) }
  },
})
