// CV and document tools: builders, renderers, the checks that run before a
// document is sent, templates, intake and writing-voice measurement.
//
// A note on paths. Scripts start in the career-ops folder. Some of them read a
// relative path from the data folder (verify-all, keyword-match, generate-pdf,
// career-profile); the rest read it from the career-ops folder, which is the
// same place only when the data folder has not been moved. Each `help` below
// says which rule applies. Where a script takes a file that the person would
// normally paste (a CV payload, a job description), the parameter is `text`:
// the server writes it to a temporary file and passes that path.
import type { ParamDef, ToolDef } from '../../../../shared/types.ts';

const FULL_PATH_HELP = 'Read from the career-ops folder. If your data folder is somewhere else, give the full path.';
const DATA_PATH_HELP = 'Relative to your data folder (the one that holds cv.md), or a full path.';
const PAYLOAD_HELP = 'The CV as structured JSON, the same payload the "Tailored CV" workflow builds before it renders anything.';

const format: ParamDef = { name: 'format', label: 'Paper size', kind: 'enum', flag: '--format', join: 'equals', options: ['letter', 'a4'], help: 'Leave empty to use the size set in your profile.' };
const country: ParamDef = { name: 'country', label: 'Employer country', kind: 'string', flag: '--country', join: 'equals', placeholder: 'DE', help: 'Two-letter code. Only matters when your profile sets the paper size to "auto".' };
const report: ParamDef = { name: 'report', label: 'Report number', kind: 'string', flag: '--report', join: 'equals', placeholder: '12', help: 'Links the PDF to that application so other pages can find it.' };

export const CV_TOOLS: ToolDef[] = [
  // ---- build ----
  {
    id: 'build-cv-html', script: 'build-cv-html.mjs', title: 'Build a CV preview from a payload', group: 'cv', output: 'json', writes: true,
    writesWhat: 'output/cv-preview.html in your data folder (replaced on every run)',
    description: 'Fills a CV template with a structured payload and writes the result as an HTML preview. The script owns every tag and all escaping, so the layout is always the template\'s.',
    baseArgs: ['--preview'],
    params: [
      { name: 'payload', label: 'CV payload (JSON)', kind: 'text', required: true, help: PAYLOAD_HELP },
      { name: 'template', label: 'Template file', kind: 'positional', placeholder: 'templates/cv-template.modern.html', help: 'Leave empty for the standard template. A shipped template is templates/cv-template.<name>.html; for one of your own give its full path.' },
    ],
    docs: 'This is the preview form: it always writes output/cv-preview.html. Render that file with "Render HTML to PDF" when it looks right.',
  },
  {
    id: 'generate-pdf', script: 'generate-pdf.mjs', title: 'Render HTML to PDF', group: 'cv', output: 'text', writes: true, long: true, needs: ['browser'],
    writesWhat: 'the PDF you name (inside your data folder) and one line in data/pdf-index.tsv',
    description: 'Renders a CV or cover letter HTML file to an ATS-readable PDF. Runs the fact check first and reads the real page count before anything is written.',
    params: [
      { name: 'input', label: 'HTML file', kind: 'positional', required: true, placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.html', help: 'Relative to your data folder, e.g. output/….html.' },
      { name: 'output', label: 'PDF to write', kind: 'positional', required: true, placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.pdf', help: 'Relative to your data folder. Keep it inside output/.' },
      format,
      country,
      report,
      { name: 'kind', label: 'Document type', kind: 'enum', flag: '--kind', join: 'equals', options: ['cv', 'cover'], help: 'Leave empty to read it from the file name.' },
      { name: 'maxPages', label: 'Preferred page count', kind: 'number', flag: '--max-pages', join: 'equals', placeholder: '2', help: 'A longer render is saved next to the output as a draft, never over it.' },
      { name: 'allowAsk', label: 'Approved "ask first" entries', kind: 'string', flag: '--allow-ask', join: 'equals', placeholder: 'pantry-jar', help: 'Ids of CV entries marked "ask first" that you agreed to include, comma-separated.' },
      { name: 'uploadRole', label: 'Role for the upload copy', kind: 'string', flag: '--upload-role', join: 'equals', help: 'Also writes a copy named First-Last-Role-CV.pdf for uploading by hand.' },
      { name: 'strictPages', label: 'Fail when it runs over the page count', kind: 'flag', flag: '--strict-pages' },
      { name: 'strictFactCheck', label: 'Fail on fact-check warnings too', kind: 'flag', flag: '--strict-fact-check' },
      { name: 'skipFactCheck', label: 'Skip the fact check', kind: 'flag', flag: '--skip-fact-check', help: 'Not recommended: the check is what stops an invented number reaching a PDF.' },
      { name: 'allowReorder', label: 'Allow a different section order than cv.md', kind: 'flag', flag: '--allow-reorder' },
      { name: 'allowNonchronological', label: 'Allow jobs that are not newest-first', kind: 'flag', flag: '--allow-nonchronological' },
      { name: 'uploadCopy', label: 'Also write an upload copy', kind: 'flag', flag: '--upload-copy' },
    ],
  },
  {
    id: 'generate-cover-letter', script: 'generate-cover-letter.mjs', title: 'Render a cover letter PDF', group: 'cv', output: 'text', writes: true, long: true, needs: ['browser'],
    writesWhat: 'a cover letter PDF in output/ and one line in data/pdf-index.tsv',
    description: 'Fills the cover letter template with a structured payload, fact-checks it against your CV and renders it to PDF.',
    params: [
      { name: 'payload', label: 'Cover letter payload (JSON)', kind: 'text', flag: '--payload', required: true, help: 'The payload the "Cover letter" workflow builds: candidate, letter, paragraphs.' },
      { name: 'out', label: 'PDF to write', kind: 'string', flag: '--out', placeholder: 'output/acme-cover.pdf', help: 'Optional. Always kept inside output/ in your data folder.' },
      { name: 'format', label: 'Paper size', kind: 'enum', flag: '--format', options: ['letter', 'a4'], help: 'Leave empty to use the size set in your profile.' },
      { name: 'country', label: 'Employer country', kind: 'string', flag: '--country', placeholder: 'DE' },
      { name: 'report', label: 'Report number', kind: 'string', flag: '--report', placeholder: '12', help: 'Links the letter to that application and gives the file its standard name.' },
      { name: 'maxPages', label: 'Preferred page count', kind: 'number', flag: '--max-pages', placeholder: '1' },
      { name: 'strictPages', label: 'Fail when it runs over the page count', kind: 'flag', flag: '--strict-pages' },
    ],
  },
  {
    id: 'build-cv-latex', script: 'build-cv-latex.mjs', title: 'Build a LaTeX CV from a payload', group: 'cv', output: 'json', writes: true,
    writesWhat: 'the .tex file you name',
    description: 'Fills the LaTeX CV template with a structured payload. Upload the result to Overleaf, or compile it with "Compile a LaTeX CV".',
    params: [
      { name: 'payload', label: 'CV payload (JSON)', kind: 'text', required: true, help: PAYLOAD_HELP },
      { name: 'output', label: '.tex file to write', kind: 'positional', required: true, placeholder: 'output/cv-jane-doe-acme.tex', help: `Use a path inside output/. ${FULL_PATH_HELP}` },
      { name: 'template', label: 'Template name', kind: 'string', flag: '--template', join: 'equals', placeholder: 'cjk', help: 'Optional. A cv-template.<name>.tex variant; "cjk" is the Chinese/Japanese/Korean one.' },
    ],
  },
  {
    id: 'generate-latex', script: 'generate-latex.mjs', title: 'Compile a LaTeX CV', group: 'cv', output: 'json', writes: true, long: true, needs: ['latex'],
    writesWhat: 'a PDF next to the .tex file (or at the path you give)',
    description: 'Fact-checks a .tex CV, checks it still has the career-ops template structure, and compiles it to PDF. Needs tectonic or pdflatex.',
    params: [
      { name: 'input', label: '.tex file', kind: 'positional', required: true, placeholder: 'output/cv-jane-doe-acme.tex', help: FULL_PATH_HELP },
      { name: 'output', label: 'PDF to write', kind: 'positional', placeholder: 'output/cv-jane-doe-acme.pdf', help: `Optional. ${FULL_PATH_HELP}` },
      { name: 'source', label: 'Extra fact source', kind: 'string', flag: '--source', help: 'Another file whose facts count as yours, such as your own hand-written .tex.' },
      { name: 'compileOnly', label: 'Skip the template structure check', kind: 'flag', flag: '--compile-only', help: 'For a .tex file you maintain yourself.' },
      { name: 'skipFactCheck', label: 'Skip the fact check', kind: 'flag', flag: '--skip-fact-check' },
    ],
  },
  {
    id: 'img-to-pdf', script: 'img-to-pdf.mjs', title: 'Turn an image into a PDF', group: 'cv', output: 'text', writes: true, long: true, needs: ['browser'],
    writesWhat: 'the PDF you name, inside your data folder',
    description: 'Wraps one screenshot or image in a single-page PDF, for upload fields that refuse images.',
    params: [
      { name: 'image', label: 'Image file', kind: 'positional', required: true, placeholder: 'documents/certificate.png', help: `PNG, JPG, GIF, WebP, BMP or SVG. ${FULL_PATH_HELP}` },
      { name: 'output', label: 'PDF to write', kind: 'positional', required: true, placeholder: 'output/certificate.pdf', help: `Must end up inside your data folder. ${FULL_PATH_HELP}` },
      { name: 'force', label: 'Replace the PDF if it already exists', kind: 'flag', flag: '--force' },
    ],
  },

  // ---- checks before sending ----
  {
    id: 'verify-all', script: 'verify-all.mjs', title: 'Run every pre-send check on one file', group: 'cv', output: 'text', writes: false, okExitCodes: [0, 1],
    description: 'Fact check, ATS check (HTML only) and wording check on one document, in one run. Optionally tests that every link answers.',
    params: [
      { name: 'file', label: 'File', kind: 'positional', required: true, placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.html', default: 'cv.md', help: DATA_PATH_HELP },
      { name: 'links', label: 'Also test every link (uses the network)', kind: 'flag', flag: '--links' },
    ],
  },
  {
    id: 'verify-cv-facts', script: 'verify-cv-facts.mjs', title: 'Fact check a document', group: 'cv', output: 'json', writes: false, okExitCodes: [0, 1],
    description: 'Checks that every number, employer, title and tool a generated document states can be found in your CV or proof points. Reports what is not backed.',
    tailArgs: ['--json'],
    params: [
      { name: 'target', label: 'Document', kind: 'positional', required: true, placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.html', help: `HTML, Markdown or LaTeX. ${FULL_PATH_HELP}` },
      { name: 'source', label: 'Check against this file instead', kind: 'string', flag: '--source', help: `Default: cv.md and article-digest.md. ${FULL_PATH_HELP}` },
      { name: 'config', label: 'Fact rules file', kind: 'string', flag: '--config', help: 'Default: config/cv-facts.json in your data folder.' },
      { name: 'allowAsk', label: 'Approved "ask first" entries', kind: 'string', flag: '--allow-ask', join: 'equals', placeholder: 'pantry-jar', help: 'Ids of CV entries marked "ask first" that you agreed to include, comma-separated.' },
    ],
  },
  {
    id: 'verify-ats', script: 'verify-ats.mjs', title: 'ATS readability check', group: 'cv', output: 'json', writes: false, okExitCodes: [0, 1],
    description: 'Scores how well an applicant tracking system can read a CV (0 to 100) and lists what to fix: layout, fonts, contact details, hidden text.',
    tailArgs: ['--json'],
    params: [
      { name: 'target', label: 'CV (HTML)', kind: 'positional', required: true, placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.html', help: FULL_PATH_HELP },
      { name: 'keywords', label: 'Keywords to look for', kind: 'string', flag: '--keywords', placeholder: 'python, kubernetes, rag', help: 'Comma-separated. Advisory: never changes the score.' },
      { name: 'role', label: 'Role title', kind: 'string', flag: '--role', placeholder: 'Senior Backend Engineer', help: 'Words of the title are looked for too. Advisory.' },
      { name: 'minScore', label: 'Pass mark', kind: 'number', flag: '--min-score', placeholder: '70' },
    ],
  },
  {
    id: 'verify-cv-structure', script: 'verify-cv-structure.mjs', title: 'CV structure check', group: 'cv', output: 'text', writes: false,
    description: 'Warns when a tailored CV lost or reordered something your CV has: jobs out of order, or a company description dropped.',
    params: [
      { name: 'payload', label: 'CV payload (JSON)', kind: 'text', required: true, help: PAYLOAD_HELP },
      { name: 'source', label: 'CV to compare with', kind: 'string', flag: '--source', placeholder: 'cv.md', help: 'A path inside your data folder. Default: cv.md.' },
    ],
  },
  {
    id: 'cv-title-check', script: 'cv-title-check.mjs', title: 'Job title consistency check', group: 'cv', output: 'json', writes: false,
    description: 'Compares each job title in a tailored CV with the title your CV gives for the same company and dates. Warns on any difference; changes nothing.',
    params: [{ name: 'payload', label: 'CV payload (JSON)', kind: 'text', required: true, help: PAYLOAD_HELP }],
  },
  {
    id: 'ats-payload', script: 'ats-payload.mjs', title: 'Prepare a payload for ATS parsers', group: 'cv', output: 'json', writes: false,
    description: 'Moves "core competencies" into the Skills section, where parsers look for them, and reports three things it will not change for you. Prints the new payload; nothing is saved.',
    baseArgs: ['-'],
    params: [
      { name: 'payload', label: 'CV payload (JSON)', kind: 'stdin', required: true, help: PAYLOAD_HELP },
      { name: 'summary', label: 'Findings in plain words', kind: 'flag', flag: '--summary', help: 'The findings appear under "Messages".' },
    ],
  },
  {
    id: 'keyword-match', script: 'keyword-match.mjs', title: 'Keyword coverage', group: 'cv', output: 'json', writes: false,
    description: 'Which of a job\'s keywords a CV already covers, the way an ATS would count them. Diagnostic only: it never adds a keyword to anything.',
    tailArgs: ['--json'],
    params: [
      { name: 'report', label: 'Evaluation report', kind: 'positional', placeholder: 'reports/012-acme-2026-11-18.md', help: `Give exactly one job source: a report, a posting address or pasted text. ${DATA_PATH_HELP}` },
      { name: 'url', label: 'Or: posting address', kind: 'string', flag: '--url', placeholder: 'https://…', help: 'Works for job boards with a public API. Uses the network.' },
      { name: 'jdText', label: 'Or: job description text', kind: 'text', flag: '--jd-text' },
      { name: 'cv', label: 'CV to score', kind: 'string', flag: '--cv', placeholder: 'output/012-acme-cv-jane-doe-2026-11-18.html', help: `Default: cv.md. Give the tailored CV to check what you would actually send. ${DATA_PATH_HELP}` },
    ],
  },
  {
    id: 'jd-skill-gap', script: 'jd-skill-gap.mjs', title: 'Skill gap against a job description', group: 'cv', output: 'json', writes: false,
    description: 'Sorts the skills a job asks for into three piles: already in your Skills section, mentioned elsewhere in your CV, and not in your CV at all. Nothing is ever added for you.',
    params: [{ name: 'jd', label: 'Job description text', kind: 'text', required: true }],
  },
  {
    id: 'jd-similarity', script: 'jd-similarity.mjs', title: 'Can I reuse an earlier CV?', group: 'cv', output: 'json', writes: false,
    description: 'Compares a new job description with an earlier one (or with the CV you made for it) and recommends reusing it, reusing it with edits, or starting again.',
    params: [
      { name: 'newJd', label: 'New job description', kind: 'text', required: true },
      { name: 'previous', label: 'Earlier job description or CV text', kind: 'text', required: true },
    ],
  },

  // ---- templates ----
  {
    id: 'cv-templates-list', script: 'cv-templates.mjs', title: 'List CV templates', group: 'cv', output: 'json', writes: false,
    description: 'The templates career-ops can find, shipped and your own, with the names you select them by.',
    baseArgs: ['list'],
    params: [
      { name: 'kind', label: 'Template type', kind: 'enum', options: ['cv', 'cover'], required: true, default: 'cv' },
      { name: 'format', label: 'Format', kind: 'enum', flag: '--format', options: ['html', 'tex'] },
    ],
  },
  {
    id: 'cv-templates-lint', script: 'cv-templates.mjs', title: 'Check a template', group: 'cv', output: 'json', writes: false,
    description: 'Runs the ATS layout rules over a template, or lists what the PDF renderer would silently drop from it. Advisory.',
    baseArgs: ['lint'],
    params: [
      { name: 'kind', label: 'Template type', kind: 'enum', options: ['cv', 'cover'], required: true, default: 'cv' },
      { name: 'name', label: 'Template name', kind: 'positional', placeholder: 'modern', help: 'Leave empty for the one your profile selects.' },
      { name: 'render', label: 'Report what the PDF renderer drops instead', kind: 'flag', flag: '--render' },
      { name: 'fallback', label: 'Use the standard template when the name is not found', kind: 'flag', flag: '--fallback' },
    ],
  },

  // ---- your CV and its evidence ----
  {
    id: 'add-entry', script: 'add-entry.mjs', title: 'Insert an entry into your CV', group: 'cv', output: 'json', writes: true,
    writesWhat: 'cv.md and/or article-digest.md: the entry is added once, under the section you name',
    description: 'Places an already-written entry in your CV or proof points and skips it if it is already there. Tick "Preview only" to see what would happen first.',
    baseArgs: ['--stdin'],
    params: [
      { name: 'payload', label: 'Entry (JSON)', kind: 'stdin', required: true, placeholder: '{ "cv": { "section": "Projects", "dedupKey": "FraudShield", "entry": "- **FraudShield** …" } }', help: 'Keys: cv { section, dedupKey, entry }, articleDigest { dedupKey, entry }, articleDigestUpdate { dedupKey, bullet }.' },
      { name: 'dryRun', label: 'Preview only, change nothing', kind: 'flag', flag: '--dry-run', default: true },
    ],
    docs: 'The "Add to your CV" workflow writes the entry text for you and asks before saving; this tool only does the placing.',
  },
  {
    id: 'career-profile-import', script: 'career-profile.mjs', title: 'Preview facts for the master career profile', group: 'cv', output: 'text', writes: false,
    description: 'Lists every fact career-ops would offer for review from your CV. Preview only: approving items one by one is done in the "Master career profile" workflow.',
    baseArgs: ['import'],
    params: [{ name: 'source', label: 'CV file', kind: 'positional', placeholder: 'cv.md', help: 'Relative to your data folder. Default: cv.md.' }],
  },
  {
    id: 'career-profile-validate', script: 'career-profile.mjs', title: 'Validate the master career profile', group: 'cv', output: 'text', writes: false, okExitCodes: [0, 1],
    description: 'Checks the structure of data/career-profile.yml and that every fact still points at its source.',
    baseArgs: ['validate'],
    params: [{ name: 'path', label: 'Profile file', kind: 'positional', placeholder: 'data/career-profile.yml', help: 'Relative to your data folder. Default: data/career-profile.yml.' }],
  },
  {
    id: 'career-profile-prepare-cv', script: 'career-profile.mjs', title: 'Prepare a CV payload from profile facts', group: 'cv', output: 'json', writes: false,
    description: 'Combines a base CV payload with the profile facts you selected, word for word, and prints the result with a map of where each line came from.',
    baseArgs: ['prepare-cv'],
    params: [
      { name: 'payload', label: 'Base payload file', kind: 'string', flag: '--payload', required: true, help: 'Relative to your data folder.' },
      { name: 'selection', label: 'Selection file', kind: 'string', flag: '--selection', required: true, help: 'Relative to your data folder.' },
      { name: 'profile', label: 'Profile file', kind: 'string', flag: '--profile', help: 'Default: data/career-profile.yml.' },
    ],
  },
  {
    id: 'career-profile-verify-cv', script: 'career-profile.mjs', title: 'Verify a prepared CV payload', group: 'cv', output: 'text', writes: false, okExitCodes: [0, 1],
    description: 'Rechecks a prepared payload against the current profile and the inputs it was made from.',
    baseArgs: ['verify-cv'],
    params: [
      { name: 'payload', label: 'Base payload file', kind: 'string', flag: '--payload', required: true, help: 'Relative to your data folder.' },
      { name: 'selection', label: 'Selection file', kind: 'string', flag: '--selection', required: true, help: 'Relative to your data folder.' },
      { name: 'prepared', label: 'Prepared payload file', kind: 'string', flag: '--prepared', required: true, help: 'Relative to your data folder.' },
      { name: 'profile', label: 'Profile file', kind: 'string', flag: '--profile', help: 'Default: data/career-profile.yml.' },
    ],
  },
  {
    id: 'github-evidence', script: 'github-evidence.mjs', title: 'GitHub evidence', group: 'cv', output: 'json', writes: true, long: true, needs: ['gh', 'network'],
    writesWhat: 'a report in output/diagnostics/ (github-evidence-<date>.md and .json)',
    description: 'Lists the pull requests and commits you authored, per repository, and compares them with what your CV claims. Reads metadata only, never source code.',
    tailArgs: ['--json'],
    params: [
      { name: 'since', label: 'New activity since', kind: 'string', flag: '--since', placeholder: '2026-10-01', help: 'A date. Default: since the previous scan.' },
      { name: 'skipDocumentListing', label: 'Do not compare against CV and proof points', kind: 'flag', flag: '--skip-document-listing' },
    ],
    docs: 'Uses the GitHub CLI you are already signed in to. Your GitHub name comes from candidate.github in your profile. Private repositories count only when listed under github_evidence.private_allowlist.',
  },
  {
    id: 'skill-proof', script: 'skill-proof.mjs', title: 'Skill proof from your repositories', group: 'cv', output: 'json', writes: true, long: true, needs: ['gh', 'network'],
    writesWhat: 'a report in output/ (skill-proof-<date>.md and .json)',
    description: 'For each skill you target, finds concrete evidence in your own GitHub repositories: READMEs, dependency files, Dockerfiles. Never reads general source code.',
    tailArgs: ['--json'],
    params: [
      { name: 'jd', label: 'Take skills from a saved job description', kind: 'string', flag: '--jd', placeholder: 'jds/acme.md', help: 'Relative to your data folder. Default: the skills in your CV.' },
      { name: 'skills', label: 'Or: list the skills', kind: 'string', flag: '--skills', placeholder: 'Node.js, PostgreSQL, Docker' },
      { name: 'repo', label: 'Only these repositories', kind: 'string', flag: '--repo', placeholder: 'owner/a, owner/b' },
      { name: 'maxRepos', label: 'How many repositories at most', kind: 'number', flag: '--max-repos', placeholder: '30' },
    ],
  },

  // ---- intake ----
  {
    id: 'intake-scan', script: 'intake.mjs', title: 'Scan your source documents', group: 'cv', output: 'json', writes: false,
    description: 'Lists what is in documents/ and whether each file holds anything new since it was last imported. Creates the empty intake folders the first time.',
    params: [],
  },
  {
    id: 'intake-text', script: 'intake.mjs', title: 'Read the text of a source document', group: 'cv', output: 'text', writes: false,
    description: 'The text career-ops can extract from one file in documents/. PDFs need a text layer.',
    params: [{ name: 'path', label: 'File', kind: 'string', flag: '--text', required: true, placeholder: 'cv/master-cv.pdf', help: 'Relative to documents/, as the scan lists it.' }],
  },
  {
    id: 'intake-diff', script: 'intake.mjs', title: 'What changed in a source document', group: 'cv', output: 'text', writes: false,
    description: 'The lines that changed in one source document since it was last imported.',
    params: [{ name: 'path', label: 'File', kind: 'string', flag: '--diff', required: true, placeholder: 'cv/master-cv.pdf', help: 'Relative to documents/, as the scan lists it.' }],
  },
  {
    id: 'intake-commit', script: 'intake.mjs', title: 'Mark source documents as imported', group: 'cv', output: 'text', writes: true,
    writesWhat: 'data/intake-state.json and a text snapshot of each file in data/intake-snapshots/',
    description: 'Records that you have taken what you want from these documents, so the next scan only shows new material. Run it only after you merged their facts.',
    baseArgs: ['--commit'],
    params: [
      { name: 'paths', label: 'Files', kind: 'list', placeholder: 'cv/master-cv.pdf', help: 'One per line, relative to documents/.' },
      { name: 'all', label: 'Every file with new material', kind: 'flag', flag: '--all' },
    ],
  },

  // ---- voice ----
  {
    id: 'writing-profile', script: 'writing-profile.mjs', title: 'Measure how you write', group: 'cv', output: 'text', writes: true,
    writesWhat: 'data/writing-profile.json (rebuilt from the files in writing-samples/)',
    description: 'Counts a few plain habits in your writing samples: sentence length, contractions, how often you say "I". Cover letters are compared with these numbers. Nothing leaves your computer.',
    params: [],
  },
  {
    id: 'writing-profile-check', script: 'writing-profile.mjs', title: 'Compare a text with your writing', group: 'cv', output: 'text', writes: false,
    description: 'Says whether a text sits inside the range of your own writing samples.',
    params: [{ name: 'text', label: 'Text to check', kind: 'text', flag: '--check', required: true, help: 'At least 120 words, or it is too short to tell.' }],
  },
];
