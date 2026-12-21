// Types shared by the server and the browser. Types only: this file must stay
// free of runtime code so both sides can import it.

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';
export type JobKind = 'tool' | 'agent';

export type JobEventType =
  | 'stdout' // tool output line(s)
  | 'stderr'
  | 'status' // human-readable progress note
  | 'user' // a message the person sent to the agent
  | 'text' // a finished block of agent prose
  | 'delta' // streamed partial agent prose (never stored)
  | 'tool' // the agent called a tool
  | 'tool_result'
  | 'result' // final summary of a run
  | 'error';

export type JobEvent = { seq: number; t: string; type: JobEventType; data: any };

export type JobRecord = {
  id: string;
  kind: JobKind;
  title: string;
  status: JobStatus;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  /** One line describing how it ended. */
  summary: string | null;
  /** tool: { toolId, argv }, agent: { sessionId, modeId, scope } */
  meta: Record<string, any>;
};

// ---- tools (career-ops scripts) ---------------------------------------------

export type ParamKind =
  | 'flag' // boolean switch: --dry-run
  | 'string' // --company Acme
  | 'number'
  | 'enum'
  | 'positional' // bare argument
  | 'list' // repeated positional values, one per line
  | 'text' // long text, written to a temp file whose path is passed as the flag value
  | 'stdin'; // long text piped to the script

export type ParamDef = {
  name: string;
  label: string;
  kind: ParamKind;
  /** The CLI flag, e.g. "--company". Not used by positional/list/stdin. */
  flag?: string;
  /** "--flag value" (space, default) or "--flag=value" (equals). */
  join?: 'space' | 'equals';
  options?: string[];
  required?: boolean;
  placeholder?: string;
  help?: string;
  default?: string | number | boolean;
};

export type ToolGroup =
  | 'setup'
  | 'scan'
  | 'pipeline'
  | 'tracker'
  | 'analytics'
  | 'cv'
  | 'network'
  | 'interview'
  | 'system';

export type ToolDef = {
  id: string;
  /** Script path relative to the code root, e.g. "stats.mjs". */
  script: string;
  title: string;
  group: ToolGroup;
  description: string;
  /** Arguments always passed before user parameters (sub-command, etc.). */
  baseArgs?: string[];
  /** Arguments always passed after user parameters (e.g. "--json"). */
  tailArgs?: string[];
  params: ParamDef[];
  /** What stdout is: parsed and rendered as data, or shown as text. */
  output: 'json' | 'text';
  /** True when the script changes files. Shown as a badge and confirmed before running. */
  writes: boolean;
  /** What the script changes, in plain words, when `writes` is true. */
  writesWhat?: string;
  needs?: Array<'network' | 'browser' | 'api-key' | 'gh' | 'latex'>;
  /** Longer than a few seconds: run as a background job with a live log. */
  long?: boolean;
  /** Exit codes that are a normal answer, not a failure (e.g. 1 = "issues found"). */
  okExitCodes?: number[];
  docs?: string;
};

export type ToolRunResult = {
  toolId: string;
  argv: string[];
  exitCode: number | null;
  ok: boolean;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  /** Parsed stdout when the tool's output is JSON and it parsed. */
  json?: unknown;
};

// ---- modes (AI workflows) ---------------------------------------------------

/** What an agent run may do. */
export type AgentScope =
  | 'read' // read local files only
  | 'research' // read + web search/fetch
  | 'write'; // research + write user files + run career-ops scripts

export type ModeInput = {
  name: string;
  label: string;
  kind: 'string' | 'text' | 'url' | 'number' | 'enum' | 'report';
  options?: string[];
  required?: boolean;
  placeholder?: string;
  help?: string;
};

export type ModeGroup = 'evaluate' | 'apply' | 'documents' | 'interview' | 'network' | 'research' | 'profile' | 'analysis' | 'system';

export type ModeDef = {
  id: string;
  title: string;
  group: ModeGroup;
  description: string;
  /** Mode file relative to the code root's modes/ directory, e.g. "oferta.md". */
  file: string;
  inputs: ModeInput[];
  scope: AgentScope;
  /** True when the mode is a conversation rather than a one-shot run. */
  conversational?: boolean;
  /** Extra instruction appended to the prompt for this mode. */
  note?: string;
};

export type AgentSession = {
  id: string;
  title: string;
  modeId: string | null;
  scope: AgentScope;
  createdAt: string;
  updatedAt: string;
  /** The agent CLI's own conversation id, used to continue the chat. */
  cliSessionId: string | null;
  /** Job ids, one per turn, oldest first. */
  turns: string[];
  status: JobStatus | 'idle';
  costUsd: number;
};

// ---- files -------------------------------------------------------------------

export type FileFormat = 'markdown' | 'yaml' | 'json' | 'tsv' | 'env' | 'text';

export type FileDef = {
  id: string;
  /** Data-root-relative path. */
  path: string;
  title: string;
  group: 'profile' | 'targeting' | 'voice' | 'scanner' | 'system' | 'data';
  format: FileFormat;
  description: string;
  /** Code-root-relative template the file can be created from. */
  template?: string;
  /** Which workflows read it. */
  usedBy?: string;
  /** A purpose-built page exists at this route. */
  editorRoute?: string;
  optional?: boolean;
};

export type FileState = FileDef & {
  exists: boolean;
  size: number;
  mtime: string | null;
  managed: string | null;
};

export type FileContent = {
  path: string;
  exists: boolean;
  content: string;
  hash: string;
  size: number;
  mtime: string | null;
  truncated: boolean;
  managed: string | null;
  format: FileFormat;
};

// ---- system ------------------------------------------------------------------

export type DoctorReport = {
  onboardingNeeded: boolean;
  data_root?: string;
  project_root?: string;
  missing: string[];
  unpersonalized: Array<{ path: string; reason: string; impact: string }>;
  warnings: string[];
  plugins?: Array<{ id: string; hooks: string[]; enabled: boolean; missingEnv: string[] }>;
  active_cli?: string;
};

export type SystemStatus = {
  ui: { version: string; stateDir: string };
  codeRoot: string;
  codeRootProblem: string | null;
  dataRoot: string;
  sameRoot: boolean;
  careerOpsVersion: string | null;
  agent: { bin: string; resolved: string | null; version: string | null; model: string | null };
  locks: { codeRoot: boolean; dataRoot: boolean };
  sandbox: boolean;
};

export type ApiError = { error: { code: string; message: string } };
