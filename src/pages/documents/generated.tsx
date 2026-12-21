// Generated documents: everything career-ops wrote to output/, grouped by the
// application it was made for.
import { Download, Eye, FileText, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ModeButton } from '../../components/agent.tsx';
import { FileViewer } from '../../components/file-viewer.tsx';
import { ScoreBadge, StatusBadge } from '../../components/status.tsx';
import { useToast } from '../../components/toast.tsx';
import {
  Badge, Callout, ConfirmDialog, Dialog, EmptyState, ErrorBlock, IconButton, Input, LinkButton, LoadingBlock, Page, Segmented, Table, Td, Th,
} from '../../components/ui.tsx';
import { api, rawUrl } from '../../lib/api.ts';
import { formatBytes, formatDate, plural, timeAgo } from '../../lib/format.ts';
import { invalidateData } from '../../lib/queries.ts';
import { checkablePath, DocHeader, KindBadge, useOutputDocs, WorkflowButton } from './shared.tsx';
import type { OutputFile, OutputGroup, ReportRef } from './types.ts';

type Filter = 'all' | 'cv' | 'cover' | 'send';

function matches(file: OutputFile, filter: Filter, q: string): boolean {
  if (q && !file.path.toLowerCase().includes(q)) return false;
  if (filter === 'cv') return file.kind === 'cv';
  if (filter === 'cover') return file.kind === 'cover';
  if (filter === 'send') return file.ext === 'pdf';
  return true;
}

function checksLink(path: string, report: ReportRef | null): string {
  const params = new URLSearchParams({ path });
  if (report) params.set('report', report.num);
  return `/documents/checks?${params.toString()}`;
}

function FileRows({ group, files, onPreview, onDelete }: { group: OutputGroup; files: OutputFile[]; onPreview: (f: OutputFile) => void; onDelete: (f: OutputFile) => void }) {
  return (
    <Table>
      <thead>
        <tr><Th className="w-[190px]">Type</Th><Th>File</Th><Th align="right">Size</Th><Th>Made</Th><Th /></tr>
      </thead>
      <tbody>
        {files.map((f) => {
          const check = checkablePath(f, group.files);
          return (
            <tr key={f.path} className="hover:bg-surface-2/60">
              <Td><KindBadge file={f} /></Td>
              <Td className="max-w-0">
                <Link to={`/documents/view?path=${encodeURIComponent(f.path)}`} className="block truncate font-mono text-[13px] font-medium hover:text-accent" title={f.path}>{f.name}</Link>
                {f.folder && <div className="truncate text-[12px] text-muted">in output/{f.folder}/</div>}
              </Td>
              <Td align="right" className="tabular whitespace-nowrap text-muted">{formatBytes(f.size)}</Td>
              <Td className="whitespace-nowrap text-muted"><span title={f.nameDate ? `Dated ${formatDate(f.nameDate)} in its name` : undefined}>{timeAgo(f.mtime)}</span></Td>
              <Td align="right" className="whitespace-nowrap">
                <div className="flex justify-end gap-0.5">
                  <IconButton label="Preview" onClick={() => onPreview(f)}><Eye className="size-4" /></IconButton>
                  {check && (
                    <Link to={checksLink(check, group.report)} title="Check before sending" aria-label="Check before sending" className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                      <ShieldCheck className="size-4" />
                    </Link>
                  )}
                  <a href={rawUrl(f.path, true)} title="Download" aria-label="Download" className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                    <Download className="size-4" />
                  </a>
                  <IconButton label="Delete" className="hover:bg-danger-soft hover:text-danger" onClick={() => onDelete(f)}><Trash2 className="size-4" /></IconButton>
                </div>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function GroupCard({ group, files, onPreview, onDelete }: { group: OutputGroup; files: OutputFile[]; onPreview: (f: OutputFile) => void; onDelete: (f: OutputFile) => void }) {
  const r = group.report;
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {r && <Badge className="tabular" title="Report number">#{r.num}</Badge>}
            <h2 className="truncate text-[15px] font-semibold">{r ? r.company : group.title}</h2>
            {r?.status && <StatusBadge status={r.status} />}
            {r?.score && <ScoreBadge score={r.score} />}
          </div>
          <div className="mt-0.5 text-[13px] text-muted">
            {r ? <>{r.role || 'Role not named in the report'} · evaluated {formatDate(r.date)}</> : group.key === 'folder:diagnostics' ? 'Written by tools such as the GitHub evidence scan. Not sent to anyone.' : 'Not linked to an evaluation: the file name carries no report number.'}
          </div>
        </div>
        {r && (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.trackerNum !== null && <LinkButton size="sm" variant="ghost" to={`/applications/${r.trackerNum}`}>Application</LinkButton>}
            <LinkButton size="sm" variant="ghost" to={`/reports/${r.num}`}>Report</LinkButton>
            <ModeButton size="sm" modeId="pdf" preset={{ report: r.num }}>Tailored CV</ModeButton>
            <ModeButton size="sm" modeId="cover" preset={{ report: r.num }}>Cover letter</ModeButton>
          </div>
        )}
      </div>
      <FileRows group={group} files={files} onPreview={onPreview} onDelete={onDelete} />
    </section>
  );
}

export function GeneratedPage() {
  const docs = useOutputDocs();
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<OutputFile | null>(null);
  const [toDelete, setToDelete] = useState<OutputFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reports = docs.data?.reports ?? [];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (docs.data?.groups ?? [])
      .map((group) => {
        const groupHit = q && `${group.title} ${group.report?.num ?? ''}`.toLowerCase().includes(q);
        return { group, files: group.files.filter((f) => matches(f, filter, groupHit ? '' : q)) };
      })
      .filter((g) => g.files.length > 0);
  }, [docs.data, filter, query]);

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.del('/files', { path: toDelete.path });
      toast.ok('Deleted. A copy is kept in this app\'s history.');
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  return (
    <Page>
      <DocHeader
        title="CV & documents"
        description="Every CV and cover letter career-ops has made for you, grouped by the job it was written for. Each one is built from your CV and checked against it."
        actions={
          <>
            <WorkflowButton modeId="pdf" variant="primary" reports={reports}>Tailored CV</WorkflowButton>
            <WorkflowButton modeId="cover" reports={reports}>Cover letter</WorkflowButton>
            <WorkflowButton modeId="text" reports={reports}>CV as Markdown</WorkflowButton>
            <WorkflowButton modeId="latex" reports={reports}>LaTeX / Overleaf</WorkflowButton>
          </>
        }
      />

      {docs.isLoading && <LoadingBlock />}
      {docs.error && <ErrorBlock error={docs.error} onRetry={() => void docs.refetch()} />}

      {docs.data && docs.data.total === 0 && (
        <EmptyState
          icon={<FileText />}
          title="No documents yet"
          action={
            <>
              <WorkflowButton modeId="pdf" variant="primary" reports={reports}>Tailored CV</WorkflowButton>
              <LinkButton to="/documents/cv">Open your CV</LinkButton>
            </>
          }
        >
          Documents appear here after an evaluation that builds a CV, or when you run "Tailored CV" for a job you have evaluated.
          {reports.length === 0 && ' You have no evaluations yet: paste a job posting in the Inbox first.'}
        </EmptyState>
      )}

      {docs.data && docs.data.total > 0 && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative w-72 max-w-full">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by company or file name" className="pl-8" />
            </div>
            <Segmented
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[{ value: 'all', label: 'Everything' }, { value: 'send', label: 'Ready to send', title: 'PDF files only' }, { value: 'cv', label: 'CVs' }, { value: 'cover', label: 'Cover letters' }]}
            />
            <span className="ml-auto text-[13px] text-muted">{plural(docs.data.total, 'file')} in output/</span>
          </div>
          {docs.data.truncated && <Callout tone="info" className="mb-4">Only the first 3,000 files are listed. Use Files to browse the rest of output/.</Callout>}
          {visible.length === 0 && <EmptyState title="Nothing matches">Try a different word, or switch back to "Everything".</EmptyState>}
          <div className="space-y-6">
            {visible.map(({ group, files }) => (
              <GroupCard key={group.key} group={group} files={files} onPreview={setPreview} onDelete={setToDelete} />
            ))}
          </div>
        </>
      )}

      <Dialog open={preview !== null} onClose={() => setPreview(null)} size="xl" title={preview?.name ?? ''} description={preview ? `In ${preview.path.slice(0, preview.path.lastIndexOf('/'))}/` : undefined}>
        {preview && <FileViewer key={preview.path} path={preview.path} height="62vh" />}
      </Dialog>
      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} onConfirm={() => void remove()} danger confirmLabel="Delete" loading={deleting} title="Delete this document?">
        <code className="break-all font-mono text-[13px]">{toDelete?.path}</code>
        <p className="mt-2">Only this file is removed. A copy is kept in this app's history, and the document can be made again from the evaluation.</p>
      </ConfirmDialog>
    </Page>
  );
}

/** One document on its own page: /documents/view?path=output/… */
export function ViewPage() {
  const [params] = useSearchParams();
  const path = params.get('path') ?? '';
  const docs = useOutputDocs();
  const hit = useMemo(() => {
    for (const group of docs.data?.groups ?? []) {
      const file = group.files.find((f) => f.path === path);
      if (file) return { group, file };
    }
    return null;
  }, [docs.data, path]);
  if (!path.startsWith('output/')) {
    return (
      <Page width="narrow">
        <Callout tone="info" title="Nothing to show">This page shows one generated document. <Link className="text-accent hover:underline" to="/documents">See all documents</Link>.</Callout>
      </Page>
    );
  }
  const check = hit ? checkablePath(hit.file, hit.group.files) : null;
  return (
    <Page width="wide">
      <Link to="/documents" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Generated documents</Link>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 break-all font-mono text-[16px] font-semibold">{path.slice(path.lastIndexOf('/') + 1)}</h1>
        {hit && <KindBadge file={hit.file} />}
        {hit?.group.report && <Link to={`/reports/${hit.group.report.num}`} className="text-[13px] text-accent hover:underline">{hit.group.report.company}, report {hit.group.report.num}</Link>}
        {check && hit && <LinkButton size="sm" className="ml-auto" icon={<ShieldCheck className="size-4" />} to={checksLink(check, hit.group.report)}>Check before sending</LinkButton>}
      </div>
      <FileViewer key={path} path={path} height="calc(100vh - 210px)" />
    </Page>
  );
}
