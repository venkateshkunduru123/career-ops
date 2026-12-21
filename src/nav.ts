// The app's destinations, in one place: the sidebar, the command palette and
// the router all read this list.
import {
  Activity, BarChart3, Bot, Briefcase, FileText, FolderOpen, Home, Inbox, MessagesSquare, Radar, ScrollText, Settings, Users, Wrench,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = { to: string; label: string; icon: LucideIcon; description: string; keywords?: string };
export type NavGroup = { label: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: null,
    items: [{ to: '/', label: 'Today', icon: Home, description: 'What needs your attention now', keywords: 'home dashboard overview' }],
  },
  {
    label: 'Find',
    items: [
      { to: '/inbox', label: 'Inbox', icon: Inbox, description: 'Job postings waiting to be evaluated', keywords: 'pipeline pending urls triage evaluate' },
      { to: '/scan', label: 'Scanner', icon: Radar, description: 'Scan company job boards for new postings', keywords: 'scan portals discover companies boards history' },
    ],
  },
  {
    label: 'Track',
    items: [
      { to: '/applications', label: 'Applications', icon: Briefcase, description: 'Your tracker: every role and its status', keywords: 'tracker status board kanban applied interview offer' },
      { to: '/reports', label: 'Reports', icon: ScrollText, description: 'Evaluation reports and comparisons', keywords: 'evaluation score compare offers' },
    ],
  },
  {
    label: 'Prepare',
    items: [
      { to: '/documents', label: 'CV & documents', icon: FileText, description: 'Your CV, tailored CVs, cover letters', keywords: 'cv resume pdf cover letter templates ats latex' },
      { to: '/interview', label: 'Interviews', icon: MessagesSquare, description: 'Prep, practice, debriefs and your story bank', keywords: 'interview prep practice debrief stories assessments' },
      { to: '/network', label: 'Outreach', icon: Users, description: 'Contacts, outreach, replies and follow-ups', keywords: 'contacts linkedin recruiter follow-up replies email' },
    ],
  },
  {
    label: 'Understand',
    items: [{ to: '/insights', label: 'Insights', icon: BarChart3, description: 'Funnel, patterns, salary and skill gaps', keywords: 'analytics stats funnel patterns salary upskill calibrate' }],
  },
  {
    label: 'Run',
    items: [
      { to: '/assistant', label: 'Assistant', icon: Bot, description: 'Run any AI workflow, or just ask', keywords: 'ai agent chat modes claude workflows' },
      { to: '/tools', label: 'Tools', icon: Wrench, description: 'Every career-ops script, with a form', keywords: 'scripts commands run utilities' },
      { to: '/activity', label: 'Activity', icon: Activity, description: 'Everything that ran, with its log', keywords: 'jobs runs logs history' },
    ],
  },
  {
    label: 'Configure',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings, description: 'Profile, targeting, scanner, plugins, secrets, system', keywords: 'config profile portals plugins env update preferences' },
      { to: '/files', label: 'Files', icon: FolderOpen, description: 'Browse and edit every file you own', keywords: 'browse folders data output reports jds documents' },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);
