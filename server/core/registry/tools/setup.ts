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
];
