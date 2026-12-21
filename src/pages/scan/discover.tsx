// Discover: widen what the scanner covers, and understand what it misses.
import type { ReactNode } from 'react';
import { ModeButton } from '../../components/agent.tsx';
import { ToolPanel } from '../../components/tool-form.tsx';
import { Callout, Card, CardHeader } from '../../components/ui.tsx';
import { formatDate } from '../../lib/format.ts';
import { fmt, useLedger } from './shared.ts';

function Section({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mb-3 mt-1 max-w-3xl text-[13.5px] text-muted">{intro}</p>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

const GAP_LABEL: Record<string, string> = {
  surfaced: 'A scan had already shown it',
  filtered: 'Seen, then dropped by a filter',
  'tracked-disabled': 'Company tracked but switched off',
  'tracked-no-provider': 'Company tracked, but its job site cannot be read',
  'tracked-title-filter': 'Dropped by your title keywords',
  'tracked-location-filter': 'Dropped by your location filter',
  'tracked-not-seen': 'Tracked, not scanned yet',
  untracked: 'Company not in your configuration',
  'untracked-unsupported-ats': 'Company not tracked, and its job site cannot be read',
};

function Misses() {
  const ledger = useLedger('coverage-misses');
  if (!ledger.data?.exists || ledger.data.total === 0) return null;
  const col = (name: string) => ledger.data!.header.indexOf(name);
  const [iDate, iCompany, iTitle, iGap, iFix, iNote] = ['date', 'company', 'title', 'gap', 'fix', 'note'].map(col);
  return (
    <Card>
      <CardHeader title="Misses you remembered" description={`Postings you found yourself and logged with "Remember this miss" (${fmt(ledger.data.total)}). The same cause showing up again and again is the one worth fixing.`} />
      <ul className="divide-y divide-line text-[13.5px]">
        {ledger.data.rows.slice(0, 30).map((r, i) => (
          <li key={i} className="grid gap-x-4 gap-y-0.5 py-2 md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="tabular text-muted">{formatDate(r[iDate])}</span>
            <span className="min-w-0"><span className="font-medium">{r[iTitle]}</span> <span className="text-ink-2">{r[iCompany]}</span></span>
            <span className="min-w-0 text-ink-2">
              {GAP_LABEL[r[iGap]] ?? r[iGap]}
              {r[iFix] && <span className="block text-[12.5px] text-muted">Suggested: {r[iFix]}</span>}
              {iNote >= 0 && r[iNote] && <span className="block text-[12.5px] text-muted">Note: {r[iNote]}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Discover() {
  return (
    <div className="space-y-8">
      <Callout tone="info" title="Let the assistant do it" actions={<div className="flex flex-wrap gap-2"><ModeButton modeId="discover" size="sm">Find company job boards</ModeButton><ModeButton modeId="scan" size="sm">Scan with web search</ModeButton></div>}>
        Both AI workflows do what the tools below do, plus the judgement in between: reading career pages that have no feed, and proposing entries for you to approve. They use your Claude plan. The tools on this page use no AI.
      </Callout>

      <Section title="Add companies" intro="The scanner only reads boards it knows. These find the job board behind a company name and can add it to your scanner configuration. Each one previews first; the step that changes your configuration is separate and asks before it writes.">
        <ToolPanel id="discover-ats" title="Find job boards for companies" description="Paste company names, one per line. It looks for each company's public job board and shows the entries it would add. Nothing is saved." />
        <ToolPanel id="discover-ats-write" description="The same search, then the boards it found are added to your scanner configuration." runLabel="Find and add" />
        <ToolPanel id="discover-new-companies" description="Companies that turned up in your scan history but are not in your configuration. Copy the names into the finder above." />
        <ToolPanel id="employers-pick" description="Look up an employer in the registry that ships with career-ops. Instant, no internet needed." />
        <ToolPanel id="employers-pick-write" description="Adds the employers the look-up found to your scanner configuration. A backup copy of the file is kept." runLabel="Add" />
      </Section>

      <Section title="Find companies you have not heard of" intro="Lists of companies worth a look. They only produce lists for you to review; none of them changes your configuration.">
        <ToolPanel id="company-funded" description="Companies that recently raised money, read from public funding news. Fresh funding usually means hiring." />
        <ToolPanel id="harvest-buildlist" description="Startups from the BuildList index (AI, robotics, space, bio, energy) with the job board each one uses. Slow on purpose: one request per second." />
      </Section>

      <Section title="Other places to scan" intro="Besides the companies you track, these read whole job sites. Each adds matching postings to your inbox, and each has a preview option that saves nothing.">
        <ToolPanel id="scan-ats-full" description="Sweeps the public directories of every company on the big job-board systems and keeps recent postings that match your filters. A full sweep is long; limit it to one system or a few hundred companies to try it." />
        <ToolPanel id="scan-hn" description={'Reads the newest Hacker News "Who is hiring?" thread for postings that match your keywords.'} />
        <ToolPanel id="linkedin-import" description="Paste a LinkedIn job-alert email and its postings go to your inbox. No sign-in." />
        <ToolPanel id="linkedin-watch" description="The same for alert emails you saved as files in data/linkedin-alerts." />
        <ToolPanel id="scan-seek" description="SEEK keyword searches for New Zealand and Australia. Needs seek_searches in your scanner configuration." />
        <ToolPanel id="scan-interamt" description="German public-sector jobs on Interamt, read in a browser. Uses interamt_searches from your configuration." />
        <ToolPanel id="scan-dayforce" description="Company career sites that run on Dayforce, read in a browser. Needs dayforce_boards in your configuration." />
        <ToolPanel id="scan-topdev" description="TopDev (Vietnam), read in a browser. Needs topdev_searches in your configuration." />
      </Section>

      <Section title="Why did I not see this job?" intro="When you find a posting on your own that the scanner never showed you, ask why. The answer is one specific cause and the one change that would have caught it.">
        <ToolPanel id="coverage-check" title="I found a posting the scanner missed" description="Give the posting's address, company and title. It checks your history, filters and company list, offline." runLabel="Explain" />
        <Misses />
        <ToolPanel id="confirm-at-employer" description="For a listing from LinkedIn, Indeed or another aggregator: looks for the same role on the employer's own job board, where a real opening lives." />
      </Section>

      <Section title="Tune your filters" intro="Evidence from your own scan history about what the filters are doing.">
        <ToolPanel id="filter-audit" description="Which title keywords never match, which are redundant, and which bring volume but low scores." />
        <ToolPanel id="detect-reposts" description="Roles an employer keeps re-listing under a new address: often a stale or hard-to-fill opening." />
        <ToolPanel id="discard-analytics" description="What the evaluation step threw away before a full evaluation, and why." />
      </Section>

      <Section title="Give back" intro="Optional. The public employer registry that other people's scans use grows from boards people share.">
        <ToolPanel id="employers-gap" description="Lists the job boards in your files that the public registry does not have. Nothing is sent." />
        <ToolPanel id="employers-gap-send" description="Sends the board addresses you paste to career-ops.org. Only those lines leave your computer: no postings, no titles, nothing about your applications." runLabel="Send these addresses" />
      </Section>
    </div>
  );
}
