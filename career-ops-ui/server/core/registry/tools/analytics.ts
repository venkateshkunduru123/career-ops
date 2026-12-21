// Analytics: read-only reports over the tracker, the evaluation reports and
// the small logs career-ops keeps beside them. None of these change a file.
import type { ToolDef } from '../../../../shared/types.ts';

const FREQUENCIES = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'annually', 'yearly'];

export const ANALYTICS_TOOLS: ToolDef[] = [
  {
    id: 'stats', script: 'stats.mjs', title: 'Search overview', group: 'analytics', output: 'json', writes: false,
    description: 'Lifetime numbers for your search: applications by status, the funnel from applied to offer, scanner totals, which company boards produce roles, and whether follow-ups are on time.',
    params: [{ name: 'prune', label: 'Also list company boards that never produce roles', kind: 'flag', flag: '--prune' }],
  },
  {
    id: 'analyze-patterns', script: 'analyze-patterns.mjs', title: 'What is working', group: 'analytics', output: 'json', writes: false,
    description: 'Compares the applications that moved forward with the ones that did not: by role type, score, remote policy, company size and application system, with a suggested minimum score.',
    params: [
      { name: 'minThreshold', label: 'Applications sent before it reports anything', kind: 'number', flag: '--min-threshold', placeholder: '5' },
      { name: 'minVendorN', label: 'Applications per application system before a rate is shown', kind: 'number', flag: '--min-vendor-n', placeholder: '8' },
      { name: 'minFamilyN', label: 'Applications per role type before a suggestion is made', kind: 'number', flag: '--min-family-n', placeholder: '20' },
    ],
  },
  {
    id: 'funnel-velocity', script: 'funnel-velocity.mjs', title: 'Funnel and pace', group: 'analytics', output: 'json', writes: false,
    description: 'Your response and interview rates beside published market ranges, how long each application has been waiting, and the typical number of days between stages.',
    params: [
      { name: 'benchmarks', label: 'Benchmark file', kind: 'string', flag: '--benchmarks', placeholder: 'config/benchmarks.yml', help: 'Optional. A YAML file of market ranges to use instead of the built-in one. Give the full path.' },
    ],
  },
  {
    id: 'salary-gap', script: 'salary-gap.mjs', title: 'Pay: wanted, advertised, actual', group: 'analytics', output: 'json', writes: false,
    description: 'For every application, the pay you want, the pay the posting advertised and the pay actually offered, with the gaps between them. Uses only figures found in your reports, your profile and your pay log.',
    params: [
      { name: 'statedFor', label: 'Only the figures you stated in interviews for application #', kind: 'number', flag: '--stated-for', placeholder: '12', help: 'Leave empty for the full comparison.' },
    ],
  },
  {
    id: 'salary-relocation', script: 'salary-gap.mjs', title: 'Pay after moving', group: 'analytics', output: 'json', writes: false,
    description: 'Compares what a gross salary is worth after income tax in the job’s location and in your home location. Tax brackets only: not financial or tax advice.',
    baseArgs: ['--relocation'],
    params: [
      { name: 'gross', label: 'Annual gross pay', kind: 'number', flag: '--gross', required: true, placeholder: '120000' },
      { name: 'postingLocation', label: 'Job location', kind: 'string', flag: '--posting-location', required: true, placeholder: 'Toronto, Ontario' },
      { name: 'homeLocation', label: 'Your location', kind: 'string', flag: '--home-location', placeholder: 'Vancouver, British Columbia', help: 'Leave empty to use the location in your profile.' },
      { name: 'currency', label: 'Currency', kind: 'string', flag: '--currency', placeholder: 'CAD' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'upskill', script: 'upskill.mjs', title: 'Skill gaps', group: 'analytics', output: 'json', writes: false,
    description: 'Skills your evaluation reports keep naming as gaps, ranked by how much they cost you. Skills already on your CV or profile are left out.',
    params: [{ name: 'minReports', label: 'Scored reports needed before it reports', kind: 'number', flag: '--min-reports', placeholder: '5' }],
  },
  {
    id: 'upskill-jd', script: 'upskill.mjs', title: 'Skill gaps for one job', group: 'analytics', output: 'json', writes: false,
    description: 'Paste a job description to see which of the skills it names are not on your CV or profile.',
    params: [{ name: 'jd', label: 'Job description', kind: 'text', flag: '--url-text', required: true }],
    okExitCodes: [0, 1],
  },
  {
    id: 'upskill-url', script: 'upskill.mjs', title: 'Skill gaps for one job (from its web page)', group: 'analytics', output: 'json', writes: false,
    description: 'Opens a job posting in a background browser, reads its text and lists the skills it names that are not on your CV or profile.',
    params: [{ name: 'url', label: 'Job posting address', kind: 'string', flag: '--url-text', required: true, placeholder: 'https://…' }],
    needs: ['network', 'browser'], long: true, okExitCodes: [0, 1],
  },
  {
    id: 'weekly-digest', script: 'weekly-digest.mjs', title: 'Interview week in review', group: 'analytics', output: 'json', writes: false,
    description: 'Rolls up your interview session notes for a week: which companies, which rounds, the competencies that kept coming up and the gaps that repeated.',
    params: [
      { name: 'from', label: 'From', kind: 'string', flag: '--from', placeholder: 'YYYY-MM-DD', help: 'Give both dates or neither. With neither, the current week is used.' },
      { name: 'to', label: 'To', kind: 'string', flag: '--to', placeholder: 'YYYY-MM-DD' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'calibrate', script: 'calibrate.mjs', title: 'Do scores predict outcomes?', group: 'analytics', output: 'json', writes: false,
    description: 'Groups finished applications by evaluation score and shows how often each group reached an interview or an offer. Advisory only: it never changes how offers are scored.',
    tailArgs: ['--json'],
    params: [{ name: 'minBandN', label: 'Finished applications per score group before a rate is shown', kind: 'number', flag: '--min-band-n', placeholder: '5' }],
    // 1 = there is no tracker yet.
    okExitCodes: [0, 1],
  },
  {
    id: 'process-quality', script: 'process-quality.mjs', title: 'Recruiting friction by company', group: 'analytics', output: 'json', writes: false,
    description: 'Counts the interview rounds you tagged [process-friction] in your interview notes (reschedules, no-shows, surprise rounds) per company.',
    params: [{ name: 'minThreshold', label: 'Rounds before a company is listed', kind: 'number', flag: '--min-threshold', placeholder: '1' }],
  },
  {
    id: 'rejection-latency', script: 'rejection-latency.mjs', title: 'Companies gone quiet after interviews', group: 'analytics', output: 'json', writes: false,
    description: 'Lists companies still marked Interview whose last round was longer ago than a courtesy window. Suggests a do-not-apply entry but never writes one. An elapsed-time observation, not a claim about the employer.',
    params: [
      { name: 'courtesyDays', label: 'Days of silence before a company is listed', kind: 'number', flag: '--courtesy-days', placeholder: '30' },
      { name: 'today', label: 'Evaluate as of', kind: 'string', flag: '--today', placeholder: 'YYYY-MM-DD', help: 'Leave empty for today.' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'role-clarity', script: 'role-clarity.mjs', title: 'How clear is this job description?', group: 'analytics', output: 'json', writes: false,
    description: 'Checks a job description for six things a clear posting states (who you report to, scope, deliverables, how success is measured, the teams you work with, delivery pace) and lists questions to ask when several are missing. English postings only. It does not change the score.',
    params: [{ name: 'jd', label: 'Job description', kind: 'text', required: true }],
    okExitCodes: [0, 1],
  },
  {
    id: 'all-in-comp', script: 'all-in-comp.mjs', title: 'Total value of a package', group: 'analytics', output: 'json', writes: false,
    description: 'Adds base pay, bonus, retirement match, health contribution, paid time off and equity, subtracts the commute, and compares the total with your current package from your profile. A figure you leave empty is left out, never assumed.',
    params: [
      { name: 'base', label: 'Base salary', kind: 'number', flag: '--base', placeholder: '190000', help: 'Leave empty to use the middle of the posted range.' },
      { name: 'range', label: 'Posted range', kind: 'string', flag: '--range', placeholder: '$168,000 - $210,000' },
      { name: 'bonus', label: 'Target bonus (% of base)', kind: 'number', flag: '--bonus', placeholder: '15' },
      { name: 'match', label: 'Retirement match (% of base)', kind: 'number', flag: '--match', placeholder: '4' },
      { name: 'health', label: 'Employer health contribution per year', kind: 'number', flag: '--health', placeholder: '12000' },
      { name: 'pto', label: 'Paid days off per year', kind: 'number', flag: '--pto', placeholder: '20' },
      { name: 'equity', label: 'Equity value per year', kind: 'number', flag: '--equity', placeholder: '30000' },
      { name: 'commuteMonthly', label: 'Commute cost per month', kind: 'number', flag: '--commute-monthly', placeholder: '250' },
      { name: 'commuteDays', label: 'Office days per week', kind: 'number', flag: '--commute-days', placeholder: '2', help: 'Shown for context; not part of the total.' },
    ],
    // 1 = neither a base salary nor a range was given.
    okExitCodes: [0, 1],
  },
  {
    id: 'negotiation-roi', script: 'negotiation-roi.mjs', title: 'Negotiation talking points', group: 'analytics', output: 'json', writes: false,
    description: 'Turns measured achievements from your story bank into a yearly money value you can cite when negotiating. Only numbers that also appear word for word in your CV are used, and the wage and frequency come from you, never from a guess.',
    params: [
      { name: 'wage', label: 'Hourly wage to value saved time at', kind: 'number', flag: '--wage', placeholder: '85' },
      { name: 'frequency', label: 'How often the saving happens', kind: 'enum', flag: '--frequency', options: FREQUENCIES },
      { name: 'occurrences', label: 'Or: times per year', kind: 'number', flag: '--occurrences', placeholder: '50', help: 'Use this instead of the frequency.' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'story-provenance', script: 'story-provenance-check.mjs', title: 'Where the numbers in your stories come from', group: 'analytics', output: 'json', writes: false,
    description: 'Checks every figure in your interview story bank against your CV: backed by the CV, supported but less precise, found only in the story bank (unconfirmed), or marked as something you cannot confirm.',
    params: [],
  },
  {
    id: 'evidence-freshness', script: 'evidence-freshness.mjs', title: 'Is your GitHub evidence up to date?', group: 'analytics', output: 'json', writes: false,
    description: 'Says how old your last GitHub evidence scan is and how many pull requests you have had merged since. Off until you turn it on in your profile (evidence_freshness.enabled). Uses your existing GitHub sign-in; reads titles and counts only.',
    params: [], needs: ['gh', 'network'],
  },
];
