// Scanning, discovery and posting utilities.
//
// Every flag below was read from the script's own argument parsing in the
// career-ops checkout. Flags that take an arbitrary output path (--out,
// --md-out, --file) are deliberately not offered: the browser never names a
// file on disk. Where a script reads its input from a file, the form takes the
// text and the server passes a temporary file (ParamKind 'text').
import type { ParamDef, ToolDef } from '../../../../shared/types.ts';

const dryRun = (help = 'Shows what it would find. Nothing is saved.'): ParamDef => ({
  name: 'dryRun', label: 'Preview only (save nothing)', kind: 'flag', flag: '--dry-run', help,
});

const SCAN_WRITES =
  'new postings are added to your inbox (data/pipeline.md); every posting seen is recorded in data/scan-history.tsv; run counters go to data/scan-runs.tsv and board health to data/portal-health.tsv. With "Preview only" nothing is written';

export const SCAN_TOOLS: ToolDef[] = [
  // ---- the main scanner ------------------------------------------------------
  {
    id: 'scan', script: 'scan.mjs', title: 'Scan company job boards', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: SCAN_WRITES, needs: ['network'],
    description: 'Checks every enabled company board in your scanner configuration for new postings that match your filters. Uses no AI.',
    docs: 'Exit code 2 means every board it tried failed (usually no network). "Verify" opens a browser only when a job board\'s own API cannot confirm a posting.',
    params: [
      { name: 'company', label: 'Only this company', kind: 'string', flag: '--company', placeholder: 'e.g. Cohere', help: 'Leave empty to scan every enabled company.' },
      { name: 'since', label: 'Only postings from the last N days', kind: 'number', flag: '--since', placeholder: 'e.g. 7' },
      { name: 'postedAfter', label: 'Posted on or after', kind: 'string', flag: '--posted-after', placeholder: 'YYYY-MM-DD' },
      { name: 'postedBefore', label: 'Posted on or before', kind: 'string', flag: '--posted-before', placeholder: 'YYYY-MM-DD' },
      { name: 'throttleMs', label: 'Pause between verification checks (ms)', kind: 'number', flag: '--throttle', join: 'equals', placeholder: '8000', help: 'Only with "Verify". Waits between this and twice this long.' },
      dryRun('Lists what it would add without touching the inbox or the history.'),
      { name: 'verify', label: 'Verify postings are still open', kind: 'flag', flag: '--verify', help: 'Checks each new posting before adding it. Slower; may open a browser.' },
      { name: 'headedFallback', label: 'Retry blocked pages in a visible browser', kind: 'flag', flag: '--headed-fallback', help: 'Only with "Verify". Needs a screen; not for unattended runs.' },
      { name: 'throttle', label: 'Pause 5–10 s between verification checks', kind: 'flag', flag: '--throttle', help: 'Only with "Verify". Gentler on the job boards.' },
      { name: 'rediscover404', label: 'Look for moved postings', kind: 'flag', flag: '--rediscover-404', help: 'Only with "Verify". When a posting address is gone, look for the role at its new address before calling it expired.' },
      { name: 'includeBlacklisted', label: 'Let do-not-apply companies through', kind: 'flag', flag: '--include-blacklisted', help: 'For auditing: postings from companies on data/blacklist.md are kept and marked.' },
      { name: 'quiet', label: 'Hide the footer', kind: 'flag', flag: '--quiet' },
      { name: 'json', label: 'Print a machine-readable receipt', kind: 'flag', flag: '--json', help: 'One JSON object on the output; the readable summary moves to the messages.' },
    ],
  },
  {
    id: 'scan-map-consent', script: 'scan.mjs', title: 'career-ops Map: turn on or off', group: 'scan', output: 'text',
    writes: true, writesWhat: 'your answer is saved in data/.career-ops-index.json. Nothing is scanned and nothing is sent by this step',
    description: 'Answers one question: should scans also search the career-ops Map, a public catalogue of postings read from employers\' job boards? With "yes", each scan sends your search filters (title keywords and place filters from the scanner configuration) to career-ops.org. Your CV and profile are never sent. "no" keeps scans to the companies you track.',
    docs: 'A line "index: on" or "index: off" in the scanner configuration wins over this answer. Every scan that sends something prints exactly what was sent.',
    params: [{ name: 'answer', label: 'Search the career-ops Map too?', kind: 'enum', flag: '--index-consent', options: ['yes', 'no'], required: true }],
  },
  {
    id: 'scan-map-preview', script: 'scan.mjs', title: 'career-ops Map: show what a scan would send', group: 'scan', output: 'text', writes: false,
    description: 'Prints the search requests a scan would send to the career-ops Map, without sending them.',
    baseArgs: ['--index-debug'], params: [],
  },
  {
    id: 'scan-map-held', script: 'scan.mjs', title: 'career-ops Map: postings held back', group: 'scan', output: 'text', writes: false,
    description: 'Lists Map postings a scan held back because a company went past the per-company limit.',
    baseArgs: ['--index-held'], params: [],
  },
  {
    id: 'scan-map-held-add', script: 'scan.mjs', title: 'career-ops Map: add held postings to the inbox', group: 'scan', output: 'text',
    writes: true, writesWhat: 'the chosen held postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv, and removed from the held list',
    description: 'Moves held-back Map postings into your inbox: all of them, or one company\'s.',
    params: [
      { name: 'which', label: 'Company name, or "all"', kind: 'string', flag: '--index-held-add', required: true, placeholder: 'all' },
      dryRun('Says how many would be added.'),
    ],
  },

  // ---- other sources ---------------------------------------------------------
  {
    id: 'scan-ats-full', script: 'scan-ats-full.mjs', title: 'Sweep public job-board directories', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'matching fresh postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv; company lists and a resume checkpoint are cached under data/cache/. With "Preview only" the inbox and history are not touched',
    needs: ['network'],
    description: 'Instead of the companies you track, walks public directories of every company on Greenhouse, Lever, Ashby, Workday, iCIMS, BambooHR, Paylocity, join.com and Workable, and keeps recent postings that match your title and location filters. A full sweep can take a long time.',
    params: [
      { name: 'since', label: 'Posted in the last N days', kind: 'number', flag: '--since', placeholder: '3', help: 'Default 3.' },
      { name: 'ats', label: 'Only these job-board systems', kind: 'string', flag: '--ats', placeholder: 'greenhouse,workday', help: 'Comma-separated: greenhouse, lever, ashby, workday, icims, bamboohr, paylocity, join, workable.' },
      { name: 'skipVendors', label: 'Skip these systems', kind: 'string', flag: '--skip-vendors', placeholder: 'paylocity' },
      { name: 'seeds', label: 'Investor portfolio lists', kind: 'string', flag: '--seeds', placeholder: 'yc', help: 'Comma-separated portfolio sources (for example yc). Scans those companies instead of the full directories.' },
      { name: 'limit', label: 'Most companies per system', kind: 'number', flag: '--limit', placeholder: '200', help: 'Default: all of them.' },
      dryRun(),
      { name: 'historySeeds', label: 'Also scan boards from your own history', kind: 'flag', flag: '--history-seeds', help: 'Boards found in your applications and scan history.' },
      { name: 'probeUnknownHosts', label: 'Detect branded SuccessFactors sites', kind: 'flag', flag: '--probe-unknown-hosts', help: 'Only with the history option: one request per unknown site.' },
      { name: 'liveness', label: 'Verify matches in a browser first', kind: 'flag', flag: '--liveness' },
      { name: 'includeUndated', label: 'Keep postings with no publish date', kind: 'flag', flag: '--include-undated' },
      { name: 'includeBlacklisted', label: 'Let do-not-apply companies through', kind: 'flag', flag: '--include-blacklisted' },
      { name: 'shuffle', label: 'Random order', kind: 'flag', flag: '--shuffle', help: 'A shuffled sweep cannot be resumed.' },
      { name: 'resume', label: 'Continue an interrupted sweep', kind: 'flag', flag: '--resume' },
      { name: 'resumeIfCompatible', label: 'Continue if possible, otherwise start fresh', kind: 'flag', flag: '--resume-if-compatible' },
      { name: 'verbose', label: 'Show each board that failed', kind: 'flag', flag: '--verbose' },
      { name: 'json', label: 'Print a machine-readable result', kind: 'flag', flag: '--json' },
    ],
  },
  {
    id: 'scan-hn', script: 'scan-hn.mjs', title: 'Scan Hacker News "Who is hiring?"', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'matching postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv', needs: ['network'],
    description: 'Reads the newest "Ask HN: Who is hiring?" thread and keeps postings that match the hn_hiring keywords in your scanner configuration. With a Gemini API key set, AI extracts company, title and location; without one it matches keywords only.',
    params: [],
  },
  {
    id: 'scan-seek', script: 'scan-seek.mjs', title: 'Scan SEEK (New Zealand / Australia)', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'new postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv. With "Preview only" nothing is written', needs: ['network'],
    description: 'Runs the seek_searches keyword searches from your scanner configuration on SEEK New Zealand or Australia.',
    params: [
      { name: 'daterange', label: 'Only ads from the last N days', kind: 'number', flag: '--daterange', placeholder: '7' },
      { name: 'pages', label: 'Pages per search', kind: 'number', flag: '--pages', placeholder: '5', help: 'Default 5, at most 50.' },
      { name: 'delayMs', label: 'Pause between requests (ms)', kind: 'number', flag: '--delay-ms' },
      dryRun(),
    ],
  },
  {
    id: 'scan-interamt', script: 'scan-interamt.mjs', title: 'Scan Interamt (German public sector)', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'new postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv. With "Preview only" nothing is written', needs: ['network', 'browser'],
    description: 'Runs the interamt_searches from your scanner configuration on interamt.de in a browser (the site has no API).',
    params: [
      { name: 'keyword', label: 'Only this keyword', kind: 'string', flag: '--keyword', placeholder: 'Softwareentwickler' },
      dryRun(),
      { name: 'all', label: 'Include older postings', kind: 'flag', flag: '--all', help: 'Skips the "published since the last scan" cut. Use it for a first scan.' },
      { name: 'debug', label: 'Save a screenshot and the page', kind: 'flag', flag: '--debug', help: 'Written to output/ for troubleshooting.' },
    ],
  },
  {
    id: 'scan-dayforce', script: 'scan-dayforce.mjs', title: 'Scan Dayforce career sites', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'new postings are added to your inbox (data/pipeline.md); seen and filtered postings are recorded in data/scan-history.tsv. With "Preview only" nothing is written', needs: ['network', 'browser'],
    description: 'Scans the dayforce_boards in your scanner configuration in a browser (Dayforce blocks plain requests). A board that shows a challenge page is skipped, never worked around.',
    params: [
      { name: 'tenant', label: 'Only this tenant', kind: 'string', flag: '--tenant', placeholder: 'gnghcm' },
      dryRun(),
      { name: 'debug', label: 'Extra diagnostics', kind: 'flag', flag: '--debug' },
    ],
  },
  {
    id: 'scan-topdev', script: 'scan-topdev.mjs', title: 'Scan TopDev (Vietnam)', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'new postings are added to your inbox (data/pipeline.md) and data/scan-history.tsv. With "Preview only" nothing is written', needs: ['network', 'browser'],
    description: 'Runs the topdev_searches from your scanner configuration on topdev.vn in a browser.',
    params: [
      { name: 'keyword', label: 'Only this keyword', kind: 'string', flag: '--keyword', placeholder: 'backend' },
      dryRun(),
      { name: 'debug', label: 'Save a screenshot and the page', kind: 'flag', flag: '--debug', help: 'Written to output/ for troubleshooting.' },
    ],
  },
  {
    id: 'linkedin-import', script: 'linkedin-import.mjs', title: 'Import a LinkedIn job alert', group: 'scan', output: 'json',
    writes: true, writesWhat: 'the postings in the alert are added to your inbox (data/pipeline.md) and data/scan-history.tsv. With "Preview only" nothing is written',
    description: 'Paste the text of a LinkedIn job-alert email. The postings it lists go into your inbox. No LinkedIn or Google sign-in is involved.',
    tailArgs: ['--json'], okExitCodes: [0, 1],
    params: [
      { name: 'alert', label: 'Alert email text', kind: 'stdin', required: true, placeholder: 'Paste the whole email here' },
      dryRun('Counts the postings and writes nothing.'),
    ],
  },
  {
    id: 'linkedin-watch', script: 'linkedin-watch.mjs', title: 'Import saved LinkedIn alert emails', group: 'scan', output: 'json',
    writes: true, writesWhat: 'postings from the saved alert emails are added to your inbox (data/pipeline.md) and data/scan-history.tsv. With "Preview only" nothing is written',
    description: 'Reads LinkedIn alert emails you saved as .eml, .txt or .mbox files in data/linkedin-alerts and adds their postings to your inbox.',
    tailArgs: ['--json'],
    params: [dryRun()],
  },

  // ---- keeping the company list healthy --------------------------------------
  {
    id: 'verify-portals', script: 'verify-portals.mjs', title: 'Check that every board answers', group: 'scan', output: 'text', long: true, writes: false,
    needs: ['network'], okExitCodes: [0, 1],
    description: 'Asks each company board in your scanner configuration whether it still answers, and suggests the right address when one has moved. A board that answers with no jobs is reported as live but empty.',
    params: [
      { name: 'add', label: 'Try address variants for one company', kind: 'string', flag: '--add', placeholder: 'cursor', help: 'Instead of the full sweep: probes likely board addresses for this name.' },
      { name: 'unmined', label: 'Find companies that could be scanned directly', kind: 'flag', flag: '--unmined', help: 'Companies that are only in your search queries but have a scannable board.' },
      { name: 'strict', label: 'Report failure if anything is unresolved', kind: 'flag', flag: '--strict' },
    ],
  },
  {
    id: 'audit-portals', script: 'audit-portals.mjs', title: 'Audit what each board contains', group: 'scan', output: 'text', long: true, writes: false,
    needs: ['network'], okExitCodes: [0, 1],
    description: 'Fetches each enabled board the same way the scanner does and shows how many postings it has, with sample titles and places, so you can spot a board that answers but belongs to the wrong company, or an entry the scanner silently skips.',
    docs: 'It cannot decide on its own that a board belongs to the wrong company: read the samples. Verdicts: ok, small, empty, no-provider (the scanner skips it), error.',
    params: [
      { name: 'company', label: 'Only this company', kind: 'string', flag: '--company', placeholder: 'Adyen' },
      { name: 'smallThreshold', label: 'Fewer postings than this counts as small', kind: 'number', flag: '--small-threshold', placeholder: '5' },
      { name: 'baseline', label: 'Earlier result to compare with', kind: 'text', flag: '--baseline', help: 'Paste the output of an earlier run made with "Machine-readable result". Boards that lost half their postings are flagged.' },
      { name: 'summary', label: 'One line per company', kind: 'flag', flag: '--summary' },
      { name: 'queries', label: 'Search-query advice only (offline)', kind: 'flag', flag: '--queries' },
      { name: 'strict', label: 'Report failure on any verdict but ok', kind: 'flag', flag: '--strict' },
      { name: 'json', label: 'Machine-readable result', kind: 'flag', flag: '--json', help: 'Keep a copy to paste as the earlier result next time.' },
    ],
  },
  {
    id: 'fix-slugs', script: 'fix-slugs.mjs', title: 'Preview board address repairs', group: 'scan', output: 'text', long: true, writes: false,
    needs: ['network'],
    description: 'Finds companies whose Greenhouse, Ashby or Lever board address no longer answers and shows the corrected address it would write. Changes nothing.',
    baseArgs: ['--dry-run'], params: [],
  },
  {
    id: 'fix-slugs-apply', script: 'fix-slugs.mjs', title: 'Repair board addresses', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'the board address of each company with a confirmed replacement is corrected in your scanner configuration (portals.yml). Comments and other entries are left alone',
    needs: ['network'],
    description: 'Writes the corrected Greenhouse, Ashby or Lever board addresses into your scanner configuration. Run the preview first.',
    baseArgs: ['--fix'], params: [],
  },

  // ---- growing coverage ------------------------------------------------------
  {
    id: 'discover-ats', script: 'discover-ats.mjs', title: 'Find job boards for companies', group: 'scan', output: 'json', long: true, writes: false,
    needs: ['network'],
    description: 'Give it company names; it looks for each company\'s public job board (Greenhouse, Ashby, Lever, Workable, SmartRecruiters and others) and shows the scanner entries it would add. This is the preview: nothing is saved.',
    params: [
      { name: 'names', label: 'Company names', kind: 'list', placeholder: 'One per line, e.g.\nStripe\nRamp' },
      { name: 'input', label: 'Or a companies list in YAML', kind: 'text', flag: '--in', placeholder: 'companies:\n  - name: Monzo\n    slug: monzo-bank\n  - name: Nvidia\n    website: nvidia.com', help: 'Use this when a company needs an explicit board id, or a Workday careers address.' },
      { name: 'vendors', label: 'Only these systems', kind: 'string', flag: '--vendors', placeholder: 'gh,ashby,lever', help: 'gh, ashby, lever, workable, smartrecruiters, recruitee, bamboohr, breezy, pinpoint, rippling, join, workday.' },
      { name: 'smallThreshold', label: 'Fewer postings than this counts as small', kind: 'number', flag: '--small-threshold' },
      { name: 'summary', label: 'Readable table instead of data', kind: 'flag', flag: '--summary' },
    ],
  },
  {
    id: 'discover-ats-write', script: 'discover-ats.mjs', title: 'Add found job boards to the scanner', group: 'scan', output: 'json', long: true,
    writes: true, writesWhat: 'an entry for each company whose board was found is appended to tracked_companies in your scanner configuration (portals.yml). Companies already there are skipped; comments are kept',
    needs: ['network'],
    description: 'Same search as the preview, then adds the boards it found to your scanner configuration so the next scan covers them.',
    tailArgs: ['--write'],
    params: [
      { name: 'names', label: 'Company names', kind: 'list', placeholder: 'One per line' },
      { name: 'input', label: 'Or a companies list in YAML', kind: 'text', flag: '--in', placeholder: 'companies:\n  - name: Monzo\n    slug: monzo-bank' },
      { name: 'vendors', label: 'Only these systems', kind: 'string', flag: '--vendors', placeholder: 'gh,ashby,lever' },
      { name: 'smallThreshold', label: 'Fewer postings than this counts as small', kind: 'number', flag: '--small-threshold' },
    ],
  },
  {
    id: 'discover-new-companies', script: 'discover-new-companies.mjs', title: 'Companies the scanner met that you do not track', group: 'scan', output: 'json', writes: false,
    description: 'Reads your scan history and lists companies that showed up there but are not in your scanner configuration or on your do-not-apply list. Paste the names into "Find job boards for companies".',
    tailArgs: ['--json'],
    params: [
      { name: 'since', label: 'First seen in the last N days', kind: 'number', flag: '--since', placeholder: '30' },
      { name: 'minRows', label: 'Seen at least N times', kind: 'number', flag: '--min-rows', placeholder: '2' },
      { name: 'limit', label: 'Most companies to list', kind: 'number', flag: '--limit', placeholder: '40' },
      { name: 'addedOnly', label: 'Only companies that produced a posting for your inbox', kind: 'flag', flag: '--added-only' },
    ],
  },
  {
    id: 'company-funded', script: 'company-funded.mjs', title: 'Recently funded companies', group: 'scan', output: 'json', long: true, writes: false,
    needs: ['network'],
    description: 'Reads public funding news (TechCrunch, PR Newswire, The Guardian, Hacker News) and lists companies that recently raised money, for you to review. It does not visit company sites or change your scanner configuration.',
    baseArgs: ['--dry-run'], tailArgs: ['--json'],
    params: [
      { name: 'months', label: 'Funding in the last N months', kind: 'number', flag: '--months', placeholder: '3' },
      { name: 'limit', label: 'Most companies', kind: 'number', flag: '--limit', placeholder: '20' },
      { name: 'sort', label: 'Order', kind: 'enum', flag: '--sort', options: ['date', 'score'] },
      { name: 'sources', label: 'Sources', kind: 'string', flag: '--sources', placeholder: 'techcrunch,prnewswire,guardian,hn', help: 'Also available: siliconangle.' },
    ],
  },
  {
    id: 'harvest-buildlist', script: 'harvest-buildlist.mjs', title: 'Harvest the BuildList startup index', group: 'scan', output: 'text', long: true, writes: false,
    needs: ['network'],
    description: 'Reads company pages on buildlist.xyz (startups in AI, robotics, space, defence, bio and energy) and prints a scanner entry for each company whose job board it can identify, for you to review and paste. One request per second: a full harvest takes about 15 minutes, so start with a small number.',
    params: [
      { name: 'limit', label: 'How many companies', kind: 'number', flag: '--limit', placeholder: '25', default: 25 },
      { name: 'delay', label: 'Pause between requests (ms)', kind: 'number', flag: '--delay' },
      { name: 'disabled', label: 'Mark the entries as switched off', kind: 'flag', flag: '--disabled' },
      { name: 'includeTracked', label: 'Include companies you already track', kind: 'flag', flag: '--include-tracked' },
      { name: 'summary', label: 'Readable table', kind: 'flag', flag: '--summary' },
      { name: 'json', label: 'Machine-readable result', kind: 'flag', flag: '--json' },
    ],
  },
  {
    id: 'employers-pick', script: 'employers-pick.mjs', title: 'Look up employers in the public registry', group: 'scan', output: 'json', writes: false,
    description: 'Searches the employer registry that ships with career-ops for boards you could add, by employer name, website or job-board system. No network. This is the preview: nothing is saved.',
    tailArgs: ['--json'],
    params: [
      { name: 'names', label: 'Employer names', kind: 'list', placeholder: 'One per line' },
      { name: 'name', label: 'Name starts with', kind: 'string', flag: '--name', placeholder: 'telefonica' },
      { name: 'website', label: 'Website', kind: 'string', flag: '--website', placeholder: 'example.com' },
      { name: 'ats', label: 'Job-board system', kind: 'string', flag: '--ats', placeholder: 'greenhouse' },
      { name: 'max', label: 'Most boards', kind: 'number', flag: '--max' },
    ],
  },
  {
    id: 'employers-pick-write', script: 'employers-pick.mjs', title: 'Add registry employers to the scanner', group: 'scan', output: 'json',
    writes: true, writesWhat: 'the matching boards are appended to tracked_companies in your scanner configuration (portals.yml). A copy of the file is kept next to it as portals.yml.bak-<time>',
    description: 'Adds the matching employer boards from the registry to your scanner configuration. Run the look-up first. With more matches than the limit, nothing is added.',
    tailArgs: ['--write', '--json'],
    params: [
      { name: 'names', label: 'Employer names', kind: 'list', placeholder: 'One per line' },
      { name: 'name', label: 'Name starts with', kind: 'string', flag: '--name' },
      { name: 'website', label: 'Website', kind: 'string', flag: '--website', placeholder: 'example.com' },
      { name: 'ats', label: 'Job-board system', kind: 'string', flag: '--ats', placeholder: 'greenhouse' },
      { name: 'max', label: 'Most boards to add', kind: 'number', flag: '--max' },
    ],
  },
  {
    id: 'employers-gap', script: 'employers-gap.mjs', title: 'Boards you know that the public registry lacks', group: 'scan', output: 'text', long: true, writes: false,
    needs: ['network'],
    description: 'Compares the job boards in your own files with the public employer registry and lists the ones the registry does not have. Nothing is sent. Unless "Offline" is ticked it asks each new board (one request) whether it lists jobs today.',
    params: [
      { name: 'list', label: 'List the board addresses', kind: 'flag', flag: '--list', default: true },
      { name: 'offline', label: 'Offline (no requests)', kind: 'flag', flag: '--offline' },
      { name: 'includeApplied', label: 'Also count boards you already applied through', kind: 'flag', flag: '--include-applied', help: 'Reads your applications and reports as well.' },
      { name: 'json', label: 'Machine-readable summary', kind: 'flag', flag: '--json' },
    ],
  },
  {
    id: 'employers-gap-send', script: 'employers-gap.mjs', title: 'Share board addresses with the public registry', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'the board addresses you paste below are SENT to career-ops.org. Only those addresses leave your computer: no posting, no job title, nothing from your applications. The script prints a receipt of what was sent',
    needs: ['network'],
    description: 'Sends a list of job-board addresses (for example https://boards.greenhouse.io/acme) to career-ops.org so other people\'s scans can find those employers. Exactly the lines you paste are sent, nothing else. Use the list from "Boards you know that the public registry lacks" and delete any line you do not want to share.',
    params: [{ name: 'boards', label: 'Board addresses to send', kind: 'text', flag: '--send', required: true, placeholder: 'One address per line' }],
  },
  {
    id: 'employers-gap-answer', script: 'employers-gap.mjs', title: 'Answer the "share your boards?" question', group: 'scan', output: 'text',
    writes: true, writesWhat: 'your answer is recorded in data/share-companies.json. Nothing is sent',
    description: 'Records your answer to the question a scan asks about sharing your board addresses with the public registry.',
    params: [{ name: 'answer', label: 'Your answer', kind: 'enum', flag: '--answer', options: ['yes', 'no'], required: true }],
  },

  // ---- understanding results -------------------------------------------------
  {
    id: 'coverage-check', script: 'coverage-check.mjs', title: 'Why did the scanner miss this posting?', group: 'scan', output: 'json',
    writes: true, writesWhat: 'only with "Remember this miss": one line is appended to data/coverage-misses.tsv. Your scanner configuration is never changed',
    description: 'You found a posting yourself. This explains why no scan showed it to you (already seen, dropped by a filter, company not tracked, a job site nothing reads) and proposes the one change that would have caught it. Works offline.',
    tailArgs: ['--json'],
    params: [
      { name: 'url', label: 'Posting address', kind: 'positional', required: true, placeholder: 'https://…' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company', required: true },
      { name: 'title', label: 'Job title', kind: 'string', flag: '--title', required: true },
      { name: 'location', label: 'Location', kind: 'string', flag: '--location' },
      { name: 'note', label: 'Note', kind: 'string', flag: '--note', help: 'Saved with the miss, for example "agency posting".' },
      { name: 'log', label: 'Remember this miss', kind: 'flag', flag: '--log' },
    ],
  },
  {
    id: 'filter-audit', script: 'filter-audit.mjs', title: 'Which title keywords earn their keep?', group: 'scan', output: 'json', writes: false,
    description: 'Replays your title keywords over the scan history: which never match, which could be removed without losing a posting, and which bring volume but low scores. Tune on "unique": the postings only that keyword catches.',
    params: [],
  },
  {
    id: 'detect-reposts', script: 'detect-reposts.mjs', title: 'Roles that keep being re-listed', group: 'scan', output: 'json', writes: false,
    description: 'Finds roles the same employer posted again under a new address on a later scan, within 90 days: a sign of a stale or hard-to-fill opening.',
    params: [
      { name: 'window', label: 'Look back (days)', kind: 'number', flag: '--window', placeholder: '90' },
      { name: 'minSpan', label: 'At least this many days apart', kind: 'number', flag: '--min-span', placeholder: '1' },
      { name: 'summary', label: 'Readable table instead of data', kind: 'flag', flag: '--summary' },
    ],
  },
  {
    id: 'scan-history-prune', script: 'detect-reposts.mjs', title: 'Trim old scan history', group: 'scan', output: 'text',
    writes: true, writesWhat: 'rows older than the number of days you give are removed from data/scan-history.tsv. Postings in those rows can then be offered again by a scan. With "Preview only" nothing is removed',
    description: 'Drops scan-history rows older than a number of days, then reports re-listed roles on what is left. Preview first.',
    tailArgs: ['--summary'],
    params: [
      { name: 'retainDays', label: 'Keep the last N days', kind: 'number', flag: '--retain-days', required: true, placeholder: '180' },
      { ...dryRun('Reports what would be removed.'), default: true },
    ],
  },
  {
    id: 'migrate-scan-runs', script: 'migrate-scan-runs.mjs', title: 'Check the run log format', group: 'scan', output: 'text', writes: false,
    description: 'A run log started by an older career-ops carries an older column list, and career-ops\' own statistics then skip newer runs. This shows what bringing the file up to date would change. Changes nothing.',
    params: [],
  },
  {
    id: 'migrate-scan-runs-apply', script: 'migrate-scan-runs.mjs', title: 'Bring the run log up to date', group: 'scan', output: 'text',
    writes: true, writesWhat: 'data/scan-runs.tsv is rewritten with the current column list, every run kept. A copy of the old file is saved next to it (.bak) first',
    description: 'Rewrites the run log onto the current column list so every recorded run counts in the statistics again.',
    baseArgs: ['--apply'], params: [],
  },
  {
    id: 'discard-analytics', script: 'discard-analytics.mjs', title: 'What the evaluation gate threw away', group: 'scan', output: 'text', writes: false,
    description: 'Summarises data/discard.log: why postings were discarded before a full evaluation, from which sites, on which days, and the addresses discarded most often.',
    params: [
      { name: 'reason', label: 'Only reasons containing', kind: 'string', flag: '--reason' },
      { name: 'since', label: 'Since', kind: 'string', flag: '--since', placeholder: 'YYYY-MM-DD' },
      { name: 'top', label: 'How many addresses to list', kind: 'number', flag: '--top', placeholder: '10' },
    ],
  },

  // ---- single postings -------------------------------------------------------
  {
    id: 'check-liveness', script: 'check-liveness.mjs', title: 'Is this posting still open?', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'a posting confirmed closed is recorded in data/scan-history.tsv so scans stop offering it, and the check is logged in data/liveness-checks.tsv. Tick "Leave no trace" to record nothing in the scan history',
    needs: ['network', 'browser'], okExitCodes: [0, 1],
    description: 'Checks whether job postings are still listed: first through the job board\'s public API, then in a browser when that cannot say. "Active" means the posting is still up, not that an application to it is alive.',
    params: [
      { name: 'urls', label: 'Posting addresses', kind: 'list', required: true, placeholder: 'One per line' },
      { name: 'noRecord', label: 'Leave no trace', kind: 'flag', flag: '--no-record', help: 'Check only; record nothing in the scan history.' },
      { name: 'noFallback', label: 'Do not open a browser', kind: 'flag', flag: '--no-fallback', help: 'API check only. Postings it cannot confirm stay "uncertain".' },
      { name: 'throttle', label: 'Pause 5–10 s between browser checks', kind: 'flag', flag: '--throttle' },
    ],
  },
  {
    id: 'check-liveness-tracker', script: 'check-liveness.mjs', title: 'Re-check postings of your applications', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'closed postings are recorded in data/scan-history.tsv and data/liveness-checks.tsv. With "Discard closed ones" AND "Really change the tracker", applications whose posting closed are moved to Discarded in data/applications.md',
    needs: ['network', 'browser'], okExitCodes: [0, 1],
    description: 'Checks the postings behind your applications. On its own it only reports. "Discard closed ones" shows which Evaluated applications would move to Discarded; nothing in the tracker changes until you also tick "Really change the tracker".',
    baseArgs: ['--tracker'],
    params: [
      { name: 'status', label: 'Applications in these statuses', kind: 'string', flag: '--status', join: 'equals', placeholder: 'Evaluated,Applied' },
      { name: 'discardExpired', label: 'Discard closed ones (preview)', kind: 'flag', flag: '--discard-expired' },
      { name: 'apply', label: 'Really change the tracker', kind: 'flag', flag: '--apply', help: 'Only with "Discard closed ones".' },
      { name: 'noRecord', label: 'Leave no trace in the scan history', kind: 'flag', flag: '--no-record' },
      { name: 'noFallback', label: 'Do not open a browser', kind: 'flag', flag: '--no-fallback' },
      { name: 'throttle', label: 'Pause 5–10 s between browser checks', kind: 'flag', flag: '--throttle' },
    ],
  },
  {
    id: 'check-liveness-pipeline', script: 'check-liveness.mjs', title: 'Re-check postings waiting in the inbox', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'closed postings are recorded in data/scan-history.tsv and data/liveness-checks.tsv. With "Close expired ones" AND "Really change the inbox", expired items are ticked off in data/pipeline.md',
    needs: ['network', 'browser'], okExitCodes: [0, 1],
    description: 'Checks every pending inbox item. "Close expired ones" shows which would be closed; the inbox changes only when you also tick "Really change the inbox".',
    baseArgs: ['--pipeline'],
    params: [
      { name: 'discardExpired', label: 'Close expired ones (preview)', kind: 'flag', flag: '--discard-expired' },
      { name: 'apply', label: 'Really change the inbox', kind: 'flag', flag: '--apply', help: 'Only with "Close expired ones".' },
      { name: 'noRecord', label: 'Leave no trace in the scan history', kind: 'flag', flag: '--no-record' },
      { name: 'noFallback', label: 'Do not open a browser', kind: 'flag', flag: '--no-fallback' },
      { name: 'throttle', label: 'Pause 5–10 s between browser checks', kind: 'flag', flag: '--throttle' },
    ],
  },
  {
    id: 'fetch-jd', script: 'fetch-jd.mjs', title: 'Read a job description (no browser)', group: 'scan', output: 'text', writes: false,
    needs: ['network'], okExitCodes: [0, 1, 3, 4],
    description: 'Fetches the text of a posting from the job board\'s public API or the page\'s own structured data. Prints nothing when it cannot; prints CLOSED_POSTING when the page says the role is closed.',
    params: [
      { name: 'url', label: 'Posting address', kind: 'positional', required: true, placeholder: 'https://…' },
      { name: 'pageOnly', label: 'Skip the job-board API', kind: 'flag', flag: '--page-only' },
      { name: 'visible', label: 'Fall back to the page\'s visible text', kind: 'flag', flag: '--visible' },
    ],
  },
  {
    id: 'browser-extract', script: 'browser-extract.mjs', title: 'Read a posting or careers page in a browser', group: 'scan', output: 'json', long: true, writes: false,
    needs: ['network', 'browser'], okExitCodes: [0, 1],
    description: 'Opens a page in a hidden browser and returns its text (one posting) or the list of postings on it (a careers page). It only reads: no clicks, no typing.',
    params: [
      { name: 'url', label: 'Page address', kind: 'positional', required: true, placeholder: 'https://…' },
      { name: 'mode', label: 'What the page is', kind: 'enum', flag: '--mode', options: ['jd', 'listing'], help: 'jd = one posting; listing = a careers page with many.' },
      { name: 'max', label: 'Most postings (listing)', kind: 'number', flag: '--max' },
      { name: 'maxChars', label: 'Most characters of text (jd)', kind: 'number', flag: '--max-chars', placeholder: '12000' },
      { name: 'timeout', label: 'Give up after (ms)', kind: 'number', flag: '--timeout' },
    ],
  },
  {
    id: 'archive-posting', script: 'archive-posting.mjs', title: 'Save a posting as a PDF', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'a PDF of the posting is saved in jds/. With "Preview only" nothing is saved',
    needs: ['network', 'browser'],
    description: 'Captures a live posting as a PDF before it disappears, so you keep the original requirements for interviews and negotiation.',
    params: [
      { name: 'url', label: 'Posting address', kind: 'positional', required: true, placeholder: 'https://…' },
      { name: 'report', label: 'Report number', kind: 'string', flag: '--report', join: 'equals', placeholder: '042', help: 'Recommended: lets the capture be found again from the report.' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company', join: 'equals' },
      { name: 'role', label: 'Role', kind: 'string', flag: '--role', join: 'equals' },
      dryRun('Shows the file name it would use.'),
    ],
  },
  {
    id: 'archive-pipeline', script: 'archive-posting.mjs', title: 'Save every inbox posting as a PDF', group: 'scan', output: 'text', long: true,
    writes: true, writesWhat: 'one PDF per pending inbox item is saved in jds/. With "Preview only" nothing is saved',
    needs: ['network', 'browser'],
    description: 'Captures every posting waiting in your inbox as a PDF.',
    baseArgs: ['--pipeline'], params: [dryRun('Shows the file names it would use.')],
  },
  {
    id: 'confirm-at-employer', script: 'confirm-at-employer.mjs', title: 'Find an aggregator listing at the employer', group: 'scan', output: 'json', long: true, writes: false,
    needs: ['network'],
    description: 'A listing on LinkedIn, Indeed or another aggregator can stay up long after the job closed. This looks for the same role on the employer\'s own job board and says whether it found it.',
    tailArgs: ['--json'],
    params: [{
      name: 'posting', label: 'The listing', kind: 'text', flag: '--input', required: true,
      placeholder: '{ "url": "https://www.linkedin.com/jobs/view/123", "company": "Acme", "title": "Senior Engineer" }',
      help: 'A small JSON object with url, company and title, and optionally origin (the "apply on company site" link).',
    }],
  },
  {
    id: 'posting-guard', script: 'posting-guard.mjs', title: 'Check posting text for hidden instructions', group: 'scan', output: 'text', writes: false,
    okExitCodes: [0, 3],
    description: 'Scans the text or HTML of a posting for things aimed at an AI rather than a reader: hidden text, invisible characters, look-alike letters and instruction-shaped lines. It reports and returns the cleaned text; it never blocks.',
    params: [
      { name: 'content', label: 'Posting text or HTML', kind: 'stdin', required: true },
      { name: 'html', label: 'Treat as HTML', kind: 'flag', flag: '--html' },
      { name: 'text', label: 'Treat as plain text', kind: 'flag', flag: '--text' },
      { name: 'strict', label: 'Report failure when flagged', kind: 'flag', flag: '--strict' },
      { name: 'json', label: 'Machine-readable findings', kind: 'flag', flag: '--json' },
    ],
  },
  {
    id: 'scan-add-to-inbox', script: 'capture-jd.mjs', title: 'Add a posting to the inbox', group: 'scan', output: 'json',
    writes: true, writesWhat: 'one pending line is added to your inbox (data/pipeline.md). A posting already there is not added twice',
    description: 'Records a posting address in your inbox without evaluating it. Used by the scan results table for postings a filter skipped.',
    tailArgs: ['--json'],
    params: [
      { name: 'url', label: 'Posting address', kind: 'string', flag: '--url', required: true, placeholder: 'https://…' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
      { name: 'role', label: 'Role', kind: 'string', flag: '--role' },
    ],
  },
];
