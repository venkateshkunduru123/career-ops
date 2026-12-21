// Settings → Plugins: optional integrations that need a key or talk to an
// outside service. Switching one on goes through career-ops' own command,
// which records your consent and pins the plugin's files.
import { BookOpen, KeyRound, Plug, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Markdown } from '../../components/markdown.tsx';
import { useToast } from '../../components/toast.tsx';
import { ToolPanel } from '../../components/tool-form.tsx';
import {
  Badge, Button, Callout, Card, ConfirmDialog, Dialog, EmptyState, ErrorBlock, ExternalLink, IconButton, Input, LinkButton, LoadingBlock, Mono, PageHeader, Row,
} from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { plural, safeHref } from '../../lib/format.ts';
import { invalidateData } from '../../lib/queries.ts';
import type { Op } from './config/api.ts';

type EnvState = { name: string; set: boolean };
type Installed = {
  id: string; name: string; version: string | null; description: string; hooks: string[];
  requiredEnv: EnvState[]; optionalEnv: EnvState[]; allowedHosts: string[]; allowsLocalhost: boolean; homepage: string | null;
  source: 'bundled' | 'approved' | 'off-registry' | 'unverified' | string;
  configured: boolean; active: boolean; missingEnv: string[]; consented: boolean;
  settings: Record<string, unknown>; documentedSettings: Array<{ key: string; example: string; help: string }>;
  hasSkill: boolean; successor: string | null;
};
type RegistryEntry = {
  id: string; name: string; description: string; repo: string | null; author: string | null; hooks: string[]; requiredEnv: string[];
  allowedHosts: string[]; version: string | null; license: string | null; replacesBundled: boolean; installed: boolean;
};
type PluginsData = {
  file: { path: string; exists: boolean; hash: string; parseError: string | null };
  installed: Installed[];
  registry: RegistryEntry[];
  message?: string;
  keptComments?: boolean;
};

const KEY = ['config', 'plugins'] as const;

const HOOK_TEXT: Record<string, string> = {
  provider: 'Adds a job source to the scanner',
  ingest: 'Imports job leads into your inbox',
  search: 'Searches for jobs when you ask',
  notify: 'Sends you notifications',
  export: 'Copies your applications list to an outside service',
};

const SOURCE: Record<string, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'danger'; title: string }> = {
  bundled: { label: 'Ships with career-ops', tone: 'neutral', title: 'Reviewed as part of career-ops itself.' },
  approved: { label: 'Approved community plugin', tone: 'ok', title: 'Installed at the exact version career-ops maintainers reviewed.' },
  'off-registry': { label: 'Not the approved version', tone: 'warn', title: 'Installed from a community repository at a different version than the reviewed one.' },
  unverified: { label: 'Not reviewed', tone: 'danger', title: 'Not reviewed by career-ops. You are trusting its author.' },
};

function isScalar(value: unknown): value is string | number | boolean {
  return ['string', 'number', 'boolean'].includes(typeof value);
}

/** Text typed into a setting, as the value it most plainly means. */
function parseSetting(text: string, like?: unknown): string | number | boolean {
  const t = text.trim();
  if (typeof like === 'string') return t;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return t;
}

function SettingsEditor({ plugin, file, onSaved }: { plugin: Installed; file: PluginsData['file']; onSaved: (data: PluginsData) => void }) {
  const toast = useToast();
  const existing = Object.entries(plugin.settings);
  const editable = existing.filter(([, v]) => isScalar(v)).map(([k]) => k);
  const complex = existing.filter(([, v]) => !isScalar(v));
  const documented = plugin.documentedSettings.filter((d) => !(d.key in plugin.settings));
  const [values, setValues] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<Array<{ key: string; value: string }>>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const shown = (key: string) => (key in values ? values[key] : key in plugin.settings ? String(plugin.settings[key]) : '');
  const ops: Op[] = [];
  for (const key of editable) {
    if (removed.includes(key)) ops.push({ op: 'delete', path: ['plugins', plugin.id, key], prune: false });
    else if (key in values && values[key].trim() !== String(plugin.settings[key])) {
      if (values[key].trim() === '') ops.push({ op: 'delete', path: ['plugins', plugin.id, key], prune: false });
      else ops.push({ op: 'set', path: ['plugins', plugin.id, key], value: parseSetting(values[key], plugin.settings[key]) });
    }
  }
  for (const doc of documented) {
    if ((values[doc.key] ?? '').trim() !== '') ops.push({ op: 'set', path: ['plugins', plugin.id, doc.key], value: parseSetting(values[doc.key]) });
  }
  const badKey = extra.find((e) => e.key.trim() !== '' && (!/^[a-z_][a-z0-9_]*$/i.test(e.key.trim()) || e.key.trim() === 'enabled' || /(key|token|secret|password)/i.test(e.key)));
  for (const e of extra) {
    if (e.key.trim() && e.value.trim() && e !== badKey) ops.push({ op: 'set', path: ['plugins', plugin.id, e.key.trim()], value: parseSetting(e.value) });
  }

  const save = async () => {
    setSaving(true);
    try {
      const data = await api.patch<PluginsData>('/config/plugins', { baseHash: file.hash, ops });
      toast.ok('Settings saved');
      setValues({});
      setExtra([]);
      setRemoved([]);
      onSaved(data);
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!file.exists) {
    return <p className="text-[13px] text-muted">Settings are kept in config/plugins.yml, which is created when you switch a plugin on.</p>;
  }
  const nothing = editable.length === 0 && documented.length === 0 && extra.length === 0 && complex.length === 0;
  return (
    <div>
      {nothing && <p className="mb-2 text-[13px] text-muted">This plugin has no settings in your file.</p>}
      <div className="space-y-2">
        {editable.filter((k) => !removed.includes(k)).map((key) => (
          <div key={key} className="grid grid-cols-[160px_1fr_32px] items-center gap-2">
            <code className="truncate font-mono text-[12.5px]">{key}</code>
            <Input value={shown(key)} aria-label={key} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} />
            <IconButton label={`Remove ${key}`} onClick={() => setRemoved((r) => [...r, key])}><Trash2 className="size-4" /></IconButton>
          </div>
        ))}
        {documented.map((doc) => (
          <div key={doc.key} className="grid grid-cols-[160px_1fr_32px] items-start gap-2">
            <code className="truncate pt-2 font-mono text-[12.5px]">{doc.key}</code>
            <div>
              <Input value={shown(doc.key)} aria-label={doc.key} placeholder={`Not set. Example: ${doc.example}`} onChange={(e) => setValues((v) => ({ ...v, [doc.key]: e.target.value }))} />
              {doc.help && <div className="mt-0.5 text-[12.5px] text-muted">{doc.help[0].toUpperCase() + doc.help.slice(1)}.</div>}
            </div>
            <span />
          </div>
        ))}
        {extra.map((row, i) => (
          <div key={i} className="grid grid-cols-[160px_1fr_32px] items-center gap-2">
            <Input value={row.key} aria-label="Setting name" placeholder="name" onChange={(e) => setExtra((list) => list.map((r, idx) => (idx === i ? { ...r, key: e.target.value } : r)))} />
            <Input value={row.value} aria-label="Setting value" placeholder="value" onChange={(e) => setExtra((list) => list.map((r, idx) => (idx === i ? { ...r, value: e.target.value } : r)))} />
            <IconButton label="Remove" onClick={() => setExtra((list) => list.filter((_r, idx) => idx !== i))}><Trash2 className="size-4" /></IconButton>
          </div>
        ))}
      </div>
      {complex.length > 0 && (
        <p className="mt-2 text-[12.5px] text-muted">
          {complex.map(([k]) => k).join(', ')} {complex.length === 1 ? 'holds' : 'hold'} more than a single value and {complex.length === 1 ? 'is' : 'are'} edited in <Link className="text-accent hover:underline" to="/settings/file/plugins">the file</Link>.
        </p>
      )}
      {badKey && (
        <p className="mt-2 text-[12.5px] text-danger">
          "{badKey.key}" cannot be saved here. {/(key|token|secret|password)/i.test(badKey.key) ? 'Keys and tokens belong on the Secrets & environment page.' : 'Use letters, digits and underscores; "enabled" is set with the switch.'}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setExtra((list) => [...list, { key: '', value: '' }])}>Add a setting</Button>
        <Button size="sm" variant="primary" icon={<Save className="size-4" />} loading={saving} disabled={ops.length === 0 || Boolean(badKey)} onClick={() => void save()}>Save settings</Button>
        {ops.length > 0 && <Badge tone="warn">{plural(ops.length, 'unsaved change')}</Badge>}
        <span className="text-[12.5px] text-muted">Never put keys or tokens here.</span>
      </div>
    </div>
  );
}

function SkillDialog({ plugin, onClose }: { plugin: Installed | null; onClose: () => void }) {
  const skill = useQuery({
    queryKey: ['config', 'plugin-skill', plugin?.id],
    queryFn: () => api.get<{ body: string; flags: string[]; source: string }>(`/config/plugins/${plugin!.id}/skill`),
    enabled: Boolean(plugin),
    staleTime: 60_000,
  });
  return (
    <Dialog open={plugin !== null} onClose={onClose} size="xl" title={`How to use ${plugin?.name ?? ''}`} description="Written by the plugin's author. It is documentation for you to read; nothing in it changes how this app or the assistant behaves." footer={<Button onClick={onClose}>Close</Button>}>
      {skill.isLoading && <LoadingBlock />}
      {skill.error && <ErrorBlock error={skill.error} onRetry={() => void skill.refetch()} />}
      {skill.data && (
        <>
          {skill.data.flags.map((flag) => <Callout key={flag} tone="warn" className="mb-3">{flag}</Callout>)}
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-line p-4">
            <Markdown>{skill.data.body}</Markdown>
          </div>
        </>
      )}
    </Dialog>
  );
}

function EnvList({ items, required }: { items: EnvState[]; required: boolean }) {
  if (items.length === 0) return <span className="text-muted">None</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((e) => (
        <Badge key={e.name} tone={e.set ? 'ok' : required ? 'warn' : 'neutral'} title={e.set ? 'Set in Secrets & environment' : 'Not set'}>
          <KeyRound className="size-3" />{e.name}{e.set ? '' : required ? ' — missing' : ' — not set'}
        </Badge>
      ))}
    </div>
  );
}

function PluginCard({ plugin, file, busy, onEnable, onDisable, onSkill, onSaved }: {
  plugin: Installed; file: PluginsData['file']; busy: boolean; onEnable: () => void; onDisable: () => void; onSkill: () => void; onSaved: (data: PluginsData) => void;
}) {
  const source = SOURCE[plugin.source] ?? { label: plugin.source, tone: 'neutral' as const, title: '' };
  const homepage = safeHref(plugin.homepage);
  const runnable = plugin.hooks.some((h) => h !== 'provider');
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold">{plugin.name}</h2>
            <Mono>{plugin.id}</Mono>
            {plugin.version && <span className="text-[12.5px] text-muted">v{plugin.version}</span>}
            {plugin.active ? <Badge tone="ok">On</Badge> : plugin.configured ? <Badge tone="warn">On, but missing keys</Badge> : <Badge>Off</Badge>}
            <Badge tone={source.tone} title={source.title}>{source.label}</Badge>
          </div>
          <p className="mt-1 text-[13.5px] text-ink-2">{plugin.description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {plugin.hasSkill && <Button size="sm" variant="ghost" icon={<BookOpen className="size-4" />} onClick={onSkill}>How to use</Button>}
          {plugin.configured ? <Button size="sm" loading={busy} onClick={onDisable}>Switch off</Button> : <Button size="sm" variant="primary" loading={busy} onClick={onEnable}>Switch on…</Button>}
        </div>
      </div>
      {plugin.configured && plugin.missingEnv.length > 0 && (
        <Callout tone="warn" className="mt-3" title="It will not run yet" actions={<LinkButton size="sm" to="/settings/environment">Add the keys</LinkButton>}>
          {plural(plugin.missingEnv.length, 'key')} it needs {plugin.missingEnv.length === 1 ? 'is' : 'are'} not set: {plugin.missingEnv.join(', ')}.
        </Callout>
      )}
      {plugin.successor && (
        <Callout tone="info" className="mt-3">A maintained community version of this plugin exists ({plugin.successor}); see the list below.</Callout>
      )}
      <div className="mt-3 grid gap-x-8 lg:grid-cols-2">
        <div>
          <Row label="What it does">{plugin.hooks.map((h) => HOOK_TEXT[h] ?? h).join('; ')}.</Row>
          <Row label="Keys it needs"><EnvList items={plugin.requiredEnv} required /></Row>
          {plugin.optionalEnv.length > 0 && <Row label="Optional keys"><EnvList items={plugin.optionalEnv} required={false} /></Row>}
          <Row label="Sites it contacts">
            {plugin.allowedHosts.length ? <span className="break-words font-mono text-[12.5px]">{plugin.allowedHosts.join(', ')}{plugin.allowsLocalhost ? ', this computer' : ''}</span> : <span className="text-muted">None declared</span>}
          </Row>
          {homepage && <Row label="More"><ExternalLink href={homepage}>{homepage.replace(/^https?:\/\//, '').replace(/\/$/, '')}</ExternalLink></Row>}
        </div>
        <div className="mt-3 lg:mt-0">
          <div className="mb-2 text-[13px] font-medium text-ink-2">Settings (not secret)</div>
          <SettingsEditor key={`${plugin.id}:${file.hash}`} plugin={plugin} file={file} onSaved={onSaved} />
        </div>
      </div>
      {plugin.active && runnable && (
        <div className="mt-3">
          <ToolPanel id="plugins-run" preset={{ id: plugin.id, dryRun: true }} title={`Run ${plugin.name} now`} description="Starts with preview on: nothing is saved until you turn preview off." />
        </div>
      )}
      {plugin.active && !runnable && <p className="mt-3 text-[13px] text-muted">This plugin runs as part of a scan, for scanner entries that name it as their reader.</p>}
    </Card>
  );
}

export default function PluginsSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: KEY, queryFn: () => api.get<PluginsData>('/config/plugins'), staleTime: 10_000 });
  const [consent, setConsent] = useState<Installed | null>(null);
  const [turningOff, setTurningOff] = useState<Installed | null>(null);
  const [skill, setSkill] = useState<Installed | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const header = (
    <PageHeader
      title="Plugins"
      description="Optional integrations that need a key or talk to an outside service: importing leads from email, a paid job source, mirroring your applications to Notion. All are off until you switch them on, and none can ever apply to a job for you."
      actions={<LinkButton size="sm" to="/settings/environment" icon={<KeyRound className="size-4" />}>Secrets & environment</LinkButton>}
    />
  );
  if (query.isLoading) return <div>{header}<LoadingBlock /></div>;
  if (query.error || !query.data) return <div>{header}<ErrorBlock error={query.error ?? new Error('No data.')} onRetry={() => void query.refetch()} /></div>;
  const data = query.data;

  const apply = (next: PluginsData) => {
    qc.setQueryData(KEY, next);
    invalidateData(qc);
  };

  const act = async (plugin: Installed, on: boolean) => {
    setBusy(plugin.id);
    try {
      const next = await api.post<PluginsData>(`/config/plugins/${plugin.id}/${on ? 'enable' : 'disable'}`, on ? { confirm: true } : {});
      apply(next);
      const now = next.installed.find((p) => p.id === plugin.id);
      if (on) toast.ok(now && now.missingEnv.length ? `${plugin.name} is switched on. It still needs: ${now.missingEnv.join(', ')}.` : `${plugin.name} is switched on.`);
      else toast.ok(`${plugin.name} is switched off.`);
      setConsent(null);
      setTurningOff(null);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(null);
    }
  };

  const community = data.registry;
  return (
    <div>
      {header}
      {data.file.parseError && (
        <Callout tone="danger" className="mb-4" title="config/plugins.yml has a syntax error" actions={<LinkButton size="sm" to="/settings/file/plugins">Open the file</LinkButton>}>
          {data.file.parseError} Until it is fixed every plugin is treated as off and nothing can be switched on.
        </Callout>
      )}
      <h2 className="mb-2 text-[15px] font-semibold">Installed ({data.installed.length})</h2>
      {data.installed.length === 0 ? (
        <EmptyState icon={<Plug />} title="No plugins found">career-ops ships its plugins in its plugins folder. If the list is empty, the career-ops folder on the System page may not be the right one.</EmptyState>
      ) : (
        data.installed.map((plugin) => (
          <PluginCard
            key={plugin.id}
            plugin={plugin}
            file={data.file}
            busy={busy === plugin.id}
            onEnable={() => setConsent(plugin)}
            onDisable={() => setTurningOff(plugin)}
            onSkill={() => setSkill(plugin)}
            onSaved={apply}
          />
        ))
      )}

      <h2 className="mb-1 mt-8 text-[15px] font-semibold">Approved community plugins ({community.length})</h2>
      <p className="mb-3 max-w-3xl text-[13px] text-muted">
        Plugins written by other people that career-ops' maintainers reviewed at one exact version. Installing one downloads that person's code onto your computer and runs it with access to your files,
        so this app does not install plugins for you. Each entry links to its repository, where you can read the code and its install instructions; once installed it appears in the list above.
      </p>
      {community.length === 0 ? (
        <EmptyState title="The list is empty">No community plugins are approved in this version of career-ops.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {community.map((entry) => {
            const repo = safeHref(entry.repo);
            return (
              <div key={entry.name} className="rounded-xl border border-line bg-surface p-3.5 shadow-card">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold">{entry.name.replace(/^career-ops-plugin-/, '')}</span>
                  {entry.version && <span className="text-[12.5px] text-muted">v{entry.version}</span>}
                  {entry.installed ? <Badge tone="ok">Installed</Badge> : <Badge>Not installed</Badge>}
                  {entry.replacesBundled && <Badge tone="info" title="A maintained version of a plugin that ships with career-ops">Replaces the built-in {entry.id}</Badge>}
                </div>
                <p className="mt-1 text-[13px] leading-snug text-ink-2">{entry.description}</p>
                <div className="mt-2 space-y-0.5 text-[12.5px] text-muted">
                  <div>{entry.hooks.map((h) => HOOK_TEXT[h] ?? h).join('; ')}.{entry.author ? ` By ${entry.author}.` : ''}{entry.license ? ` ${entry.license} licence.` : ''}</div>
                  <div>Keys it needs: {entry.requiredEnv.length ? <span className="font-mono">{entry.requiredEnv.join(', ')}</span> : 'none'}</div>
                  {entry.allowedHosts.length > 0 && <div className="break-words">Sites it contacts: <span className="font-mono">{entry.allowedHosts.join(', ')}</span></div>}
                  {repo && <div><ExternalLink href={repo}>{repo.replace(/^https?:\/\//, '')}</ExternalLink></div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={consent !== null}
        onClose={() => setConsent(null)}
        title={`Switch on ${consent?.name ?? ''}?`}
        description="You are allowing this plugin to do the following. career-ops records your consent and a fingerprint of the plugin's files, and refuses to load it if those files later change without a new version."
        footer={
          <>
            <Button onClick={() => setConsent(null)}>Cancel</Button>
            <Button variant="primary" loading={busy === consent?.id} disabled={Boolean(data.file.parseError)} onClick={() => consent && void act(consent, true)}>I agree, switch it on</Button>
          </>
        }
      >
        {consent && (
          <div className="text-[13.5px]">
            {consent.source === 'unverified' || consent.source === 'off-registry' ? (
              <Callout tone="danger" className="mb-3" title="This plugin was not reviewed by career-ops">Its code runs on your computer with access to your files. Switch it on only if you trust its author.</Callout>
            ) : null}
            <Row label="What it does">{consent.hooks.map((h) => HOOK_TEXT[h] ?? h).join('; ')}.</Row>
            <Row label="Keys it reads">{consent.requiredEnv.length ? <span className="font-mono text-[12.5px]">{consent.requiredEnv.map((e) => e.name).join(', ')}</span> : 'None'}</Row>
            <Row label="Sites it contacts">{consent.allowedHosts.length ? <span className="break-words font-mono text-[12.5px]">{consent.allowedHosts.join(', ')}{consent.allowsLocalhost ? ', this computer' : ''}</span> : 'None declared'}</Row>
            <Row label="Ships a how-to">{consent.hasSkill ? 'Yes. It is shown to you as documentation only.' : 'No'}</Row>
            <p className="mt-3 text-[12.5px] text-muted">
              Changes: your consent in plugins.lock, and "enabled: true" for {consent.id} in config/plugins.yml{data.file.exists ? '' : ' (the file is created)'}.
              {consent.requiredEnv.some((e) => !e.set) && ' It will not run until its keys are set on the Secrets & environment page.'}
            </p>
          </div>
        )}
      </Dialog>
      <ConfirmDialog open={turningOff !== null} onClose={() => setTurningOff(null)} onConfirm={() => turningOff && void act(turningOff, false)} confirmLabel="Switch off" loading={busy === turningOff?.id} title={`Switch off ${turningOff?.name ?? ''}?`}>
        Sets "enabled: false" for it in config/plugins.yml. Its settings and keys stay where they are, so switching it back on is one click.
      </ConfirmDialog>
      <SkillDialog plugin={skill} onClose={() => setSkill(null)} />
    </div>
  );
}
