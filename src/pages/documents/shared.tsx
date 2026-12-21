// Pieces every CV & documents page uses: data hooks, the sub-page tabs, the
// report picker and the upload button.
import { Sparkles, Upload } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ModeLauncher } from '../../components/agent.tsx';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, Dialog, Field, PageHeader, Select, Tabs, type ButtonProps, type Tone } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { invalidateData, useModes } from '../../lib/queries.ts';
import type { CvStructure, OutputFile, OutputListing, ReportRef, SourceDoc, TemplateListing, VoiceListing } from './types.ts';

// ---- data --------------------------------------------------------------------

export function useOutputDocs() {
  return useQuery({ queryKey: ['documents', 'output'], queryFn: () => api.get<OutputListing>('/documents/output'), staleTime: 5_000 });
}

export function useReportRefs() {
  return useQuery({ queryKey: ['documents', 'reports'], queryFn: () => api.get<ReportRef[]>('/documents/reports'), staleTime: 10_000 });
}

export function useCvStructure(enabled = true) {
  return useQuery({ queryKey: ['documents', 'cv-structure'], queryFn: () => api.get<CvStructure>('/documents/cv/structure'), staleTime: 5_000, enabled });
}

export function useTemplates() {
  return useQuery({ queryKey: ['documents', 'templates'], queryFn: () => api.get<TemplateListing>('/documents/templates'), staleTime: 5_000 });
}

export function useVoice() {
  return useQuery({ queryKey: ['documents', 'voice'], queryFn: () => api.get<VoiceListing>('/documents/voice'), staleTime: 5_000 });
}

export function useSources() {
  return useQuery({ queryKey: ['documents', 'sources'], queryFn: () => api.get<SourceDoc[]>('/documents/sources'), staleTime: 5_000 });
}

// ---- layout ------------------------------------------------------------------

const TABS = [
  { value: '/documents', label: 'Generated documents' },
  { value: '/documents/cv', label: 'Your CV' },
  { value: '/documents/checks', label: 'Before you send' },
  { value: '/documents/templates', label: 'CV templates' },
  { value: '/documents/voice', label: 'Voice & samples' },
];

/** Page title plus the tabs that switch between the CV & documents pages. */
export function DocHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const here = location.pathname.replace(/\/+$/, '');
  const current = [...TABS].reverse().find((t) => here === t.value || here.startsWith(`${t.value}/`))?.value ?? '/documents';
  return (
    <>
      <PageHeader title={title} description={description} actions={actions} />
      <Tabs className="no-print mb-5" value={current} onChange={(to) => navigate(to)} tabs={TABS} />
    </>
  );
}

// ---- reports -----------------------------------------------------------------

export function reportLabel(r: ReportRef): string {
  return `${r.num} · ${r.company}${r.role ? ` — ${r.role}` : ''}`;
}

export function ReportSelect({ value, onChange, reports, emptyLabel }: { value: string; onChange: (num: string) => void; reports: ReportRef[]; emptyLabel: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel}</option>
      {reports.map((r) => (
        <option key={r.num} value={r.num}>{reportLabel(r)}</option>
      ))}
    </Select>
  );
}

/**
 * Starts an AI workflow that works on one evaluated job. The dialog first asks
 * which application it is for (a picker, not a number to remember), then shows
 * the usual launcher with that report filled in.
 */
export function WorkflowButton({ modeId, children, reports, ...button }: {
  modeId: string; children: ReactNode; reports: ReportRef[];
} & Omit<ButtonProps, 'onClick'>) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState('');
  const modes = useModes();
  const mode = modes.data?.modes.find((m) => m.id === modeId);
  return (
    <>
      <Button icon={<Sparkles className="size-4" />} {...button} onClick={() => setOpen(true)}>{children}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} size="lg" title={mode?.title ?? 'Start workflow'}>
        {open && (
          <div className="space-y-4">
            <Field
              label="Which application is it for?"
              help={reports.length ? 'These are the jobs you have evaluated. The number is filled in below for you.' : 'You have no evaluations yet. Evaluate a job first, or give the posting address below.'}
            >
              <ReportSelect value={report} onChange={setReport} reports={reports} emptyLabel={reports.length ? 'Choose an evaluated job…' : 'No evaluated jobs yet'} />
            </Field>
            <div className="border-t border-line pt-4">
              <ModeLauncher key={report} modeId={modeId} preset={report ? { report } : undefined} />
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}

// ---- files -------------------------------------------------------------------

export function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Upload one or more files into a folder the person supplies material to. */
export function UploadButton({ dir, accept, children, onUploaded, ...button }: {
  dir: 'documents' | 'writing-samples'; accept?: string; children: ReactNode; onUploaded?: (paths: string[]) => void;
} & Omit<ButtonProps, 'onClick' | 'loading'>) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const done: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const res = await api.post<{ path: string }>('/fs/upload', { dir, name: file.name, base64: await toBase64(file) });
        done.push(res.path);
      }
      toast.ok(done.length === 1 ? `Uploaded to ${dir}/` : `Uploaded ${done.length} files to ${dir}/`);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
      if (done.length) {
        invalidateData(qc);
        onUploaded?.(done);
      }
    }
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden accept={accept} onChange={(e) => void upload(e.target.files)} />
      <Button icon={<Upload className="size-4" />} {...button} loading={busy} onClick={() => input.current?.click()}>{children}</Button>
    </>
  );
}

const CHECKABLE = new Set(['html', 'htm', 'md', 'tex']);

/** The pre-send checks read text, so a PDF is checked through the HTML it was rendered from. */
export function checkablePath(file: OutputFile, siblings: OutputFile[] = []): string | null {
  if (file.folder.startsWith('upload') || file.folder.startsWith('diagnostics')) return null;
  if (CHECKABLE.has(file.ext)) return file.path;
  if (file.ext !== 'pdf') return null;
  if (file.sourceHtml) return file.sourceHtml;
  const twin = file.path.replace(/\.pdf$/i, '.html');
  return siblings.some((s) => s.path === twin) ? twin : null;
}

export function fileKindLabel(file: OutputFile): { label: string; tone: Tone; title: string } {
  if (file.folder.startsWith('upload')) return { label: 'Upload copy', tone: 'neutral', title: 'A copy named the way an employer should see it, for uploading by hand' };
  const what = file.kind === 'cover' ? 'Cover letter' : file.kind === 'cv' ? 'CV' : null;
  if (file.ext === 'pdf') {
    if (file.variant === 'ats') return { label: 'ATS copy', tone: 'info', title: 'A plain single-column copy for application forms that parse the file' };
    if (file.variant === 'canva') return { label: 'Canva CV', tone: 'violet', title: 'A visual CV made with Canva' };
    if (what) return { label: what, tone: file.kind === 'cover' ? 'violet' : 'accent', title: `${what}, ready to send` };
    return { label: 'PDF', tone: 'neutral', title: 'PDF document' };
  }
  if (file.ext === 'html' || file.ext === 'htm') {
    if (file.variant === 'ats') return { label: 'ATS copy · HTML', tone: 'info', title: 'The plain copy to paste into application forms' };
    return { label: `${what ?? 'Page'} · HTML source`, tone: 'neutral', title: 'The page a PDF is rendered from. The checks read this file.' };
  }
  if (file.ext === 'md') return { label: what ? `${what} · Markdown` : 'Markdown', tone: 'neutral', title: 'Text to paste into your own template or editor' };
  if (file.ext === 'tex') return { label: 'LaTeX source', tone: 'neutral', title: 'Upload to Overleaf, or compile it here' };
  if (file.ext === 'json') return { label: 'Data', tone: 'neutral', title: 'Structured data written by a tool' };
  return { label: file.ext ? file.ext.toUpperCase() : 'File', tone: 'neutral', title: 'File' };
}

export function KindBadge({ file }: { file: OutputFile }) {
  const k = fileKindLabel(file);
  return <Badge tone={k.tone} title={k.title}>{k.label}</Badge>;
}
