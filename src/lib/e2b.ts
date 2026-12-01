// An ICH E2B(R3) individual case safety report (ICSR) as XML, for one report.
// The structure follows the E2B(R3) HL7 message (PORR_IN049016UV): batch
// wrapper, message, then the case with its C (identification), D (patient),
// E (reaction), G (drug) and H (narrative) sections. It is a training file:
// the codes are simplified, the dictionary is the app-made SMD (not MedDRA),
// and it is not for submission to FAERS, EudraVigilance or any gateway.

export interface IcsrInput {
  referenceNumber: string
  companyName: string
  productName: string
  receivedDate: string // C.1.4: first received (Day 0)
  latestDate: string // C.1.5: most recent information
  source: 'spontaneous' | 'study' | 'solicited' | 'literature'
  studyId?: string
  reporterType: 'healthcare_professional' | 'consumer' | 'other'
  reporterName: string
  patientInitials?: string
  patientAgeYears?: number
  patientSex: 'male' | 'female' | 'unknown'
  eventTerm: string
  eventPt?: string
  onsetDate: string
  seriousnessCriteria: string[]
  causality: string
  companyCausality?: string
  description: string
  version: number
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ymd = (d: string) => d.replace(/-/g, '')

// C.1.3 type of report: 1 spontaneous, 2 report from study, 3 other, 4 not available to sender
const REPORT_TYPE = { spontaneous: '1', study: '2', solicited: '3', literature: '1' } as const
// C.2.r.4 qualification: 1 physician, 3 other health professional, 5 consumer
const QUALIFICATION = { healthcare_professional: '3', consumer: '5', other: '5' } as const
// E.i.3.2a–f seriousness criteria
const SERIOUS: Record<string, string> = {
  death: 'E.i.3.2a results in death',
  life_threatening: 'E.i.3.2b life threatening',
  hospitalization: 'E.i.3.2c caused or prolonged hospitalisation',
  disability: 'E.i.3.2d disabling or incapacitating',
  congenital_anomaly: 'E.i.3.2e congenital anomaly or birth defect',
  other_medically_important: 'E.i.3.2f other medically important condition',
}

export function icsrXml(r: IcsrInput, now = new Date()): string {
  const created = now.toISOString().replace(/[-:]/g, '').slice(0, 14)
  const id = esc(r.referenceNumber)
  const crit = Object.entries(SERIOUS).map(([k, label]) => `          <criterion e2b="${label.split(' ')[0]}" value="${r.seriousnessCriteria.includes(k) ? 'true' : 'false'}">${esc(label.slice(label.indexOf(' ') + 1))}</criterion>`).join('\n')
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- TRAINING FILE: fictional data from the PV Intake & Triage Console. Shaped after ICH E2B(R3); simplified codes;',
    '     terms from the app-made Study Medical Dictionary, not MedDRA. Not for submission to any regulator. -->',
    `<MCCI_IN200100UV01 ITSVersion="XML_1.0" xmlns="urn:hl7-org:v3">`,
    `  <id root="2.16.840.1.113883.3.989.2.1.3.22" extension="BATCH-${id}"/>`,
    `  <creationTime value="${created}"/>`,
    `  <PORR_IN049016UV>`,
    `    <id root="2.16.840.1.113883.3.989.2.1.3.1" extension="${id}"/>`,
    `    <creationTime value="${created}"/>`,
    `    <controlActProcess classCode="CACT" moodCode="EVN">`,
    `      <subject typeCode="SUBJ">`,
    `        <investigationEvent classCode="INVSTG" moodCode="EVN">`,
    `          <!-- C.1 identification of the case safety report -->`,
    `          <id root="2.16.840.1.113883.3.989.2.1.3.1" extension="${id}" e2b="C.1.1"/>`,
    `          <id root="2.16.840.1.113883.3.989.2.1.3.2" extension="${id}" e2b="C.1.8.1"/>`,
    `          <code code="PAT_ADV_EVNT" codeSystem="2.16.840.1.113883.5.4"/>`,
    `          <text e2b="H.1">${esc(r.description)}</text>`,
    `          <effectiveTime><low value="${ymd(r.receivedDate)}" e2b="C.1.4"/></effectiveTime>`,
    `          <availabilityTime value="${ymd(r.latestDate)}" e2b="C.1.5"/>`,
    `          <reportType e2b="C.1.3" code="${REPORT_TYPE[r.source]}">${r.source === 'study' ? 'report from study' : r.source === 'solicited' ? 'other (solicited)' : 'spontaneous'}</reportType>`,
    `          <version e2b="C.1.11">${r.version > 1 ? `follow-up ${r.version - 1}` : 'initial'}</version>`,
    ...(r.source === 'literature' ? [`          <literatureReference e2b="C.4.r.1">Reference as given by the reporter</literatureReference>`] : []),
    ...(r.source === 'study' ? [`          <study e2b="C.5.1"><registration>${esc(r.studyId || 'not given')}</registration><type e2b="C.5.4" code="1">clinical trials</type></study>`] : []),
    `          <!-- C.2 primary source; C.3 sender -->`,
    `          <primarySource e2b="C.2.r"><name>${esc(r.reporterName)}</name><qualification e2b="C.2.r.4" code="${QUALIFICATION[r.reporterType]}">${r.reporterType.replace('_', ' ')}</qualification><primaryForRegulatory e2b="C.2.r.5">1</primaryForRegulatory></primarySource>`,
    `          <sender e2b="C.3.1" code="1">pharmaceutical company</sender><senderOrganisation e2b="C.3.2">${esc(r.companyName)}</senderOrganisation>`,
    `          <!-- D patient -->`,
    `          <patient e2b="D">`,
    `            <name e2b="D.1">${esc(r.patientInitials?.trim() || 'UNK')}</name>`,
    ...(r.patientAgeYears !== undefined ? [`            <ageAtOnset e2b="D.2.2a" value="${r.patientAgeYears}" unit="a"/>`] : []),
    `            <sex e2b="D.5" code="${r.patientSex === 'male' ? '1' : r.patientSex === 'female' ? '2' : '0'}">${r.patientSex}</sex>`,
    `          </patient>`,
    `          <!-- E reaction -->`,
    `          <reaction e2b="E.i">`,
    `            <asReported e2b="E.i.1.1a">${esc(r.eventTerm)}</asReported>`,
    `            <term e2b="E.i.2.1b" dictionary="SMD (app-made, not MedDRA)">${esc(r.eventPt ?? r.eventTerm)}</term>`,
    `            <start e2b="E.i.4" value="${ymd(r.onsetDate)}"/>`,
    `            <seriousness e2b="E.i.3.2">`,
    crit,
    `            </seriousness>`,
    `          </reaction>`,
    `          <!-- G drug -->`,
    `          <drug e2b="G.k">`,
    `            <role e2b="G.k.1" code="1">suspect</role>`,
    `            <productAsReported e2b="G.k.2.2">${esc(r.productName)}</productAsReported>`,
    `            <assessment e2b="G.k.9.i.2.r"><source>${r.source === 'study' ? 'investigator' : 'primary source'}</source><method>global introspection</method><result>${esc(r.causality)}</result></assessment>`,
    ...(r.companyCausality ? [`            <assessment e2b="G.k.9.i.2.r"><source>sponsor or company</source><method>WHO-UMC</method><result>${esc(r.companyCausality)}</result></assessment>`] : []),
    `          </drug>`,
    `        </investigationEvent>`,
    `      </subject>`,
    `    </controlActProcess>`,
    `  </PORR_IN049016UV>`,
    `</MCCI_IN200100UV01>`,
  ]
  return lines.join('\n') + '\n'
}
