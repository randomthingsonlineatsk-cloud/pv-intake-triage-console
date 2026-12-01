// ---------------------------------------------------------------------------
// A product's reference safety information, imported from a file instead of
// typed in. Two kinds, for two kinds of product:
//
//  - RSI file from the Protocol Builder (format "protocol-builder/rsi"): the
//    reference safety information of an Investigator's Brochure, for a
//    product still in clinical trials. Each IB edition's RSI takes effect on
//    its own date in each region, so a report is judged against the version
//    in force on its onset date (CTCG Q&A 7.21 for the EU; the US and India
//    are modelled the same way here).
//  - CCSI file from the Labelling Workbench (kind "labelling-workbench/ccsi"):
//    the company core safety information of a marketed product. An event
//    named in a CCSI statement is listed; one that is not is unlisted.
//
// Plain functions, no Convex imports, so they can be unit-tested directly.
// Keep in step with protocol-builder/src/domain/rsi.ts and
// labelling-workbench/src/engine/handoff.js (ccsiFile).
// ---------------------------------------------------------------------------

export type Region = "US" | "EU" | "IN"
export const REGIONS: Region[] = ["US", "EU", "IN"]
export const REGION_NAME: Record<Region, string> = { US: "the US", EU: "the EU", IN: "India" }

export interface RsiTerm { term: string; aka: string[]; note?: string; frequency?: string }
export interface RsiVersion { edition: number; effective: Partial<Record<Region, string>>; terms: RsiTerm[] }
export interface RsiReference {
  kind: "rsi"
  productName: string
  inn: string
  code: string
  authorised: boolean
  region: Region
  versions: RsiVersion[]
  importedAt: number
}
export interface CcsiStatement { key: string; heading: string; text: string }
export interface CcsiReference {
  kind: "ccsi"
  productName: string
  inn: string
  version: string
  effective: string
  statements: CcsiStatement[]
  importedAt: number
}
export type ProductReference = RsiReference | CcsiReference

const MAX_TEXT = 200_000
const MAX_VERSIONS = 12
const MAX_TERMS = 60
const MAX_STATEMENTS = 80
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const str = (x: unknown, max = 200) => (typeof x === "string" ? x.trim().slice(0, max) : "")

function parseJson(text: string): any {
  if (text.length > MAX_TEXT) throw new Error("The file is too large.")
  try {
    return JSON.parse(text)
  } catch {
    throw new Error("This file is not valid JSON.")
  }
}

/** Reads an RSI file from the Protocol Builder (Brochure, Output tab, "RSI file"). */
export function parseRsiFile(text: string, region: Region, now = Date.now()): RsiReference {
  const d = parseJson(text)
  if (d?.format !== "protocol-builder/rsi") throw new Error("This is not an RSI file from the Protocol Builder.")
  if (typeof d.schema === "number" && d.schema > 1) throw new Error("This RSI file was made by a newer version of the Protocol Builder.")
  if (!REGIONS.includes(region)) throw new Error("Choose the region: US, EU or India.")
  if (!Array.isArray(d.versions) || d.versions.length === 0) throw new Error("The RSI file has no versions.")
  if (d.versions.length > MAX_VERSIONS) throw new Error(`The RSI file has more than ${MAX_VERSIONS} versions.`)
  const versions: RsiVersion[] = d.versions.map((v: any) => {
    const edition = Number(v?.edition)
    if (!Number.isInteger(edition) || edition < 1) throw new Error("An RSI version has no edition number.")
    const effective: Partial<Record<Region, string>> = {}
    for (const r of REGIONS) {
      const e = str(v?.effective?.[r], 10)
      if (e && DATE_RE.test(e)) effective[r] = e
    }
    if (!Array.isArray(v?.terms) || v.terms.length > MAX_TERMS) throw new Error(`Edition ${edition} has no terms list, or more than ${MAX_TERMS} terms.`)
    const terms: RsiTerm[] = v.terms.map((t: any) => ({
      term: str(t?.term, 120),
      aka: Array.isArray(t?.aka) ? t.aka.map((a: unknown) => str(a, 120)).filter(Boolean).slice(0, 10) : [],
      ...(str(t?.note, 400) ? { note: str(t.note, 400) } : {}),
      ...(str(t?.frequency, 80) ? { frequency: str(t.frequency, 80) } : {}),
    })).filter((t: RsiTerm) => t.term)
    return { edition, effective, terms }
  })
  return {
    kind: "rsi",
    productName: str(d.product?.name, 80) || "Investigational product",
    inn: str(d.product?.id, 60),
    code: str(d.product?.code, 40),
    authorised: d.product?.authorised === true,
    region,
    versions,
    importedAt: now,
  }
}

/** Reads a CCSI file from the Labelling Workbench (Core data sheet tab, "CCSI file for pharmacovigilance"). */
export function parseCcsiFile(text: string, now = Date.now()): CcsiReference {
  const d = parseJson(text)
  if (d?.kind !== "labelling-workbench/ccsi") throw new Error("This is not a CCSI file from the Labelling Workbench.")
  if (typeof d.schema === "number" && d.schema > 1) throw new Error("This CCSI file was made by a newer version of the Labelling Workbench.")
  if (!Array.isArray(d.statements) || d.statements.length === 0) throw new Error("The CCSI file has no statements.")
  if (d.statements.length > MAX_STATEMENTS) throw new Error(`The CCSI file has more than ${MAX_STATEMENTS} statements.`)
  const name = [str(d.product?.brandName, 60), str(d.product?.inn, 60) ? `(${str(d.product.inn, 60)})` : ""].filter(Boolean).join(" ")
  return {
    kind: "ccsi",
    productName: name || "Marketed product",
    inn: str(d.product?.inn, 60),
    version: str(d.ccds?.version, 20),
    effective: str(d.ccds?.effective, 10),
    statements: d.statements.map((s: any) => ({ key: str(s?.key, 40), heading: str(s?.heading, 120), text: str(s?.text, 1500) })).filter((s: CcsiStatement) => s.text),
    importedAt: now,
  }
}

/** The RSI version in force in the reference's region on a date: the latest one effective on or before it. */
export function rsiInForce(ref: RsiReference, date: string): RsiVersion | null {
  const r = ref.region
  return ref.versions
    .filter((v) => v.effective[r] && v.effective[r]! <= date)
    .sort((a, b) => a.effective[r]!.localeCompare(b.effective[r]!) || a.edition - b.edition)
    .at(-1) ?? null
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export interface Judgement { isExpected: boolean; basis: string }

/**
 * Expectedness against an imported reference. `variants` gives the lower-case
 * forms that mean the same event: the everyday-to-clinical synonym and every
 * lowest-level term of the same preferred term in the coding dictionary. A term
 * is listed when any of its forms meets any form of a listed term.
 */
export function judgeAgainst(ref: ProductReference, eventTerm: string, onsetDate: string, fatalOrLifeThreatening: boolean, variants: (s: string) => string[]): Judgement {
  const ev = new Set([norm(eventTerm), ...variants(eventTerm)].filter(Boolean))
  const names = [...ev]
  if (ref.kind === "ccsi") {
    const label = `CCSI ${ref.version}${ref.effective ? ` (effective ${ref.effective})` : ""}`
    const hit = ref.statements.find((s) => names.some((n) => n.length > 2 && new RegExp(`\\b${escapeRe(n)}`, "i").test(s.text)))
    return hit
      ? { isExpected: true, basis: `Listed: “${hit.heading}” of ${label} names it.` }
      : { isExpected: false, basis: `Unlisted: no statement of ${label} names it.` }
  }
  const v = rsiInForce(ref, onsetDate)
  if (!v) return { isExpected: false, basis: `Unexpected: no RSI was in force in ${REGION_NAME[ref.region]} on the onset date ${onsetDate}.` }
  const from = `IB edition ${v.edition} RSI, in force in ${REGION_NAME[ref.region]} from ${v.effective[ref.region]}`
  const row = v.terms.find((t) => [t.term, ...t.aka].some((a) => [norm(a), ...variants(a)].some((x) => ev.has(x))))
  if (!row) return { isExpected: false, basis: `Unexpected: not in the ${from}.` }
  if (fatalOrLifeThreatening && ref.region !== "US" && !ref.authorised) {
    return { isExpected: false, basis: `Unexpected: “${row.term}” is in the ${from}, but a fatal or life-threatening reaction is never expected for a product with no authorisation (CTCG Q&A 7.8).` }
  }
  if (fatalOrLifeThreatening && ref.region === "US" && !/fatal|death|life[- ]threatening/i.test(row.note ?? "")) {
    return { isExpected: false, basis: `Unexpected: “${row.term}” is in the ${from}, but the IB does not say it can be fatal or life-threatening (21 CFR 312.32(a)).` }
  }
  return { isExpected: true, basis: `Expected: “${row.term}” is in the ${from}.` }
}

/** Terms to offer in the report form: the RSI in force today, or nothing for a CCSI (free text). */
export function suggestedTerms(ref: ProductReference | undefined, today: string): string[] {
  if (!ref || ref.kind !== "rsi") return []
  return (rsiInForce(ref, today)?.terms ?? []).map((t) => t.term.toLowerCase())
}

/** One line for the dashboard. */
export function describeReference(ref: ProductReference): string {
  if (ref.kind === "ccsi") return `CCSI ${ref.version}${ref.effective ? `, effective ${ref.effective}` : ""} (${ref.statements.length} statements, from the Labelling Workbench)`
  return `RSI for ${REGION_NAME[ref.region]}: ${ref.versions.map((v) => `edition ${v.edition}${v.effective[ref.region] ? ` from ${v.effective[ref.region]}` : " (not in force here)"}`).join("; ")} (from the Protocol Builder)`
}
