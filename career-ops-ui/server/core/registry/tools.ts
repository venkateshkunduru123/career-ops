// The catalogue of career-ops scripts the UI can run.
//
// The browser never sends a command line. It sends a tool id plus form values;
// the server builds the argument array from the definitions in
// `server/core/registry/tools/*.ts`. A script that is not listed cannot be run.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { codeRoot } from '../paths.ts';
import type { ToolDef } from '../../../shared/types.ts';
import { SETUP_TOOLS } from './tools/setup.ts';
import { SCAN_TOOLS } from './tools/scan.ts';
import { TRACKER_TOOLS } from './tools/tracker.ts';
import { ANALYTICS_TOOLS } from './tools/analytics.ts';
import { CV_TOOLS } from './tools/cv.ts';
import { NETWORK_TOOLS } from './tools/network.ts';
import { CONFIG_TOOLS } from './tools/config.ts';
import { INTERVIEW_TOOLS } from './tools/interview.ts';

export const TOOLS: ToolDef[] = [
  ...SETUP_TOOLS,
  ...SCAN_TOOLS,
  ...TRACKER_TOOLS,
  ...ANALYTICS_TOOLS,
  ...CV_TOOLS,
  ...NETWORK_TOOLS,
  ...CONFIG_TOOLS,
  ...INTERVIEW_TOOLS,
];

const byId = new Map<string, ToolDef>();
for (const tool of TOOLS) {
  if (byId.has(tool.id)) throw new Error(`Duplicate tool id: ${tool.id}`);
  byId.set(tool.id, tool);
}

export function getTool(id: string): ToolDef | null {
  return byId.get(id) ?? null;
}

/** Tools whose script exists in this checkout. */
export function availableTools(): Array<ToolDef & { available: boolean }> {
  const root = codeRoot();
  return TOOLS.map((t) => ({ ...t, available: existsSync(path.join(root, t.script)) }));
}
