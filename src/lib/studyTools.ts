// Two study tools for the HRP-301 safety cases.
//
// 1. SAE reconciliation: the clinical database (the CDM Query & Edit-Check Console's export for
//    the CSR, or a safety cases file) against this safety database, case by case and field by
//    field, as a data manager and a safety physician do before database lock.
// 2. DSUR line listing: the serious adverse reactions of the reporting period, judged against
//    the RSI in effect at the start of the period (ICH E2F), from the Protocol Builder's DSUR
//    inputs file (Brochure, Output tab, "DSUR inputs").

export interface StudyCase {
  caseId: string; usubjid: string; term: string; onset: string; end: string; criteria: readonly string[] | string[]
  outcome: string; causality: string; sponsorCausality: string; action: string; aware: string; received: string
  e2b?: Record<string, unknown>
}

export interface ClinicalCase { caseId?: string | null; usubjid: string; term: string; onset: string; end?: string; criteria?: string[]; outcome?: string; causality?: string; sponsorCausality?: string; action?: string }
export interface ClinicalFile { source: string; study: string; cases: ClinicalCase[] }

export function parseClinicalFile(text: string, study: string): ClinicalFile {
  let j: any
  try { j = JSON.parse(text) } catch { throw new Error('This file is not valid JSON.') }
  if (j?.format === 'cdm-console/csr-export' && j.sae?.cases) {
    const id = j.study?.id ?? j.study
    if (id !== study) throw new Error(`That export is for ${id}; these cases are ${study}.`)
    return { source: `CDM Query & Edit-Check Console export for the CSR (${String(j.exportedUtc ?? '').slice(0, 10)})`, study, cases: j.sae.cases }
  }
  if (j?.format === 'csr-studio/safety-cases' && Array.isArray(j.cases)) {
    if (j.study !== study) throw new Error(`Those cases are for ${j.study}; these cases are ${study}.`)
    return { source: j.source ?? 'Safety cases file', study, cases: j.cases }
  }
  throw new Error('This is neither an export for the CSR from the CDM Query & Edit-Check Console nor a safety cases file.')
}

export interface ReconRow { key: string; usubjid: string; term: string; caseId: string | null; status: 'agrees' | 'differs' | 'only in the clinical database' | 'only in the safety database'; diffs: { field: string; clinical: string; safety: string }[] }

const FIELDS: [keyof ClinicalCase & keyof StudyCase, string][] = [
  ['onset', 'Onset date'], ['end', 'End date'], ['criteria', 'Seriousness criteria'], ['outcome', 'Outcome'],
  ['causality', 'Investigator causality'], ['sponsorCausality', 'Sponsor causality'], ['action', 'Action taken'],
]
const show = (v: unknown) => (Array.isArray(v) ? [...v].sort().join(', ') : String(v ?? '')).trim().toUpperCase()
const keyOf = (usubjid: string, term: string) => `${usubjid}|${term.trim().toLowerCase()}`

export function reconcile(clinical: ClinicalCase[], safety: StudyCase[]): ReconRow[] {
  const used = new Set<string>()
  const rows: ReconRow[] = []
  for (const c of clinical) {
    const s = safety.find((x) => (c.caseId && x.caseId === c.caseId) || keyOf(x.usubjid, x.term) === keyOf(c.usubjid, c.term))
    if (!s) { rows.push({ key: keyOf(c.usubjid, c.term), usubjid: c.usubjid, term: c.term, caseId: c.caseId ?? null, status: 'only in the clinical database', diffs: [] }); continue }
    used.add(s.caseId)
    const diffs = FIELDS.filter(([f]) => c[f] !== undefined && show(c[f]) !== show(s[f])).map(([f, label]) => ({ field: label, clinical: show(c[f]), safety: show(s[f]) }))
    rows.push({ key: s.caseId, usubjid: s.usubjid, term: s.term, caseId: s.caseId, status: diffs.length ? 'differs' : 'agrees', diffs })
  }
  for (const s of safety) if (!used.has(s.caseId)) rows.push({ key: s.caseId, usubjid: s.usubjid, term: s.term, caseId: s.caseId, status: 'only in the safety database', diffs: [] })
  return rows
}

// ---- DSUR ---------------------------------------------------------------------------------

export type Region = 'US' | 'EU' | 'IN'
export interface DsurInputs {
  product: { id: string; name: string; code: string }
  period: { year: number; start: string; dataLockPoint: string; reportDue: string }
  rsiAtStart: Partial<Record<Region, { edition: number; terms: string[] } | null>>
  exposure?: { cumulative: number }
}

export function parseDsurInputs(text: string): DsurInputs {
  let j: any
  try { j = JSON.parse(text) } catch { throw new Error('This file is not valid JSON.') }
  if (j?.format !== 'protocol-builder/dsur-inputs') throw new Error('This is not a DSUR inputs file from the Protocol Builder (Brochure, Output tab, "DSUR inputs").')
  if (!j.period?.start || !j.period?.dataLockPoint || !j.rsiAtStart) throw new Error('The DSUR inputs file has no reporting period or RSI.')
  return j as DsurInputs
}

export interface ListingRow { caseId: string; usubjid: string; term: string; onset: string; criteria: string; outcome: string; treatment: string; causality: string; expected: string }

/**
 * Interval line listing of serious adverse reactions: serious cases in the period that the
 * investigator or the sponsor suspects, on an active treatment, with expectedness against the
 * RSI at the start of the period in the chosen region. `same` says whether two terms are the same
 * concept (the coding dictionary).
 */
export function dsurListing(inputs: DsurInputs, cases: StudyCase[], region: Region, same: (a: string, b: string) => boolean): { rows: ListingRow[]; excluded: { caseId: string; why: string }[] } {
  const rsi = inputs.rsiAtStart[region]
  const rows: ListingRow[] = []
  const excluded: { caseId: string; why: string }[] = []
  for (const c of cases) {
    const treatment = String(c.e2b?.['G.k.2.2 medicinal product as reported'] ?? '').replace(/^Blinded study drug \(unblinded: (.*)\)$/, '$1') || 'blinded'
    if (c.onset < inputs.period.start || c.onset > inputs.period.dataLockPoint) { excluded.push({ caseId: c.caseId, why: `onset ${c.onset} is outside the period` }); continue }
    if (!c.criteria.length) { excluded.push({ caseId: c.caseId, why: 'not serious' }); continue }
    const suspected = !/^not related/i.test(c.causality) || !/^not related/i.test(c.sponsorCausality)
    if (!suspected) { excluded.push({ caseId: c.caseId, why: 'neither the investigator nor the sponsor suspects the drug (it stays in the cumulative SAE tabulation)' }); continue }
    if (/placebo/i.test(treatment)) { excluded.push({ caseId: c.caseId, why: 'unblinded as placebo' }); continue }
    const listed = rsi ? rsi.terms.some((t) => same(t, c.term)) : false
    rows.push({
      caseId: c.caseId, usubjid: c.usubjid, term: c.term, onset: c.onset, criteria: [...c.criteria].join(', '), outcome: c.outcome.toLowerCase(), treatment,
      causality: `investigator ${c.causality.toLowerCase()}; sponsor ${c.sponsorCausality.toLowerCase()}`,
      expected: rsi ? (listed ? `expected (RSI edition ${rsi.edition})` : `unexpected (RSI edition ${rsi.edition})`) : 'no RSI in effect at the start of the period',
    })
  }
  return { rows, excluded }
}
