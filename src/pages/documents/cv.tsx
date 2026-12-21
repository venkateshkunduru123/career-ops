// Your CV: the editor for cv.md, what career-ops reads in it, and the ways to
// build or extend it.
import { CheckCircle2, CircleAlert, EyeOff, FileText, FileUp, Hand, MessagesSquare, PencilLine, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ModeButton } from '../../components/agent.tsx';
import { FileEditor } from '../../components/file-editor.tsx';
import { ToolPanel } from '../../components/tool-form.tsx';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, Callout, Card, CardHeader, ErrorBlock, LoadingBlock, Mono, Page, Skeleton } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatBytes, plural, timeAgo } from '../../lib/format.ts';
import { invalidateData, keys, useDoctor, useFileContent } from '../../lib/queries.ts';
import { DocHeader, UploadButton, useCvStructure, useSources } from './shared.tsx';
import type { CvStructure } from './types.ts';

const UPLOAD_TYPES = '.pdf,.docx,.doc,.md,.txt';

function CheckRow({ state, title, children }: { state: 'ok' | 'warn' | 'bad'; title: ReactNode; children?: ReactNode }) {
  const Icon = state === 'ok' ? CheckCircle2 : state === 'warn' ? CircleAlert : XCircle;
  return (
    <div className="flex gap-2.5 border-b border-line py-2.5 last:border-b-0">
      <Icon className={state === 'ok' ? 'mt-0.5 size-4 shrink-0 text-ok' : state === 'warn' ? 'mt-0.5 size-4 shrink-0 text-warn' : 'mt-0.5 size-4 shrink-0 text-danger'} aria-hidden />
      <div className="min-w-0 flex-1 text-[13.5px]">
        <div className="font-medium">{title}</div>
        {children && <div className="mt-0.5 text-[13px] text-muted">{children}</div>}
      </div>
    </div>
  );
}

function CvChecks({ data }: { data: CvStructure }) {
  const doctor = useDoctor();
  const cvWarnings = (doctor.data?.warnings ?? []).filter((w) => /cv\.md/i.test(w));
  const incomplete = data.jobs.filter((j) => j.problems.length > 0);
  return (
    <Card>
      <CardHeader title="What career-ops reads in your CV" description="Tailored CVs and the checks find your jobs and skills by their headings. This updates each time you save." />
      <CheckRow
        state={data.experienceHeadings.length ? 'ok' : 'bad'}
        title={data.experienceHeadings.length ? <>Experience section found: "{data.experienceHeadings.join('", "')}"</> : 'No experience section found'}
      >
        {!data.experienceHeadings.length && <>Name the section with a <Mono>##</Mono> heading such as {data.acceptedHeadings.map((h, i) => <span key={h}>{i > 0 && (i === data.acceptedHeadings.length - 1 ? ' or ' : ', ')}"{h}"</span>)}.</>}
      </CheckRow>

      {data.experienceHeadings.length > 0 && (
        <CheckRow
          state={data.jobs.length === 0 ? 'bad' : incomplete.length || data.unreadEntries.length ? 'warn' : 'ok'}
          title={data.jobs.length ? `${plural(data.jobs.length, 'job')} read` : 'No jobs could be read'}
        >
          {data.jobs.length === 0 && <>Write each job as a <Mono>###</Mono> heading, "Company — Location", then the title in bold on its own line, then the dates.</>}
          {data.jobs.length > 0 && (
            <ul className="mt-1 space-y-1.5">
              {data.jobs.map((job, i) => (
                <li key={i} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
                  <div className="font-medium text-ink">{job.company} <span className="font-normal text-muted">· {job.location}</span></div>
                  <div className="text-[12.5px]">{job.title ?? <span className="text-warn">title not found</span>} · {job.dates ?? <span className="text-warn">dates not found</span>}</div>
                  {job.problems.map((p) => <div key={p} className="mt-0.5 text-[12.5px] text-warn">{p}</div>)}
                </li>
              ))}
            </ul>
          )}
          {data.unreadEntries.length > 0 && (
            <div className="mt-1.5 text-warn">
              Not read as a job (the heading has no "Company — Location" form): {data.unreadEntries.map((e) => `"${e}"`).join(', ')}
            </div>
          )}
        </CheckRow>
      )}

      <CheckRow state={data.skillsHeading ? 'ok' : 'warn'} title={data.skillsHeading ? <>Skills section found: "{data.skillsHeading}"</> : 'No skills section found'}>
        {!data.skillsHeading && <>Put your skills under a <Mono>##</Mono> heading whose name contains "Skills". Without it the skill-gap check cannot tell a listed skill from a passing mention.</>}
      </CheckRow>

      {cvWarnings.map((w) => (
        <CheckRow key={w} state="warn" title="From the setup check">{w.split('\n')[0]}</CheckRow>
      ))}

      <div className="mt-3 text-[12.5px] text-muted">
        {data.words.toLocaleString()} words · sections: {data.sections.join(', ') || 'none'}
      </div>
    </Card>
  );
}

function Withheld({ data }: { data: CvStructure }) {
  return (
    <Card>
      <CardHeader title="Entries you hold back" description="An entry is held back by a marker on the first line under its heading." />
      {data.withheld.length === 0 ? (
        <p className="text-[13px] text-muted">
          Nothing is held back: every entry can be used in a tailored CV. To keep one out, put <Mono>{'<!-- visibility: hidden -->'}</Mono> on the line under its heading. Use <Mono>{'<!-- visibility: ask -->'}</Mono> to be asked first each time.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {data.withheld.map((w) => (
            <li key={`${w.id}:${w.title}`} className="flex items-start gap-2 text-[13.5px]">
              {w.visibility === 'hidden' ? <EyeOff className="mt-0.5 size-4 shrink-0 text-muted" /> : <Hand className="mt-0.5 size-4 shrink-0 text-warn" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium">{w.title}</div>
                <div className="text-[12.5px] text-muted">
                  {w.visibility === 'hidden' ? 'Hidden: never used in a generated document. One that names it is stopped by the fact check.' : <>Ask first: left out unless you approve it for one application (id <Mono>{w.id}</Mono>).</>}
                </div>
              </div>
              <Badge tone={w.visibility === 'hidden' ? 'neutral' : 'warn'}>{w.visibility === 'hidden' ? 'Hidden' : 'Ask first'}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SourceDocuments({ offerIntake, onUploaded }: { offerIntake: boolean; onUploaded: () => void }) {
  const sources = useSources();
  const list = sources.data ?? [];
  return (
    <Card>
      <CardHeader
        title="Source documents"
        description="An older CV, a LinkedIn export, diplomas, references. They are kept in documents/ and are only ever read to propose additions you confirm."
        actions={<UploadButton size="sm" dir="documents" accept={UPLOAD_TYPES} onUploaded={onUploaded}>Upload</UploadButton>}
      />
      {sources.isLoading && <Skeleton className="h-10" />}
      {sources.error && <ErrorBlock error={sources.error} onRetry={() => void sources.refetch()} />}
      {sources.data && list.length === 0 && <p className="text-[13px] text-muted">Nothing uploaded yet. PDF, Word, Markdown and text files are accepted. A PDF needs real text in it (not a scan).</p>}
      {list.length > 0 && (
        <ul className="divide-y divide-line">
          {list.map((doc) => (
            <li key={doc.path} className="flex items-center gap-2 py-1.5 text-[13px]">
              <FileText className="size-4 shrink-0 text-muted" />
              <Link to={`/files?path=${encodeURIComponent(doc.path)}`} className="min-w-0 flex-1 truncate font-mono text-[12.5px] hover:text-accent" title={doc.path}>{doc.folder ? `${doc.folder}/` : ''}{doc.name}</Link>
              <span className="tabular shrink-0 text-[12.5px] text-muted">{formatBytes(doc.size)} · {timeAgo(doc.mtime)}</span>
            </li>
          ))}
        </ul>
      )}
      {(offerIntake || list.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ModeButton size="sm" variant={offerIntake ? 'primary' : 'secondary'} modeId="intake">Import from these documents</ModeButton>
          <span className="text-[12.5px] text-muted">The assistant proposes additions with their source. Nothing is written until you confirm.</span>
        </div>
      )}
    </Card>
  );
}

function PathCard({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action: ReactNode }) {
  return (
    <Card className="flex flex-col">
      <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-ink [&>svg]:size-5">{icon}</div>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-1 flex-1 text-[13.5px] text-muted">{children}</p>
      <div className="mt-4 flex flex-wrap gap-2">{action}</div>
    </Card>
  );
}

function Welcome({ onCreated }: { onCreated: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<'example' | 'blank' | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const create = async (kind: 'example' | 'blank') => {
    setBusy(kind);
    try {
      if (kind === 'example') await api.post('/files/create', { id: 'cv' });
      else await api.put('/files/write', { path: 'cv.md', content: '# CV -- Your Name\n\n## Professional Summary\n\n\n## Work Experience\n\n### Company -- City\n\n**Job Title**\n2022-Present\n\n- \n\n## Education\n\n- \n\n## Skills\n\n- \n', baseHash: '' });
      onCreated();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div>
      <Callout tone="info" className="mb-4" title="Let's get your CV in">
        Your CV is the one source for everything career-ops writes: evaluations, tailored CVs and cover letters all draw on it, and nothing is ever claimed that is not in it. Pick whichever way is easiest. You can refine it here afterwards.
      </Callout>
      <div className="grid gap-3 md:grid-cols-3">
        <PathCard
          icon={<PencilLine />}
          title="Write or paste it"
          action={
            <>
              <Button variant="primary" loading={busy === 'example'} onClick={() => void create('example')}>Start from the example</Button>
              <Button loading={busy === 'blank'} onClick={() => void create('blank')}>Start with headings only</Button>
            </>
          }
        >
          Opens the editor with an example CV in the layout career-ops reads. Replace its text with your own, or paste your CV as Markdown over it.
        </PathCard>
        <PathCard
          icon={<FileUp />}
          title="Upload what you have"
          action={
            <>
              <UploadButton dir="documents" accept={UPLOAD_TYPES} variant={uploaded ? 'secondary' : 'primary'} onUploaded={() => setUploaded(true)}>{uploaded ? 'Upload another' : 'Upload a CV'}</UploadButton>
              {uploaded && <ModeButton variant="primary" modeId="intake">Import it</ModeButton>}
            </>
          }
        >
          Upload a PDF, Word or text CV. It is saved in documents/, then the assistant reads it and proposes your CV section by section for you to confirm.
        </PathCard>
        <PathCard icon={<MessagesSquare />} title="Be interviewed" action={<ModeButton variant="primary" modeId="interview">Start the profile interview</ModeButton>}>
          No CV at hand? The assistant asks about your experience one question at a time and drafts the CV from your answers.
        </PathCard>
      </div>
    </div>
  );
}

export function CvPage() {
  const file = useFileContent('cv.md');
  const qc = useQueryClient();
  const exists = Boolean(file.data?.exists);
  const structure = useCvStructure(exists);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.file('cv.md') });
    invalidateData(qc);
  };

  return (
    <Page width="wide">
      <DocHeader
        title="Your CV"
        description="The one CV everything else is made from. Tailored CVs and cover letters reword and reorder what is here; they never add a fact that is not."
        actions={
          exists && (
            <>
              <ModeButton modeId="add" variant="primary">Add a project or role</ModeButton>
              <ModeButton modeId="expand">Find forgotten skills</ModeButton>
            </>
          )
        }
      />
      {file.isLoading && <LoadingBlock />}
      {file.error && <ErrorBlock error={file.error} onRetry={() => void file.refetch()} />}
      {file.data && !exists && <Welcome onCreated={refresh} />}
      {file.data && exists && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            <FileEditor path="cv.md" fileId="cv" defaultView="split" height="calc(100vh - 290px)" />
          </div>
          <div className="space-y-4">
            {structure.isLoading && <Card><Skeleton className="h-40" /></Card>}
            {structure.error && <ErrorBlock error={structure.error} onRetry={() => void structure.refetch()} />}
            {structure.data && <CvChecks data={structure.data} />}
            {structure.data && <Withheld data={structure.data} />}
            <Card>
              <CardHeader title="Build it with the assistant" description="Each of these shows you what it would change and waits for your yes." />
              <div className="flex flex-wrap gap-2">
                <ModeButton size="sm" modeId="add">Add a project or role</ModeButton>
                <ModeButton size="sm" modeId="expand">Find forgotten skills</ModeButton>
                <ModeButton size="sm" modeId="interview">Profile interview</ModeButton>
                <ModeButton size="sm" modeId="master-profile">Master career profile</ModeButton>
              </div>
            </Card>
            <SourceDocuments offerIntake={false} onUploaded={refresh} />
            <ToolPanel id="verify-all" preset={{ file: 'cv.md' }} title="Check wording and links" description="Runs the wording check on your CV and, if you tick the box, tests that every link in it answers." runLabel="Check" />
          </div>
        </div>
      )}
      {file.data && !exists && (
        <div className="mt-4 max-w-2xl">
          <SourceDocuments offerIntake onUploaded={refresh} />
        </div>
      )}
    </Page>
  );
}
