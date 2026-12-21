// Shows one user file the right way for its type: an editor for text, an
// embedded viewer for PDFs and images, a sandboxed preview for generated HTML.
import { Download, ExternalLink as ExternalIcon } from 'lucide-react';
import { useState } from 'react';
import { rawUrl } from '../lib/api.ts';
import { FileEditor } from './file-editor.tsx';
import { Button, Callout, Segmented } from './ui.tsx';

const TEXT_EXT = /\.(md|markdown|ya?ml|json|jsonl|tsv|csv|txt|tex|ics|log|vcf|env|bak)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

export function fileKind(path: string): 'text' | 'pdf' | 'image' | 'html' | 'other' {
  if (/\.pdf$/i.test(path)) return 'pdf';
  if (IMAGE_EXT.test(path)) return 'image';
  if (/\.html?$/i.test(path)) return 'html';
  if (TEXT_EXT.test(path)) return 'text';
  return 'other';
}

function OpenLinks({ path }: { path: string }) {
  return (
    <div className="flex gap-2">
      <a href={rawUrl(path)} target="_blank" rel="noopener noreferrer">
        <Button size="sm" icon={<ExternalIcon className="size-4" />}>Open in new tab</Button>
      </a>
      <a href={rawUrl(path, true)}>
        <Button size="sm" icon={<Download className="size-4" />}>Download</Button>
      </a>
    </div>
  );
}

export function FileViewer({ path, height = 'calc(100vh - 240px)' }: { path: string; height?: string }) {
  const kind = fileKind(path);
  const [htmlView, setHtmlView] = useState<'preview' | 'source'>('preview');
  if (kind === 'text') return <FileEditor path={path} height={height} />;
  if (kind === 'pdf') {
    return (
      <div>
        <div className="mb-2 flex justify-end"><OpenLinks path={path} /></div>
        <iframe title={path} src={rawUrl(path)} className="w-full rounded-xl border border-line bg-white" style={{ height }} />
      </div>
    );
  }
  if (kind === 'image') {
    return (
      <div>
        <div className="mb-2 flex justify-end"><OpenLinks path={path} /></div>
        <div className="overflow-auto rounded-xl border border-line bg-surface p-3" style={{ maxHeight: height }}>
          <img src={rawUrl(path)} alt={path} className="max-w-full" />
        </div>
      </div>
    );
  }
  if (kind === 'html') {
    return (
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <Segmented size="sm" value={htmlView} onChange={setHtmlView} options={[{ value: 'preview', label: 'Preview' }, { value: 'source', label: 'Source' }]} />
          <OpenLinks path={path} />
        </div>
        {htmlView === 'preview' ? (
          // Generated HTML is shown without scripts and without access to this app.
          <iframe title={path} src={rawUrl(path)} sandbox="" className="w-full rounded-xl border border-line bg-white" style={{ height }} />
        ) : (
          <FileEditor path={path} height={height} />
        )}
      </div>
    );
  }
  return (
    <Callout tone="info" title="No preview for this file type" actions={<OpenLinks path={path} />}>
      Download it to open it in another program.
    </Callout>
  );
}
