import { createFileRoute } from '@tanstack/react-router'
import { SiteNav, FictionalBanner } from '@/components/site-nav'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { FileDown, FileUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TRIAL_CASES_FILE } from '@/lib/trial-cases'
import { dsurListing, parseClinicalFile, parseDsurInputs, reconcile, type ClinicalFile, type DsurInputs, type Region, type StudyCase } from '@/lib/studyTools'
import { sameConcept } from '@/convex/smd'
import siteMetadata from '@/metadata.json'

const meta = siteMetadata['/trial-cases']

export const Route = createFileRoute('/trial-cases')({
  head: () => ({ meta: [{ title: meta.title }, { name: 'description', content: meta.description }] }),
  component: TrialCasesPage,
})

const lc = (s: string) => s.toLowerCase()

function download() {
  const blob = new Blob([JSON.stringify(TRIAL_CASES_FILE, null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'HRP-301-sae-cases-for-the-csr.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function TrialCasesPage() {
  const f = TRIAL_CASES_FILE
  return (
    <div className="min-h-screen bg-background">
      <SiteNav />
      <FictionalBanner />
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <Card>
          <CardHeader>
            <CardTitle>Study SAE cases: HRP-301 (VERDANT-1)</CardTitle>
            <CardDescription>
              Serious adverse events from a clinical trial reach the safety database as cases (report type 2, report from study). The medical writer checks each
              CSR narrative against its case: onset, seriousness, outcome, the investigator’s and the sponsor’s causality, and the action taken with study drug.
              This export carries the four HRP-301 cases, shaped after ICH E2B(R3), for the CSR &amp; Narrative Studio (Narratives and SAE reconciliation).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button onClick={download} className="gap-2"><FileDown className="size-4" /> Export the cases for the CSR (.json)</Button>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary text-left text-xs text-ink-soft">
                  <tr>
                    <th className="px-3 py-2 font-medium">Case</th>
                    <th className="px-3 py-2 font-medium">Participant</th>
                    <th className="px-3 py-2 font-medium">Event (as reported)</th>
                    <th className="px-3 py-2 font-medium">Onset</th>
                    <th className="px-3 py-2 font-medium">Outcome</th>
                    <th className="px-3 py-2 font-medium">Investigator</th>
                    <th className="px-3 py-2 font-medium">Sponsor</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {f.cases.map((c) => (
                    <tr key={c.caseId} className="border-t border-border align-top">
                      <td className="px-3 py-2 font-mono text-xs">{c.caseId}</td>
                      <td className="px-3 py-2 font-mono text-xs">{c.usubjid}</td>
                      <td className="px-3 py-2">{c.term}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{c.onset} (Day {c.e2b['study day of onset']})</td>
                      <td className="px-3 py-2">{lc(c.outcome)}</td>
                      <td className="px-3 py-2">{lc(c.causality)}</td>
                      <td className="px-3 py-2">{lc(c.sponsorCausality)}</td>
                      <td className="px-3 py-2">{lc(c.action)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {f.cases.map((c) => (
              <details key={c.caseId} className="rounded-md border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium text-ink">{c.caseId}: case narrative (H.1) and E2B(R3) elements</summary>
                <p className="mt-2 whitespace-pre-wrap text-ink">{c.e2b['H.1 case narrative']}</p>
                <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-[16rem_1fr]">
                  {Object.entries(c.e2b).filter(([k]) => k !== 'H.1 case narrative').map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-ink-soft">{k}</dt>
                      <dd className="text-ink">{Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : `${x.source}: ${lc(x.result)}`)).join('; ') : String(v ?? '')}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
            <p className="text-xs text-ink-soft">
              Case HRP-2026-00900 was entered at database lock: the wrist fracture was never reported to safety during the study and was found by SAE
              reconciliation in the CDM Query &amp; Edit-Check Console. Training data; not a real safety database.
            </p>
          </CardContent>
        </Card>
        <ReconciliationCard />
        <DsurCard />
      </main>
    </div>
  )
}

const CASES = TRIAL_CASES_FILE.cases as unknown as StudyCase[]

function FilePick({ label, onText }: { label: string; onText: (t: string) => void }) {
  return (
    <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-ink hover:bg-secondary">
      <FileUp className="size-4" /> {label}
      <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) onText(await f.text()); e.target.value = '' }} />
    </label>
  )
}

function ReconciliationCard() {
  const [file, setFile] = useState<ClinicalFile | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const rows = useMemo(() => (file ? reconcile(file.cases, CASES) : []), [file])
  const open = rows.filter((r) => r.status !== 'agrees').length
  return (
    <Card>
      <CardHeader>
        <CardTitle>SAE reconciliation with the clinical database</CardTitle>
        <CardDescription>
          Before database lock, every serious adverse event in the clinical database must match its case in the safety database: same participant, event,
          onset, seriousness, outcome, both causality assessments and action taken. Load the CDM Query &amp; Edit-Check Console's export for the CSR (or a safety
          cases file) to compare it with the four cases here, field by field.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <FilePick label="Load the clinical database export" onText={(t) => { try { setFile(parseClinicalFile(t, 'HRP-301')); setErr(null) } catch (e) { setErr((e as Error).message) } }} />
        {err && <p className="text-sm text-destructive">{err}</p>}
        {file && (
          <>
            <p className="text-sm text-ink">{file.source}: {rows.length} SAEs compared, {open ? <b className="text-urgent">{open} to resolve</b> : <b className="text-routine">all agree</b>}.</p>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary text-left text-xs text-ink-soft"><tr><th className="px-3 py-2">Participant</th><th className="px-3 py-2">Event</th><th className="px-3 py-2">Case</th><th className="px-3 py-2">Result</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className="border-t border-border align-top">
                      <td className="px-3 py-2 font-mono text-xs">{r.usubjid}</td>
                      <td className="px-3 py-2">{r.term}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.caseId ?? '—'}</td>
                      <td className="px-3 py-2 text-xs">
                        <span className={r.status === 'agrees' ? 'text-routine' : 'font-medium text-urgent'}>{r.status}</span>
                        {r.diffs.map((d) => <div key={d.field} className="text-ink-soft">{d.field}: clinical “{d.clinical || 'blank'}”, safety “{d.safety || 'blank'}”</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-soft">A case only in the safety database needs the site to enter the AE in the EDC; one only in the clinical database needs a safety report. Each difference is queried and resolved, or accepted with a reason.</p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

const same = (a: string, b: string) => { const x = sameConcept(a); const y = new Set(sameConcept(b)); return x.some((t) => y.has(t)) }
const csv = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }

function DsurCard() {
  const [inputs, setInputs] = useState<DsurInputs | null>(null)
  const [region, setRegion] = useState<Region>('EU')
  const [err, setErr] = useState<string | null>(null)
  const listing = useMemo(() => (inputs ? dsurListing(inputs, CASES, region, same) : null), [inputs, region])
  function exportCsv() {
    if (!listing || !inputs) return
    const head = ['Case', 'Participant', 'Reaction', 'Onset', 'Seriousness', 'Outcome', 'Treatment', 'Causality', 'Expectedness']
    const body = listing.rows.map((r) => [r.caseId, r.usubjid, r.term, r.onset, r.criteria, r.outcome, r.treatment, r.causality, r.expected].map(csv).join(','))
    const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `DSUR-${inputs.product.code || inputs.product.id}-year-${inputs.period.year}-line-listing.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>DSUR line listing of serious adverse reactions</CardTitle>
        <CardDescription>
          The annual development safety update report (ICH E2F) lists the serious adverse reactions of the reporting period, judged against the reference
          safety information in effect at the start of the period. Load the DSUR inputs file from the Protocol Builder (Brochure, Output tab) for the period
          and its RSI; the listing is built from the HRP-301 cases here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <FilePick label="Load DSUR inputs" onText={(t) => { try { setInputs(parseDsurInputs(t)); setErr(null) } catch (e) { setErr((e as Error).message) } }} />
          <label className="text-sm text-ink">Region <select value={region} onChange={(e) => setRegion(e.target.value as Region)} className="h-8 rounded-md border border-border bg-card px-2 text-sm text-ink">
            <option value="US">US</option><option value="EU">EU</option><option value="IN">India</option>
          </select></label>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        {inputs && listing && (
          <>
            <p className="text-sm text-ink">{inputs.product.name}, DSUR year {inputs.period.year}: {inputs.period.start} to the data lock point {inputs.period.dataLockPoint} (due {inputs.period.reportDue}). RSI at the start of the period in this region: {inputs.rsiAtStart[region] ? `edition ${inputs.rsiAtStart[region]!.edition} (${inputs.rsiAtStart[region]!.terms.join(', ')})` : 'none'}.</p>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary text-left text-xs text-ink-soft"><tr><th className="px-3 py-2">Case</th><th className="px-3 py-2">Reaction</th><th className="px-3 py-2">Onset</th><th className="px-3 py-2">Treatment</th><th className="px-3 py-2">Causality</th><th className="px-3 py-2">Expectedness</th></tr></thead>
                <tbody>
                  {listing.rows.length === 0 && <tr><td colSpan={6} className="px-3 py-3 text-ink-soft">No serious adverse reactions in this period.</td></tr>}
                  {listing.rows.map((r) => (
                    <tr key={r.caseId} className="border-t border-border align-top">
                      <td className="px-3 py-2 font-mono text-xs">{r.caseId}</td><td className="px-3 py-2">{r.term}</td><td className="px-3 py-2">{r.onset}</td>
                      <td className="px-3 py-2 text-xs">{r.treatment}</td><td className="px-3 py-2 text-xs">{r.causality}</td><td className="px-3 py-2 text-xs">{r.expected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listing.excluded.length > 0 && <ul className="text-xs text-ink-soft">{listing.excluded.map((x) => <li key={x.caseId}>{x.caseId}: left out, {x.why}.</li>)}</ul>}
            <Button variant="outline" size="sm" onClick={exportCsv} className="gap-2"><FileDown className="size-4" /> Export the line listing (CSV)</Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}
