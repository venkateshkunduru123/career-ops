// Tracker (data/applications.md) and inbox (data/pipeline.md) scripts.
import type { ParamDef, ToolDef } from '../../../../shared/types.ts';

const STATES = ['Evaluated', 'Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded', 'SKIP', 'Speculative'];
const dryRun: ParamDef = { name: 'dryRun', label: 'Preview only (change nothing)', kind: 'flag', flag: '--dry-run' };
const TRACKER = 'data/applications.md (your applications table)';

export const TRACKER_TOOLS: ToolDef[] = [
  // ---- status and notes ----
  {
    id: 'set-status', script: 'set-status.mjs', title: 'Change an application\'s status', group: 'tracker', output: 'json', writes: true,
    writesWhat: `the Status and Notes cells of one row in ${TRACKER}, plus one line in data/status-log.tsv`,
    description: 'Moves one application to a new status and optionally adds a note. The same change the status picker on the Applications page makes.',
    tailArgs: ['--json'],
    params: [
      { name: 'selector', label: 'Application', kind: 'positional', required: true, placeholder: 'Tracker # or company name' },
      { name: 'state', label: 'New status', kind: 'enum', options: STATES, required: true },
      { name: 'note', label: 'Note to add', kind: 'string', flag: '--note', join: 'equals' },
      { name: 'replaceNote', label: 'Replace this existing note', kind: 'string', flag: '--replace-note', help: 'With a note above: the old note is swapped for the new one.' },
      { name: 'role', label: 'Role (when the company has several rows)', kind: 'string', flag: '--role' },
      { name: 'on', label: 'Date it happened', kind: 'string', flag: '--on', placeholder: 'YYYY-MM-DD', help: 'Defaults to today.' },
      { name: 'force', label: 'Allow a number that could mean a different report', kind: 'flag', flag: '--force' },
      dryRun,
    ],
  },
  {
    id: 'set-status-undo', script: 'set-status.mjs', title: 'Undo the last status change', group: 'tracker', output: 'json', writes: true,
    writesWhat: `restores the previous status of one row in ${TRACKER} and retracts the change in data/status-log.tsv`,
    description: 'Takes back the most recent logged status change of one application.',
    tailArgs: ['--undo', '--json'],
    params: [{ name: 'selector', label: 'Application', kind: 'positional', required: true, placeholder: 'Tracker # or company name' }, dryRun],
  },
  {
    id: 'outcome', script: 'outcome.mjs', title: 'Record how an application ended', group: 'tracker', output: 'json', writes: true,
    writesWhat: `the row's status in ${TRACKER}, and an archive of what you sent under data/outcomes/`,
    description: 'Records an outcome (interview progress, offer, hired, rejected, no response…), archives the CV and posting you used, and updates the tracker.',
    tailArgs: ['--json'],
    params: [
      { name: 'selector', label: 'Application', kind: 'positional', required: true, placeholder: 'Tracker # or company name' },
      { name: 'type', label: 'Outcome', kind: 'enum', required: true, options: ['interview_progress', 'offer_received', 'hired', 'offer_declined', 'rejected', 'no_response', 'interview_only'] },
      { name: 'stage', label: 'Stage reached', kind: 'string', flag: '--stage', placeholder: 'e.g. Tech screen' },
      { name: 'feedback', label: 'Feedback you received', kind: 'string', flag: '--feedback' },
      { name: 'note', label: 'Note', kind: 'string', flag: '--note' },
      { name: 'role', label: 'Role (when the company has several rows)', kind: 'string', flag: '--role' },
      { name: 'cv', label: 'CV you sent (path in your data folder)', kind: 'string', flag: '--cv', placeholder: 'output/cv-….pdf' },
      { name: 'cover', label: 'Cover letter you sent (path)', kind: 'string', flag: '--cover' },
      { name: 'url', label: 'Posting URL', kind: 'string', flag: '--url' },
      { name: 'cleanOutput', label: 'Remove the tailored files from output/ once archived', kind: 'flag', flag: '--clean-output' },
      dryRun,
    ],
  },
  {
    id: 'followup-seed', script: 'followup-seed.mjs', title: 'Schedule the first follow-up', group: 'tracker', output: 'json', writes: true,
    writesWhat: 'data/follow-ups.md (a pinned first follow-up date)',
    description: 'Pins the first follow-up date for an application you have sent. Normally done automatically when a row turns Applied.',
    tailArgs: ['--json'],
    params: [
      { name: 'num', label: 'Tracker # (leave empty with "all applied")', kind: 'positional', placeholder: 'e.g. 12' },
      { name: 'date', label: 'Date you applied', kind: 'string', flag: '--date', placeholder: 'YYYY-MM-DD' },
      { name: 'backfill', label: 'All applied rows that have none yet', kind: 'flag', flag: '--backfill' },
      { name: 'force', label: 'Re-create even if one exists', kind: 'flag', flag: '--force' },
      dryRun,
    ],
  },

  // ---- maintenance ----
  {
    id: 'merge-tracker', script: 'merge-tracker.mjs', title: 'Merge new rows into the tracker', group: 'tracker', output: 'text', writes: true,
    writesWhat: `${TRACKER}: adds or updates rows from the files waiting in batch/tracker-additions/, which are then moved to merged/`,
    description: 'Every evaluation leaves a small "tracker addition" file. This merges the waiting ones into your applications table, without creating duplicates.',
    params: [
      dryRun,
      { name: 'verify', label: 'Run the health check afterwards', kind: 'flag', flag: '--verify' },
      { name: 'backfillUrls', label: 'Add the URL column and fill it from the reports', kind: 'flag', flag: '--backfill-urls' },
      { name: 'migrate', label: 'Repair old-style report links', kind: 'flag', flag: '--migrate' },
      { name: 'migrateUrls', label: 'Show posting URLs as short links', kind: 'flag', flag: '--migrate-urls' },
      { name: 'migrateVia', label: 'Add the "Via" (agency) column', kind: 'flag', flag: '--migrate-via' },
      { name: 'allowHeaderless', label: 'Accept old addition files that have no header row', kind: 'flag', flag: '--allow-headerless' },
    ],
  },
  {
    id: 'dedup-tracker', script: 'dedup-tracker.mjs', title: 'Remove duplicate applications', group: 'tracker', output: 'text', writes: true,
    writesWhat: `${TRACKER}: rows for the same company and role are folded into one (a .bak copy is kept)`,
    description: 'Finds rows that are the same opening entered twice and keeps the most advanced one.',
    params: [dryRun],
  },
  {
    id: 'normalize-statuses', script: 'normalize-statuses.mjs', title: 'Clean up status spellings', group: 'tracker', output: 'text', writes: true,
    writesWhat: `the Status cells of ${TRACKER}: aliases, bold text and stray dates become the standard status names`,
    description: 'Rewrites non-standard statuses ("aplicado", "**Applied**", "Applied 2026-11-02") to the standard names every tool understands.',
    params: [dryRun],
  },
  {
    id: 'fix-report-links', script: 'fix-report-links.mjs', title: 'Repair broken report links', group: 'tracker', output: 'text', writes: true,
    writesWhat: `the Report cell of rows in ${TRACKER} whose link points at a missing file (set to "—"; a .bak copy is kept)`,
    description: 'Clears report links that point at a file that no longer exists. Nothing else in the table changes.',
    params: [dryRun],
  },
  {
    id: 'close-stale', script: 'close-stale.mjs', title: 'Close applications that never got a reply', group: 'tracker', output: 'text', writes: true,
    writesWhat: `with "Write the changes" ticked: the status and notes of old Applied rows in ${TRACKER}, plus data/status-log.tsv. Without it nothing is written`,
    description: 'Lists applications sent long ago with no response since. It only previews unless you tick "Write the changes".',
    tailArgs: ['--summary'],
    params: [
      { name: 'days', label: 'Older than (days)', kind: 'number', flag: '--days', default: 60 },
      { name: 'status', label: 'Close them as', kind: 'enum', flag: '--status', options: ['Discarded', 'Rejected', 'SKIP'], default: 'Discarded' },
      { name: 'confirm', label: 'Write the changes', kind: 'flag', flag: '--confirm' },
    ],
  },
  {
    id: 'import-tracker', script: 'import-tracker.mjs', title: 'Import applications from a spreadsheet', group: 'tracker', output: 'text', writes: true,
    writesWhat: `with "Add the rows" ticked: new rows in ${TRACKER}. Without it nothing is written`,
    description: 'Adds applications from a CSV export of another tracker (Teal, Huntr, Simplify, a spreadsheet). Upload the CSV to the data folder on the Files page first. Previews unless you tick "Add the rows".',
    params: [
      { name: 'file', label: 'CSV file', kind: 'positional', required: true, placeholder: 'data/export.csv', help: 'Path inside your data folder. Needs a company column and a role column.' },
      { name: 'confirm', label: 'Add the rows', kind: 'flag', flag: '--confirm' },
      { name: 'dayFirst', label: 'Dates are day/month/year', kind: 'flag', flag: '--day-first' },
    ],
  },
  {
    id: 'tracker-delete', script: 'tracker.mjs', title: 'Remove an application', group: 'tracker', output: 'text', writes: true,
    writesWhat: `removes one row from ${TRACKER} and rebuilds the search index (data/applications.db). The report file is kept`,
    description: 'Deletes one application row for good. Prefer the status "Discarded" or "SKIP" for a role you decided against: that keeps the history and stops it being re-added.',
    baseArgs: ['delete'],
    docs: 'The row is removed from the Markdown table itself. Its evaluation report stays in reports/ and no longer has an application linked to it.',
    params: [{ name: 'num', label: 'Tracker #', kind: 'number', flag: '--num', required: true }, dryRun],
  },
  {
    id: 'tracker-sync', script: 'tracker.mjs', title: 'Rebuild the tracker search index', group: 'tracker', output: 'text', writes: true,
    writesWhat: 'data/applications.db (a derived index; your applications table is not changed)',
    description: 'Rebuilds the SQLite index that the query and history tools read from your applications table.',
    baseArgs: ['sync'], okExitCodes: [0, 1],
    params: [{ name: 'check', label: 'Only check, write nothing', kind: 'flag', flag: '--check' }],
  },
  {
    id: 'tracker-query', script: 'tracker.mjs', title: 'Search applications', group: 'tracker', output: 'json', writes: false,
    description: 'Filters your applications by status, company, role, date or score.',
    baseArgs: ['query'], tailArgs: ['--json'],
    params: [
      { name: 'status', label: 'Status', kind: 'enum', flag: '--status', options: STATES },
      { name: 'company', label: 'Company contains', kind: 'string', flag: '--company' },
      { name: 'role', label: 'Role contains', kind: 'string', flag: '--role' },
      { name: 'since', label: 'Since date', kind: 'string', flag: '--since', placeholder: 'YYYY-MM-DD' },
      { name: 'minScore', label: 'Score at least', kind: 'number', flag: '--min-score' },
      { name: 'id', label: 'Tracker #', kind: 'number', flag: '--id' },
      { name: 'limit', label: 'Limit', kind: 'number', flag: '--limit' },
    ],
  },
  {
    id: 'tracker-history', script: 'tracker.mjs', title: 'Status history of one application', group: 'tracker', output: 'text', writes: false,
    description: 'Every status change recorded for one application, with dates.',
    baseArgs: ['history'],
    params: [{ name: 'id', label: 'Tracker #', kind: 'number', flag: '--id', required: true }],
  },
  {
    id: 'tracker-export', script: 'tracker.mjs', title: 'Export applications as CSV', group: 'tracker', output: 'text', writes: false,
    description: 'One spreadsheet row per application (numeric score, yes/no PDF, report path), with the same filters as the search.',
    baseArgs: ['query'], tailArgs: ['--csv'],
    params: [
      { name: 'status', label: 'Status', kind: 'enum', flag: '--status', options: STATES },
      { name: 'since', label: 'Since date', kind: 'string', flag: '--since', placeholder: 'YYYY-MM-DD' },
      { name: 'minScore', label: 'Score at least', kind: 'number', flag: '--min-score' },
    ],
  },
  {
    id: 'find', script: 'find.mjs', title: 'Find everything about one application', group: 'tracker', output: 'json', writes: false,
    description: 'Looks up a report number, tracker number, company or role and lists the row, report, documents and captures that belong to it.',
    tailArgs: ['--json'], okExitCodes: [0, 1],
    params: [{ name: 'query', label: 'Number, company or role', kind: 'positional', required: true }],
  },
  {
    id: 'precheck-duplicate', script: 'precheck-duplicate.mjs', title: 'Have I already tracked this opening?', group: 'tracker', output: 'json', writes: false,
    description: 'Lists applications that could be the same opening: same posting address or requisition id, same company and title, or the same parent organisation.',
    tailArgs: ['--json'],
    params: [
      { name: 'company', label: 'Company', kind: 'string', flag: '--company', required: true },
      { name: 'title', label: 'Role title', kind: 'string', flag: '--title', required: true },
      { name: 'req', label: 'Requisition / job id', kind: 'string', flag: '--req' },
      { name: 'url', label: 'Posting URL', kind: 'string', flag: '--url' },
    ],
  },
  {
    id: 'company-history', script: 'company-history.mjs', title: 'Your history with a company', group: 'tracker', output: 'json', writes: false,
    description: 'What your own records say about a company: how they responded before, how often they repost, follow-ups sent. Leave the company empty for every company.',
    params: [
      { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
      { name: 'silenceWindow', label: 'Days of silence that count as "no response"', kind: 'number', flag: '--silence-window' },
      { name: 'includeStale', label: 'Include facts older than a year', kind: 'flag', flag: '--include-stale' },
    ],
  },
  {
    id: 'closing-soon', script: 'closing-soon.mjs', title: 'Postings closing soon', group: 'tracker', output: 'json', writes: false,
    description: 'Applications whose notes (or saved posting) carry a closing date within the next days, soonest first, plus the ones already past it.',
    params: [
      { name: 'within', label: 'Within (days)', kind: 'number', flag: '--within', default: 7 },
      { name: 'status', label: 'Statuses to include', kind: 'string', flag: '--status', placeholder: 'Evaluated', help: 'Comma-separated, e.g. Evaluated,Applied' },
      { name: 'clashes', label: 'Also flag interview days with several closings', kind: 'flag', flag: '--clashes' },
    ],
  },
  {
    id: 'reeval-candidates', script: 'reeval-candidates.mjs', title: 'Evaluations older than your CV', group: 'tracker', output: 'json', writes: false,
    description: 'Lists applications evaluated before your CV, proof points or targeting last changed, so you can decide which deserve a fresh evaluation.',
    params: [{ name: 'status', label: 'Statuses to include', kind: 'string', flag: '--status', placeholder: 'Evaluated' }],
  },
  {
    id: 'tracker-sync-check', script: 'tracker-sync-check.mjs', title: 'Tracker vs. interview log', group: 'tracker', output: 'json', writes: false,
    description: 'Compares statuses in your applications table with data/active-interviews.md and reports where they disagree.',
    okExitCodes: [0, 1], params: [],
  },
  {
    id: 'reserve-report-num', script: 'reserve-report-num.mjs', title: 'Reserve or release a report number', group: 'tracker', output: 'text', writes: true,
    writesWhat: 'a small placeholder file in reports/ that holds the number until it is released',
    description: 'Report numbers are handed out one at a time so two evaluations never collide. Reserve one, or release a number that was reserved and never used.',
    params: [
      { name: 'count', label: 'How many to reserve', kind: 'number', flag: '--count' },
      { name: 'release', label: 'Release this number or range', kind: 'string', flag: '--release', placeholder: '042 or 042-049' },
      { name: 'gc', label: 'Clean up forgotten reservations', kind: 'flag', flag: '--gc' },
    ],
  },

  // ---- PDF column ----
  {
    id: 'attach-pdf', script: 'attach-pdf.mjs', title: 'Attach a PDF to an application', group: 'tracker', output: 'text', writes: true,
    writesWhat: 'data/pdf-index.tsv (which CV or cover letter belongs to which application)',
    description: 'Links a CV or cover letter PDF you already have to a tracker row.',
    params: [
      { name: 'num', label: 'Tracker #', kind: 'positional', required: true },
      { name: 'file', label: 'PDF file', kind: 'positional', required: true, placeholder: 'output/cv-….pdf' },
      { name: 'kind', label: 'What it is', kind: 'enum', flag: '--kind', join: 'equals', options: ['cv', 'cover'] },
      { name: 'date', label: 'Date', kind: 'string', flag: '--date', join: 'equals', placeholder: 'YYYY-MM-DD' },
      dryRun,
    ],
  },
  {
    id: 'attach-pdf-missing', script: 'attach-pdf.mjs', title: 'Applications without a CV on file', group: 'tracker', output: 'text', writes: false,
    description: 'Lists tracker rows that have no CV recorded for them.',
    baseArgs: ['--missing'], params: [],
  },
  {
    id: 'mark-pdf-ready', script: 'mark-pdf-ready.mjs', title: 'Mark the tailored CV as ready', group: 'tracker', output: 'json', writes: true,
    writesWhat: `the PDF cell (✅) of one row in ${TRACKER}`,
    description: 'Sets the PDF column to ✅ for the application that belongs to a report.',
    tailArgs: ['--json'],
    params: [{ name: 'report', label: 'Report number', kind: 'positional', required: true, placeholder: 'e.g. 012' }, dryRun],
  },
  {
    id: 'sync-pdf-flags', script: 'sync-pdf-flags.mjs', title: 'Fix the PDF column', group: 'tracker', output: 'json', writes: true,
    writesWhat: `the PDF cells of ${TRACKER}, to match the PDFs that actually exist`,
    description: 'Makes the ✅/❌ PDF column agree with the files on disk.',
    tailArgs: ['--json'], params: [dryRun],
  },

  // ---- inbox ----
  {
    id: 'inbox-skip', script: 'inbox-skip.mjs', title: 'Skip an inbox posting', group: 'pipeline', output: 'text', writes: true,
    writesWhat: 'one checkbox in data/pipeline.md (the posting is ticked off, or put back)',
    description: 'Marks one pending posting as skipped so it is not evaluated, or puts it back.',
    okExitCodes: [0, 3, 4],
    params: [
      { name: 'url', label: 'Posting URL', kind: 'string', flag: '--url', required: true },
      { name: 'undo', label: 'Put it back in the inbox', kind: 'flag', flag: '--undo' },
    ],
  },
  {
    id: 'capture-jd', script: 'capture-jd.mjs', title: 'Add a posting to the inbox', group: 'pipeline', output: 'json', writes: true,
    writesWhat: 'one new pending line in data/pipeline.md and, when you paste the job text, a copy of it under jds/',
    description: 'Records a posting without evaluating it. Adding the same address twice changes nothing.',
    tailArgs: ['--json'],
    params: [
      { name: 'url', label: 'Posting URL', kind: 'string', flag: '--url', required: true, placeholder: 'https://…' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
      { name: 'role', label: 'Role', kind: 'string', flag: '--role' },
      { name: 'title', label: 'Page title (used to guess company and role)', kind: 'string', flag: '--title' },
      { name: 'text', label: 'Job description text (optional)', kind: 'stdin' },
    ],
  },
  {
    id: 'reconcile-pipeline', script: 'reconcile-pipeline.mjs', title: 'Tidy the inbox', group: 'pipeline', output: 'text', writes: true,
    writesWhat: 'data/pipeline.md: postings a batch run already evaluated move from Pending to Processed. With the filter option, pending postings your current filters reject are removed and logged in data/discard.log',
    description: 'Moves postings that were already evaluated out of the pending list.',
    params: [
      dryRun,
      { name: 'refilter', label: 'Also drop pending postings your current title, location and blacklist filters reject', kind: 'flag', flag: '--refilter' },
    ],
  },
  {
    id: 'prescore', script: 'prescore.mjs', title: 'Quick fit check on a job description', group: 'pipeline', output: 'json', writes: false,
    description: 'A fast, rule-based first look at one pasted job description against your profile: proceed or skip, with the reasons. No AI is used.',
    baseArgs: ['-'],
    params: [
      { name: 'jd', label: 'Job description text', kind: 'stdin', required: true },
      { name: 'title', label: 'Role title', kind: 'string', flag: '--title' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
      { name: 'url', label: 'Posting URL', kind: 'string', flag: '--url' },
      { name: 'threshold', label: 'Pass mark', kind: 'number', flag: '--threshold' },
    ],
  },
  {
    id: 'rank-pipeline', script: 'rank-pipeline.mjs', title: 'AI relevance ranking of the inbox (uses your AI plan)', group: 'pipeline', output: 'text', writes: true, long: true,
    writesWhat: 'data/pipeline.md: a "rank: n/5 — reason" note is added to pending postings, and your AI plan is charged for each one. Nothing is removed or reordered',
    description: 'USES AI: this starts your agent CLI and spends model usage for every posting it ranks. It scores pending postings for relevance and writes the score and reason next to each one.',
    needs: ['network'],
    params: [
      { name: 'limit', label: 'Rank at most', kind: 'number', flag: '--limit', default: 10, help: 'Never more than 200.' },
      { name: 'cli', label: 'Agent CLI', kind: 'string', flag: '--cli', placeholder: 'claude' },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model' },
      dryRun,
    ],
  },
];
