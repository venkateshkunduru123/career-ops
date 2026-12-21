// Every career-ops AI mode, described once so the UI can offer a launcher for
// each. A mode is a Markdown prompt under <code root>/modes/ that an agent CLI
// follows; this registry only says what to ask the person for and what the
// run is allowed to do.
//
// Scope is the LEAST the mode needs: a mode that only produces text the
// person reads gets no write access.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { codeRoot } from '../paths.ts';
import type { ModeDef, ModeInput } from '../../../shared/types.ts';

const url: ModeInput = { name: 'url', label: 'Job posting URL', kind: 'url', placeholder: 'https://…' };
const jd: ModeInput = { name: 'jd', label: 'Job description text', kind: 'text', help: 'Paste the posting text if you have no URL, or if the page needs a login.' };
const report: ModeInput = { name: 'report', label: 'Report number', kind: 'report', placeholder: 'e.g. 012', help: 'The evaluation report this is for.' };
const company: ModeInput = { name: 'company', label: 'Company', kind: 'string' };
const role: ModeInput = { name: 'role', label: 'Role', kind: 'string' };
const notes: ModeInput = { name: 'notes', label: 'Details', kind: 'text' };
const req = (input: ModeInput): ModeInput => ({ ...input, required: true });

const ALL_MODES: ModeDef[] = [
  // ---- evaluate ----
  {
    id: 'auto-pipeline', title: 'Evaluate a posting (full pipeline)', group: 'evaluate', file: 'auto-pipeline.md', scope: 'write',
    description: 'Paste a URL or job text: full A–G evaluation, saved report, tailored CV PDF and a tracker row.',
    inputs: [url, jd],
    note: 'At least one of the URL or the job description text is provided above.',
  },
  {
    id: 'oferta', title: 'Evaluate an offer (report only)', group: 'evaluate', file: 'oferta.md', scope: 'write',
    description: 'Full A–G evaluation with posting-legitimacy check. Saves the report and a tracker addition, no PDF.',
    inputs: [url, jd],
  },
  {
    id: 'ofertas', title: 'Compare offers', group: 'evaluate', file: 'ofertas.md', scope: 'research',
    description: 'Side-by-side comparison and ranking of several evaluated roles.',
    inputs: [{ name: 'which', label: 'Roles to compare', kind: 'text', required: true, placeholder: 'Report numbers, companies or URLs, one per line' }],
  },
  {
    id: 'triage', title: 'Triage the inbox', group: 'evaluate', file: 'triage.md', scope: 'write',
    description: 'Fast first-pass score of pending inbox items so only the promising ones get a full evaluation.',
    inputs: [{ ...notes, label: 'Limit or focus (optional)' }],
  },
  {
    id: 'pipeline', title: 'Process the inbox', group: 'evaluate', file: 'pipeline.md', scope: 'write',
    description: 'Works through pending URLs in data/pipeline.md: evaluates each, writes reports, updates the tracker.',
    inputs: [{ ...notes, label: 'Limit or focus (optional)', placeholder: 'e.g. only the first 3 items' }],
  },
  {
    id: 'batch', title: 'Batch evaluation', group: 'evaluate', file: 'batch.md', scope: 'write',
    description: 'Mass-processes many postings. Prefer "Process the inbox" with a limit unless you really need volume.',
    inputs: [notes],
  },
  {
    id: 'capture', title: 'Capture a posting', group: 'evaluate', file: 'capture.md', scope: 'write',
    description: 'Records a posting in the inbox without evaluating it.',
    inputs: [url, jd],
  },
  {
    id: 'scan', title: 'Scan with web search', group: 'evaluate', file: 'scan.md', scope: 'write',
    description: 'Agent-driven discovery on top of the zero-token scanner: runs your search queries and adds matches to the inbox.',
    inputs: [{ ...notes, label: 'Focus (optional)' }],
  },
  {
    id: 'discover', title: 'Find company job boards', group: 'evaluate', file: 'discover.md', scope: 'write',
    description: 'Turns a list of company names into scannable ATS boards and proposes portals.yml entries.',
    inputs: [{ name: 'companies', label: 'Company names', kind: 'text', required: true, placeholder: 'One per line' }],
  },

  // ---- documents ----
  {
    id: 'pdf', title: 'Tailored CV (PDF)', group: 'documents', file: 'pdf.md', scope: 'write',
    description: 'Builds an ATS-optimized CV tailored to one evaluated role and renders it to PDF.',
    inputs: [report, url, { name: 'options', label: 'Options', kind: 'string', placeholder: '--ats, --hm-audit (optional)' }],
  },
  {
    id: 'cover', title: 'Cover letter', group: 'documents', file: 'cover.md', scope: 'write',
    description: 'Drafts a cover letter for an evaluated role from your CV, proof points and voice rules.',
    inputs: [report, url],
  },
  {
    id: 'text', title: 'Tailored CV (Markdown)', group: 'documents', file: 'text.md', scope: 'research',
    description: 'A tailored CV as Markdown, to paste into your own template or editor.',
    inputs: [report, url],
  },
  {
    id: 'latex', title: 'CV for LaTeX / Overleaf', group: 'documents', file: 'latex.md', scope: 'write',
    description: 'Exports a tailored CV through the LaTeX template.',
    inputs: [report, url],
  },
  {
    id: 'latex-tex', title: 'Tailor your own .tex CV', group: 'documents', file: 'latex-tex.md', scope: 'write',
    description: 'Tailors a LaTeX CV you maintain yourself, in place.',
    inputs: [report, notes],
  },
  {
    id: 'ats', title: 'ATS check', group: 'documents', file: 'ats.md', scope: 'write',
    description: 'Checks a generated CV for ATS parseability and lists issues.',
    inputs: [report, { ...notes, label: 'Which CV (optional)' }],
  },
  {
    id: 'proposal', title: 'Job proposal draft', group: 'documents', file: 'proposal.md', scope: 'write',
    description: 'Drafts a proposal document for a role or client.',
    inputs: [report, notes],
  },

  // ---- apply ----
  {
    id: 'apply', title: 'Application assistant', group: 'apply', file: 'apply.md', scope: 'write', conversational: true,
    description: 'Drafts answers to an application form from your evaluation. Never submits: you paste the questions and send it yourself.',
    inputs: [report, url, { name: 'questions', label: 'Form questions', kind: 'text', help: 'Paste the questions from the application form.' }],
    note: 'No browser automation is available in this run. Work from the pasted form questions; if none were given, ask the person to paste them.',
  },
  {
    id: 'email', title: 'Application email', group: 'apply', file: 'email.md', scope: 'research',
    description: 'Draft-only subject, body, attachment checklist and contact block for a formal application email.',
    inputs: [report, url],
  },
  {
    id: 'followup', title: 'Follow-ups', group: 'apply', file: 'followup.md', scope: 'write',
    description: 'Works out which applications are due a follow-up and drafts the messages.',
    inputs: [{ ...notes, label: 'Focus (optional)' }],
  },
  {
    id: 'reply-watch', title: 'Classify replies', group: 'apply', file: 'reply-watch.md', scope: 'write', conversational: true,
    description: 'Classifies employer replies, matches them to applications and proposes tracker updates for you to confirm.',
    inputs: [{ name: 'reply', label: 'Reply email (optional)', kind: 'text', help: 'Paste an email to classify, or leave empty to work from saved candidates.' }],
  },
  {
    id: 'outcome', title: 'Record an outcome', group: 'apply', file: 'outcome.md', scope: 'write', conversational: true,
    description: 'Records how an application ended, archives the artifacts you sent and syncs the tracker.',
    inputs: [
      { name: 'which', label: 'Application', kind: 'string', required: true, placeholder: 'Report number, tracker # or company' },
      { name: 'outcome', label: 'Outcome', kind: 'enum', options: ['', 'applied', 'responded', 'interview', 'offer_received', 'accepted', 'hired', 'rejected', 'withdrawn', 'ghosted'] },
      { ...notes, label: 'Notes or feedback' },
    ],
  },
  {
    id: 'offer-prep', title: 'Understand an offer', group: 'apply', file: 'offer-prep.md', scope: 'write', conversational: true,
    description: 'Walks through an offer or contract clause by clause with neutral tags and a list of questions for a lawyer.',
    inputs: [{ name: 'offer', label: 'Offer or contract text', kind: 'text', help: 'Paste the text, or leave empty if the file is already in data/offers/.' }, company],
  },

  // ---- interview ----
  {
    id: 'interview-prep', title: 'Interview prep', group: 'interview', file: 'interview-prep.md', scope: 'write',
    description: 'Company-specific interview intelligence: process, likely questions, your best stories mapped to them.',
    inputs: [req(company), role, report],
  },
  {
    id: 'interview-plan', title: 'Prep plan', group: 'interview', file: 'interview/plan.md', scope: 'write',
    description: 'A time-blocked preparation plan for an upcoming interview.',
    inputs: [req(company), role, { name: 'when', label: 'Interview date and time', kind: 'string', placeholder: '2027-01-12 14:00' }, notes],
  },
  {
    id: 'interview-practice', title: 'Practice interview', group: 'interview', file: 'interview/practice.md', scope: 'write', conversational: true,
    description: 'Asks practice questions one at a time and gives feedback on your answers.',
    inputs: [company, role, { name: 'round', label: 'Round', kind: 'enum', options: ['', 'screen', 'hiring-manager', 'technical', 'system-design', 'behavioral', 'onsite', 'final'] }],
  },
  {
    id: 'interview-debrief', title: 'Interview debrief', group: 'interview', file: 'interview/debrief.md', scope: 'write', conversational: true,
    description: 'Captures what happened in a real interview and closes the gaps it exposed.',
    inputs: [req(company), role, { ...notes, label: 'What happened' }],
  },
  {
    id: 'interview-redflag', title: 'Company red flags', group: 'interview', file: 'interview-redflag.md', scope: 'research',
    description: 'Red-flag analysis of a company from what you observed in the process.',
    inputs: [req(company), notes],
  },

  // ---- network ----
  {
    id: 'contacto', title: 'LinkedIn outreach', group: 'network', file: 'contacto.md', scope: 'write', conversational: true,
    description: 'Finds the hiring manager, recruiter or team peers and drafts a connection message within LinkedIn\'s limit.',
    inputs: [req(company), role, report],
  },
  {
    id: 'gambit', title: 'Create-a-role pitch', group: 'network', file: 'gambit.md', scope: 'research',
    description: 'Builds a pitch for a role that does not exist yet at a company you want.',
    inputs: [req(company), notes],
  },

  // ---- research ----
  {
    id: 'deep', title: 'Company research', group: 'research', file: 'deep.md', scope: 'research',
    description: 'Six-axis research: AI strategy, recent moves, engineering culture, likely challenges, competitors, your angle.',
    inputs: [req(company), role],
  },
  {
    id: 'training', title: 'Evaluate a course or cert', group: 'research', file: 'training.md', scope: 'research',
    description: 'Is this course or certification worth your time for the roles you target?',
    inputs: [{ name: 'course', label: 'Course or certification', kind: 'text', required: true }],
  },
  {
    id: 'project', title: 'Evaluate a portfolio project', group: 'research', file: 'project.md', scope: 'research',
    description: 'Judges a project idea for how much it would strengthen your applications.',
    inputs: [{ name: 'project', label: 'Project', kind: 'text', required: true }],
  },
  {
    id: 'ideas', title: 'Project ideas from a JD', group: 'research', file: 'ideas.md', scope: 'research',
    description: 'Suggests projects that would close the skill gaps a posting exposes.',
    inputs: [report, url, jd],
  },
  {
    id: 'titles', title: 'Adjacent job titles', group: 'research', file: 'titles.md', scope: 'research',
    description: 'Suggests neighbouring titles from your CV to widen the search.',
    inputs: [],
  },

  // ---- profile ----
  {
    id: 'interview', title: 'Profile interview', group: 'profile', file: 'interview.md', scope: 'write', conversational: true,
    description: 'A guided conversation that builds or deepens your profile and CV.',
    inputs: [],
  },
  {
    id: 'intake', title: 'Import your documents', group: 'profile', file: 'intake.md', scope: 'write', conversational: true,
    description: 'Reads files you dropped in documents/ and proposes source-annotated additions. Nothing is written until you confirm.',
    inputs: [],
  },
  {
    id: 'master-profile', title: 'Master career profile', group: 'profile', file: 'master-profile.md', scope: 'write', conversational: true,
    description: 'Builds and maintains a source-backed career profile, with your approval on every fact.',
    inputs: [{ ...notes, label: 'What to do (optional)', placeholder: 'build, import, review, validate…' }],
  },
  {
    id: 'expand', title: 'Find forgotten skills', group: 'profile', file: 'expand.md', scope: 'write', conversational: true,
    description: 'Surfaces competencies you have but never wrote down, and adds the ones you confirm.',
    inputs: [],
  },
  {
    id: 'add', title: 'Add to your CV', group: 'profile', file: 'add.md', scope: 'write', conversational: true,
    description: 'Adds a finished project, paper or role to your CV with a preview and your confirmation.',
    inputs: [{ name: 'entry', label: 'What to add', kind: 'text', required: true }],
  },
  {
    id: 'retro', title: 'Session retro', group: 'profile', file: 'retro.md', scope: 'write', conversational: true,
    description: 'Turns your corrections into standing rules. Only the rules you accept are saved.',
    inputs: [{ ...notes, label: 'What to remember (optional)' }],
  },

  // ---- analysis ----
  {
    id: 'patterns', title: 'Rejection patterns', group: 'analysis', file: 'patterns.md', scope: 'read',
    description: 'Finds patterns in your outcomes and suggests how to improve targeting.',
    inputs: [],
  },
  {
    id: 'calibrate', title: 'Score calibration', group: 'analysis', file: 'calibrate.md', scope: 'read',
    description: 'Checks whether evaluation scores predict your real interviews and offers. Advisory only.',
    inputs: [],
  },
  {
    id: 'upskill', title: 'Skill-gap analysis', group: 'analysis', file: 'upskill.md', scope: 'write',
    description: 'What to learn next, weighted across every role you have evaluated.',
    inputs: [],
  },
  {
    id: 'tracker', title: 'Tracker assistant', group: 'analysis', file: 'tracker.md', scope: 'write', conversational: true,
    description: 'Ask about application status, or add a role to the tracker by hand.',
    inputs: [{ ...notes, label: 'Question or request', required: true }],
  },

  // ---- system ----
  {
    id: 'agent-inbox', title: 'Agent inbox', group: 'system', file: 'agent-inbox.md', scope: 'write',
    description: 'Queue a request for later, or drain the queued requests now.',
    inputs: [{ ...notes, label: 'Request (optional)' }],
  },
];

/** Workflows the main career-ops web UI already offers; this app leaves them out. */
const IN_MAIN_WEB_UI = new Set(['auto-pipeline', 'oferta', 'ofertas', 'capture', 'pdf', 'cover', 'apply']);
export const MODES: ModeDef[] = ALL_MODES.filter((m) => !IN_MAIN_WEB_UI.has(m.id));

export function getMode(id: string): ModeDef | null {
  return MODES.find((m) => m.id === id) ?? null;
}

/** Modes whose prompt file exists in this checkout. An older or newer career-ops may lack some. */
export function availableModes(): Array<ModeDef & { available: boolean }> {
  const root = codeRoot();
  return MODES.map((m) => ({ ...m, available: existsSync(path.join(root, 'modes', m.file)) }));
}
