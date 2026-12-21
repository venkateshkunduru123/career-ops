// Shapes the documents API returns. Types only, so the server route can
// import them too (the import is erased when Node strips types).

export type ReportRef = {
  /** Zero-padded report number, as in the file name: "012". */
  num: string;
  company: string;
  role: string;
  date: string;
  score: string | null;
  /** Data-root-relative path of the report. */
  path: string;
  slug: string;
  /** The application's number in the tracker, when a row links to this report. */
  trackerNum: number | null;
  status: string | null;
};

export type OutputFile = {
  /** Data-root-relative path, e.g. output/012-acme-cv-jane-doe-2026-11-18.pdf */
  path: string;
  name: string;
  /** Sub-folder of output/, '' for files directly in it. */
  folder: string;
  ext: string;
  size: number;
  mtime: string;
  kind: 'cv' | 'cover' | null;
  variant: 'ats' | 'canva' | null;
  /** True when the name follows the standard {NNN}-{company}-{kind}-{candidate}-{date} form. */
  standardName: boolean;
  /** Date carried in the file name, when it has one. */
  nameDate: string | null;
  /** True when career-ops' PDF index lists this file. */
  indexed: boolean;
  /** For a PDF: the HTML it was rendered from, when the index records it and it still exists. */
  sourceHtml: string | null;
};

export type OutputGroup = {
  key: string;
  /** Present when the files belong to one evaluated application. */
  report: ReportRef | null;
  /** Heading for groups without a report. */
  title: string;
  files: OutputFile[];
};

export type OutputListing = {
  exists: boolean;
  total: number;
  truncated: boolean;
  groups: OutputGroup[];
  reports: ReportRef[];
};

export type CvJob = {
  company: string;
  location: string;
  title: string | null;
  dates: string | null;
  /** Plain-language problems with how the entry is written. */
  problems: string[];
};

export type CvStructure = {
  exists: boolean;
  /** Headings career-ops read as the experience section. */
  experienceHeadings: string[];
  jobs: CvJob[];
  /** Level-3 headings inside the experience section that are not "Company — Location". */
  unreadEntries: string[];
  skillsHeading: string | null;
  /** Every level-2 heading, in order. */
  sections: string[];
  withheld: Array<{ id: string; title: string; visibility: 'hidden' | 'ask'; employment: boolean }>;
  acceptedHeadings: string[];
  words: number;
};

export type CheckId = 'facts' | 'ats' | 'titles' | 'structure' | 'keywords' | 'skills';

export type CheckRun = {
  id: CheckId;
  /** False when the check does not apply to this file, with `reason` saying why. */
  ran: boolean;
  reason?: string;
  exitCode: number | null;
  json?: any;
  stdout: string;
  stderr: string;
  /** Catalogue tool for "Open as a tool", with values to pre-fill. */
  tool: string;
  toolPreset: Record<string, string>;
};

export type ChecksResult = {
  path: string;
  report: ReportRef | null;
  checks: CheckRun[];
  /** Where the job description came from, for the two job-based checks. */
  jdSource: string | null;
  factRulesExist: boolean;
};

export type TemplateInfo = {
  kind: 'cv' | 'cover';
  /** The name it is selected by: "standard", "modern", … */
  name: string;
  displayName: string;
  format: 'html' | 'tex';
  layer: 'system' | 'user';
  /** File path relative to its templates folder, e.g. cv-template.modern.html or ats/cv-template.ats.html */
  file: string;
  /** Data-root-relative path for a user template; code-root-relative for a shipped one. */
  path: string;
  pack: string | null;
  size: number;
  mtime: string;
  /** Required placeholders the file lacks. */
  missing: string[];
  /** This is the file career-ops would use now. */
  active: boolean;
  /** A shipped template replaced by one of yours with the same name. */
  overridden: boolean;
};

export type TemplateListing = {
  /** Names config/profile.yml selects; null means the standard template. */
  selected: { cv: string | null; cover: string | null };
  profileExists: boolean;
  templates: TemplateInfo[];
  problems: string[];
};

export type VoiceSample = { path: string; name: string; size: number; mtime: string; measured: boolean };

export type WritingProfile = {
  version?: number;
  generated_at?: string;
  language?: string;
  sample_count?: number;
  total_words?: number;
  enough_samples?: boolean;
  min_sample_words?: number;
  files?: Array<{
    file: string; words: number; sentences: number; meanSentenceWords: number; longestSentenceWords: number;
    contractionsPer100: number; firstPersonPer100: number;
  }>;
};

export type VoiceListing = {
  samples: VoiceSample[];
  profile: WritingProfile | null;
  profileMtime: string | null;
  /** Samples changed since the profile was measured. */
  stale: boolean;
};

export type SourceDoc = { path: string; name: string; folder: string; size: number; mtime: string };
