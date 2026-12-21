// Every documented setting of portals.yml, as form fields.
// Help text follows the comments in career-ops' templates/portals.example.yml.
import { Callout, Card, CardHeader, Mono } from '../../../components/ui.tsx';
import { CompaniesTab } from './companies.tsx';
import type { Choice } from './controls.tsx';
import type { TabDef } from './form.tsx';

const GENERIC_PLACES = /^(remote|remote work|hybrid|on-?site|work from home|anywhere|distributed|wfh)$/i;

function notAPlace(values: string[]): string | null {
  const bad = values.filter((v) => GENERIC_PLACES.test(v.trim()));
  if (bad.length === 0) return null;
  return `${bad.map((b) => `"${b}"`).join(', ')} ${bad.length === 1 ? 'is' : 'are'} not a place. An entry like that says nothing about where the role is and can let every country through. Name countries or cities instead.`;
}

const tiers: Choice[] = [
  { value: 'intern', label: 'Intern' },
  { value: 'entry', label: 'Entry level' },
  { value: 'mid', label: 'Mid level' },
  { value: 'senior', label: 'Senior' },
];

function KeywordGrammar() {
  const rows: Array<[string, string, string]> = [
    ['Agent', 'Anywhere in the title, any case', 'matches "Agentforce Lead", "AI Agents Engineer" and "Reagents Buyer"'],
    ['AI', 'A keyword of 2 or 3 letters only matches as a word of its own', 'matches "AI Engineer", not "Maintenance"'],
    ['word:Intern', 'The whole word only', 'matches "Operations Intern", not "Internal Tools" or "International"'],
    ['stem:agent', 'Must start a word', 'matches "Agents" and "Agentforce", not "Reagents"'],
    ['director + engineering', 'All the terms, in any order (spaces around the +)', 'matches "Director of Engineering" and "Senior Director, Platform Engineering"'],
    ['Alert unless Manager | Director', 'Exclude list only: exclude unless one of the exceptions is present', 'drops "Alert Review Analyst", keeps "Alert Tuning Manager"'],
  ];
  return (
    <Card className="mb-4">
      <CardHeader title="How keywords match" description="A title is kept when at least one keyword from the first list matches it and none from the second list does. An entry matches exactly the spelling you write, so add the variants you want." />
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <tbody>
            {rows.map(([example, rule, effect]) => (
              <tr key={example} className="border-t border-line first:border-t-0">
                <td className="whitespace-nowrap py-1.5 pr-4 align-top"><Mono>{example}</Mono></td>
                <td className="py-1.5 pr-4 align-top text-ink-2">{rule}</td>
                <td className="py-1.5 align-top text-muted">{effect}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function portalsTabs(): TabDef[] {
  return [
    {
      id: 'titles',
      label: 'Titles',
      intro: () => <KeywordGrammar />,
      sections: [
        {
          title: 'Title keywords',
          fields: [
            { kind: 'chips', searchable: true, tone: 'ok', keepEmpty: true, path: ['title_filter', 'positive'], label: 'Keep titles that contain', placeholder: 'Platform Engineer', help: 'An empty list keeps every title.' },
            { kind: 'chips', searchable: true, tone: 'danger', keepEmpty: true, path: ['title_filter', 'negative'], label: 'Drop titles that contain', placeholder: 'word:Intern' },
            { kind: 'chips', path: ['title_filter', 'seniority_boost'], label: 'Seniority words that rank a title higher', placeholder: 'Staff' },
          ],
        },
        {
          title: 'Seniority',
          description: 'A cheap cut made on the title alone, before anything else is read. Titles with no recognizable level count as mid level.',
          fields: [
            { kind: 'multi', wide: true, keepEmpty: true, path: ['skip_tiers'], label: 'Skip postings at these levels', options: tiers },
          ],
        },
      ],
    },
    {
      id: 'locations',
      label: 'Locations',
      intro: () => (
        <Callout tone="warn" className="mb-4" title={'"Remote" and "Hybrid" are not places'}>
          Do not put them in the lists of places below. An entry like "Remote" matches a role that is remote in any country, so it lets the whole world through.
          Name countries and cities; to choose between remote, hybrid and on-site, use "Workplace type" further down. A posting labelled only "Remote", with no country, will not match a country list.
        </Callout>
      ),
      sections: [
        {
          title: 'Where the job may be',
          description: 'Checked in this order: "never" first, then "always", then "block", then "allow". A posting with no location passes unless strict is on. Keywords match whole words; exact:United States matches only a location that is exactly that.',
          fields: [
            { kind: 'chips', path: ['location_filter', 'always_allow'], label: 'Always keep when the location names', placeholder: 'United States', caution: notAPlace, help: 'Your home region only. Rescues postings that list several places, one of them yours ("New York or India").' },
            { kind: 'chips', path: ['location_filter', 'allow'], label: 'Keep only locations that name', placeholder: 'New York', caution: notAPlace, help: 'Empty: every location that is not blocked passes. A US suburb counts as its metro.' },
            { kind: 'chips', tone: 'danger', path: ['location_filter', 'block'], label: 'Drop locations that name', placeholder: 'India' },
            { kind: 'chips', tone: 'danger', path: ['location_filter', 'block_hard'], label: 'Never keep, even when an "always keep" place matches', placeholder: 'Brazil', help: 'For country names that are never a false rejection for you. Do not copy your whole block list here.' },
            { kind: 'bool', path: ['location_filter', 'strict'], label: 'Drop postings that state no location at all', fallback: false, help: 'For a search limited to certain places over boards that never give a location.' },
            { kind: 'bool', path: ['location_filter', 'remote_title_fallback'], label: 'Let a "Remote" title rescue a posting the allow list missed', fallback: true },
          ],
        },
        {
          title: 'Offices and remote countries',
          description: 'Optional finer rules: which cities you would go on-site or hybrid in, and where remote applicants must be allowed to work.',
          fields: [
            { kind: 'chips', path: ['location_filter', 'workplace_policy', 'onsite_locations'], label: 'Cities you would work on-site or hybrid in' },
            { kind: 'chips', path: ['location_filter', 'workplace_policy', 'onsite_countries'], label: 'Countries you would work on-site or hybrid in' },
            { kind: 'chips', path: ['location_filter', 'workplace_policy', 'remote_countries'], label: 'Countries a remote role must be open to' },
            { kind: 'chips', path: ['location_filter', 'workplace_policy', 'remote_regions'], label: 'Regions a remote role may be open to', placeholder: 'EMEA' },
          ],
        },
        {
          title: 'Workplace type',
          description: 'Only where the board states it in a field of its own.',
          fields: [
            { kind: 'multi', path: ['workplace_filter', 'allow'], label: 'Keep these workplace types', options: [{ value: 'remote', label: 'Remote' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'onsite', label: 'On-site' }] },
            { kind: 'bool', path: ['workplace_filter', 'include_unknown'], label: 'Keep postings that do not state a type', fallback: true },
          ],
        },
        {
          title: 'Country eligibility in the description',
          description: 'Many companies tag every remote role "Remote" and state the real restriction only in the text. This reads the text. It does nothing when your country is the United States.',
          fields: [
            { kind: 'chips', stack: true, path: ['country_eligibility_filter', 'exclusionary'], label: 'Phrases that restrict a role to one country', placeholder: 'us-based candidates only' },
            { kind: 'chips', stack: true, path: ['country_eligibility_filter', 'inclusive'], label: 'Phrases that open it up again', placeholder: 'united states or canada' },
          ],
        },
      ],
    },
    {
      id: 'filters',
      label: 'Other filters',
      sections: [
        {
          title: 'Freshness and history',
          fields: [
            { kind: 'number', path: ['max_posting_age_days'], label: 'Skip postings older than (days)', min: 0, max: 3650, integer: true, help: 'Empty or 0: no age limit. This also hides long-open roles on a company\'s own board; an old date does not prove a role is closed.' },
            { kind: 'number', path: ['scan_history', 'recheck_after_days'], label: 'Let a posting come back after (days)', min: 1, max: 3650, integer: true, help: 'Empty: a link seen once is never shown again. Useful for roles that reopen at the same address.' },
            { kind: 'bool', path: ['scan_history', 'dedup_include_location'], label: 'Treat the same title in two cities as two roles', fallback: false },
            { kind: 'bool', path: ['scan_history', 'dedup_include_language'], label: 'Keep every language version of a posting', fallback: false },
            { kind: 'chips', path: ['preferred_languages'], label: 'Posting languages you prefer, best first', placeholder: 'en', help: 'An order of preference, not a filter: a posting is never dropped for its language.' },
          ],
        },
        {
          title: 'Experience',
          description: 'Reads the years each new posting asks for and marks it "above band" when the stated minimum is beyond your years plus the stretch. Your years come from your profile.',
          fields: [
            { kind: 'bool', path: ['experience_filter', 'enabled'], label: 'Check the years of experience a posting asks for' },
            { kind: 'enum', path: ['experience_filter', 'action'], label: 'When a posting is above your band', fallback: 'label', options: [{ value: 'label', label: 'Keep it and mark it' }, { value: 'drop', label: 'Drop it' }], help: 'A wrong drop silently costs a real job; a wrong label costs one glance.' },
            { kind: 'number', path: ['experience_filter', 'stretch_years'], label: 'Years above yours you would stretch', min: 0, max: 60, step: 0.5, fallback: 1 },
            { kind: 'number', path: ['experience_filter', 'years'], label: 'Your years, for scanning only', min: 0, max: 60, step: 0.5, help: 'Overrides the figure in your profile.' },
            { kind: 'number', path: ['experience_filter', 'concurrency'], label: 'Postings read at the same time', min: 1, max: 16, integer: true },
          ],
        },
        {
          title: 'Pay and contract',
          description: 'Applied only where a board gives structured data; a posting without it passes.',
          fields: [
            { kind: 'number', path: ['salary_filter', 'min'], label: 'Lowest yearly pay', min: 0 },
            { kind: 'number', path: ['salary_filter', 'max'], label: 'Highest yearly pay', min: 0, help: '0 means no upper limit.' },
            { kind: 'text', path: ['salary_filter', 'currency'], label: 'Currency', placeholder: 'USD', help: 'A job quoted in another currency is rejected. Searching several markets? Use the per-currency floors instead.' },
            { kind: 'kv', path: ['salary_filter', 'min_by_currency'], label: 'Lowest yearly pay per currency', keyLabel: 'Currency', valueLabel: 'Lowest yearly pay', keyPlaceholder: 'EUR', valuePlaceholder: '80000', addLabel: 'Add a currency', help: 'When any is set, the three fields above are not used. A job in a currency you did not list passes.' },
            { kind: 'multi', path: ['employment_type_filter', 'allow'], label: 'Keep these contract types', wide: true, options: [{ value: 'full_time', label: 'Full time' }, { value: 'part_time', label: 'Part time' }, { value: 'contract', label: 'Contract' }, { value: 'temporary', label: 'Temporary' }, { value: 'internship', label: 'Internship' }] },
            { kind: 'bool', path: ['employment_type_filter', 'include_unknown'], label: 'Keep postings that do not state a contract type', fallback: true, help: 'Most boards state none, so switching this off drops every posting from them.' },
          ],
        },
        {
          title: 'Visa sponsorship',
          description: 'Reads the description. With no lists of your own, a built-in vocabulary (US, Singapore, EU, UK wording) is used.',
          fields: [
            { kind: 'bool', path: ['visa_filter', 'enabled'], label: 'Drop postings that say they will not sponsor' },
            { kind: 'bool', path: ['visa_filter', 'require_mention'], label: 'Keep only postings that advertise sponsorship', fallback: false },
            { kind: 'chips', stack: true, path: ['visa_filter', 'positive'], label: 'Wording that means sponsorship is offered', placeholder: 'visa sponsorship' },
            { kind: 'chips', stack: true, path: ['visa_filter', 'negative'], label: 'Wording that means it is refused', placeholder: 'unable to sponsor' },
          ],
        },
        {
          title: 'Description keywords',
          description: 'For generic titles ("Software Engineer") with very different stacks. Uses the same word: and stem: prefixes as title keywords. Rules for one title keyword only (by_title_keyword) are edited on the Advanced tab.',
          fields: [
            { kind: 'chips', tone: 'ok', path: ['content_filter', 'positive'], label: 'Keep descriptions that mention', placeholder: 'golang', help: 'Write "pre-sales | presales" for spellings of one thing.' },
            { kind: 'chips', tone: 'danger', path: ['content_filter', 'negative'], label: 'Drop descriptions that mention', placeholder: 'wordpress' },
            { kind: 'number', path: ['content_filter', 'min_match'], label: 'How many different keep-words must appear', min: 1, max: 100, integer: true, fallback: 1 },
            { kind: 'bool', path: ['content_filter', 'rescue_title_misses'], label: 'Give a title that matched nothing one chance on its description', fallback: false },
            { kind: 'chips', path: ['domain_filter'], label: 'Industry words (full sweep of public boards only)', placeholder: 'stem:blockchain', help: 'A board with no posting that mentions one of these is skipped whole. Whole-word by default here.' },
          ],
        },
        {
          title: 'Staffing agencies and trust',
          fields: [
            { kind: 'enum', path: ['staffing_agency_filter', 'mode'], label: 'Postings from listed agencies', fallback: 'flag', options: [{ value: 'flag', label: 'Keep, with a note' }, { value: 'skip', label: 'Drop' }] },
            { kind: 'chips', path: ['staffing_agency_filter', 'agencies'], label: 'Agency names', placeholder: 'Michael Page', help: 'Matched as the whole company name. At least one name or site is needed.' },
            { kind: 'chips', path: ['staffing_agency_filter', 'hosts'], label: 'Agency sites', placeholder: 'michaelpage.com' },
            { kind: 'bool', path: ['trust_filter', 'enabled'], label: 'Give each posting a trust score', help: 'Never drops anything: postings are only annotated.' },
            { kind: 'chips', path: ['trust_filter', 'suspicious_domains'], label: 'Link sites to distrust', placeholder: 'bit.ly' },
            { kind: 'chips', path: ['trust_filter', 'ats_allowlist'], label: 'Hiring platforms to trust', placeholder: 'greenhouse.io', help: 'Replaces the built-in list.' },
          ],
        },
        {
          title: 'career-ops index and housekeeping',
          fields: [
            { kind: 'enum', path: ['index'], label: 'Also search the public career-ops index', fallback: 'ask', options: [{ value: 'on', label: 'On every scan' }, { value: 'off', label: 'Never' }, { value: 'ask', label: 'Ask once' }], help: 'Sends only your title keywords and allowed workplace and contract types. Never your CV or profile.' },
            { kind: 'number', path: ['index_per_company'], label: 'New index postings kept per company per scan', min: 1, max: 1000, integer: true, fallback: 5 },
            { kind: 'number', path: ['portal_health_threshold'], label: 'Failed scans in a row before a board is flagged', min: 1, max: 100, integer: true, fallback: 3 },
            { kind: 'number', path: ['portal_health_stale_days'], label: 'Days before board health data counts as old', min: 1, max: 3650, integer: true, fallback: 14 },
            { kind: 'number', path: ['portal_prune_quiet_days'], label: 'Days of silence before a board is suggested for removal', min: 1, max: 3650, integer: true, fallback: 30 },
          ],
        },
      ],
    },
    {
      id: 'companies',
      label: 'Companies',
      covers: ['tracked_companies', 'job_boards'],
      render: (ctx) => <CompaniesTab ctx={ctx} />,
    },
    {
      id: 'searches',
      label: 'Searches',
      sections: [
        {
          title: 'Web searches',
          description: 'Each search that is switched on is run by the AI-driven scan, which reads the title, link and company from the results. Use site: to stay on one job site. Results are still filtered by your title keywords.',
          fields: [
            {
              kind: 'rows', searchable: true, path: ['search_queries'], label: 'Searches', addLabel: 'Add a search', emptyText: 'No searches yet.',
              columns: [
                { key: 'name', label: 'Name', required: true, placeholder: 'Ashby — AI Engineer', width: '240px' },
                { key: 'query', label: 'Search text', required: true, placeholder: 'site:jobs.ashbyhq.com "AI Engineer" remote' },
                { key: 'enabled', label: 'On', kind: 'bool', width: '40px' },
              ],
            },
          ],
        },
      ],
    },
  ];
}

export const PORTALS_NOTES: Record<string, string> = {
  dayforce_boards: 'Dayforce career sites, read by their own scanner',
  interamt_searches: 'search words for Interamt.de (German public sector)',
  seek_searches: 'keyword searches on SEEK (New Zealand)',
  topdev_searches: 'keyword searches on TopDev (Vietnam)',
  hn_hiring: 'the Hacker News "Who is hiring" source',
  title_filter_full: 'a separate title filter for the full sweep of public boards',
  title_filter_overrides: 'wider title keywords for named companies in the full sweep',
  field_filters: 'filters on a field other than the title',
  company_aliases: 'other names a company is listed under',
  host_pacing: 'how fast each site is read',
  rate_limit_retry: 'what to do when a site says to slow down',
  content_filter: 'description rules for one title keyword',
};
