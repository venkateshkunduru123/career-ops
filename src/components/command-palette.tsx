// Ctrl+K: jump to any page, start any AI workflow, open any tool or file.
import { Bot, CornerDownLeft, FileText, Search, Wrench } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useFilesIndex, useModes, useTools } from '../lib/queries.ts';
import { NAV_ITEMS } from '../nav.ts';
import { cx } from './ui.tsx';

type Entry = { id: string; label: string; hint: string; group: string; to: string; icon: typeof Search; haystack: string };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const modes = useModes();
  const tools = useTools();
  const files = useFilesIndex();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    for (const item of NAV_ITEMS) {
      out.push({ id: `nav:${item.to}`, label: item.label, hint: item.description, group: 'Go to', to: item.to, icon: item.icon, haystack: `${item.label} ${item.description} ${item.keywords ?? ''}` });
    }
    for (const mode of modes.data?.modes ?? []) {
      if (!mode.available) continue;
      out.push({ id: `mode:${mode.id}`, label: mode.title, hint: mode.description, group: 'AI workflows', to: `/assistant/new/${mode.id}`, icon: Bot, haystack: `${mode.title} ${mode.id} ${mode.description}` });
    }
    for (const tool of tools.data ?? []) {
      if (!tool.available) continue;
      out.push({ id: `tool:${tool.id}`, label: tool.title, hint: tool.description, group: 'Tools', to: `/tools/${tool.id}`, icon: Wrench, haystack: `${tool.title} ${tool.id} ${tool.script} ${tool.description}` });
    }
    for (const file of files.data ?? []) {
      out.push({ id: `file:${file.id}`, label: file.title, hint: file.path, group: 'Your files', to: file.editorRoute ?? `/settings/file/${file.id}`, icon: FileText, haystack: `${file.title} ${file.path} ${file.description}` });
    }
    return out.map((e) => ({ ...e, haystack: e.haystack.toLowerCase() }));
  }, [modes.data, tools.data, files.data]);

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return entries.filter((e) => e.group === 'Go to');
    return entries
      .filter((e) => words.every((w) => e.haystack.includes(w)))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(words[0])) - Number(a.label.toLowerCase().startsWith(words[0])))
      .slice(0, 40);
  }, [entries, query]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    navigate(entry.to);
  };

  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/45 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="animate-in w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop" role="dialog" aria-label="Search">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
              else if (e.key === 'Escape') onClose();
            }}
            placeholder="Search pages, AI workflows, tools and files…"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 && <div className="px-3 py-8 text-center text-[13.5px] text-muted">Nothing matches "{query}".</div>}
          {results.map((entry, i) => {
            const header = entry.group !== lastGroup ? entry.group : null;
            lastGroup = entry.group;
            return (
              <div key={entry.id}>
                {header && <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{header}</div>}
                <button
                  type="button"
                  data-index={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(entry)}
                  className={cx('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left', i === active ? 'bg-accent-soft' : '')}
                >
                  <entry.icon className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{entry.label}</span>
                    <span className="block truncate text-[12.5px] text-muted">{entry.hint}</span>
                  </span>
                  {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
