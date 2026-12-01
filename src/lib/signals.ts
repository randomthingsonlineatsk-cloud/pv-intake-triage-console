// Signal detection by disproportionality across one company's reports: for each product and
// coded event, the proportional reporting ratio (PRR) against all the company's other products.
//
//            event   other events
// product      a          b
// others       c          d
//
// PRR = (a/(a+b)) / (c/(c+d)); a chi-squared with Yates' correction. The screening rule of
// Evans and colleagues (2001), used in EudraVigilance-style screening, flags a pair with at
// least 3 cases, PRR of 2 or more and chi-squared of 4 or more. A flag is a statistical signal
// to look at, not proof of a causal link: the team validates it before anything changes.

export interface SignalReport { productName: string; event: string }
export interface SignalRow { productName: string; event: string; a: number; b: number; c: number; d: number; prr: number | null; chi2: number | null; flagged: boolean }

export function disproportionality(reports: SignalReport[]): SignalRow[] {
  const n = reports.length
  const byPair = new Map<string, number>(), byProduct = new Map<string, number>(), byEvent = new Map<string, number>()
  for (const r of reports) {
    const k = `${r.productName}\u0000${r.event}`
    byPair.set(k, (byPair.get(k) ?? 0) + 1)
    byProduct.set(r.productName, (byProduct.get(r.productName) ?? 0) + 1)
    byEvent.set(r.event, (byEvent.get(r.event) ?? 0) + 1)
  }
  const rows: SignalRow[] = []
  for (const [k, a] of byPair) {
    const [productName, event] = k.split('\u0000')
    const b = byProduct.get(productName)! - a
    const c = byEvent.get(event)! - a
    const d = n - a - b - c
    // no reports of the event for other products: the ratio is unbounded
    const prr = a + b > 0 && c + d > 0 ? (c > 0 ? (a / (a + b)) / (c / (c + d)) : Infinity) : null
    const exp = (row: number, col: number) => (row * col) / n
    const cells = [[a, a + b, a + c], [b, a + b, b + d], [c, c + d, a + c], [d, c + d, b + d]] as const
    const chi2 = n > 0 && cells.every(([, r, col]) => r > 0 && col > 0)
      ? cells.reduce((s, [o, r, col]) => { const e = exp(r, col); return s + (Math.max(0, Math.abs(o - e) - 0.5) ** 2) / e }, 0)
      : null
    rows.push({ productName, event, a, b, c, d, prr, chi2, flagged: a >= 3 && prr !== null && prr >= 2 && chi2 !== null && chi2 >= 4 })
  }
  return rows.sort((x, y) => Number(y.flagged) - Number(x.flagged) || (y.prr ?? 0) - (x.prr ?? 0) || y.a - x.a)
}

/** The hand-off the Labelling Workbench reads (Changes, "Import a signal"): format pv-app/labelling-signal. */
export function labellingSignalFile(s: { inn: string; title: string; kind: string; validatedOn: string; proposedWording: string; evidence: string; markets: string[] }) {
  return {
    kind: 'pv-app/labelling-signal', schema: 1,
    app: { name: 'PV Intake & Triage Console', author: 'Khan Gulrez Shagufa Fazal Ahmed' },
    notice: 'Training only. Fictional products and cases.',
    product: { inn: s.inn },
    signal: { title: s.title, kind: s.kind, validatedOn: s.validatedOn, proposedWording: s.proposedWording, evidence: s.evidence, markets: s.markets },
  }
}
