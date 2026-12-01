import { Link } from '@tanstack/react-router'
import { ClipboardList, FlaskConical, LayoutDashboard, ShieldAlert } from 'lucide-react'

export function SiteNav() {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="size-6 text-routine" />
          <div>
            <p className="text-sm font-semibold leading-tight text-ink">PV Intake & Triage Console</p>
            <p className="text-[11px] leading-tight text-ink-soft">Fictional portfolio demonstration</p>
          </div>
        </div>
        <nav className="flex items-center gap-1">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:bg-secondary hover:text-ink"
            activeProps={{ className: '!bg-secondary !text-ink' }}
          >
            <ClipboardList className="size-4" /> Report an event
          </Link>
          <Link
            to="/dashboard"
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:bg-secondary hover:text-ink"
            activeProps={{ className: '!bg-secondary !text-ink' }}
          >
            <LayoutDashboard className="size-4" /> Dashboard
          </Link>
          <Link
            to="/trial-cases"
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:bg-secondary hover:text-ink"
            activeProps={{ className: '!bg-secondary !text-ink' }}
          >
            <FlaskConical className="size-4" /> Study cases
          </Link>
        </nav>
      </div>
    </header>
  )
}

const RELATED = [
  { name: 'Regulatory Pathway Explorer', href: 'https://regulatory-pathway-explorer.randomthingsonlineatsk.workers.dev', note: 'filing routes and deadlines' },
  { name: 'Clinical Trial Simulator', href: 'https://randomthingsonlineatsk-cloud.github.io/clinical-trial-simulator/', note: 'where study cases come from' },
  { name: 'eCTD Dossier Builder', href: 'https://randomthingsonlineatsk-cloud.github.io/ectd-dossier-builder/', note: 'where safety reports are filed' },
  { name: 'Protocol Builder', href: 'https://randomthingsonlineatsk-cloud.github.io/protocol-builder/', note: 'RSI files and DSUR inputs from the Investigator\'s Brochure' },
  { name: 'Labelling Workbench', href: 'https://randomthingsonlineatsk-cloud.github.io/labelling-workbench/', note: 'CCSI files; takes signal files' },
  { name: 'Medical Coding Trainer', href: 'https://randomthingsonlineatsk-cloud.github.io/medical-coding-trainer/', note: 'the Study Medical Dictionary used for coding' },
  { name: 'CDM Query & Edit-Check Console', href: 'https://randomthingsonlineatsk-cloud.github.io/cdm-query-console/', note: 'clinical database export for SAE reconciliation' },
  { name: 'CSR & Narrative Studio', href: 'https://randomthingsonlineatsk-cloud.github.io/csr-narrative-studio/', note: 'takes the study cases export' },
  { name: 'Pharmacovigilance Detective', href: 'https://pharmacovigilance-detective.randomthingsonlineatsk.workers.dev', note: 'case assessment practice' },
  { name: 'pharmolecule hub', href: 'https://randomthingsonlineatsk-cloud.github.io/pharmolecule/', note: 'all apps and papers' },
]

export function RelatedApps() {
  return (
    <footer className="mx-auto max-w-5xl px-6 pb-10 pt-4 text-xs text-ink-soft">
      <p className="font-medium text-ink">Related portfolio apps</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {RELATED.map((r) => (
          <li key={r.name}><a href={r.href} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">{r.name}</a> <span className="opacity-70">— {r.note}</span></li>
        ))}
      </ul>
      <p className="mt-2">RSI files come from the Protocol Builder, CCSI files from the Labelling Workbench, and event terms are coded with the Medical Coding Trainer dictionary. Built by Khan Gulrez Shagufa Fazal Ahmed.</p>
    </footer>
  )
}

export function FictionalBanner() {
  return (
    <p className="mx-auto max-w-5xl px-6 pt-3 text-center text-[11px] uppercase tracking-widest text-ink-soft/60">
      All products, reports, and people on this page are fictional — a workflow demonstration, not a real safety system
    </p>
  )
}
