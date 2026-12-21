import type { ParamDef, ToolDef } from '../../../../shared/types.ts';

const str = (name: string, label: string, flag: string, required = false, placeholder?: string): ParamDef => ({ name, label, kind: 'string', flag, required, placeholder });

export const INTERVIEW_TOOLS: ToolDef[] = [
  {
    id: 'invite-match', script: 'invite-match.mjs', title: 'Match an interview invite', group: 'interview', output: 'text', writes: false,
    description: 'Paste an invitation email to find which application it belongs to. Changes nothing.',
    tailArgs: ['--summary'],
    params: [{ name: 'invite', label: 'Invitation text', kind: 'stdin', required: true }],
  },
  {
    id: 'assessment-open', script: 'assessment-log.mjs', title: 'Open assessments', group: 'interview', output: 'json', writes: false,
    description: 'Take-home assignments not yet submitted, by deadline.', baseArgs: ['open'], params: [str('tz', 'Time zone', '--tz', false, 'America/New_York')],
  },
  {
    id: 'assessment-add', script: 'assessment-log.mjs', title: 'Log an assessment', group: 'interview', output: 'text', writes: true,
    writesWhat: 'adds a line to data/assessments.tsv', description: 'Record a skills test or take-home assignment.', baseArgs: ['add'],
    params: [
      { name: 'kind', label: 'Kind', kind: 'enum', flag: '--kind', options: ['skills-test', 'take-home'] },
      str('company', 'Company', '--company', true), str('platform', 'Platform or channel', '--platform', true), str('subject', 'Subject', '--subject', true),
      str('report', 'Report number', '--report'), str('deadline', 'Deadline (take-home)', '--deadline', false, '2027-01-12T17:00:00-05:00'),
      str('threshold', 'Pass mark %', '--threshold'), str('score', 'Your score %', '--score'),
    ],
  },
  {
    id: 'assessment-submit', script: 'assessment-log.mjs', title: 'Mark an assignment submitted', group: 'interview', output: 'text', writes: true,
    writesWhat: 'adds a submission line to data/assessments.tsv', description: 'Record that you sent a take-home assignment.', baseArgs: ['submit'],
    params: [str('company', 'Company', '--company', true), str('subject', 'Subject', '--subject', true), str('at', 'Submitted at', '--submitted-at', true, '2027-01-10T12:00:00-05:00'), str('proof', 'Proof or link', '--proof'), str('report', 'Report number', '--report')],
  },
];
