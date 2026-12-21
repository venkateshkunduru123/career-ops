// The app's destinations, in one place: the sidebar, the command palette and
// the router all read this list.
import {
  Activity, BarChart3, Bot, FileText, FolderOpen, MessagesSquare, Radar, Settings, Users, Wrench,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = { to: string; label: string; icon: LucideIcon; description: string; keywords?: string };
export type NavGroup = { label: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: null,
    items: [{ to: '/assistant', label: 'Assistant', icon: Bot, description: 'Run career-ops AI workflows, or just ask', keywords: 'ai agent chat modes claude workflows' }],
  },
  {
    label: 'Prepare',
    items: [
      { to: '/interview', label: 'Interviews', icon: MessagesSquare, description: 'Prep, practice, debriefs and your story bank', keywords: 'interview prep practice debrief stories assessments' },
      { to: '/network', label: 'Outreach', icon: Users, description: 'Contacts, outreach, replies and offers', keywords: 'contacts linkedin recruiter replies email offer sponsor' },
      { to: '/documents', label: 'Checks & voice', icon: FileText, description: 'Check a CV before sending; your writing samples', keywords: 'ats fact check voice samples' },
    ],
  },
  {
    label: 'Understand',
    items: [
      { to: '/scan', label: 'Scan history', icon: Radar, description: 'What scans saw, why postings were skipped, board health', keywords: 'scanner results runs health discover' },
      { to: '/insights', label: 'Insights', icon: BarChart3, description: 'Pay, timing and weekly review', keywords: 'salary calibrate deadlines digest' },
    ],
  },
  {
    label: 'Run',
    items: [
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
