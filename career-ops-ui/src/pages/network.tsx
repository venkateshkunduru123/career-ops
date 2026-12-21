import { PeoplePage, type PeopleTab } from './people.tsx';

const TABS: PeopleTab[] = [
  {
    value: 'contacts', label: 'Contacts', modes: [['contacto', 'Find people and draft outreach'], ['gambit', 'Create-a-role pitch']],
    tools: ['contact-lookup', 'linkedin-join', 'contacts'],
    files: [{ path: 'data/contacts.tsv', title: 'Contacts', hint: 'Tab-separated: name, company, type, title, phone, email, linkedin, application #, notes.' }],
  },
  {
    value: 'followups', label: 'Follow-ups', modes: [['followup', 'Draft follow-ups']], tools: ['followup-cadence'],
    files: [{ path: 'data/follow-ups.md', title: 'Follow-up log', hint: 'What you have already sent.' }],
  },
  { value: 'replies', label: 'Replies', modes: [['reply-watch', 'Classify replies']], tools: ['paste-reply'] },
  {
    value: 'offers', label: 'Emails & offers', modes: [['email', 'Application email'], ['offer-prep', 'Understand an offer'], ['outcome', 'Record an outcome']],
    folders: [['data/offers', 'Offer documents'], ['data/outcomes', 'Outcomes']],
  },
  { value: 'sponsors', label: 'UK sponsorship', tools: ['sponsor-check'] },
];

export default function NetworkPage() {
  return <PeoplePage title="Outreach" description="People, follow-ups, replies and offers. Everything here is a draft; you do the sending." tabs={TABS} />;
}
