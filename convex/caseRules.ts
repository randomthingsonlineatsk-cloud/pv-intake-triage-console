// ---------------------------------------------------------------------------
// How a safety team decides what a case is and when it is due. Plain
// functions, no Convex imports, so they can be unit-tested directly.
//
//  - Valid case (ICH E2D): an identifiable patient, an identifiable reporter,
//    a suspect product and an adverse event. Without all four it is not yet a
//    case: no clock runs, and the reporter is asked for what is missing.
//  - Day 0: the date the company first had the minimum information, not the
//    date someone typed the report in.
//  - Source: a report from a study is judged as a clinical trial case (SUSAR
//    rules); spontaneous, literature and solicited reports as post-marketing
//    cases. Spontaneous and literature reports carry implied causality;
//    study and solicited reports need someone to suspect the product.
//  - Causality: the reporter's (or investigator's) view and the company's
//    WHO-UMC assessment. Either one suspecting the product is enough: the
//    company cannot downgrade the reporter's view.
//  - Deadlines per regulator (calendar days):
//      FDA  IND safety report, 21 CFR 312.32(c): unexpected suspected serious,
//           7 days if fatal or life-threatening, else 15.
//      FDA  post-marketing 15-day alert, 21 CFR 314.80(c)(1)(i): serious and
//           unexpected, 15 days from initial receipt.
//      EMA  clinical trial SUSAR, Regulation (EU) 536/2014 Article 42: 7 days
//           if fatal or life-threatening, else 15.
//      EMA  post-marketing ICSR, GVP Module VI: serious 15 days; non-serious
//           (EU cases) 90 days.
//      CDSCO clinical trial SAE, New Drugs and Clinical Trials Rules 2019,
//           rule 25(x) and Third Schedule Table 5: every serious adverse event,
//           expected or not, within 14 days of its occurrence (the rule counts
//           from occurrence, so Day 0 is the onset date).
//      CDSCO post-marketing, Fifth Schedule: serious unexpected adverse
//           reactions within 15 days of initial receipt.
// ---------------------------------------------------------------------------

export type Source = "spontaneous" | "study" | "solicited" | "literature"
export const SOURCES: { id: Source; label: string }[] = [
  { id: "spontaneous", label: "Spontaneous" },
  { id: "study", label: "Clinical study" },
  { id: "solicited", label: "Solicited (patient support or survey programme)" },
  { id: "literature", label: "Published literature" },
]
export const SPECIAL_SITUATIONS = ["pregnancy", "overdose", "medication_error", "lack_of_effect", "off_label_use", "occupational_exposure"] as const
export type SpecialSituation = (typeof SPECIAL_SITUATIONS)[number]
export const SPECIAL_LABEL: Record<SpecialSituation, string> = {
  pregnancy: "Exposure during pregnancy",
  overdose: "Overdose",
  medication_error: "Medication error",
  lack_of_effect: "Lack of effect",
  off_label_use: "Off-label use",
  occupational_exposure: "Occupational exposure",
}
export const WHO_UMC = ["certain", "probable", "possible", "unlikely", "conditional", "unassessable"] as const
export type WhoUmc = (typeof WHO_UMC)[number]
/** WHO-UMC categories that leave a reasonable possibility of a causal link (conditional and unassessable count, to stay on the safe side). */
export const companySuspects = (c: WhoUmc) => c !== "unlikely"

export type Authority = "FDA" | "EMA" | "CDSCO"
export interface Deadline { authority: Authority; rule: string; days: number; from: string; due: string }

export interface CaseFacts {
  source: Source
  seriousnessCriteria: string[]
  isExpected: boolean
  reporterCausality: "related" | "possible" | "unrelated"
  companyCausality?: WhoUmc
  patient: { ageYears?: number; sex: "male" | "female" | "unknown"; initials?: string }
  reporter: { name: string; email: string }
  eventTerm: string
  specialSituations: string[]
  /** Day 0: when the company first had the minimum information (yyyy-mm-dd). */
  awareDate: string
  onsetDate: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDate = (s: string | undefined): s is string => !!s && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
/** End of the due day in UTC, as a timestamp. */
export const dueAt = (date: string) => Date.parse(`${date}T23:59:59Z`)

export function validity(f: CaseFacts): { valid: boolean; missing: string[]; specialOnly: boolean } {
  const missing: string[] = []
  const patient = f.patient.ageYears !== undefined || f.patient.sex !== "unknown" || !!f.patient.initials?.trim()
  if (!patient) missing.push("an identifiable patient (age, sex or initials)")
  if (!f.reporter.name.trim() && !f.reporter.email.trim()) missing.push("an identifiable reporter")
  const specialOnly = !f.eventTerm.trim() && f.specialSituations.length > 0
  if (!f.eventTerm.trim() && !specialOnly) missing.push("an adverse event")
  return { valid: missing.length === 0 && !specialOnly, missing, specialOnly }
}

export function suspected(f: CaseFacts): { suspected: boolean; why: string } {
  if (f.source === "spontaneous" || f.source === "literature") {
    return { suspected: true, why: `A ${f.source} report carries implied causality: the reporter suspected the product.` }
  }
  const byReporter = f.reporterCausality !== "unrelated"
  const byCompany = f.companyCausality ? companySuspects(f.companyCausality) : false
  const who = f.source === "study" ? "investigator" : "reporter"
  if (byReporter && f.companyCausality && !byCompany) return { suspected: true, why: `The ${who} suspects the product; the company's assessment (${f.companyCausality}) cannot downgrade it.` }
  if (byReporter) return { suspected: true, why: `The ${who} assessed it as ${f.reporterCausality}.` }
  if (byCompany) return { suspected: true, why: `The ${who} said not related, but the company's assessment (${f.companyCausality}) suspects the product.` }
  return { suspected: false, why: f.companyCausality ? `Neither the ${who} nor the company (${f.companyCausality}) suspects the product.` : `The ${who} assessed it as not related; the company has not assessed it yet.` }
}

export interface Classification {
  valid: boolean
  missing: string[]
  specialOnly: boolean
  isSerious: boolean
  fatalOrLifeThreatening: boolean
  suspected: boolean
  suspectedWhy: string
  deadlines: Deadline[]
  /** Any deadline of 15 days or less: an expedited report. */
  isExpedited: boolean
  earliestDue?: string
}

export function classifyCase(f: CaseFacts): Classification {
  const v = validity(f)
  const isSerious = f.seriousnessCriteria.length > 0
  const fatalOrLifeThreatening = f.seriousnessCriteria.includes("death") || f.seriousnessCriteria.includes("life_threatening")
  const s = suspected(f)
  const deadlines: Deadline[] = []
  const add = (authority: Authority, rule: string, days: number, from: string) => deadlines.push({ authority, rule, days, from, due: addDays(from, days) })
  if (v.valid) {
    if (f.source === "study") {
      if (isSerious && !f.isExpected && s.suspected) {
        add("FDA", "IND safety report, 21 CFR 312.32(c)", fatalOrLifeThreatening ? 7 : 15, f.awareDate)
        add("EMA", "SUSAR, EU CTR Article 42", fatalOrLifeThreatening ? 7 : 15, f.awareDate)
      }
      if (isSerious) add("CDSCO", "SAE report, NDCT Rules 2019 rule 25(x), Third Schedule Table 5 (from occurrence)", 14, isDate(f.onsetDate) && f.onsetDate < f.awareDate ? f.onsetDate : f.awareDate)
    } else if (s.suspected) {
      if (isSerious && !f.isExpected) add("FDA", "15-day alert report, 21 CFR 314.80(c)(1)(i)", 15, f.awareDate)
      add("EMA", isSerious ? "Serious ICSR, GVP Module VI" : "Non-serious ICSR (EU case), GVP Module VI", isSerious ? 15 : 90, f.awareDate)
      if (isSerious && !f.isExpected) add("CDSCO", "Serious unexpected ADR, NDCT Rules 2019 Fifth Schedule", 15, f.awareDate)
    }
  }
  const expedited = deadlines.filter((d) => d.days <= 15).sort((a, b) => a.due.localeCompare(b.due))
  return {
    valid: v.valid, missing: v.missing, specialOnly: v.specialOnly,
    isSerious, fatalOrLifeThreatening, suspected: s.suspected, suspectedWhy: s.why,
    deadlines, isExpedited: expedited.length > 0, earliestDue: expedited[0]?.due,
  }
}

export interface Change { field: string; from: string; to: string }
/** Field-by-field differences between two versions of a case, for the version history. */
export function diffFields(before: Record<string, unknown>, after: Record<string, unknown>): Change[] {
  const show = (x: unknown) => (Array.isArray(x) ? x.join(", ") : x === undefined || x === null ? "" : String(x))
  return Object.keys(after).filter((k) => after[k] !== undefined && show(before[k]) !== show(after[k])).map((k) => ({ field: k, from: show(before[k]), to: show(after[k]) }))
}
