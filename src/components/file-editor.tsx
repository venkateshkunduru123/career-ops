// The editor for any user file: load, edit, save with a conflict check,
// preview Markdown, browse and restore earlier versions.
import { History, RotateCcw, Save } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { FileContent, FileFormat } from '../../shared/types.ts';
import { api, ApiFailure, errorMessage, rawUrl } from '../lib/api.ts';
import { formatBytes, formatDateTime, timeAgo } from '../lib/format.ts';
import { invalidateData, keys, useFileContent } from '../lib/queries.ts';
import { CodeEditor } from './code-editor.tsx';
import { Markdown } from './markdown.tsx';
import { useToast } from './toast.tsx';
import { Badge, Button, Callout, cx, Dialog, EmptyState, ErrorBlock, LoadingBlock, Segmented } from './ui.tsx';

type View = 'edit' | 'split' | 'preview';
type Backup = { id: string; savedAt: string; size: number };

export type FileEditorProps = {
  /** Data-root-relative path of the file. */
  path: string;
  /** Registry id, when the file can be created from a template. */
  fileId?: string;
  /** What to tell the person when the file does not exist yet. */
  missingHint?: ReactNode;
  /** CSS height of the editing area. */
  height?: string;
  /** Extra buttons shown next to Save. */
  actions?: ReactNode;
  /** Called after every successful save. */
  onSaved?: (content: string) => void;
  /** Start in this view (Markdown files only). */
  defaultView?: View;
  /** Content used by "Start blank" instead of an empty file. */
  blankContent?: string;
};

export function FileEditor({ path, fileId, missingHint, height = 'calc(100vh - 260px)', actions, onSaved, defaultView, blankContent = '' }: FileEditorProps) {
  const query = useFileContent(path);
  if (query.isLoading) return <LoadingBlock />;
  if (query.error) return <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />;
  const file = query.data!;
  return (
    <LoadedEditor
      key={`${path}:${file.hash}:${file.exists}`}
      file={file}
      fileId={fileId}
      missingHint={missingHint}
      height={height}
      actions={actions}
      onSaved={onSaved}
      defaultView={defaultView}
      blankContent={blankContent}
      reload={() => query.refetch()}
    />
  );
}

function LoadedEditor({ file, fileId, missingHint, height, actions, onSaved, defaultView, blankContent, reload }: {
  file: FileContent; fileId?: string; missingHint?: ReactNode; height: string; actions?: ReactNode;
  onSaved?: (content: string) => void; defaultView?: View; blankContent: string; reload: () => unknown;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState(file.content);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ kind: 'conflict' | 'syntax' | 'other'; message: string } | null>(null);
  const [view, setView] = useState<View>(defaultView ?? 'edit');
  const [unlocked, setUnlocked] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const dirty = draft !== file.content;
  const readOnly = Boolean(file.managed) && !unlocked;
  const isMarkdown = file.format === 'markdown';
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Leaving the page with unsaved text asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useCallback(
    async (opts: { force?: boolean; overwrite?: boolean } = {}) => {
      setSaving(true);
      setProblem(null);
      try {
        let baseHash = file.exists ? file.hash : '';
        if (opts.overwrite) {
          // The person chose their text over what is on disk: take the
          // current disk hash so the write is accepted (it is still backed up).
          const latest = await api.get<FileContent>('/files/read', { path: file.path });
          baseHash = latest.exists ? latest.hash : '';
        }
        await api.put('/files/write', { path: file.path, content: draftRef.current, baseHash, force: opts.force, unlockManaged: unlocked || undefined });
        toast.ok('Saved');
        onSaved?.(draftRef.current);
        await qc.invalidateQueries({ queryKey: keys.file(file.path) });
        invalidateData(qc);
      } catch (err) {
        if (err instanceof ApiFailure && err.code === 'conflict') setProblem({ kind: 'conflict', message: err.message });
        else if (err instanceof ApiFailure && err.code === 'invalid_syntax') setProblem({ kind: 'syntax', message: err.message });
        else setProblem({ kind: 'other', message: errorMessage(err) });
      } finally {
        setSaving(false);
      }
    },
    [file, unlocked, onSaved, qc, toast],
  );

  // Ctrl/Cmd+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirty && !readOnly && !saving) void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty, readOnly, saving, save]);

  const create = async (blank: boolean) => {
    setSaving(true);
    try {
      if (fileId && !blank) await api.post('/files/create', { id: fileId });
      else await api.put('/files/write', { path: file.path, content: blankContent, baseHash: '' });
      toast.ok('Created');
      await qc.invalidateQueries({ queryKey: keys.file(file.path) });
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!file.exists) {
    return (
      <EmptyState
        title="This file does not exist yet"
        action={
          <>
            {fileId && <Button variant="primary" loading={saving} onClick={() => void create(false)}>Create from template</Button>}
            <Button loading={saving} onClick={() => void create(true)}>Start blank</Button>
          </>
        }
      >
        {missingHint ?? <>It will be created at <code className="font-mono">{file.path}</code>.</>}
      </EmptyState>
    );
  }

  if (file.truncated) {
    return (
      <Callout tone="info" title="Too large to open in the editor" actions={<a className="text-accent hover:underline" href={rawUrl(file.path, true)}>Download</a>}>
        {file.path} is {formatBytes(file.size)}. Use the page built for this data, or download it.
      </Callout>
    );
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-ink-2">{file.path}</code>
        <span className="text-[12.5px] text-muted">{formatBytes(file.size)} · saved {timeAgo(file.mtime)}</span>
        {dirty && <Badge tone="warn">Unsaved changes</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isMarkdown && (
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'edit', label: 'Edit' }, { value: 'split', label: 'Split' }, { value: 'preview', label: 'Preview' }]} />
          )}
          <Button size="sm" variant="ghost" icon={<History className="size-4" />} onClick={() => setHistoryOpen(true)}>History</Button>
          {actions}
          {dirty && <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setDraft(file.content)}>Discard</Button>}
          <Button size="sm" variant="primary" icon={<Save className="size-4" />} loading={saving} disabled={!dirty || readOnly} onClick={() => void save()}>Save</Button>
        </div>
      </div>

      {file.managed && !unlocked && (
        <Callout tone="info" className="mb-2" title="Maintained by career-ops" actions={<Button size="sm" onClick={() => setUnlocked(true)}>Edit anyway</Button>}>
          {file.managed} Editing it by hand can break that. It is shown read-only.
        </Callout>
      )}
      {file.managed && unlocked && <Callout tone="warn" className="mb-2">You are editing a file career-ops scripts maintain. Keep its structure exactly, and run the tracker health check afterwards.</Callout>}

      {problem?.kind === 'conflict' && (
        <Callout
          tone="warn"
          className="mb-2"
          title="The file changed on disk"
          actions={
            <>
              <Button size="sm" onClick={() => { setProblem(null); void reload(); }}>Load the new version</Button>
              <Button size="sm" variant="danger" onClick={() => void save({ overwrite: true })}>Keep mine</Button>
            </>
          }
        >
          {problem.message} "Keep mine" overwrites the newer version (it is kept in History).
        </Callout>
      )}
      {problem?.kind === 'syntax' && (
        <Callout tone="danger" className="mb-2" title="Not saved: the file has a syntax error" actions={<Button size="sm" onClick={() => void save({ force: true })}>Save anyway</Button>}>
          {problem.message}
        </Callout>
      )}
      {problem?.kind === 'other' && <Callout tone="danger" className="mb-2" title="Not saved">{problem.message}</Callout>}

      <div className={cx('grid gap-3', isMarkdown && view === 'split' && 'lg:grid-cols-2')} style={{ height }}>
        {(!isMarkdown || view !== 'preview') && (
          <div className="min-h-0 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            <CodeEditor value={draft} onChange={setDraft} format={file.format} readOnly={readOnly} height="100%" />
          </div>
        )}
        {isMarkdown && view !== 'edit' && (
          <div className="min-h-0 overflow-auto rounded-xl border border-line bg-surface p-5 shadow-card">
            <Markdown>{draft}</Markdown>
          </div>
        )}
      </div>

      <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} path={file.path} format={file.format} onRestored={() => { setHistoryOpen(false); void reload(); }} />
    </div>
  );
}

function HistoryDialog({ open, onClose, path, format, onRestored }: { open: boolean; onClose: () => void; path: string; format: FileFormat; onRestored: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [list, setList] = useState<Backup[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setList(null);
    setSelected(null);
    setContent('');
    api.get<Backup[]>('/files/backups', { path }).then(setList).catch(() => setList([]));
  }, [open, path]);

  useEffect(() => {
    if (!selected) return;
    api.get<{ content: string }>('/files/backup', { path, id: selected }).then((r) => setContent(r.content)).catch(() => setContent(''));
  }, [selected, path]);

  const restore = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api.post('/files/restore', { path, id: selected });
      toast.ok('Restored. The version you replaced is in History too.');
      await qc.invalidateQueries({ queryKey: keys.file(path) });
      invalidateData(qc);
      onRestored();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Earlier versions"
      description="A copy is kept each time this app saves over the file (the last 25). Copies live in this app's own folder, not in career-ops."
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" disabled={!selected} loading={busy} onClick={() => void restore()}>Restore this version</Button>
        </>
      }
    >
      {list === null ? (
        <LoadingBlock />
      ) : list.length === 0 ? (
        <div className="py-6 text-center text-[13.5px] text-muted">No earlier versions yet. One is kept the next time you save.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-[220px_1fr]">
          <ul className="max-h-[420px] space-y-1 overflow-auto">
            {list.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setSelected(b.id)} className={cx('w-full rounded-lg px-2.5 py-1.5 text-left text-[13px]', selected === b.id ? 'bg-accent-soft text-accent-soft-ink' : 'hover:bg-surface-2')}>
                  <div className="font-medium">{formatDateTime(b.savedAt)}</div>
                  <div className="text-[12px] text-muted">{formatBytes(b.size)}</div>
                </button>
              </li>
            ))}
          </ul>
          <div className="h-[420px] overflow-hidden rounded-lg border border-line">
            {selected ? <CodeEditor value={content} format={format} readOnly height="420px" /> : <div className="flex h-full items-center justify-center text-[13.5px] text-muted">Choose a version to view it.</div>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
