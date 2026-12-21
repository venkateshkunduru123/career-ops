import type { ToolDef } from '../../../../shared/types.ts';

export const NETWORK_TOOLS: ToolDef[] = [
  {
    id: 'contacts', script: 'contacts.mjs', title: 'Contacts summary', group: 'network', output: 'text', writes: false,
    description: 'Summarizes your saved contacts.', tailArgs: ['--summary'], params: [],
  },
  {
    id: 'contact-lookup', script: 'contact-lookup.mjs', title: 'Who do I know here?', group: 'network', output: 'json', writes: false,
    description: 'Saved contacts at a company.', params: [{ name: 'company', label: 'Company', kind: 'string', flag: '--company', required: true }],
  },
  {
    id: 'linkedin-join', script: 'linkedin-join.mjs', title: 'Warm introductions from LinkedIn', group: 'network', output: 'text', writes: false,
    description: 'Matches your LinkedIn Connections.csv (upload it under Files → data) against your companies. Stays on this computer.',
    tailArgs: ['--summary'], params: [{ name: 'company', label: 'Only this company', kind: 'string', flag: '--company' }],
  },
  {
    id: 'followup-cadence', script: 'followup-cadence.mjs', title: 'Follow-ups due', group: 'network', output: 'text', writes: false,
    description: 'Which applications are due a follow-up.', tailArgs: ['--summary'], params: [{ name: 'overdue', label: 'Overdue only', kind: 'flag', flag: '--overdue-only' }],
  },
  {
    id: 'paste-reply', script: 'paste-reply.mjs', title: 'Add an employer reply', group: 'network', output: 'text', writes: true,
    writesWhat: 'adds the email to data/reply-candidates.json', description: 'Paste a reply so it can be classified. Start with "Subject:" and "From:" lines, then a blank line.',
    params: [{ name: 'email', label: 'Email', kind: 'text', flag: '--file', required: true }],
  },
  {
    id: 'sponsor-check', script: 'sponsor-check.mjs', title: 'UK visa sponsor check', group: 'network', output: 'text', writes: false, needs: ['network'],
    description: 'Looks up the Home Office register. "Not found" means unconfirmed, not "does not sponsor".',
    tailArgs: ['--summary'], params: [{ name: 'company', label: 'Company', kind: 'string', flag: '--company', required: true }],
  },
];
