import { PeoplePage, type PeopleTab } from './people.tsx';

const TABS: PeopleTab[] = [
  {
    value: 'prepare', label: 'Prepare',
    modes: [['interview-prep', 'Company prep'], ['interview-plan', 'Prep plan'], ['interview-practice', 'Practice'], ['interview-debrief', 'Debrief'], ['interview-redflag', 'Red flags']],
    tools: ['invite-match'], folders: [['interview-prep', 'Prep notes and sessions']],
    files: [{ path: 'data/active-interviews.md', title: 'Active interviews', hint: 'A table: Company, Role, Round, Date/Time, Interviewer, Status, Notes.' }],
  },
  {
    value: 'stories', label: 'Story bank',
    tools: ['story-provenance'],
    files: [{ path: 'interview-prep/story-bank.md', title: 'Your STAR+R stories', fileId: 'story-bank', hint: 'Used by interview prep and application answers.' }],
  },
  { value: 'assessments', label: 'Assessments', tools: ['assessment-open', 'assessment-add', 'assessment-submit'] },
];

export default function InterviewPage() {
  return <PeoplePage title="Interviews" description="Prepare, practise and capture what happened." tabs={TABS} />;
}
