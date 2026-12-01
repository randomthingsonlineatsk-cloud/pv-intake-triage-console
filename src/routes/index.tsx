import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { useEffect, useState } from 'react'
import { api } from '@/convex/_generated/api'
import type { Id } from '@/convex/_generated/dataModel'
import { SiteNav, FictionalBanner, RelatedApps } from '@/components/site-nav'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { CheckCircle2, CircleAlert, Send } from 'lucide-react'
import { SOURCES, SPECIAL_LABEL, SPECIAL_SITUATIONS, type Source, type SpecialSituation } from '@/convex/caseRules'
import siteMetadata from '@/metadata.json'

const meta = siteMetadata['/']

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: meta.title }, { name: 'description', content: meta.description }] }),
  component: IntakePage,
})

type SeriousnessCriterion = 'death' | 'life_threatening' | 'hospitalization' | 'disability' | 'congenital_anomaly' | 'other_medically_important'

const SERIOUSNESS_OPTIONS: { value: SeriousnessCriterion; label: string }[] = [
  { value: 'death', label: 'Resulted in death' },
  { value: 'life_threatening', label: 'Life-threatening' },
  { value: 'hospitalization', label: 'Caused or prolonged hospitalization' },
  { value: 'disability', label: 'Persistent or significant disability' },
  { value: 'congenital_anomaly', label: 'Congenital anomaly / birth defect' },
  { value: 'other_medically_important', label: 'Other medically important event' },
]

type Result = { reportId: string; referenceNumber: string; isExpedited: boolean; reporterEmail: string }

function IntakePage() {
  const companies = useQuery(api.companies.listPublic, {})
  const [companyId, setCompanyId] = useState<Id<'companies'> | ''>('')
  const chosenCompany = companyId || (companies?.find((c) => c.name.startsWith('Demo Pharma'))?.id ?? companies?.[0]?.id ?? '')
  const products = useQuery(api.companies.listProductsPublic, chosenCompany ? { companyId: chosenCompany } : 'skip')
  const createReport = useMutation(api.ae.create)

  const [productId, setProductId] = useState('')
  const [source, setSource] = useState<Source>('spontaneous')
  const [studyId, setStudyId] = useState('')
  const [patientAgeYears, setPatientAgeYears] = useState('')
  const [patientSex, setPatientSex] = useState<'male' | 'female' | 'unknown'>('unknown')
  const [patientInitials, setPatientInitials] = useState('')
  const [eventTerm, setEventTerm] = useState('')
  const eventTermOptions = useQuery(api.companies.listEventTermsFor, productId && chosenCompany ? { companyId: chosenCompany, productId } : 'skip')
  const [eventDescription, setEventDescription] = useState('')
  const [eventOnsetDate, setEventOnsetDate] = useState('')
  const [awareDate, setAwareDate] = useState('')
  const [reporterName, setReporterName] = useState('')
  const [reporterEmail, setReporterEmail] = useState('')
  const [reporterType, setReporterType] = useState<'healthcare_professional' | 'consumer' | 'other'>('healthcare_professional')
  const [causality, setCausality] = useState<'related' | 'possible' | 'unrelated'>('possible')
  // Honeypot — real people never see this field (it is positioned off-screen and skipped by keyboard and screen readers).
  const [website, setWebsite] = useState('')
  const [seriousness, setSeriousness] = useState<Set<SeriousnessCriterion>>(new Set())
  const [special, setSpecial] = useState<Set<SpecialSituation>>(new Set())

  const [state, setState] = useState<'idle' | 'submitting' | 'error'>('idle')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)

  // Day 0 defaults to today; set only after mounting so the server and first client render match.
  useEffect(() => { if (!awareDate) setAwareDate(new Date().toISOString().slice(0, 10)) }, [awareDate])

  function toggle<T>(set: (f: (prev: Set<T>) => Set<T>) => void, value: T) {
    set((prev) => {
      const next = new Set(prev)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })
  }

  function resetForm() {
    setProductId(''); setPatientAgeYears(''); setPatientSex('unknown'); setPatientInitials(''); setEventTerm(''); setEventDescription('')
    setEventOnsetDate(''); setReporterName(''); setReporterEmail(''); setReporterType('healthcare_professional')
    setCausality('possible'); setSeriousness(new Set()); setSpecial(new Set()); setWebsite(''); setSource('spontaneous'); setStudyId('')
    setAwareDate(new Date().toISOString().slice(0, 10))
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState('submitting')
    setError('')
    try {
      const submittedEmail = reporterEmail.trim().toLowerCase()
      const res = await createReport({
        productId,
        patientAgeYears: patientAgeYears ? Number(patientAgeYears) : undefined,
        patientSex,
        patientInitials: patientInitials || undefined,
        eventTerm,
        eventDescription,
        eventOnsetDate,
        reporterName,
        reporterEmail,
        reporterType,
        causality,
        seriousnessCriteria: [...seriousness],
        website,
        companyId: chosenCompany || undefined,
        source,
        studyId: source === 'study' ? studyId : undefined,
        specialSituations: [...special],
        awareDate: awareDate || undefined,
      })
      setResult({ ...res, reporterEmail: submittedEmail })
      setState('idle')
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setState('error')
    }
  }

  const noEventAllowed = special.size > 0

  return (
    <div className="min-h-screen bg-background">
      <SiteNav />
      <FictionalBanner />

      <main className="mx-auto max-w-2xl px-6 py-10">
        <h1 className="text-2xl font-semibold text-ink">Report an adverse event</h1>
        <p className="mt-1.5 text-sm text-ink-soft">
          Submitting this form checks that the report is a valid case and classifies it: seriousness, expectedness (against the product's reference
          safety information in force on the onset date), causality, and the deadline for each regulator (FDA, EMA, CDSCO), counted from the day the
          company first knew. You get an emailed confirmation with a reference number, and the safety team is notified of every report.
        </p>

        {result && (
          <Alert className={`mt-6 ${result.isExpedited ? 'border-urgent/40 bg-urgent-soft' : 'border-routine/40 bg-routine-soft'}`}>
            {result.isExpedited ? <CircleAlert className="size-4 text-urgent" /> : <CheckCircle2 className="size-4 text-routine" />}
            <AlertTitle className={result.isExpedited ? 'text-urgent' : 'text-routine'}>
              Report received — reference {result.referenceNumber}
            </AlertTitle>
            <AlertDescription className="text-ink-soft">
              A confirmation with this reference number is being emailed to {result.reporterEmail}. Keep the number for any follow-up.{' '}
              {result.isExpedited
                ? 'This report has at least one expedited deadline (15 days or less), so it was escalated to the safety team.'
                : 'This report has no expedited deadline; the safety team has been notified. If information was missing, you will get an email asking for it.'}
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Product and event</CardTitle>
              <CardDescription>What happened, and to which product.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="company">Company</Label>
                <Select value={chosenCompany} onValueChange={(v) => { setCompanyId(v as Id<'companies'>); setProductId(''); setEventTerm('') }}>
                  <SelectTrigger id="company" className="mt-1.5 w-full"><SelectValue placeholder="Select a company…" /></SelectTrigger>
                  <SelectContent>
                    {(companies ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-ink-soft">Each company is a fictional demo with its own products and safety team.</p>
              </div>
              <div>
                <Label htmlFor="product">Product</Label>
                <Select value={productId} onValueChange={setProductId} required>
                  <SelectTrigger id="product" className="mt-1.5 w-full"><SelectValue placeholder="Select a product…" /></SelectTrigger>
                  <SelectContent>
                    {(products ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="source">Where the report comes from</Label>
                  <Select value={source} onValueChange={(v) => setSource(v as Source)}>
                    <SelectTrigger id="source" className="mt-1.5 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SOURCES.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {source === 'study' && (
                  <div>
                    <Label htmlFor="studyId">Study</Label>
                    <Input id="studyId" value={studyId} onChange={(e) => setStudyId(e.target.value)} placeholder="e.g. HRP-301" maxLength={40} className="mt-1.5" />
                  </div>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="eventTerm">Adverse event term</Label>
                  <Input id="eventTerm" required={!noEventAllowed} value={eventTerm} onChange={(e) => setEventTerm(e.target.value)} placeholder="e.g. nausea, rash, syncope" className="mt-1.5" list="eventTermOptions" autoComplete="off" />
                  <datalist id="eventTermOptions">
                    {(eventTermOptions ?? []).map((t) => <option key={t} value={t} />)}
                  </datalist>
                  <p className="mt-1 text-xs text-ink-soft">Pick a suggestion or type your own. Everyday wording such as “throwing up” or “shingles” is coded to the clinical term.{noEventAllowed ? ' Leave it empty if there was no adverse event.' : ''}</p>
                </div>
                <div>
                  <Label htmlFor="onsetDate">Onset date</Label>
                  <Input id="onsetDate" required type="date" value={eventOnsetDate} onChange={(e) => setEventOnsetDate(e.target.value)} className="mt-1.5" />
                </div>
              </div>
              <div>
                <Label htmlFor="description">Event description</Label>
                <Textarea id="description" required rows={4} value={eventDescription} onChange={(e) => setEventDescription(e.target.value)} placeholder="Describe what happened, timing relative to dosing, and any relevant history." className="mt-1.5" />
              </div>
              <div>
                <p className="text-sm font-medium text-ink">Special situations</p>
                <p className="text-xs text-ink-soft">Collected even when there was no adverse event.</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {SPECIAL_SITUATIONS.map((s) => (
                    <label key={s} className="flex items-center gap-2.5 text-sm text-ink">
                      <Checkbox checked={special.has(s)} onCheckedChange={() => toggle(setSpecial, s)} /> {SPECIAL_LABEL[s]}
                    </label>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Patient</CardTitle>
              <CardDescription>At least one of age, sex or initials makes the patient identifiable; without it the report is not yet a valid case.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="initials">Initials (optional)</Label>
                <Input id="initials" value={patientInitials} onChange={(e) => setPatientInitials(e.target.value)} maxLength={10} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="age">Age (years, optional)</Label>
                <Input id="age" type="number" min={0} max={120} value={patientAgeYears} onChange={(e) => setPatientAgeYears(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="sex">Sex</Label>
                <Select value={patientSex} onValueChange={(v) => setPatientSex(v as typeof patientSex)}>
                  <SelectTrigger id="sex" className="mt-1.5 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="unknown">Unknown</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Seriousness</CardTitle>
              <CardDescription>Check every criterion that applies. Leave all unchecked if none apply — this is what "non-serious" means here, not a severity rating.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {SERIOUSNESS_OPTIONS.map((opt) => (
                <label key={opt.value} className="flex items-center gap-2.5 text-sm text-ink">
                  <Checkbox checked={seriousness.has(opt.value)} onCheckedChange={() => toggle(setSeriousness, opt.value)} />
                  {opt.label}
                </label>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Causality</CardTitle>
              <CardDescription>Your assessment of whether the product could have caused this event. For spontaneous reports the company treats causality as implied; for study and solicited reports it matters.</CardDescription>
            </CardHeader>
            <CardContent>
              <RadioGroup value={causality} onValueChange={(v) => setCausality(v as typeof causality)} className="gap-2.5">
                {(['related', 'possible', 'unrelated'] as const).map((c) => (
                  <label key={c} className="flex items-center gap-2.5 text-sm text-ink capitalize">
                    <RadioGroupItem value={c} /> {c}
                  </label>
                ))}
              </RadioGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Reporter</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="reporterName">Name</Label>
                <Input id="reporterName" required value={reporterName} onChange={(e) => setReporterName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="reporterEmail">Email</Label>
                <Input id="reporterEmail" required type="email" value={reporterEmail} onChange={(e) => setReporterEmail(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="reporterType">Reporter type</Label>
                <Select value={reporterType} onValueChange={(v) => setReporterType(v as typeof reporterType)}>
                  <SelectTrigger id="reporterType" className="mt-1.5 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="healthcare_professional">Healthcare professional</SelectItem>
                    <SelectItem value="consumer">Consumer / patient</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="awareDate">Date the company first received it (Day 0)</Label>
                <Input id="awareDate" type="date" value={awareDate} onChange={(e) => setAwareDate(e.target.value)} className="mt-1.5" />
                <p className="mt-1 text-xs text-ink-soft">Leave as today, unless you are entering a report the company received earlier (for example from the literature).</p>
              </div>
            </CardContent>
          </Card>

          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="website">Leave this field empty</label>
            <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          {state === 'error' && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" disabled={state === 'submitting' || !productId} className="w-full gap-2">
            <Send className="size-4" /> {state === 'submitting' ? 'Submitting…' : 'Submit report'}
          </Button>
        </form>
      </main>
      <RelatedApps />
    </div>
  )
}
