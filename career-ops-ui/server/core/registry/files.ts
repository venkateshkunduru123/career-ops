// The named user files: every configuration and personalization file career-ops
// reads, so each one has a home in the UI. Folders of work product (reports/,
// output/, jds/, …) are browsed through the file browser instead.
import type { FileDef } from '../../../shared/types.ts';

export const FILES: FileDef[] = [
  // ---- who you are ----
  {
    id: 'cv', path: 'cv.md', title: 'CV', group: 'profile', format: 'markdown',
    description: 'Your canonical CV. Every tailored CV, cover letter and evaluation is generated from it.',
    template: 'examples/cv-example.md', usedBy: 'Every evaluation and document', editorRoute: '/documents/cv',
  },
  {
    id: 'profile', path: 'config/profile.yml', title: 'Profile', group: 'profile', format: 'yaml',
    description: 'Identity, target roles, compensation, location, language and output preferences.',
    template: 'config/profile.example.yml', usedBy: 'Every mode', editorRoute: '/settings/profile',
  },
  {
    id: 'article-digest', path: 'article-digest.md', title: 'Proof points', group: 'profile', format: 'markdown', optional: true,
    description: 'Detailed proof points from your portfolio: hero metrics, architecture, key decisions.',
    template: 'examples/article-digest-example.md', usedBy: 'Evaluations, CVs, cover letters',
  },
  {
    id: 'cv-facts', path: 'config/cv-facts.json', title: 'CV fact rules', group: 'profile', format: 'json', optional: true,
    description: 'Allow-lists and forbidden phrases for the CV fact check that runs before a PDF is produced.',
    template: 'config/cv-facts.example.json', usedBy: 'verify-cv-facts',
  },

  // ---- what you want ----
  {
    id: 'targeting', path: 'modes/_profile.md', title: 'Targeting & narrative', group: 'targeting', format: 'markdown',
    description: 'Your archetypes, framing, exit narrative, comp targets, negotiation scripts and location policy. Changes every score.',
    template: 'modes/_profile.template.md', usedBy: 'Every evaluation',
  },
  {
    id: 'brief', path: 'modes/_brief.md', title: 'Triage brief', group: 'targeting', format: 'markdown',
    description: 'A compact version of your profile used by the fast first-pass triage.',
    template: 'modes/_brief.template.md', usedBy: 'Triage, pre-score',
  },
  {
    id: 'custom', path: 'modes/_custom.md', title: 'House rules', group: 'targeting', format: 'markdown', optional: true,
    description: 'Your standing procedural rules, custom workflows and output preferences. Honored in every mode.',
    template: 'modes/_custom.template.md', usedBy: 'Every mode',
  },
  {
    id: 'blacklist', path: 'data/blacklist.md', title: 'Do-not-apply list', group: 'targeting', format: 'markdown', optional: true,
    description: 'Companies or domains the scanner and evaluations must skip.',
    template: 'templates/blacklist.example.md', usedBy: 'Scanner, evaluation gates',
  },

  // ---- how you sound ----
  {
    id: 'voice', path: 'voice-dna.md', title: 'Writing voice', group: 'voice', format: 'markdown', optional: true,
    description: 'Writing rules, banned words and anti-AI-slop guardrails for everything written in your name.',
    template: 'voice-dna.template.md', usedBy: 'Cover letters, outreach, emails',
  },

  // ---- scanner ----
  {
    id: 'portals', path: 'portals.yml', title: 'Scanner configuration', group: 'scanner', format: 'yaml',
    description: 'Title and location filters, tracked companies, search queries and every other scanner setting.',
    template: 'templates/portals.example.yml', usedBy: 'Scanner', editorRoute: '/settings/portals',
  },

  // ---- system ----
  {
    id: 'env', path: '.env', title: 'Secrets & environment', group: 'system', format: 'env', optional: true,
    description: 'API keys and environment switches. Values are masked in the UI and never shown to an AI agent.',
    template: '.env.example', usedBy: 'Plugins, API-key evaluators, scanner tuning', editorRoute: '/settings/environment',
  },
  {
    id: 'plugins', path: 'config/plugins.yml', title: 'Plugins', group: 'system', format: 'yaml', optional: true,
    description: 'Which optional integrations are switched on, and their non-secret settings.',
    template: 'config/plugins.example.yml', usedBy: 'Plugin host', editorRoute: '/settings/plugins',
  },
  {
    id: 'privacy', path: 'config/privacy.yml', title: 'Privacy guard', group: 'system', format: 'yaml', optional: true,
    description: 'Personal values that must never be sent to an outside LLM API by the API-key evaluators.',
    template: 'config/privacy.example.yml', usedBy: 'Outbound privacy guard',
  },
  {
    id: 'benchmarks', path: 'config/benchmarks.yml', title: 'Market benchmarks', group: 'system', format: 'yaml', optional: true,
    description: 'Your overrides for the funnel benchmarks used by the velocity report.',
    template: 'templates/benchmarks.yml', usedBy: 'Funnel velocity',
  },
  {
    id: 'local-paths', path: 'config/local-paths.txt', title: 'Fork-local paths', group: 'system', format: 'text', optional: true,
    description: 'Files this clone owns that upstream does not ship, one path per line. Updates leave them alone.',
    template: 'config/local-paths.example.txt', usedBy: 'Updater',
  },

  // ---- key data files ----
  {
    id: 'pipeline', path: 'data/pipeline.md', title: 'Inbox (pipeline)', group: 'data', format: 'markdown', optional: true,
    description: 'Pending job URLs waiting to be evaluated.', usedBy: 'Scanner, pipeline mode', editorRoute: '/inbox',
  },
  {
    id: 'tracker', path: 'data/applications.md', title: 'Applications tracker', group: 'data', format: 'markdown', optional: true,
    description: 'The source of truth for every application and its status.', usedBy: 'Everything', editorRoute: '/applications',
  },
  {
    id: 'story-bank', path: 'interview-prep/story-bank.md', title: 'Story bank', group: 'data', format: 'markdown', optional: true,
    description: 'Your accumulated STAR+R interview stories.', template: 'templates/story-bank.template.md', usedBy: 'Interview prep, apply',
  },
  {
    id: 'follow-ups', path: 'data/follow-ups.md', title: 'Follow-up log', group: 'data', format: 'markdown', optional: true,
    description: 'History of follow-ups sent and scheduled.', usedBy: 'Follow-up cadence',
  },
  {
    id: 'active-interviews', path: 'data/active-interviews.md', title: 'Active interviews', group: 'data', format: 'markdown', optional: true,
    description: 'Interview processes in flight, round by round.', usedBy: 'Process quality, tracker sync',
  },
  {
    id: 'contacts', path: 'data/contacts.tsv', title: 'Contacts', group: 'data', format: 'tsv', optional: true,
    description: 'Recruiters, hiring managers and peers you saved.', usedBy: 'Outreach, contact lookup',
  },
  {
    id: 'agent-inbox', path: 'data/agent-inbox.md', title: 'Agent inbox', group: 'data', format: 'markdown', optional: true,
    description: 'Requests queued for the next agent session.', usedBy: 'agent-inbox',
  },
];

export function getFileDef(id: string): FileDef | null {
  return FILES.find((f) => f.id === id) ?? null;
}

export function formatForPath(rel: string): FileDef['format'] {
  const l = rel.toLowerCase();
  if (l.endsWith('.md')) return 'markdown';
  if (l.endsWith('.yml') || l.endsWith('.yaml')) return 'yaml';
  if (l.endsWith('.json') || l.endsWith('.jsonl')) return 'json';
  if (l.endsWith('.tsv') || l.endsWith('.csv')) return 'tsv';
  if (l === '.env' || l.endsWith('/.env')) return 'env';
  return 'text';
}
