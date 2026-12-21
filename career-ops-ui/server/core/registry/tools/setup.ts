// Setup, health and system tools.
import type { ToolDef } from '../../../../shared/types.ts';

export const SETUP_TOOLS: ToolDef[] = [
  {
    id: 'doctor', script: 'doctor.mjs', title: 'Setup check', group: 'setup', output: 'json', writes: false,
    description: 'Checks that the CV, profile, targeting file and scanner config exist and are personalized.',
    tailArgs: ['--json'], params: [], okExitCodes: [0, 1],
  },
  {
    id: 'verify-pipeline', script: 'verify-pipeline.mjs', title: 'Tracker health check', group: 'setup', output: 'text', writes: false,
    description: 'Integrity checks over the tracker, reports and pending additions: broken links, bad statuses, duplicates.',
    params: [], okExitCodes: [0, 1],
  },
  {
    id: 'update-check', script: 'update-system.mjs', title: 'Check for career-ops updates', group: 'system', output: 'json', writes: false,
    description: 'Asks whether a newer career-ops release has been published.',
    baseArgs: ['check'], needs: ['network'],
    params: [{ name: 'force', label: 'Ignore the dismissed version', kind: 'flag', flag: '--force' }],
  },
  {
    id: 'update-apply', script: 'update-system.mjs', title: 'Install the career-ops update', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'career-ops system files (scripts, modes, templates) are replaced by the new release. Your CV, profile, tracker and reports are not touched',
    description: 'Installs the latest published career-ops release into your checkout.',
    baseArgs: ['apply', '--confirm'], needs: ['network'], params: [],
  },
  {
    id: 'update-dismiss', script: 'update-system.mjs', title: 'Skip this career-ops version', group: 'system', output: 'text', writes: true,
    writesWhat: 'a small marker so this version is not offered again',
    description: 'Stops offering one version. A newer release will be offered again.',
    baseArgs: ['dismiss'],
    params: [{ name: 'version', label: 'Version to skip', kind: 'string', flag: '--version', required: true, placeholder: '2.1.0' }],
  },
  {
    id: 'update-rollback', script: 'update-system.mjs', title: 'Undo the last career-ops update', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'career-ops system files are restored to the version before the last update',
    description: 'Rolls the checkout back to the state before the last update.',
    baseArgs: ['rollback'], params: [],
  },

  // ---- health checks (read-only) ---------------------------------------------
  {
    id: 'cv-sync-check', script: 'cv-sync-check.mjs', title: 'CV and profile consistency', group: 'setup', output: 'text', writes: false,
    description: 'Checks that your CV and profile exist and have the required fields, that no personal figures are written into the shared prompts, and that your proof-points file is not stale.',
    params: [{ name: 'reviewBriefComp', label: 'Instead, show the pay figures in your profile and in your triage brief side by side', kind: 'flag', flag: '--review-brief-comp' }],
    okExitCodes: [0, 1],
  },
  {
    id: 'check-jd-archive', script: 'check-jd-archive.mjs', title: 'Job descriptions saved with every report', group: 'setup', output: 'json', writes: false,
    description: 'Finds evaluation reports that have no saved copy of the job description. A posting disappears once it closes, so a report without one loses the text you will want before an interview.',
    params: [{ name: 'noTracker', label: 'Flag every report, including finished applications', kind: 'flag', flag: '--no-tracker' }],
    okExitCodes: [0, 1],
  },
  {
    id: 'check-output-names', script: 'check-output-names.mjs', title: 'Generated file names', group: 'setup', output: 'json', writes: false,
    description: 'Looks at the files in your output folder (CVs, cover letters) and lists the ones whose name does not match the report it belongs to. Nothing is renamed.',
    tailArgs: ['--json'], params: [],
  },
  {
    id: 'verify-tracker-url-match', script: 'verify-tracker-url-match.mjs', title: 'Application links match their reports', group: 'setup', output: 'json', writes: false,
    description: 'Checks that the posting link on each application is the same posting its evaluation report describes.',
    params: [], okExitCodes: [0, 1],
  },
  {
    id: 'check-table-freshness', script: 'check-table-freshness.mjs', title: 'Legal and wage reference tables', group: 'setup', output: 'json', writes: false,
    description: 'career-ops ships reference tables (minimum wages, notice rules, tax brackets) that go out of date. This lists the rows whose announced change date has passed and the rows nobody has re-checked in a year.',
    params: [
      { name: 'maxAgeMonths', label: 'Months before a row is due for review', kind: 'number', flag: '--max-age-months', placeholder: '12' },
      { name: 'today', label: 'Evaluate as of', kind: 'string', flag: '--today', placeholder: 'YYYY-MM-DD', help: 'Leave empty for today.' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'latex-engine-check', script: 'install-latex-engine.mjs', title: 'Is a LaTeX engine installed?', group: 'setup', output: 'json', writes: false,
    description: 'Says which LaTeX program the LaTeX CV path would use on this computer. It never downloads anything.',
    baseArgs: ['--check'], tailArgs: ['--json'], params: [], okExitCodes: [0, 1],
  },
  {
    id: 'latex-engine-install', script: 'install-latex-engine.mjs', title: 'Install the LaTeX engine', group: 'setup', output: 'text', writes: true, long: true,
    writesWhat: 'downloads the tectonic program (about 10–22 MB) from its official GitHub release and saves it inside your career-ops folder',
    description: 'Downloads one program, tectonic, so CVs can be built from the LaTeX template. The download is a fixed version whose checksum is verified before it is unpacked. Nothing about you is sent.',
    params: [{ name: 'force', label: 'Download again even if it is already installed', kind: 'flag', flag: '--force' }],
    needs: ['network'],
  },
  {
    id: 'remember-cli', script: 'remember-cli.mjs', title: 'Set the AI assistant program', group: 'setup', output: 'text', writes: true,
    writesWhat: 'the CAREER_OPS_CLI line in your .env file; every other line is kept',
    description: 'Records which AI command-line program this career-ops setup runs in, so the setup check and ranking use it instead of guessing.',
    params: [{ name: 'cli', label: 'Program', kind: 'enum', required: true, default: 'claude', options: ['claude', 'codex', 'opencode', 'pi', 'antigravity', 'grok', 'qwen', 'kimi', 'copilot', 'gemini', 'hermes', 'omp'] }],
  },

  // ---- backup and privacy ----------------------------------------------------
  {
    id: 'backup', script: 'backup.mjs', title: 'Back up your files', group: 'setup', output: 'text', writes: true, long: true,
    writesWhat: 'a copy of your CV, profile, tracker, reports, generated documents and saved job descriptions is written to the folder you choose. Nothing is deleted there, and nothing in career-ops changes',
    description: 'Copies everything that is yours to a backup folder. Files holding other people’s contact details are left out unless you include them. Tick "Preview only" first to see what would be copied.',
    params: [
      { name: 'dest', label: 'Backup folder', kind: 'string', flag: '--dest', placeholder: 'D:\\Backups\\career-ops', help: 'A full path whose parent folder exists. Or choose a cloud drive below instead.' },
      { name: 'provider', label: 'Or a cloud drive folder on this computer', kind: 'enum', flag: '--provider', options: ['google-drive', 'dropbox', 'onedrive', 'icloud'], help: 'Saved under Backups/career-ops in that drive.' },
      { name: 'account', label: 'Drive account', kind: 'string', flag: '--account', placeholder: 'you@example.com', help: 'Only when several accounts of that drive are signed in.' },
      { name: 'folder', label: 'Folder inside the drive', kind: 'string', flag: '--folder', placeholder: 'Backups/career-ops' },
      { name: 'dryRun', label: 'Preview only: copy nothing', kind: 'flag', flag: '--dry-run' },
      { name: 'includeContacts', label: 'Include contact files (other people’s details)', kind: 'flag', flag: '--include-contacts', help: 'LinkedIn connections, saved contacts, reply candidates, vCards. Refused for a cloud drive unless the next box is ticked.' },
      { name: 'allowSyncedContacts', label: 'Allow contact files to be uploaded by the cloud drive', kind: 'flag', flag: '--allow-synced-contacts' },
      { name: 'includeClaudeMemory', label: 'Include Claude Code’s notes for this project', kind: 'flag', flag: '--include-claude-memory' },
    ],
  },
  {
    id: 'privacy-status', script: 'privacy-status.mjs', title: 'Privacy guard status', group: 'setup', output: 'json', writes: false,
    description: 'Says whether the guard that keeps configured personal details out of requests to AI providers is active, how many values it protects and which detectors are on. It never shows a protected value.',
    tailArgs: ['--json'], params: [], okExitCodes: [0, 1, 2],
  },
  {
    id: 'pii-status', script: 'pii-workspace.mjs', title: 'Personal details in your files', group: 'setup', output: 'text', writes: false,
    description: 'Reports whether your CV and profile files currently hold placeholders instead of personal details, and which files still contain a protected value (file and count only, never the value).',
    baseArgs: ['status'], params: [], okExitCodes: [0, 1],
  },
  {
    id: 'pii-scrub', script: 'pii-workspace.mjs', title: 'Replace personal details with placeholders', group: 'setup', output: 'text', writes: true,
    writesWhat: 'your CV, profile, targeting file, proof points and career profile: every value listed in config/privacy.yml is replaced by a placeholder, and a file that maps placeholders back to the real values is saved',
    description: 'Swaps the personal details you listed in config/privacy.yml for stable placeholders, so an AI assistant working in the folder cannot read them. Undo it with "Put personal details back".',
    baseArgs: ['scrub'], params: [],
  },
  {
    id: 'pii-restore', script: 'pii-workspace.mjs', title: 'Put personal details back', group: 'setup', output: 'text', writes: true,
    writesWhat: 'the same files: placeholders are replaced by the real values again, and the mapping file is removed once everything is restored',
    description: 'Reverses "Replace personal details with placeholders".',
    baseArgs: ['restore'], params: [],
  },
  {
    id: 'clean-markers-audit', script: 'clean-markers.mjs', title: 'Check a document for hidden characters', group: 'setup', output: 'text', writes: false,
    description: 'Job postings and pasted messages can carry invisible characters that end up in a CV or cover letter. This reports any found in the files you name; it changes nothing.',
    baseArgs: ['audit'],
    params: [
      { name: 'files', label: 'Files to check', kind: 'list', required: true, placeholder: 'One full path per line, e.g. C:\\…\\output\\cover-letter.md' },
      { name: 'keepJoiners', label: 'Allow the joiners emoji, Persian and Indic scripts need', kind: 'flag', flag: '--keep-script-joiners' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'clean-markers-strip', script: 'clean-markers.mjs', title: 'Remove hidden characters from a document', group: 'setup', output: 'text', writes: true,
    writesWhat: 'the files you name are rewritten without invisible characters',
    description: 'Removes invisible characters from the files you name, then reports what was found.',
    baseArgs: ['clean'],
    params: [
      { name: 'files', label: 'Files to clean', kind: 'list', required: true, placeholder: 'One full path per line' },
      { name: 'ascii', label: 'Also turn curly quotes and long dashes into plain ones', kind: 'flag', flag: '--ascii' },
      { name: 'keepJoiners', label: 'Keep the joiners emoji, Persian and Indic scripts need', kind: 'flag', flag: '--keep-script-joiners' },
    ],
    okExitCodes: [0, 1],
  },

  // ---- requests queued for the assistant ---------------------------------------
  {
    id: 'agent-inbox-list', script: 'agent-inbox.mjs', title: 'Requests waiting for the assistant', group: 'setup', output: 'text', writes: false,
    description: 'Lists the requests you queued for the next AI session. Nothing in this list runs by itself.',
    baseArgs: ['list'], params: [{ name: 'all', label: 'Also show finished requests', kind: 'flag', flag: '--all' }],
  },
  {
    id: 'agent-inbox-add', script: 'agent-inbox.mjs', title: 'Queue a request for the assistant', group: 'setup', output: 'text', writes: true,
    writesWhat: 'one line is added to data/agent-inbox.md',
    description: 'Leaves a note such as "evaluate this link" or "draft a follow-up for #7" for the next AI session to pick up. It is a to-do, not an action: nothing is submitted or sent.',
    baseArgs: ['add'],
    params: [
      { name: 'request', label: 'Request', kind: 'positional', required: true, placeholder: 'evaluate https://example.com/jobs/42' },
      { name: 'supersede', label: 'Replace waiting requests that start with', kind: 'string', flag: '--supersede', placeholder: 'follow-up alert:', help: 'Optional. Older waiting requests with this beginning are marked done.' },
    ],
  },
  {
    id: 'agent-inbox-resolve', script: 'agent-inbox.mjs', title: 'Mark a queued request done', group: 'setup', output: 'text', writes: true,
    writesWhat: 'the request is ticked off in data/agent-inbox.md',
    description: 'Ticks off one queued request by its number in the list.',
    baseArgs: ['resolve'],
    params: [
      { name: 'n', label: 'Request number', kind: 'number', required: true, placeholder: '1' },
      { name: 'expect', label: 'Only if the request contains', kind: 'string', flag: '--expect', placeholder: 'Acme', help: 'A safety check against ticking off the wrong line.' },
      { name: 'result', label: 'Result to note', kind: 'string', flag: '--result', placeholder: 'scored 4.3, report 012' },
    ],
  },

  // ---- lessons from a session ---------------------------------------------------
  {
    id: 'learn-check', script: 'learn.mjs', title: 'Check proposed rules', group: 'setup', output: 'json', writes: true,
    writesWhat: 'a numbered list of the proposals is saved under data/learning/pending/; your rule files are not touched',
    description: 'Validates up to five proposed standing rules (the JSON the "End-of-session review" workflow produces), numbers them and stores them so you can accept or reject each one. Refuses when run by an unattended job.',
    baseArgs: ['check'],
    params: [{ name: 'candidates', label: 'Proposed rules (JSON)', kind: 'text', required: true, placeholder: '{"candidates":[{"kind":"house-rule","change":{"op":"add","text":"…"},"evidence":{"source":"user-message","quote":"…"}}]}' }],
    okExitCodes: [0, 1],
  },
  {
    id: 'learn-apply', script: 'learn.mjs', title: 'Accept or reject proposed rules', group: 'setup', output: 'json', writes: true,
    writesWhat: 'accepted rules are added to modes/_custom.md or modes/_profile.md (a .bak copy is kept), and every decision is recorded in data/learning/ledger.jsonl',
    description: 'Writes only the proposals you accept into your rule files and records the ones you reject so they are not proposed again.',
    baseArgs: ['apply'],
    params: [
      { name: 'pending', label: 'Pending file', kind: 'positional', required: true, placeholder: 'data/learning/pending/2026-…json', help: 'The "pending" path printed by "Check proposed rules".' },
      { name: 'accept', label: 'Numbers to accept', kind: 'string', flag: '--accept', placeholder: '1,3' },
      { name: 'reject', label: 'Numbers to reject', kind: 'string', flag: '--reject', placeholder: '2' },
      { name: 'reply', label: 'Your decision, in your own words', kind: 'string', flag: '--reply', required: true, placeholder: 'Accept 1 and 3, drop 2', help: 'Kept in the record as your approval.' },
    ],
    okExitCodes: [0, 1],
  },

  // ---- sharing a hire, support asks ---------------------------------------------
  {
    id: 'hired-share-status', script: 'hired-share.mjs', title: 'Hires you could share', group: 'system', output: 'json', writes: false,
    description: 'Lists applications marked Hired and whether you were already asked about adding them to the public career-ops Hired Wall.',
    baseArgs: ['--status'], params: [],
  },
  {
    id: 'hired-share-draft', script: 'hired-share.mjs', title: 'Draft a Hired Wall story', group: 'system', output: 'text', writes: false,
    description: 'Builds the exact text of a Hired Wall entry from one hired application and prints the link that would prefill it on GitHub. Nothing is posted and nothing is recorded. Salary is never included.',
    tailArgs: ['--dry-run'],
    params: [
      { name: 'report', label: 'Report number of the hired application', kind: 'number', flag: '--report', required: true, placeholder: '12' },
      { name: 'anonymity', label: 'What the entry shows', kind: 'enum', flag: '--anonymity', options: ['role', 'handle', 'count'], default: 'role', help: 'role: role and location only. handle: your GitHub name and picture. count: counted, no entry.' },
      { name: 'story', label: 'Your story, in your words', kind: 'string', flag: '--story' },
      { name: 'weeks', label: 'Weeks from first scan to hire', kind: 'number', flag: '--weeks' },
      { name: 'feature', label: 'What helped most', kind: 'string', flag: '--feature' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'hired-share-open', script: 'hired-share.mjs', title: 'Open the Hired Wall entry on GitHub', group: 'system', output: 'text', writes: true,
    writesWhat: 'a note in data/.hired-share-state.json that this hire was drafted, and your default web browser is opened on this computer with the prefilled GitHub form',
    description: 'Opens a prefilled GitHub issue in the web browser of the computer this app runs on. You review it there and submit it yourself from your own account; nothing is posted for you.',
    tailArgs: ['--open'],
    params: [
      { name: 'report', label: 'Report number of the hired application', kind: 'number', flag: '--report', required: true, placeholder: '12' },
      { name: 'anonymity', label: 'What the entry shows', kind: 'enum', flag: '--anonymity', options: ['role', 'handle', 'count'], default: 'role' },
      { name: 'story', label: 'Your story, in your words', kind: 'string', flag: '--story' },
      { name: 'weeks', label: 'Weeks from first scan to hire', kind: 'number', flag: '--weeks' },
      { name: 'feature', label: 'What helped most', kind: 'string', flag: '--feature' },
    ],
    needs: ['network'],
  },
  {
    id: 'hired-share-mark', script: 'hired-share.mjs', title: 'Record your answer about sharing a hire', group: 'system', output: 'text', writes: true,
    writesWhat: 'your answer is saved in data/.hired-share-state.json',
    description: 'Records whether you shared a hire, want to be asked later, or never want it brought up again. "never" is permanent.',
    params: [
      { name: 'report', label: 'Report number of the hired application', kind: 'number', flag: '--report', required: true, placeholder: '12' },
      { name: 'mark', label: 'Your answer', kind: 'enum', flag: '--mark', required: true, options: ['later', 'never', 'shared'], default: 'later' },
    ],
  },
  {
    id: 'community-asks-status', script: 'community-asks.mjs', title: 'Support requests from career-ops', group: 'system', output: 'json', writes: false,
    description: 'career-ops may ask once for a GitHub star and once for a manifesto signature. This shows which of those were already shown and whether they are turned off.',
    baseArgs: ['status'], params: [],
  },
  {
    id: 'community-asks-off', script: 'community-asks.mjs', title: 'Never ask me for a star or a signature', group: 'system', output: 'text', writes: true,
    writesWhat: 'an "off" marker in data/.community-asks/',
    description: 'Turns off both support requests for good. Delete the marker file to undo.',
    baseArgs: ['off'], params: [],
  },

  // ---- maintenance ----------------------------------------------------------------
  {
    id: 'session-check', script: 'session-activity.mjs', title: 'Is another session working on this?', group: 'system', output: 'json', writes: false,
    description: 'Asks whether an AI session has announced it is working on a given posting link, company or report, so two sessions do not do the same work. Advisory only.',
    baseArgs: ['check'],
    params: [{ name: 'key', label: 'Link, company and role, or report number', kind: 'positional', required: true, placeholder: 'https://example.com/jobs/42' }],
  },
  {
    id: 'session-gc', script: 'session-activity.mjs', title: 'Clear expired session markers', group: 'system', output: 'json', writes: true,
    writesWhat: 'expired "someone is working on this" markers are deleted from .career-ops-locks/active/',
    description: 'Removes markers left behind by AI sessions that ended more than 30 minutes ago.',
    baseArgs: ['gc'], params: [],
  },
  {
    id: 'i18n-drift', script: 'i18n-drift.mjs', title: 'Translated workflow coverage', group: 'system', output: 'json', writes: false,
    description: 'For people who use or maintain a translated set of workflows: compares the section structure of each translation with the English original and lists missing sections. It cannot judge translation quality.',
    tailArgs: ['--json'],
    params: [
      { name: 'lang', label: 'Language', kind: 'string', flag: '--lang', placeholder: 'de', help: 'Leave empty for every language.' },
      { name: 'failUnder', label: 'Fail when coverage is below (%)', kind: 'number', flag: '--fail-under', placeholder: '90' },
    ],
    okExitCodes: [0, 1],
  },

  // ---- evaluators that use an API key instead of the AI assistant -----------------
  {
    id: 'gemini-eval', script: 'gemini-eval.mjs', title: 'Evaluate a job with Google Gemini', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'an evaluation report in reports/ and a pending application line in batch/tracker-additions/',
    description: 'Evaluates one job description with Google Gemini instead of the AI assistant. Needs GEMINI_API_KEY in your .env file. Your CV, your profile and the job text are sent to Google.',
    params: [
      { name: 'jd', label: 'Job description', kind: 'text', flag: '--file', required: true },
      { name: 'postingUrl', label: 'Posting address', kind: 'string', flag: '--posting-url', placeholder: 'https://…', help: 'Recorded in the report and used to spot duplicates.' },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model', placeholder: 'gemini-3.6-flash' },
      { name: 'noSave', label: 'Show the evaluation without saving a report', kind: 'flag', flag: '--no-save' },
      { name: 'noCompress', label: 'Send the full context without shortening it', kind: 'flag', flag: '--no-compress' },
      { name: 'contextOnly', label: 'Only show what would be sent; make no request to Gemini', kind: 'flag', flag: '--context-only' },
    ],
    needs: ['api-key', 'network'],
  },
  {
    id: 'batch-evaluate-gemini', script: 'batch-evaluate-gemini.mjs', title: 'Evaluate the whole inbox with Google Gemini', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'a report and a pending application line for each inbox item, the inbox items are ticked off in data/pipeline.md, and the new lines are merged into your applications',
    description: 'Opens every waiting inbox link in a background browser and evaluates it with Google Gemini. Needs GEMINI_API_KEY in your .env file. Your CV, your profile and each job text are sent to Google, and every evaluation uses Gemini quota.',
    params: [
      { name: 'limit', label: 'Evaluate only the first', kind: 'number', flag: '--limit', placeholder: 'all', help: 'Start with 1 to try it.' },
      { name: 'concurrency', label: 'Jobs evaluated at the same time', kind: 'number', flag: '--concurrency', placeholder: '2' },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model', help: 'Leave empty to follow the spend tier in your profile.' },
      { name: 'mode', label: 'Depth', kind: 'enum', flag: '--mode', options: ['full', 'match'], help: 'match is a single quick pass over CV fit.' },
    ],
    needs: ['api-key', 'network', 'browser'],
  },
  {
    id: 'openai-eval', script: 'openai-eval.mjs', title: 'Evaluate a job with an OpenAI-compatible service', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'an evaluation report in reports/ and a pending application line in batch/tracker-additions/',
    description: 'Evaluates one job description with OpenAI or any service that speaks the same API (OpenRouter, Groq, DeepSeek, a local LM Studio…). Needs OPENAI_API_KEY in your .env file, plus OPENAI_BASE_URL and OPENAI_MODEL unless you fill them in here. Your CV, your profile and the job text are sent to that service.',
    params: [
      { name: 'jd', label: 'Job description', kind: 'text', flag: '--file', required: true },
      { name: 'url', label: 'Service address', kind: 'string', flag: '--url', placeholder: 'https://api.openai.com/v1', help: 'Must be https, or a server on this computer.' },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model', placeholder: 'gpt-4o-mini' },
      { name: 'postingUrl', label: 'Posting address', kind: 'string', flag: '--posting-url', placeholder: 'https://…' },
      { name: 'noSave', label: 'Show the evaluation without saving a report', kind: 'flag', flag: '--no-save' },
      { name: 'noCompress', label: 'Send the full context without shortening it', kind: 'flag', flag: '--no-compress' },
    ],
    needs: ['api-key', 'network'],
  },
  {
    id: 'openai-tailor', script: 'openai-tailor.mjs', title: 'Tailor your CV with an OpenAI-compatible service', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'a tailored CV as an HTML file in output/',
    description: 'Rewrites your CV for one job from its evaluation report, without the AI assistant. Needs OPENAI_API_KEY in your .env file. Your CV, your profile, the report and the job text are sent to that service.',
    params: [
      { name: 'jd', label: 'Job description', kind: 'text', flag: '--jd', required: true },
      { name: 'report', label: 'Evaluation report file', kind: 'string', flag: '--report', required: true, placeholder: 'C:\\…\\reports\\012-acme-2026-12-01.md', help: 'The full path of the report.' },
      { name: 'url', label: 'Service address', kind: 'string', flag: '--url', placeholder: 'https://api.openai.com/v1' },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model', placeholder: 'gpt-4o' },
    ],
    needs: ['api-key', 'network'],
  },
  {
    id: 'ollama-eval', script: 'ollama-eval.mjs', title: 'Evaluate a job with a local Ollama model', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'an evaluation report in reports/ and a pending application line in batch/tracker-additions/',
    description: 'Evaluates one job description with a model running in Ollama on this computer. No API key. Your CV, your profile and the job text go to the Ollama server only (this computer unless you changed its address), so nothing leaves your machine. Ollama must be running with a model downloaded.',
    params: [
      { name: 'jd', label: 'Job description', kind: 'text', flag: '--file', required: true },
      { name: 'model', label: 'Model', kind: 'string', flag: '--model', placeholder: 'llama3.3' },
      { name: 'url', label: 'Ollama address', kind: 'string', flag: '--url', placeholder: 'http://localhost:11434' },
      { name: 'postingUrl', label: 'Posting address', kind: 'string', flag: '--posting-url', placeholder: 'https://…' },
      { name: 'noSave', label: 'Show the evaluation without saving a report', kind: 'flag', flag: '--no-save' },
    ],
  },
  {
    id: 'openrouter-models', script: 'openrouter-runner.mjs', title: 'Free models on OpenRouter', group: 'system', output: 'text', writes: false,
    description: 'Asks OpenRouter which models are free right now. Needs OPENROUTER_API_KEY in your .env file. Nothing about you is sent.',
    baseArgs: ['models'], params: [], needs: ['api-key', 'network'],
  },
  {
    id: 'openrouter-evaluate', script: 'openrouter-runner.mjs', title: 'Evaluate a job link with OpenRouter', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'an evaluation report in reports/ and a pending application line in batch/tracker-additions/',
    description: 'Reads a job posting from its link and evaluates it with a free model on OpenRouter. Needs OPENROUTER_API_KEY in your .env file. Your CV, your profile and the job text are sent to OpenRouter and the model provider it picks.',
    baseArgs: ['evaluate'],
    params: [{ name: 'url', label: 'Posting address', kind: 'positional', required: true, placeholder: 'https://…' }],
    needs: ['api-key', 'network', 'browser'],
  },
  {
    id: 'openrouter-pipeline', script: 'openrouter-runner.mjs', title: 'Evaluate the inbox with OpenRouter', group: 'system', output: 'text', writes: true, long: true,
    writesWhat: 'a report and a pending application line for each inbox item, and the inbox items are ticked off in data/pipeline.md',
    description: 'Evaluates the links waiting in your inbox with free models on OpenRouter. Needs OPENROUTER_API_KEY in your .env file. Your CV, your profile and each job text are sent to OpenRouter and the model provider it picks.',
    baseArgs: ['pipeline'],
    params: [{ name: 'one', label: 'Only the first waiting item (a trial run)', kind: 'flag', flag: '--one' }],
    needs: ['api-key', 'network', 'browser'],
  },
  {
    id: 'openrouter-apply', script: 'openrouter-runner.mjs', title: 'Draft application answers with OpenRouter', group: 'system', output: 'text', writes: false, long: true,
    description: 'Drafts answers to common application-form questions from one evaluation report and shows them here. Needs OPENROUTER_API_KEY in your .env file. Your CV, your profile and the report are sent to OpenRouter. Nothing is submitted.',
    baseArgs: ['apply'],
    params: [{ name: 'report', label: 'Report number', kind: 'positional', required: true, placeholder: '012' }],
    needs: ['api-key', 'network'],
  },
];
