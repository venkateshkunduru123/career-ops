// Files: browse and edit everything in your career-ops user folders.
import { ChevronRight, File as FileIcon, FilePlus2, Folder, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileViewer } from '../components/file-viewer.tsx';
import { useToast } from '../components/toast.tsx';
import {
  Button, Callout, ConfirmDialog, cx, Dialog, EmptyState, ErrorBlock, Field, Input, LoadingBlock, Page, PageHeader, Table, Td, Th,
} from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { formatBytes, timeAgo } from '../lib/format.ts';
import { invalidateData, useDir } from '../lib/queries.ts';

const ROOT_INFO: Record<string, string> = {
  data: 'Tracker, inbox, scan history, logs and everything career-ops records',
  reports: 'Evaluation reports',
  output: 'Generated CVs, cover letters and other documents',
  jds: 'Saved job descriptions',
  'interview-prep': 'Story bank, prep notes and interview sessions',
  documents: 'Your source documents for profile intake',
  'writing-samples': 'Samples of your own writing, for voice calibration',
  'batch/tracker-additions': 'Tracker rows waiting to be merged',
};
const UPLOAD_DIRS = new Set(['documents', 'writing-samples', 'data', 'jds', 'data/offers', 'data/templates']);

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function Crumbs({ path, isFile }: { path: string; isFile?: boolean }) {
  const parts = path.split('/');
  return (
    <nav className="mb-3 flex flex-wrap items-center gap-1 text-[13.5px]">
      <Link to="/files" className="text-muted hover:text-ink">Files</Link>
      {parts.map((part, i) => {
        const to = parts.slice(0, i + 1).join('/');
        const last = i === parts.length - 1;
        // "batch" on its own is not a user folder; only batch/tracker-additions is.
        const linkable = !last && !(to === 'batch');
        return (
          <span key={to} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted" />
            {linkable ? <Link to={`/files?dir=${encodeURIComponent(to)}`} className="text-muted hover:text-ink">{part}</Link> : <span className={cx(last && 'font-medium', isFile && last && 'font-mono text-[13px]')}>{part}</span>}
          </span>
        );
      })}
    </nav>
  );
}

function Roots() {
  const roots = useQuery({ queryKey: ['dir', 'roots'], queryFn: () => api.get<Array<{ dir: string; exists: boolean; count: number }>>('/fs/roots') });
  return (
    <Page>
      <PageHeader
        title="Files"
        description="Everything you own in career-ops: data, reports, generated documents and source material. Configuration files (profile, scanner, targeting) are in Settings."
        actions={<Link to="/settings"><Button>Open Settings</Button></Link>}
      />
      {roots.isLoading && <LoadingBlock />}
      {roots.error && <ErrorBlock error={roots.error} onRetry={() => void roots.refetch()} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roots.data?.map((r) => (
          <Link key={r.dir} to={`/files?dir=${encodeURIComponent(r.dir)}`} className="group rounded-xl border border-line bg-surface p-4 shadow-card transition-colors hover:border-accent">
            <div className="flex items-center gap-2">
              <Folder className="size-5 text-accent" />
              <span className="font-mono text-[14px] font-semibold group-hover:text-accent">{r.dir}/</span>
              <span className="tabular ml-auto text-[12.5px] text-muted">{r.exists ? `${r.count} items` : 'empty'}</span>
            </div>
            <p className="mt-1.5 text-[13px] text-muted">{ROOT_INFO[r.dir] ?? ''}</p>
          </Link>
        ))}
      </div>
    </Page>
  );
}

function DirView({ dir }: { dir: string }) {
  const listing = useDir(dir);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [toDelete, setToDelete] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['dir'] });
    invalidateData(qc);
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await api.post('/fs/upload', { dir, name: file.name, base64: await toBase64(file) });
      }
      toast.ok(files.length === 1 ? 'Uploaded' : `Uploaded ${files.length} files`);
      refresh();
    } catch (err) {
      toast.error(err);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const createFile = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      await api.put('/files/write', { path: `${dir}/${name}`, content: '', baseHash: '' });
      setNewOpen(false);
      setNewName('');
      refresh();
      navigate(`/files?path=${encodeURIComponent(`${dir}/${name}`)}`);
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <Page>
      <Crumbs path={dir} />
      <PageHeader
        title={<span className="font-mono">{dir}/</span>}
        description={ROOT_INFO[dir]}
        actions={
          <>
            {UPLOAD_DIRS.has(dir) && (
              <>
                <input ref={fileInput} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} />
                <Button icon={<Upload className="size-4" />} loading={uploading} onClick={() => fileInput.current?.click()}>Upload</Button>
              </>
            )}
            <Button icon={<FilePlus2 className="size-4" />} onClick={() => setNewOpen(true)}>New file</Button>
          </>
        }
      />
      {listing.isLoading && <LoadingBlock />}
      {listing.error && <ErrorBlock error={listing.error} onRetry={() => void listing.refetch()} />}
      {listing.data && listing.data.entries.length === 0 && (
        <EmptyState icon={<Folder />} title="This folder is empty">
          {UPLOAD_DIRS.has(dir) ? 'Upload files here, or create one.' : 'career-ops fills this folder as you work.'}
        </EmptyState>
      )}
      {listing.data && listing.data.entries.length > 0 && (
        <Table>
          <thead>
            <tr><Th>Name</Th><Th align="right">Size</Th><Th>Changed</Th><Th /></tr>
          </thead>
          <tbody>
            {listing.data.entries.map((e) => (
              <tr key={e.rel} className="group hover:bg-surface-2/60">
                <Td>
                  <Link to={e.kind === 'dir' ? `/files?dir=${encodeURIComponent(e.rel)}` : `/files?path=${encodeURIComponent(e.rel)}`} className="flex items-center gap-2 font-medium hover:text-accent">
                    {e.kind === 'dir' ? <Folder className="size-4 shrink-0 text-accent" /> : <FileIcon className="size-4 shrink-0 text-muted" />}
                    <span className="break-all font-mono text-[13px]">{e.name}{e.kind === 'dir' ? '/' : ''}</span>
                  </Link>
                </Td>
                <Td align="right" className="tabular whitespace-nowrap text-muted">{e.kind === 'file' ? formatBytes(e.size) : ''}</Td>
                <Td className="whitespace-nowrap text-muted">{timeAgo(e.mtime)}</Td>
                <Td align="right">
                  {e.kind === 'file' && (
                    <button type="button" aria-label={`Delete ${e.name}`} title="Delete" onClick={() => setToDelete(e.rel)} className="invisible rounded p-1 text-muted hover:bg-danger-soft hover:text-danger group-hover:visible">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New file"
        size="sm"
        footer={
          <>
            <Button onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!newName.trim()} onClick={() => void createFile()}>Create</Button>
          </>
        }
      >
        <Field label="File name" help={`Created in ${dir}/`}>
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="notes.md" autoFocus onKeyDown={(e) => e.key === 'Enter' && void createFile()} />
        </Field>
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        confirmLabel="Delete"
        title="Delete this file?"
        onConfirm={() =>
          void api.del('/files', { path: toDelete! }).then(() => {
            toast.ok('Deleted. A copy is kept in this app\'s history.');
            setToDelete(null);
            refresh();
          }).catch((err) => { toast.error(err); setToDelete(null); })
        }
      >
        <code className="font-mono text-[13px]">{toDelete}</code>
      </ConfirmDialog>
    </Page>
  );
}

function FileView({ path }: { path: string }) {
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  return (
    <Page width="wide">
      {parent ? <Crumbs path={path} isFile /> : <Callout tone="info" className="mb-3">Configuration files are easier to edit in <Link className="text-accent hover:underline" to="/settings">Settings</Link>.</Callout>}
      <FileViewer key={path} path={path} />
    </Page>
  );
}

export default function FilesPage() {
  const [params] = useSearchParams();
  const path = params.get('path');
  const dir = params.get('dir');
  if (path) return <FileView path={path} />;
  if (dir) return <DirView key={dir} dir={dir} />;
  return <Roots />;
}
