import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { useMemo, useState } from 'react'
import { api } from '@/convex/_generated/api'
import type { Id } from '@/convex/_generated/dataModel'
import { SiteNav, FictionalBanner } from '@/components/site-nav'
import { SignInGate, SignOutButton } from '@/components/team-gate'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertTriangle, BellRing, Building2, Clock, Copy, Download, FileCode, FilePlus2, FileUp, History, ListTodo, Mail, MailCheck, MailWarning, MessageSquare, PackagePlus, Radar, RefreshCw, Send, Stethoscope, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { SPECIAL_LABEL, WHO_UMC, type SpecialSituation, type WhoUmc } from '@/convex/caseRules'
import { icsrXml } from '@/lib/e2b'
import { disproportionality, labellingSignalFile } from '@/lib/signals'
import siteMetadata from '@/metadata.json'

const meta = siteMetadata['/dashboard']

export const Route = createFileRoute('/dashboard')({
  validateSearch: (s: Record<string, unknown>): { c?: string } => (typeof s.c === 'string' && s.c ? { c: s.c } : {}),
  head: () => ({ meta: [{ title: meta.title }, { name: 'description', content: meta.description }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: DashboardPage,
})

type Status = 'new' | 'in_review' | 'reported' | 'closed'
type CompanyId = Id<'companies'>

function relativeDue(dueAt: number | undefined): { text: string; overdue: boolean } | null {
  if (!dueAt) return null
  const days = Math.round((dueAt - Date.now()) / 86_400_000)
  if (days < 0) return { text: `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`, overdue: true }
  if (days === 0) return { text: 'Due today', overdue: true }
  return { text: `Due in ${days} day${days === 1 ? '' : 's'}`, overdue: false }
}

function csvCell(value: unknown): string {
  const s = String(value ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const ALERT_LABEL = {
  reporter_confirmation: 'Reporter',
  expedited_team_alert: 'Team (urgent)',
  routine_team_notice: 'Team',
  escalation_reminder: 'Team (reminder)',
  followup_query: 'Reporter (follow-up)',
} as const

function saveFile(name: string, text: string, type: string) {
  const blob = new Blob([text], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const SOURCE_LABEL = { spontaneous: 'Spontaneous', study: 'Study', solicited: 'Solicited', literature: 'Literature' } as const
const STAGE_LABEL = { entered: 'Processing', medical_review: 'In medical review', locked: 'Locked' } as const
const today = () => new Date().toISOString().slice(0, 10)

function DashboardPage() {
  const { c } = Route.useSearch()
  return (
    <div className="min-h-screen bg-background">
      <SiteNav />
      <FictionalBanner />
      <SignInGate>
        {c ? <CompanyFromLink token={c} /> : <CompanyPicker />}
      </SignInGate>
    </div>
  )
}

// ---- choosing or creating a company ---------------------------------------

function CompanyPicker() {
  const mine = useQuery(api.companies.listMine, {})
  if (mine === undefined) return <p className="mx-auto max-w-5xl px-6 py-10 text-sm text-ink-soft">Loading…</p>
  const companies = mine.ok ? mine.companies : []
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Your safety teams</h1>
          <p className="mt-1.5 text-sm text-ink-soft">Each company is a fictional demo with its own products, reports and team. Open one to triage its reports.</p>
        </div>
        <SignOutButton />
      </div>
      <Card className="mt-6">
        <CardHeader className="pb-3"><CardTitle className="text-base">Companies you belong to</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {companies.length === 0 && <p className="text-sm text-ink-soft">You are not on any company's safety team yet. Create a demo company below, or ask a team member to add your email.</p>}
          {companies.map((co) => (
            <div key={co.id} className="flex items-center justify-between rounded border border-border p-3">
              <div className="flex items-center gap-2"><Building2 className="size-4 text-ink-soft" /><span className="font-medium text-ink">{co.name}</span>{co.isDefault && <Badge variant="outline" className="text-xs">Original demo</Badge>}</div>
              <Link to="/dashboard" search={{ c: co.token }} className="text-sm font-medium text-routine hover:underline">Open dashboard</Link>
            </div>
          ))}
        </CardContent>
      </Card>
      <CreateCompanyCard />
    </main>
  )
}

function CreateCompanyCard() {
  const create = useMutation(api.companies.create)
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function onCreate(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setNote(null)
    const out = await create({ name, confirmFictional: confirm })
    setBusy(false)
    if (out.ok) void navigate({ to: '/dashboard', search: { c: out.token } })
    else setNote(out.message)
  }
  return (
    <Card className="mt-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Create a demo company</CardTitle>
        <CardDescription>You become its first safety team member. It starts with one sample product, which you can replace, for example with a product imported from an RSI or CCSI file.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onCreate} className="space-y-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company name (fictional)" required maxLength={60} />
          <label className="flex items-center gap-2 text-sm text-ink"><Checkbox checked={confirm} onCheckedChange={(v) => setConfirm(v === true)} /> This is a fictional company for a demonstration.</label>
          {note && <p className="text-xs text-destructive">{note}</p>}
          <Button type="submit" size="sm" disabled={busy || !confirm || name.trim().length < 2}>Create company</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function CompanyFromLink({ token }: { token: string }) {
  const res = useQuery(api.companies.getAccess, { token })
  if (res === undefined) return <p className="mx-auto max-w-5xl px-6 py-10 text-sm text-ink-soft">Checking access…</p>
  if (!res.ok) {
    return (
      <div className="mx-auto max-w-md px-6 py-10">
        <Card>
          <CardHeader><CardTitle>No access</CardTitle><CardDescription>{res.message} You must be signed in with an email on this company's safety team.</CardDescription></CardHeader>
          <CardContent className="flex gap-2"><Link to="/dashboard" className="text-sm font-medium text-routine hover:underline">Your companies</Link><SignOutButton /></CardContent>
        </Card>
      </div>
    )
  }
  return <CompanyDashboard companyId={res.company.id} companyName={res.company.name} isDefault={res.company.isDefault} />
}

// ---- one company's dashboard ----------------------------------------------

function CompanyDashboard({ companyId, companyName, isDefault }: { companyId: CompanyId; companyName: string; isDefault: boolean }) {
  const res = useQuery(api.co.dashboard, { companyId })
  const completeTask = useMutation(api.co.completeTask)
  const updateReportStatus = useMutation(api.co.updateReportStatus)
  const retryAlert = useMutation(api.co.retryAlert)
  const runReminders = useMutation(api.co.runReminders)
  const sendToReview = useMutation(api.co.sendToMedicalReview)
  const [reviewFor, setReviewFor] = useState<{ id: Id<'aeReports'>; ref: string } | null>(null)
  const [infoFor, setInfoFor] = useState<{ id: Id<'aeReports'>; ref: string } | null>(null)
  const [rowNote, setRowNote] = useState<string | null>(null)
  const [reminderNote, setReminderNote] = useState<string | null>(null)
  const [followUpFor, setFollowUpFor] = useState<{ id: Id<'aeReports'>; ref: string } | null>(null)
  const [auditFor, setAuditFor] = useState<{ id: Id<'aeReports'>; ref: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const reports = res?.ok ? res.reports : []
  const tasks = res?.ok ? res.tasks : []
  const alerts = res?.ok ? res.alerts : []

  const refById = useMemo(() => new Map(reports.map((r) => [r._id as string, r.referenceNumber])), [reports])
  const tasksByReport = useMemo(() => {
    const m = new Map<string, typeof tasks>()
    for (const t of tasks) m.set(t.reportId, [...(m.get(t.reportId) ?? []), t])
    return m
  }, [tasks])
  const alertsByReport = useMemo(() => {
    const m = new Map<string, typeof alerts>()
    for (const a of alerts) m.set(a.reportId, [...(m.get(a.reportId) ?? []), a])
    return m
  }, [alerts])
  const byProduct = useMemo(() => {
    const m = new Map<string, { total: number; serious: number; expedited: number }>()
    for (const r of reports) {
      if (r.eventTerm.startsWith('(discarded')) continue
      const row = m.get(r.productName) ?? { total: 0, serious: 0, expedited: 0 }
      row.total++
      if (r.isSerious) row.serious++
      if (r.isExpedited) row.expedited++
      m.set(r.productName, row)
    }
    return [...m.entries()]
  }, [reports])

  if (res === undefined) return <p className="mx-auto max-w-5xl px-6 py-10 text-sm text-ink-soft">Loading…</p>
  if (!res.ok) return <p className="mx-auto max-w-5xl px-6 py-10 text-sm text-destructive">{res.message}</p>

  const real = reports.filter((r) => !r.eventTerm.startsWith('(discarded'))
  const expeditedReports = real.filter((r) => r.isExpedited)
  const routineReports = real.filter((r) => !r.isExpedited)
  const expeditedOpen = expeditedReports.filter((r) => r.status !== 'closed' && r.status !== 'reported').length
  const openTasks = tasks.filter((t) => !t.done).length
  const failedAlerts = alerts.filter((a) => a.status === 'failed').length

  function exportCsv() {
    const header = ['Reference', 'Version', 'Received', 'Day 0', 'Source', 'Product', 'Event', 'Coded PT (SMD)', 'Onset', 'Valid case', 'Special situations', 'Serious', 'Expected', 'Expectedness basis', 'Reporter causality', 'Company causality', 'Expedited', 'Deadlines', 'Review', 'Status']
    const lines = real.map((r) => [
      r.referenceNumber, r.version ?? 1, new Date(r._creationTime).toISOString(), r.awareDate ?? '', r.source ?? 'spontaneous', r.productName, r.eventTerm, r.eventPt ?? '', r.eventOnsetDate,
      r.validity ? (r.validity.valid ? 'yes' : `no: missing ${r.validity.missing.join(' and ')}`) : '', (r.specialSituations ?? []).join(' '), r.isSerious, r.isExpected, r.referenceBasis ?? '',
      r.causality, r.companyCausality ?? '', r.isExpedited, (r.deadlines ?? []).map((d) => `${d.authority} ${d.due}`).join('; '), r.reviewStage ?? 'entered', r.status,
    ].map(csvCell).join(','))
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ae-report-log-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function downloadE2b(r: (typeof real)[number]) {
    const xml = icsrXml({
      referenceNumber: r.referenceNumber, companyName, productName: r.productName,
      receivedDate: r.awareDate ?? new Date(r._creationTime).toISOString().slice(0, 10), latestDate: today(),
      source: r.source ?? 'spontaneous', studyId: r.studyId, reporterType: r.reporterType, reporterName: r.reporterName,
      patientInitials: r.patientInitials, patientAgeYears: r.patientAgeYears, patientSex: r.patientSex,
      eventTerm: r.eventTerm, eventPt: r.eventPt, onsetDate: r.eventOnsetDate, seriousnessCriteria: r.seriousnessCriteria,
      causality: r.causality, companyCausality: r.companyCausality, description: r.eventDescription, version: r.version ?? 1,
    })
    saveFile(`${r.referenceNumber}-icsr-e2b-r3.xml`, xml, 'application/xml')
  }

  function ReportTable({ rows }: { rows: typeof real }) {
    if (rows.length === 0) return <p className="py-8 text-center text-sm text-ink-soft">No reports in this view.</p>
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Reference</TableHead>
            <TableHead>Product / event</TableHead>
            <TableHead>Classification</TableHead>
            <TableHead>Task</TableHead>
            <TableHead>Emails</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r._id}>
              <TableCell className="align-top">
                <p className="font-mono text-xs font-medium text-ink">{r.referenceNumber}</p>
                <p className="text-[11px] text-ink-soft">{new Date(r._creationTime).toLocaleDateString()}</p>
                <Button variant="ghost" size="sm" className="mt-1 h-6 gap-1 px-1 text-[11px]" onClick={() => setAuditFor({ id: r._id, ref: r.referenceNumber })}>
                  <History className="size-3" /> History
                </Button>
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-1 text-[11px]" onClick={() => setFollowUpFor({ id: r._id, ref: r.referenceNumber })}>
                  <MessageSquare className="size-3" /> Correspond
                </Button>
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-1 text-[11px]" onClick={() => setInfoFor({ id: r._id, ref: r.referenceNumber })}>
                  <FilePlus2 className="size-3" /> New information
                </Button>
                {(r.reviewStage ?? 'entered') === 'entered' && (
                  <Button variant="ghost" size="sm" className="h-6 gap-1 px-1 text-[11px]" onClick={async () => { const out = await sendToReview({ companyId, reportId: r._id }); setRowNote(out.ok ? `${r.referenceNumber} sent to medical review.` : out.message) }}>
                    <Send className="size-3" /> To medical review
                  </Button>
                )}
                {r.reviewStage === 'medical_review' && (
                  <Button variant="ghost" size="sm" className="h-6 gap-1 px-1 text-[11px]" onClick={() => setReviewFor({ id: r._id, ref: r.referenceNumber })}>
                    <Stethoscope className="size-3" /> Medical review
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-1 text-[11px]" onClick={() => downloadE2b(r)}>
                  <FileCode className="size-3" /> E2B(R3) XML
                </Button>
              </TableCell>
              <TableCell className="align-top">
                <p className="font-medium text-ink">{r.eventTerm}</p>
                <p className="text-xs text-ink-soft">{r.productName}</p>
                {r.eventPt && <p className="text-[11px] text-ink-soft">Coded: {r.eventPt} ({r.eventSoc})</p>}
                <p className="text-[11px] text-ink-soft">Onset {r.eventOnsetDate} · Day 0 {r.awareDate ?? new Date(r._creationTime).toISOString().slice(0, 10)}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant="outline" className="text-[10px]">{SOURCE_LABEL[r.source ?? 'spontaneous']}{r.studyId ? ` · ${r.studyId}` : ''}</Badge>
                  <Badge variant="outline" className="text-[10px]">v{r.version ?? 1} · {STAGE_LABEL[r.reviewStage ?? 'entered']}</Badge>
                  {(r.specialSituations ?? []).map((x) => <Badge key={x} variant="outline" className="text-[10px]">{SPECIAL_LABEL[x as SpecialSituation] ?? x}</Badge>)}
                </div>
              </TableCell>
              <TableCell className="max-w-64 align-top">
                <div className="flex flex-wrap gap-1">
                  {r.validity && !r.validity.valid && !r.validity.specialOnly && <Badge className="bg-urgent-soft text-urgent text-xs">Not a valid case yet</Badge>}
                  {r.isSerious && <Badge variant="outline" className="text-xs">Serious</Badge>}
                  {!r.isExpected && <Badge variant="outline" className="text-xs">Unexpected</Badge>}
                  {r.isExpedited && <Badge className="bg-urgent-soft text-urgent text-xs">Expedited</Badge>}
                  {r.possibleDuplicateOf && (
                    <Badge variant="outline" className="gap-1 text-xs"><Copy className="size-3" /> Possible duplicate of {refById.get(r.possibleDuplicateOf) ?? 'an earlier report'}</Badge>
                  )}
                  {r.lastEscalationStage && r.status !== 'reported' && r.status !== 'closed' && (
                    <Badge className="gap-1 bg-urgent-soft text-urgent text-xs"><BellRing className="size-3" /> {r.lastEscalationStage === 'overdue' ? 'Overdue reminder sent' : 'Due-soon reminder sent'}</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-soft">Reporter: {r.causality}{r.companyCausality ? ` · Company (WHO-UMC): ${r.companyCausality}` : ''}</p>
                {r.validity && !r.validity.valid && !r.validity.specialOnly && <p className="mt-1 whitespace-normal text-[11px] text-urgent">Missing {r.validity.missing.join(' and ')}. No clock runs until it arrives.</p>}
                {r.referenceBasis && <p className="mt-1 whitespace-normal text-[11px] text-ink-soft">{r.referenceBasis}</p>}
                {r.suspectedWhy && <p className="mt-1 whitespace-normal text-[11px] text-ink-soft">{r.suspectedWhy}</p>}
                {(r.deadlines ?? []).length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-[11px] text-ink">
                    {(r.deadlines ?? []).map((d) => <li key={d.authority + d.rule}><b>{d.authority}</b> {d.days} days, due {d.due} <span className="text-ink-soft">({d.rule})</span></li>)}
                  </ul>
                )}
              </TableCell>
              <TableCell className="align-top">
                {(tasksByReport.get(r._id) ?? []).map((t) => {
                  const due = relativeDue(t.dueAt)
                  return (
                    <div key={t._id} className="flex items-start gap-2">
                      <Checkbox checked={t.done} onCheckedChange={(v) => void completeTask({ companyId, taskId: t._id, done: v === true })} className="mt-0.5" />
                      <div>
                        <p className={`text-xs ${t.done ? 'text-ink-soft line-through' : 'text-ink'}`}>{t.title}</p>
                        {due && !t.done && (
                          <p className={`flex items-center gap-1 text-[11px] ${due.overdue ? 'font-medium text-urgent' : 'text-ink-soft'}`}>
                            <Clock className="size-3" /> {due.text}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </TableCell>
              <TableCell className="align-top">
                {(alertsByReport.get(r._id) ?? []).map((a) => (
                  <div key={a._id} className="mb-1 flex items-center gap-1.5 text-xs">
                    {a.status === 'sent' && <MailCheck className="size-3.5 shrink-0 text-routine" />}
                    {a.status === 'pending' && <Mail className="size-3.5 shrink-0 text-pending" />}
                    {a.status === 'failed' && <MailWarning className="size-3.5 shrink-0 text-urgent" />}
                    <span className={a.status === 'failed' ? 'text-urgent' : 'text-ink-soft'}>
                      {ALERT_LABEL[a.kind]}: {a.status}
                    </span>
                    {a.status === 'failed' && (
                      <Button variant="ghost" size="sm" className="h-5 gap-1 px-1 text-[11px]" onClick={() => void retryAlert({ companyId, alertId: a._id })}>
                        <RefreshCw className="size-3" /> Retry
                      </Button>
                    )}
                  </div>
                ))}
              </TableCell>
              <TableCell className="align-top">
                <Select value={r.status} onValueChange={(v) => void updateReportStatus({ companyId, reportId: r._id, status: v as Status })}>
                  <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">New</SelectItem>
                    <SelectItem value="in_review">In review</SelectItem>
                    <SelectItem value="reported">Reported</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-ink-soft"><Link to="/dashboard" className="hover:underline">Your companies</Link> / {companyName}</p>
          <h1 className="text-2xl font-semibold text-ink">Triage dashboard</h1>
          <p className="mt-1.5 text-sm text-ink-soft">Every report, its computed classification, its task, and the delivery status of each email sent.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { void navigator.clipboard.writeText(window.location.href); setCopied(true) }}>
            <Copy className="size-4" /> {copied ? 'Link copied' : 'Copy private link'}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={async () => {
            const out = await runReminders({ companyId })
            setReminderNote(out.ok ? (out.escalated === 0 ? 'No new reminders needed.' : `Sent reminders for ${out.escalated} report${out.escalated === 1 ? '' : 's'}.`) : out.message)
          }}><BellRing className="size-4" /> Check deadlines</Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportCsv}><Download className="size-4" /> Export CSV</Button>
          <SignOutButton />
        </div>
      </div>

      {reminderNote && <p className="mt-3 text-right text-xs text-ink-soft" role="status">{reminderNote} Reminders also go out automatically every morning.</p>}
      {rowNote && <p className="mt-3 text-right text-xs text-ink" role="status">{rowNote}</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="flex items-center gap-3 pt-6">
          <AlertTriangle className="size-8 text-urgent" />
          <div><p className="text-2xl font-semibold text-ink">{expeditedOpen}</p><p className="text-xs text-ink-soft">Open expedited reports</p></div>
        </CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 pt-6">
          <ListTodo className="size-8 text-ink-soft" />
          <div><p className="text-2xl font-semibold text-ink">{openTasks}</p><p className="text-xs text-ink-soft">Open tasks</p></div>
        </CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 pt-6">
          <MailWarning className={`size-8 ${failedAlerts > 0 ? 'text-urgent' : 'text-ink-soft'}`} />
          <div><p className="text-2xl font-semibold text-ink">{failedAlerts}</p><p className="text-xs text-ink-soft">Failed email deliveries</p></div>
        </CardContent></Card>
      </div>

      <Card className="mt-8">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Reports</CardTitle>
          <CardDescription>{real.length} report{real.length === 1 ? '' : 's'} logged</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="expedited">
            <TabsList>
              <TabsTrigger value="expedited">Expedited ({expeditedReports.length})</TabsTrigger>
              <TabsTrigger value="routine">Routine ({routineReports.length})</TabsTrigger>
              <TabsTrigger value="all">All ({real.length})</TabsTrigger>
            </TabsList>
            <TabsContent value="expedited"><ReportTable rows={expeditedReports} /></TabsContent>
            <TabsContent value="routine"><ReportTable rows={routineReports} /></TabsContent>
            <TabsContent value="all"><ReportTable rows={real} /></TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <ProductsCard companyId={companyId} isDefault={isDefault} />
      <SignalsCard companyId={companyId} reports={real.filter((r) => !r.validity?.specialOnly)} />

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">By product</CardTitle>
            <CardDescription>Volume, seriousness and expedited cases</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {byProduct.length === 0 && <p className="text-sm text-ink-soft">No reports yet.</p>}
            {byProduct.map(([name, row]) => (
              <div key={name}>
                <div className="flex justify-between text-xs"><span className="font-medium text-ink">{name}</span><span className="text-ink-soft">{row.total} total · {row.serious} serious · {row.expedited} expedited</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded bg-secondary">
                  <div className="h-full bg-routine" style={{ width: `${(row.total / Math.max(...byProduct.map(([, r]) => r.total))) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <TeamCard companyId={companyId} />
      </div>

      <AuditDialog companyId={companyId} target={auditFor} onClose={() => setAuditFor(null)} />
      <FollowUpDialog companyId={companyId} target={followUpFor} onClose={() => setFollowUpFor(null)} />
      <MedicalReviewDialog companyId={companyId} target={reviewFor} onClose={() => setReviewFor(null)} />
      <NewInfoDialog companyId={companyId} target={infoFor} onClose={() => setInfoFor(null)} />
    </main>
  )
}

// ---- products and their reference safety information ----------------------

type Region = 'US' | 'EU' | 'IN'

function FileButton({ label, onFile }: { label: string; onFile: (f: File) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-secondary">
      <FileUp className="size-3.5" /> {label}
      <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
    </label>
  )
}

function ProductsCard({ companyId, isDefault }: { companyId: CompanyId; isDefault: boolean }) {
  const res = useQuery(api.co.products, { companyId })
  const add = useMutation(api.co.addProduct)
  const remove = useMutation(api.co.removeProduct)
  const importReference = useMutation(api.co.importReference)
  const clearReference = useMutation(api.co.clearReference)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [events, setEvents] = useState('')
  const [region, setRegion] = useState<Region>('EU')
  const [note, setNote] = useState<string | null>(null)

  async function load(kind: 'rsi' | 'ccsi', file: File, productId?: Id<'companyProducts'>) {
    setNote(null)
    const out = await importReference({ companyId, kind, text: await file.text(), region, productId })
    setNote(out.ok ? `${out.created ? 'Product added' : 'Reference updated'}: ${out.summary}` : out.message)
  }
  async function onAdd(e: React.FormEvent) {
    e.preventDefault()
    setNote(null)
    const out = await add({ companyId, name, description, knownEvents: events })
    if (out.ok) { setName(''); setDescription(''); setEvents('') } else setNote(out.message)
  }

  const products = res?.ok ? res.products : []
  return (
    <Card className="mt-8">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Products and reference safety information</CardTitle>
        <CardDescription>
          Expectedness is judged against each product's reference. Import an RSI file from the Protocol Builder for a product in clinical trials: a report is judged against the Investigator's Brochure RSI in force on its onset date in the region you choose. Import a CCSI file from the Labelling Workbench for a marketed product: an event the core safety information names is listed. Without a file, the typed list of events is used.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isDefault && <p className="text-xs text-ink-soft">The original demo company's Products A to C are fixed. Create your own company to import reference files.</p>}
        {!isDefault && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-border p-3">
            <span className="text-xs text-ink-soft">Region for RSI files:</span>
            <select aria-label="Region for RSI files" value={region} onChange={(e) => setRegion(e.target.value as Region)} className="h-7 rounded-md border border-border bg-card px-2 text-xs text-ink">
              <option value="US">US (21 CFR 312.32)</option>
              <option value="EU">EU (CTR Article 42)</option>
              <option value="IN">India (NDCT Rules 2019)</option>
            </select>
            <FileButton label="New product from RSI file" onFile={(f) => void load('rsi', f)} />
            <FileButton label="New product from CCSI file" onFile={(f) => void load('ccsi', f)} />
          </div>
        )}
        {note && <p className="text-xs text-ink" role="status">{note}</p>}
        {products.map((p) => (
          <div key={p.id} className="rounded border border-border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium text-ink">{p.name}</p>
                <p className="text-xs text-ink-soft">{p.description}</p>
                {p.reference
                  ? <p className="mt-1 text-xs text-ink"><Badge variant="outline" className="mr-1 text-[10px] uppercase">{p.reference.kind}</Badge>{p.reference.summary}</p>
                  : <p className="mt-1 text-xs text-ink-soft">Listed events: {p.knownEvents.join(', ') || 'none'}</p>}
              </div>
              {p.editable && (
                <div className="flex flex-wrap gap-1.5">
                  <FileButton label="RSI file" onFile={(f) => void load('rsi', f, p.id as Id<'companyProducts'>)} />
                  <FileButton label="CCSI file" onFile={(f) => void load('ccsi', f, p.id as Id<'companyProducts'>)} />
                  {p.reference && <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={async () => { const out = await clearReference({ companyId, productId: p.id as Id<'companyProducts'> }); setNote(out.ok ? 'Reference removed; the typed list of events applies again.' : out.message) }}>Clear reference</Button>}
                  <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${p.name}`} onClick={async () => { const out = await remove({ companyId, productId: p.id as Id<'companyProducts'> }); if (!out.ok) setNote(out.message) }}><Trash2 className="size-3.5" /></Button>
                </div>
              )}
            </div>
          </div>
        ))}
        {!isDefault && (
          <form onSubmit={onAdd} className="grid gap-2 border-t border-border pt-3 sm:grid-cols-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Product name" required />
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description" />
            <Input value={events} onChange={(e) => setEvents(e.target.value)} placeholder="Listed events, comma-separated" />
            <Button type="submit" size="sm" className="gap-1.5 sm:col-span-3 sm:w-fit"><PackagePlus className="size-4" /> Add product</Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

// ---- team ------------------------------------------------------------------

function TeamCard({ companyId }: { companyId: CompanyId }) {
  const res = useQuery(api.co.team, { companyId })
  const add = useMutation(api.co.addMember)
  const remove = useMutation(api.co.removeMember)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  async function onAdd(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    const r = await add({ companyId, email, name })
    if (r.ok) { setEmail(''); setName('') } else setMessage(r.message)
  }

  const members = res?.ok ? res.members : []
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Safety team</CardTitle>
        <CardDescription>Everyone here is emailed about every new report for this company and can sign in to its dashboard.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {members.map((r) => (
          <div key={r._id} className="flex items-center justify-between text-sm">
            <div><p className="font-medium text-ink">{r.name}</p><p className="text-xs text-ink-soft">{r.email}</p></div>
            <Button variant="ghost" size="icon" aria-label={`Remove ${r.email}`} onClick={async () => {
              const out = await remove({ companyId, id: r._id })
              if (!out.ok) setMessage(out.message)
            }}><UserMinus className="size-4" /></Button>
          </div>
        ))}
        <form onSubmit={onAdd} className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" required className="sm:w-32" />
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email" required />
          <Button type="submit" size="sm" className="gap-1.5"><UserPlus className="size-4" /> Add</Button>
        </form>
        {message && <p className="text-xs text-destructive">{message}</p>}
      </CardContent>
    </Card>
  )
}

// ---- dialogs ---------------------------------------------------------------

function AuditDialog({ companyId, target, onClose }: { companyId: CompanyId; target: { id: Id<'aeReports'>; ref: string } | null; onClose: () => void }) {
  const res = useQuery(api.co.auditLog, target ? { companyId, reportId: target.id } : 'skip')
  const versions = useQuery(api.co.caseVersions, target ? { companyId, reportId: target.id } : 'skip')
  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>History — {target?.ref}</DialogTitle>
          <DialogDescription>Follow-up versions of the case, then status changes, reviews, reminders and follow-ups: who made them, and when.</DialogDescription>
        </DialogHeader>
        {versions?.ok && versions.versions.length > 0 && (
          <ul className="space-y-2 text-sm">
            {versions.versions.map((v) => (
              <li key={v._id} className="rounded border border-border bg-secondary p-2">
                <p className="font-medium text-ink">Version {v.version}: received {v.receivedDate}</p>
                {v.changes.map((c) => <p key={c.field} className="text-xs text-ink">{c.field}: “{c.from || 'blank'}” → “{c.to}”</p>)}
                {v.note && <p className="text-xs text-ink-soft">{v.note}</p>}
                <p className="text-xs text-ink-soft">{v.actorEmail}</p>
              </li>
            ))}
          </ul>
        )}
        {res === undefined ? (
          <p className="text-sm text-ink-soft">Loading…</p>
        ) : !res.ok ? (
          <p className="text-sm text-destructive">{res.message}</p>
        ) : res.entries.length === 0 ? (
          <p className="text-sm text-ink-soft">Nothing recorded yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {res.entries.map((e) => (
              <li key={e._id} className="rounded border border-border p-2">
                <p className="text-ink">
                  {e.action === 'status_change' ? (
                    <><span className="capitalize">{(e.fromValue ?? '').replace('_', ' ')}</span> → <span className="capitalize">{(e.toValue ?? '').replace('_', ' ')}</span></>
                  ) : e.action === 'escalation_reminder' ? (
                    <>Deadline reminder sent ({(e.toValue ?? '').replace('_', ' ')})</>
                  ) : e.action === 'follow_up_sent' ? (
                    <>Follow-up emailed to reporter</>
                  ) : e.action === 'reporter_reply_logged' ? (
                    <>Reporter reply recorded</>
                  ) : e.action === 'medical_review' ? (
                    <>Medical review: company causality {e.toValue}</>
                  ) : e.action === 'follow_up_version' ? (
                    <>Follow-up information: {e.toValue}</>
                  ) : (
                    <>{e.action.replace(/_/g, ' ')}</>
                  )}
                </p>
                <p className="text-xs text-ink-soft">{e.actorEmail} · {new Date(e._creationTime).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

function FollowUpDialog({ companyId, target, onClose }: { companyId: CompanyId; target: { id: Id<'aeReports'>; ref: string } | null; onClose: () => void }) {
  const res = useQuery(api.co.followUps, target ? { companyId, reportId: target.id } : 'skip')
  const send = useMutation(api.co.sendFollowUpToReporter)
  const logReply = useMutation(api.co.logReporterReply)
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(kind: 'send' | 'reply') {
    if (!target) return
    setBusy(true)
    setNote(null)
    const out = await (kind === 'send' ? send({ companyId, reportId: target.id, message: text }) : logReply({ companyId, reportId: target.id, message: text }))
    setBusy(false)
    if (out.ok) setText('')
    else setNote(out.message)
  }

  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) { onClose(); setText(''); setNote(null) } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Follow-up — {target?.ref}</DialogTitle>
          <DialogDescription>Email the reporter a question, and record what they say back. Replies are not received automatically, so log them here.</DialogDescription>
        </DialogHeader>
        <div className="max-h-56 space-y-2 overflow-y-auto text-sm">
          {res === undefined ? <p className="text-ink-soft">Loading…</p> : !res.ok ? <p className="text-destructive">{res.message}</p> : res.items.length === 0 ? (
            <p className="text-ink-soft">No correspondence yet.</p>
          ) : res.items.map((i) => (
            <div key={i._id} className={`rounded border border-border p-2 ${i.direction === 'from_reporter' ? 'bg-secondary' : ''}`}>
              <p className="whitespace-pre-wrap text-ink">{i.message}</p>
              <p className="mt-1 text-xs text-ink-soft">{i.direction === 'to_reporter' ? 'Sent to reporter' : 'Reporter replied'} · {i.authorEmail} · {new Date(i._creationTime).toLocaleString()}</p>
            </div>
          ))}
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} placeholder="Write a question for the reporter, or paste their reply…" aria-label="Message" />
        {note && <p className="text-xs text-destructive">{note}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" disabled={busy || !text.trim()} onClick={() => void run('reply')}>Log reporter reply</Button>
          <Button size="sm" className="gap-1.5" disabled={busy || !text.trim()} onClick={() => void run('send')}><Mail className="size-4" /> Email reporter</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---- medical review, new information, signals -----------------------------

function MedicalReviewDialog({ companyId, target, onClose }: { companyId: CompanyId; target: { id: Id<'aeReports'>; ref: string } | null; onClose: () => void }) {
  const complete = useMutation(api.co.completeMedicalReview)
  const [causality, setCausality] = useState<WhoUmc>('possible')
  const [comment, setComment] = useState('')
  const [note, setNote] = useState<string | null>(null)
  async function run() {
    if (!target) return
    const out = await complete({ companyId, reportId: target.id, companyCausality: causality, comment })
    if (out.ok) { setComment(''); setNote(null); onClose() } else setNote(out.message)
  }
  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) { onClose(); setNote(null) } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Medical review — {target?.ref}</DialogTitle>
          <DialogDescription>A second person, not the one who processed the case, gives the company's causality assessment (WHO-UMC). The case is re-classified and locked. The company can make a case suspected, never less suspected than the reporter or investigator said.</DialogDescription>
        </DialogHeader>
        <label className="text-sm text-ink">Company causality (WHO-UMC)
          <select value={causality} onChange={(e) => setCausality(e.target.value as WhoUmc)} className="mt-1 block h-8 w-full rounded-md border border-border bg-card px-2 text-sm text-ink">
            {WHO_UMC.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} placeholder="Medical comment: temporal relationship, dechallenge, alternative causes…" aria-label="Medical comment" />
        {note && <p className="text-xs text-destructive">{note}</p>}
        <div className="flex justify-end"><Button size="sm" onClick={() => void run()}>Complete review and lock</Button></div>
      </DialogContent>
    </Dialog>
  )
}

const SERIOUS_OPTIONS = [
  ['death', 'Death'], ['life_threatening', 'Life-threatening'], ['hospitalization', 'Hospitalisation'], ['disability', 'Disability'], ['congenital_anomaly', 'Congenital anomaly'], ['other_medically_important', 'Medically important'],
] as const
type Serious = (typeof SERIOUS_OPTIONS)[number][0]

function NewInfoDialog({ companyId, target, onClose }: { companyId: CompanyId; target: { id: Id<'aeReports'>; ref: string } | null; onClose: () => void }) {
  const add = useMutation(api.co.addFollowUpInfo)
  const [received, setReceived] = useState(today())
  const [term, setTerm] = useState('')
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<'' | 'male' | 'female' | 'unknown'>('')
  const [initials, setInitials] = useState('')
  const [serious, setSerious] = useState<Set<Serious> | null>(null)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  async function run() {
    if (!target) return
    const out = await add({
      companyId, reportId: target.id, receivedDate: received, note,
      ...(term.trim() ? { eventTerm: term } : {}), ...(age ? { patientAgeYears: Number(age) } : {}), ...(sex ? { patientSex: sex } : {}),
      ...(initials.trim() ? { patientInitials: initials } : {}), ...(serious ? { seriousnessCriteria: [...serious] } : {}),
    })
    if (out.ok) { setTerm(''); setAge(''); setSex(''); setInitials(''); setSerious(null); setNote(''); setMsg(null); onClose() } else setMsg(out.message)
  }
  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) { onClose(); setMsg(null) } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New information — {target?.ref}</DialogTitle>
          <DialogDescription>A follow-up updates the same case as a new version; the history keeps what changed. If it completes an invalid case or makes it serious, Day 0 becomes the date it was received. The case goes back for review.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-ink">Received on<Input type="date" value={received} onChange={(e) => setReceived(e.target.value)} /></label>
          <label className="text-xs text-ink">Event term (if it changed)<Input value={term} onChange={(e) => setTerm(e.target.value)} /></label>
          <label className="text-xs text-ink">Patient age<Input type="number" min={0} max={120} value={age} onChange={(e) => setAge(e.target.value)} /></label>
          <label className="text-xs text-ink">Patient initials<Input value={initials} maxLength={10} onChange={(e) => setInitials(e.target.value)} /></label>
          <label className="text-xs text-ink">Patient sex
            <select value={sex} onChange={(e) => setSex(e.target.value as typeof sex)} className="mt-1 block h-8 w-full rounded-md border border-border bg-card px-2 text-sm text-ink">
              <option value="">No change</option><option value="female">Female</option><option value="male">Male</option><option value="unknown">Unknown</option>
            </select>
          </label>
        </div>
        <div className="text-xs text-ink">
          <label className="flex items-center gap-2"><Checkbox checked={serious !== null} onCheckedChange={(v) => setSerious(v === true ? new Set() : null)} /> Seriousness changed</label>
          {serious && (
            <div className="mt-1 grid grid-cols-2 gap-1">
              {SERIOUS_OPTIONS.map(([k, label]) => (
                <label key={k} className="flex items-center gap-2"><Checkbox checked={serious.has(k)} onCheckedChange={() => { const n = new Set(serious); if (n.has(k)) n.delete(k); else n.add(k); setSerious(n) }} /> {label}</label>
              ))}
            </div>
          )}
        </div>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="What the follow-up says" aria-label="Follow-up note" />
        {msg && <p className="text-xs text-destructive">{msg}</p>}
        <div className="flex justify-end"><Button size="sm" onClick={() => void run()}>Save as a new version</Button></div>
      </DialogContent>
    </Dialog>
  )
}

function SignalsCard({ companyId, reports }: { companyId: CompanyId; reports: { productName: string; eventTerm: string; eventPt?: string; productId: string }[] }) {
  const productsRes = useQuery(api.co.products, { companyId })
  const rows = useMemo(() => disproportionality(reports.map((r) => ({ productName: r.productName, event: r.eventPt ?? r.eventTerm }))), [reports])
  const [pick, setPick] = useState<string>('')
  const [kind, setKind] = useState('warning')
  const [wording, setWording] = useState('')
  const [markets, setMarkets] = useState<Set<string>>(new Set(['us', 'eu']))
  const chosen = rows.find((r) => `${r.productName}|${r.event}` === pick) ?? null
  const fmt = (x: number | null) => (x === null ? '—' : x === Infinity ? '∞' : x.toFixed(2))
  function confirm() {
    if (!chosen) return
    const product = productsRes?.ok ? productsRes.products.find((p) => p.name === chosen.productName) : undefined
    const inn = product?.reference?.inn || chosen.productName
    const file = labellingSignalFile({
      inn, title: chosen.event, kind, validatedOn: today(), proposedWording: wording.trim() || `${chosen.event} has been reported in patients treated with ${chosen.productName}.`,
      evidence: `${chosen.a} reports in the company safety database; PRR ${fmt(chosen.prr)}, chi-squared ${fmt(chosen.chi2)} against the company's other products (fictional)`,
      markets: [...markets],
    })
    saveFile(`signal-${chosen.event.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, JSON.stringify(file, null, 1), 'application/json')
  }
  return (
    <Card className="mt-8">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Radar className="size-4" /> Signal detection</CardTitle>
        <CardDescription>Disproportionality across this company's reports: for each product and coded event, the proportional reporting ratio (PRR) against the other products. Flagged when there are at least 3 cases, PRR of 2 or more and chi-squared of 4 or more (Evans and colleagues, 2001). A flag is something to look at, not proof. Once the team validates a signal, download it for the Labelling Workbench (Changes, “Fill from a signal file”) to start a core data sheet change.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 ? <p className="text-sm text-ink-soft">No reports yet.</p> : (
          <div className="max-h-72 overflow-y-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Event (coded)</TableHead><TableHead>Cases</TableHead><TableHead>PRR</TableHead><TableHead>Chi²</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {rows.slice(0, 40).map((r) => (
                  <TableRow key={`${r.productName}|${r.event}`}>
                    <TableCell className="text-xs">{r.productName}</TableCell>
                    <TableCell className="text-xs">{r.event}</TableCell>
                    <TableCell className="text-xs">{r.a}</TableCell>
                    <TableCell className="text-xs">{fmt(r.prr)}</TableCell>
                    <TableCell className="text-xs">{fmt(r.chi2)}</TableCell>
                    <TableCell className="text-xs">{r.flagged ? <Badge className="bg-urgent-soft text-urgent text-[10px]">Signal</Badge> : null}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {rows.length > 0 && (
          <div className="space-y-2 rounded border border-border p-3">
            <p className="text-sm font-medium text-ink">Validated signal for the Labelling Workbench</p>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Product and event" className="h-8 w-full rounded-md border border-border bg-card px-2 text-sm text-ink">
              <option value="">Choose a product and event…</option>
              {rows.map((r) => <option key={`${r.productName}|${r.event}`} value={`${r.productName}|${r.event}`}>{r.flagged ? '⚑ ' : ''}{r.productName}: {r.event} ({r.a})</option>)}
            </select>
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink">
              <label>Change kind <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-7 rounded-md border border-border bg-card px-1 text-xs text-ink">
                <option value="warning">Warning</option><option value="adr">Adverse reaction</option><option value="contra">Contraindication</option><option value="dosing">Dosing</option>
              </select></label>
              {(['us', 'eu', 'in'] as const).map((m) => (
                <label key={m} className="flex items-center gap-1"><Checkbox checked={markets.has(m)} onCheckedChange={() => { const n = new Set(markets); if (n.has(m)) n.delete(m); else n.add(m); setMarkets(n) }} /> {m.toUpperCase()}</label>
              ))}
            </div>
            <Textarea value={wording} onChange={(e) => setWording(e.target.value)} rows={2} placeholder="Proposed label wording" aria-label="Proposed label wording" />
            <Button size="sm" variant="outline" disabled={!chosen} onClick={confirm} className="gap-1.5"><Download className="size-4" /> Download signal file</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
