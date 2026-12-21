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
];
