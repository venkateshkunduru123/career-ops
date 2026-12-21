// Configuration checks and the plugin host.
import type { ToolDef } from '../../../../shared/types.ts';

export const CONFIG_TOOLS: ToolDef[] = [
  {
    id: 'validate-profile', script: 'validate-profile.mjs', title: 'Check the profile file', group: 'setup', output: 'json', writes: false,
    description: 'Looks for misspelled sections and values career-ops would silently ignore in config/profile.yml (spend tier, output language, CV format).',
    tailArgs: ['--json'], params: [], okExitCodes: [0, 2],
  },
  {
    id: 'validate-portals', script: 'validate-portals.mjs', title: 'Check the scanner configuration', group: 'setup', output: 'text', writes: false,
    description: 'Checks the shape of portals.yml: filter lists, company entries, links, provider names and misspelled settings.',
    params: [
      { name: 'file', label: 'Another file to check', kind: 'string', flag: '--file', placeholder: 'templates/portals.example.yml', help: 'Leave empty to check your own portals.yml.' },
    ],
    okExitCodes: [0, 1],
  },
  {
    id: 'plugins-list', script: 'plugins.mjs', title: 'List installed plugins', group: 'system', output: 'text', writes: false,
    description: 'Every plugin career-ops can see, and whether each one is switched on and has its keys.',
    baseArgs: ['list'], params: [], okExitCodes: [0, 1],
  },
  {
    id: 'plugins-available', script: 'plugins.mjs', title: 'List approved community plugins', group: 'system', output: 'text', writes: false,
    description: 'The plugins bundled with career-ops and the community plugins its maintainers reviewed.',
    baseArgs: ['available'], params: [],
  },
  {
    id: 'plugins-skill', script: 'plugins.mjs', title: "Read a plugin's how-to", group: 'system', output: 'text', writes: false,
    description: "Prints the how-to a plugin ships. It is the plugin author's documentation, not instructions for this app.",
    baseArgs: ['skill'],
    params: [{ name: 'id', label: 'Plugin', kind: 'positional', required: true, placeholder: 'gmail' }],
  },
  {
    id: 'plugins-enable', script: 'plugins.mjs', title: 'Switch a plugin on', group: 'system', output: 'text', writes: true,
    writesWhat: 'your consent and a fingerprint of the plugin\'s files in plugins.lock, and "enabled: true" for it in config/plugins.yml (career-ops rewrites that file without its comments; the Plugins page keeps them)',
    description: 'Records that you accept what the plugin can do (the keys it reads, the sites it contacts) and turns it on.',
    baseArgs: ['enable'], tailArgs: ['--confirm'],
    params: [{ name: 'id', label: 'Plugin', kind: 'positional', required: true, placeholder: 'gmail' }],
  },
  {
    id: 'plugins-trust', script: 'plugins.mjs', title: "Trust a plugin's changed files", group: 'system', output: 'text', writes: true,
    writesWhat: "a new fingerprint of the plugin's current files in plugins.lock",
    description: 'A plugin whose files changed since you switched it on stops loading. After reviewing the change, this accepts the new files.',
    baseArgs: ['trust'],
    params: [{ name: 'id', label: 'Plugin', kind: 'positional', required: true, placeholder: 'gmail' }],
  },
  {
    id: 'plugins-run', script: 'plugins.mjs', title: 'Run a plugin', group: 'system', output: 'text', writes: true, long: true, needs: ['network', 'api-key'],
    writesWhat: 'depends on the plugin: an import adds new job links to your inbox and scan history; an export sends your applications list to the service you connected (for example Notion). With "Preview only" nothing is saved',
    description: 'Runs one action of a plugin that is switched on: import leads, search, notify or export. Plugins that add a job source to the scanner run with the scan instead.',
    baseArgs: ['run'],
    params: [
      { name: 'id', label: 'Plugin', kind: 'positional', required: true, placeholder: 'gmail' },
      { name: 'hook', label: 'Action', kind: 'enum', options: ['ingest', 'search', 'notify', 'export'], help: 'Needed only when the plugin offers more than one action.' },
      { name: 'query', label: 'Search text', kind: 'positional', placeholder: 'staff platform engineer', help: 'Only for the search action.' },
      { name: 'dryRun', label: 'Preview only (save nothing)', kind: 'flag', flag: '--dry-run', default: true },
    ],
  },
];
