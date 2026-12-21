// Every documented setting of config/profile.yml, as form fields.
// Labels and help text follow the comments in career-ops' config/profile.example.yml.
import type { ConfigPayload } from './api.ts';
import type { TabDef } from './form.tsx';
import type { Choice } from './controls.tsx';

const CV_SECTIONS: Choice[] = ['summary', 'competencies', 'experience', 'projects', 'education', 'certifications', 'awards', 'skills'].map((v) => ({
  value: v,
  label: v[0].toUpperCase() + v.slice(1),
}));

const LANGUAGES = ['en', 'es', 'de', 'fr', 'pt', 'it', 'nl', 'pl', 'da', 'tr', 'ru', 'uk', 'ar', 'hi', 'ja', 'ko', 'zh-CN', 'zh-TW', 'id', 'vi'];

const breakOptions: Choice[] = [
  { value: 'avoid', label: 'Keep whole (avoid)' },
  { value: 'auto', label: 'Allow splitting (auto)' },
];

export function profileTabs(cfg: ConfigPayload): TabDef[] {
  // A market folder career-ops ships without a name this app knows is shown by its folder alone.
  const markets: Choice[] = (cfg.extra.markets ?? []).map((m: any) => ({ value: m.dir, label: String(m.dir).endsWith(`/${m.label}`) ? m.dir : `${m.label} — ${m.dir}` }));
  const cvTemplates: Choice[] = (cfg.extra.cvTemplates ?? []).map((name: string) => ({
    value: name,
    label: (cfg.extra.ownCvTemplates ?? []).includes(name) ? `${name} (yours)` : name,
  }));
  const coverTemplates: Choice[] = (cfg.extra.coverTemplates ?? []).map((name: string) => ({ value: name, label: name }));

  return [
    {
      id: 'identity',
      label: 'Identity',
      sections: [
        {
          title: 'Who you are',
          description: 'Printed on every CV, cover letter and application email.',
          fields: [
            { kind: 'text', path: ['candidate', 'full_name'], label: 'Full name' },
            { kind: 'text', path: ['candidate', 'title'], label: 'Headline', placeholder: 'Senior Backend Engineer', help: 'Shown under your name on the CV. Tailor it to the job title when your real level supports it; never inflate. Empty means no headline.' },
            { kind: 'text', input: 'email', path: ['candidate', 'email'], label: 'Email' },
            { kind: 'text', input: 'tel', path: ['candidate', 'phone'], label: 'Phone' },
            { kind: 'text', path: ['candidate', 'location'], label: 'Location', placeholder: 'San Francisco, CA' },
            { kind: 'number', path: ['candidate', 'years_of_experience'], label: 'Years of professional experience', min: 0, max: 60, step: 0.5, help: 'Only used by the scanner\'s experience filter, which compares it with the minimum each posting states.' },
            { kind: 'chips', path: ['candidate', 'alternate_emails'], label: 'Other email addresses that are also you', placeholder: 'jane@previous-employer.example', help: 'So follow-up suggestions never list your own address as somebody to chase.' },
          ],
        },
        {
          title: 'Links',
          fields: [
            { kind: 'text', path: ['candidate', 'linkedin'], label: 'LinkedIn', placeholder: 'linkedin.com/in/you' },
            { kind: 'text', path: ['candidate', 'portfolio_url'], label: 'Portfolio or website', placeholder: 'https://you.dev' },
            { kind: 'text', path: ['candidate', 'github'], label: 'GitHub', placeholder: 'github.com/you' },
            { kind: 'text', path: ['candidate', 'twitter'], label: 'X / Twitter', placeholder: 'https://x.com/you' },
            { kind: 'text', path: ['candidate', 'wechat'], label: 'WeChat', keepEmpty: true, help: 'Used in email contact blocks in markets where WeChat is an expected recruiting channel.' },
          ],
        },
        {
          title: 'Photo',
          description: 'Leave empty for no photo. US/UK and many other markets penalize photos, so no photo is the default; set one only for markets where it is expected (Germany, Austria, Switzerland).',
          fields: [
            { kind: 'text', path: ['candidate', 'photo'], label: 'Photo file or data URL', keepEmpty: true, placeholder: 'data/photo.jpg', help: 'A local file path or a data: URL. The PDF renderer inlines local images.' },
            { kind: 'enum', path: ['candidate', 'photo_style'], label: 'Photo framing', fallback: 'rounded', options: [{ value: 'rounded', label: 'Rounded corners' }, { value: 'circle', label: 'Circle' }, { value: 'square', label: 'Square' }] },
          ],
        },
      ],
    },
    {
      id: 'roles',
      label: 'Target roles',
      sections: [
        {
          title: 'North Star roles',
          description: 'What you are optimizing for. Evaluations and the pre-score gate read these.',
          fields: [
            { kind: 'chips', path: ['target_roles', 'primary'], label: 'Primary roles', placeholder: 'Senior AI Engineer' },
          ],
        },
        {
          title: 'Archetypes',
          description: 'Kinds of role you would take, with how well each fits. Primary = dream role, secondary = good fit, adjacent = stretch. The longer narrative for each lives in Targeting & narrative.',
          fields: [
            {
              kind: 'rows', path: ['target_roles', 'archetypes'], label: 'Archetypes', addLabel: 'Add an archetype',
              columns: [
                { key: 'name', label: 'Name', required: true, placeholder: 'AI/ML Engineer', width: '1.4fr' },
                { key: 'level', label: 'Level', placeholder: 'Senior/Staff' },
                { key: 'fit', label: 'Fit', kind: 'enum', width: '160px', options: [{ value: 'primary', label: 'Primary' }, { value: 'secondary', label: 'Secondary' }, { value: 'adjacent', label: 'Adjacent' }] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'narrative',
      label: 'Narrative',
      sections: [
        {
          title: 'Your story',
          fields: [
            { kind: 'text', path: ['narrative', 'headline'], label: 'Professional headline (one line)', wide: true, placeholder: 'ML Engineer turned AI product builder' },
            { kind: 'textarea', path: ['narrative', 'exit_story'], label: 'Exit story', help: 'What makes you unique, and why you are looking now.' },
            { kind: 'chips', stack: true, path: ['narrative', 'superpowers'], label: 'Superpowers (your top 3 to 5)', placeholder: 'End-to-end ML pipelines' },
          ],
        },
        {
          title: 'Proof points',
          description: 'Projects, articles and case studies with measurable impact. Only what is written here (and in your CV and proof-points file) is ever claimed in your name.',
          fields: [
            {
              kind: 'rows', path: ['narrative', 'proof_points'], label: 'Proof points', addLabel: 'Add a proof point',
              columns: [
                { key: 'name', label: 'Name', required: true, placeholder: 'Project Alpha' },
                { key: 'url', label: 'Link', placeholder: 'https://…', width: '1.3fr' },
                { key: 'hero_metric', label: 'Headline result', placeholder: 'Reduced inference latency 40%', width: '1.3fr' },
              ],
            },
          ],
        },
        {
          title: 'Demo or dashboard',
          description: 'Optional: a live demo reviewers can open, with the access code if it needs one.',
          fields: [
            { kind: 'text', path: ['narrative', 'dashboard', 'url'], label: 'Demo link', placeholder: 'https://you.dev/demo' },
            { kind: 'text', path: ['narrative', 'dashboard', 'password'], label: 'Access code', help: 'Stored as plain text in your profile file.' },
          ],
        },
      ],
    },
    {
      id: 'compensation',
      label: 'Compensation',
      sections: [
        {
          title: 'What you are aiming for',
          fields: [
            { kind: 'text', path: ['compensation', 'target_range'], label: 'Target total compensation', placeholder: '$150K-200K' },
            { kind: 'text', path: ['compensation', 'currency'], label: 'Currency', placeholder: 'USD', suggestions: ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'CHF', 'JPY'] },
            { kind: 'text', path: ['compensation', 'minimum'], label: 'Walk-away number', placeholder: '$120K' },
            { kind: 'text', path: ['compensation', 'location_flexibility'], label: 'Location flexibility', placeholder: 'Remote preferred, 1 week/month on-site possible' },
          ],
        },
        {
          title: 'Your current package',
          description: 'Optional. Used when an offer is compared all-in (base, bonus, retirement match, time off). A figure you leave out is left out of the sum, never assumed.',
          fields: [
            { kind: 'number', path: ['compensation', 'current', 'base'], label: 'Base salary (per year)', min: 0 },
            { kind: 'number', path: ['compensation', 'current', 'bonus_pct'], label: 'Bonus (% of base)', min: 0, max: 500 },
            { kind: 'number', path: ['compensation', 'current', 'match_pct'], label: 'Retirement match (%)', min: 0, max: 100 },
            { kind: 'number', path: ['compensation', 'current', 'pto_days'], label: 'Paid days off per year', min: 0, max: 366 },
            { kind: 'number', path: ['compensation', 'current', 'commute_days'], label: 'Commute days per week', min: 0, max: 7 },
            { kind: 'number', path: ['compensation', 'match_baseline_pct'], label: 'Flag a retirement match below (%)', min: 0, max: 100, help: 'Defaults to your current match.' },
          ],
        },
      ],
    },
    {
      id: 'location',
      label: 'Location & visa',
      sections: [
        {
          title: 'Where you are',
          fields: [
            { kind: 'text', path: ['location', 'country'], label: 'Country', placeholder: 'United States' },
            { kind: 'text', path: ['location', 'city'], label: 'City' },
            { kind: 'text', path: ['location', 'timezone'], label: 'Time zone', placeholder: 'PST' },
            { kind: 'text', path: ['location', 'onsite_availability'], label: 'On-site availability for remote roles abroad', placeholder: '1 week/month in any city' },
          ],
        },
        {
          title: 'Work authorization',
          description: 'Drives the work-authorization check in every evaluation. A posting that says it will not sponsor is a hard blocker when you need sponsorship.',
          fields: [
            { kind: 'text', path: ['location', 'visa_status'], label: 'Visa status, in your words', placeholder: 'No sponsorship needed', wide: true },
            { kind: 'chips', path: ['location', 'authorized_in'], label: 'Countries or regions where you may already work', placeholder: 'United States', keepEmpty: true },
            { kind: 'bool', path: ['location', 'needs_sponsorship'], label: 'I need visa sponsorship outside those places', fallback: false },
            {
              kind: 'enum', path: ['sg', 'work_status'], label: 'Singapore work status', fallback: 'foreign',
              help: 'Only read by the Singapore market mode.',
              options: [{ value: 'citizen', label: 'Citizen' }, { value: 'pr', label: 'Permanent resident' }, { value: 'pass-holder', label: 'Pass holder' }, { value: 'foreign', label: 'Foreign (needs an Employment Pass)' }],
            },
            {
              kind: 'bool', path: ['disability', 'br_pcd_quota_eligible'], label: 'Eligible for Brazil\'s disability hiring quota (PcD)', fallback: false,
              help: 'Discloses nothing by itself: it only lets an evaluation notice a posting that already advertises a quota-designated opening. Disclosure on a form is always your own decision, per application.',
            },
          ],
        },
      ],
    },
    {
      id: 'language',
      label: 'Language',
      sections: [
        {
          title: 'Output language',
          description: 'The language reports, notes, PDFs, cover letters, outreach and form answers are written in. Separate from the market below.',
          fields: [
            { kind: 'text', path: ['language', 'output'], label: 'Language code', placeholder: 'en', suggestions: LANGUAGES, help: 'An ISO code such as en, de or zh-CN (zh-CN also switches on Chinese PDF typography). English when empty.', check: (v) => (String(v).trim().length > 64 ? 'At most 64 characters.' : null) },
          ],
        },
        {
          title: 'Market rules and vocabulary',
          description: 'Which market\'s hiring concepts apply (for example 13th salary and notice periods for DACH). Choose one, or several only if you are genuinely running parallel campaigns in more than one market: the first is primary and supplies the evaluation rules, and each posting is matched to a market by its own signals (employer jurisdiction, currency, benefits vocabulary), never by its language alone.',
          fields: [
            { kind: 'multi', ordered: true, scalarWhenSingle: true, wide: true, path: ['language', 'modes_dir'], label: 'Markets', options: markets, firstLabel: 'primary', help: 'Leave empty for the default global rules.' },
          ],
        },
      ],
    },
    {
      id: 'documents',
      label: 'CV & documents',
      sections: [
        {
          title: 'CV',
          fields: [
            { kind: 'enum', path: ['page_format'], label: 'Paper size for every PDF', fallback: 'letter', options: [{ value: 'letter', label: 'US Letter' }, { value: 'a4', label: 'A4' }, { value: 'auto', label: 'Auto: by the employer\'s country' }], help: 'One setting for the CV and the cover letter, so they cannot disagree.' },
            { kind: 'enum', path: ['cv', 'output_format'], label: 'CV format', fallback: 'html', options: [{ value: 'html', label: 'Styled PDF (HTML)' }, { value: 'latex', label: 'LaTeX / Overleaf' }, { value: 'text', label: 'Markdown text, no PDF' }] },
            { kind: 'enum', path: ['cv', 'template'], label: 'CV template', options: cvTemplates, help: 'Empty uses the built-in template. Your own templates live in data/templates/ as cv-template.<name>.html.' },
            { kind: 'number', path: ['cv', 'max_pages'], label: 'Page budget', min: 1, max: 10, integer: true, fallback: 2, help: 'Students and early-career candidates usually want 1.' },
            { kind: 'bool', path: ['cv', 'strict_pages'], label: 'Fail a CV that runs over the page budget', fallback: false, help: 'Off: an over-long CV is kept as a draft with a warning.' },
            { kind: 'bool', path: ['cv', 'upload_copy'], label: 'Also write a recruiter-named copy', fallback: false, help: 'Every CV render also writes output/upload/…/First-Last-Role-CV.pdf, for CVs you attach by hand.' },
            { kind: 'multi', ordered: true, wide: true, path: ['cv', 'sections'], label: 'Section order (styled PDF only)', options: CV_SECTIONS, help: 'Sections you name are placed, in this order, into the slots they already occupy; the ones you leave out stay where the template puts them. Moving a section past its neighbours is a rotation, so name the ones it displaces too.' },
            { kind: 'chips', stack: true, path: ['cv', 'locked_sections'], label: 'Sections the AI must never remove, shorten or paraphrase', placeholder: 'Open Source Contributions' },
            { kind: 'text', path: ['cv', 'canva_resume_design_id'], label: 'Canva design ID', placeholder: 'DAxxxxxxxxx', help: 'For a visual CV through Canva: the 11-character ID in the design\'s address.' },
            { kind: 'text', path: ['latex', 'source'], label: 'Your own LaTeX CV file', placeholder: 'resume.tex', help: 'Only for tailoring a hand-tuned .tex in place. Your CV stays the source of truth for evaluations.' },
          ],
        },
        {
          title: 'Look of the PDFs',
          description: 'Each value overrides the template\'s own. Leave a field empty to keep the built-in look.',
          fields: [
            { kind: 'text', path: ['style', 'accent_color'], label: 'Accent colour', placeholder: '#2563eb', help: 'Section headings, competency tags, project badges.' },
            { kind: 'text', path: ['style', 'secondary_color'], label: 'Secondary colour', placeholder: '#111827', help: 'Company and institution names.' },
            { kind: 'text', path: ['style', 'font_family'], label: 'Font', placeholder: 'Outfit, Inter, sans-serif' },
            { kind: 'text', path: ['style', 'font_size'], label: 'Base text size', placeholder: '10pt' },
            { kind: 'text', path: ['style', 'margin'], label: 'Page margin', placeholder: '0.5in' },
            { kind: 'enum', path: ['style', 'job_break_inside'], label: 'A role across a page break', options: breakOptions },
            { kind: 'enum', path: ['style', 'project_break_inside'], label: 'A project across a page break', options: breakOptions },
          ],
        },
        {
          title: 'Cover letters',
          fields: [
            { kind: 'number', path: ['cover_letter', 'notice_period_days'], label: 'Notice period (calendar days)', min: 0, max: 730, integer: true, help: 'Offered as the default when a posting asks for an immediate start; you confirm it before it appears in a letter.' },
            { kind: 'enum', path: ['cover_letter', 'template'], label: 'Cover letter template', options: coverTemplates, allowOther: true, help: 'Empty uses the built-in template.' },
            { kind: 'text', path: ['cover_letter', 'primary_domain'], label: 'Your current domain', placeholder: 'fintech', wide: true, help: 'Plain words. Used to notice a domain gap between you and the posting.' },
          ],
        },
        {
          title: 'Application emails and outreach',
          fields: [
            { kind: 'bool', path: ['application_email', 'include_contact_block'], label: 'Add a contact block to application emails' },
            { kind: 'bool', path: ['application_email', 'include_attachment_checklist'], label: 'Add an attachment checklist' },
            { kind: 'text', path: ['application_email', 'default_sender_note'], label: 'Wording instead of your email address', placeholder: 'the email used to send this message' },
            { kind: 'text', path: ['application_email', 'signature_name'], label: 'Signature name' },
            { kind: 'enum', path: ['contact_preferences', 'preferred_channel'], label: 'How you prefer to be reached', fallback: 'either', options: [{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Phone' }, { value: 'either', label: 'Either' }] },
            { kind: 'text', path: ['contact_preferences', 'note'], label: 'Note shown near your contact details', placeholder: 'Screens unknown numbers: please email first' },
            { kind: 'number', path: ['outreach', 'greeting_max_chars'], label: 'Length limit of a first-touch greeting', min: 20, max: 5000, integer: true, fallback: 150 },
            { kind: 'text', path: ['proposals', 'output_dir'], label: 'Folder for proposal drafts', placeholder: 'proposals' },
            { kind: 'chips', path: ['apply', 'handoff_hosts'], label: 'Sites you sign in to yourself', placeholder: 'linkedin.com', help: 'Application forms behind your own login. For these the app shows the link, the CV and the answers for you to use in your own browser. A site also covers its subdomains.' },
          ],
        },
        {
          title: 'AI-use disclosure',
          description: 'An optional closing note for cover letters, application emails and suitable free-text form fields. Switch it on only if the statement reflects how you work.',
          fields: [
            { kind: 'bool', path: ['ai_disclosure', 'enabled'], label: 'Add the disclosure', fallback: false },
            { kind: 'bool', path: ['ai_disclosure', 'include_repo_link'], label: 'Link to career-ops in it', fallback: false },
            { kind: 'textarea', path: ['ai_disclosure', 'wording'], label: 'Your own wording', rows: 2, help: 'Empty uses the standard wording.' },
          ],
        },
      ],
    },
    {
      id: 'workflow',
      label: 'Workflow',
      sections: [
        {
          title: 'How much to spend per evaluation',
          fields: [
            {
              kind: 'choice', path: ['spend_tier'], label: 'Spend tier', fallback: 'standard',
              options: [
                { value: 'economy', label: 'Economy', description: 'The cheapest, fastest model with no extended thinking. Best for working through many postings quickly.' },
                { value: 'standard', label: 'Standard', description: 'A balanced model with no extended thinking. The sensible default.' },
                { value: 'premium', label: 'Premium', description: 'The most capable model with extended thinking. Best for the offers you really care about.' },
              ],
            },
          ],
        },
        {
          title: 'Pipeline gates',
          description: 'Cheap first passes that keep full evaluations for the postings worth them.',
          fields: [
            { kind: 'number', path: ['auto_pdf_score_threshold'], label: 'Make a tailored CV automatically from score', min: 0, max: 5, step: 0.1, fallback: '3.0', help: 'A PDF takes 30 to 60 seconds, and most postings never become applications. 0 makes one for every posting.' },
            { kind: 'number', path: ['pipeline', 'triage_threshold'], label: 'Triage score needed for a full evaluation', min: 0, max: 5, step: 0.1, fallback: 3.5, help: 'Between 3.0 and this, a role is shown to you as marginal; below 3.0 it is filtered silently.' },
            { kind: 'number', path: ['pipeline', 'triage_min_urls'], label: 'Skip triage for batches smaller than', min: 0, max: 1000, integer: true, fallback: 5 },
            { kind: 'bool', path: ['pipeline', 'prescore', 'enabled'], label: 'Zero-cost pre-score gate', fallback: false, help: 'Scores a posting from its title, must-haves and stated pay with no AI at all, before triage. Every skip is logged and reviewable.' },
            { kind: 'number', path: ['pipeline', 'prescore', 'gate_threshold'], label: 'Pre-score needed to proceed', min: 0, max: 5, step: 0.1, fallback: '3.0' },
          ],
        },
        {
          title: 'Reading job pages',
          fields: [
            { kind: 'enum', path: ['scan', 'extractor'], label: 'How job pages are read', fallback: 'mcp', options: [{ value: 'mcp', label: 'Browser tool (works out of the box)' }, { value: 'cli', label: 'Headless extractor (2 to 5 times fewer tokens)' }], help: 'If the extractor is not available the browser tool is used silently.' },
            { kind: 'number', path: ['scan', 'timeout_seconds'], label: 'Time budget of a web scan (seconds)', min: 10, max: 3600, integer: true, fallback: 230 },
            { kind: 'enum', path: ['session_title'], label: 'Name AI sessions after the posting', fallback: 'auto', options: [{ value: 'auto', label: 'Yes (auto)' }, { value: 'off', label: 'No, keep my own titles' }] },
          ],
        },
        {
          title: 'Follow-ups',
          fields: [
            { kind: 'bool', path: ['follow_ups', 'enabled'], label: 'Schedule follow-ups', fallback: true, help: 'Off: no follow-up dates are scheduled or computed.' },
            { kind: 'bool', path: ['followup_cadence', 'interview_followups'], label: 'Include applications that are in interviews', fallback: true },
            { kind: 'number', path: ['followup_cadence', 'applied_first_days'], label: 'First follow-up after applying (days)', min: 0, max: 365, integer: true, fallback: 7 },
            { kind: 'number', path: ['followup_cadence', 'applied_subsequent_days'], label: 'Then every (days)', min: 0, max: 365, integer: true, fallback: 7 },
            { kind: 'number', path: ['followup_cadence', 'applied_max_followups'], label: 'At most this many follow-ups', min: 0, max: 20, integer: true, fallback: 2 },
            { kind: 'number', path: ['followup_cadence', 'responded_initial_days'], label: 'After a reply, first nudge (days)', min: 0, max: 365, integer: true, fallback: 1 },
            { kind: 'number', path: ['followup_cadence', 'responded_subsequent_days'], label: 'After a reply, then every (days)', min: 0, max: 365, integer: true, fallback: 3 },
            { kind: 'number', path: ['followup_cadence', 'interview_thankyou_days'], label: 'Thank-you note after an interview (days)', min: 0, max: 30, integer: true, fallback: 1 },
            { kind: 'number', path: ['rejection_latency', 'courtesy_days'], label: 'Silence after an interview counts as a bad sign from (days)', min: 1, max: 365, integer: true, fallback: 30 },
          ],
        },
        {
          title: 'Culture screen',
          description: 'What you actively look for in a team. With no criteria, culture is scored on judgement alone.',
          fields: [
            { kind: 'chips', stack: true, path: ['culture_screen', 'require'], label: 'What you look for', placeholder: 'Async-first communication, low meeting overhead' },
            { kind: 'bool', path: ['culture_screen', 'deprioritize_if_absent'], label: 'Cap the culture score at 2/5 when a posting shows no evidence', fallback: false, help: 'Off: missing evidence is a neutral 3/5.' },
          ],
        },
        {
          title: 'GitHub evidence',
          description: 'For the CV-expansion workflow, which reads your pull-request and commit metadata through your GitHub login. Source code and commit messages are never read.',
          fields: [
            { kind: 'chips', path: ['github_evidence', 'private_allowlist'], label: 'Private repositories it may describe', placeholder: 'owner/repo', help: 'Other private repositories appear by name and counts only.', check: (v: string[]) => (v.some((r) => !/^[^/\s]+\/[^/\s]+$/.test(r)) ? 'Write each one as owner/repo.' : null) },
            { kind: 'bool', path: ['github_evidence', 'read_readmes'], label: 'Read the READMEs of those repositories', fallback: false },
            { kind: 'bool', path: ['github_evidence', 'skip_document_listing'], label: 'Do not list document file names', fallback: false },
            { kind: 'bool', path: ['evidence_freshness', 'enabled'], label: 'Warn when the evidence is stale', fallback: false, help: 'Adds one line to evaluations; never changes a score.' },
            { kind: 'number', path: ['evidence_freshness', 'min_new_merged_prs'], label: 'Stale after this many newly merged pull requests', min: 1, max: 1000, integer: true, fallback: 5 },
            { kind: 'number', path: ['evidence_freshness', 'max_age_days'], label: 'Or once the last scan is older than (days)', min: 1, max: 3650, integer: true, fallback: 30 },
            { kind: 'number', path: ['table_freshness', 'max_age_months'], label: 'Re-check market data tables after (months)', min: 1, max: 120, integer: true, fallback: 12 },
          ],
        },
      ],
    },
  ];
}

export const PROFILE_NOTES: Record<string, string> = {
  cover_letter: 'languages you are learning, with the sentence to add per country',
  re_apply_windows: 'cool-down windows per company before applying again',
  narrative: 'extra narrative keys',
};
