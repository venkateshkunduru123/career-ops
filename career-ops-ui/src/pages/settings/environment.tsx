// Secrets and environment switches (.env). Secret values are write-only here:
// the server never sends them back, only whether a key is set.
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, Callout, Card, ConfirmDialog, Dialog, ErrorBlock, Field, Input, LoadingBlock, PageHeader } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { invalidateData, keys } from '../../lib/queries.ts';

type Entry = { key: string; set: boolean; secret: boolean; value: string | null; preview: string | null };
type Documented = { key: string; help: string; example: string; section: string };
type EnvData = { exists: boolean; hash: string; entries: Entry[]; documented: Documented[] };

const SECRET_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH)/i;

export default function EnvironmentSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const env = useQuery({ queryKey: keys.env, queryFn: () => api.get<EnvData>('/env') });
  const [editing, setEditing] = useState<{ key: string; secret: boolean; help?: string; isNew?: boolean } | null>(null);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (env.isLoading) return <LoadingBlock />;
  if (env.error) return <ErrorBlock error={env.error} onRetry={() => void env.refetch()} />;
  const data = env.data!;
  const byKey = new Map(data.entries.map((e) => [e.key, e]));
  const documentedKeys = new Set(data.documented.map((d) => d.key));
  const sections = [...new Set(data.documented.map((d) => d.section))];
  const custom = data.entries.filter((e) => !documentedKeys.has(e.key));

  const open = (key: string, secret: boolean, help?: string) => {
    setEditing({ key, secret, help });
    setName(key);
    setValue(secret ? '' : byKey.get(key)?.value ?? '');
  };

  const save = async () => {
    const key = (editing?.isNew ? name : editing?.key ?? '').trim();
    if (!key) return;
    setBusy(true);
    try {
      await api.put('/env', { set: { [key]: value }, baseHash: data.exists ? data.hash : '' });
      toast.ok(`${key} saved`);
      setEditing(null);
      await qc.invalidateQueries({ queryKey: keys.env });
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await api.put('/env', { unset: [removing], baseHash: data.exists ? data.hash : '' });
      toast.ok(`${removing} removed`);
      setRemoving(null);
      await qc.invalidateQueries({ queryKey: keys.env });
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  const row = (key: string, help?: string) => {
    const entry = byKey.get(key);
    const secret = entry?.secret ?? SECRET_RE.test(key);
    return (
      <div key={key} className="flex flex-wrap items-start gap-3 border-b border-line py-3 last:border-b-0">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono text-[13px] font-semibold">{key}</code>
            {entry?.set ? <Badge tone="ok">Set</Badge> : <Badge>Not set</Badge>}
            {secret && <Badge tone="violet">Secret</Badge>}
          </div>
          {entry?.set && <div className="mt-0.5 font-mono text-[12.5px] text-ink-2">{secret ? entry.preview : entry.value}</div>}
          {help && <p className="mt-1 max-w-2xl text-[12.5px] leading-snug text-muted">{help}</p>}
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Button size="sm" onClick={() => open(key, secret, help)}>{entry?.set ? (secret ? 'Replace' : 'Edit') : 'Set'}</Button>
          {entry && <Button size="sm" variant="ghost" aria-label={`Remove ${key}`} onClick={() => setRemoving(key)}><Trash2 className="size-4" /></Button>}
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Secrets & environment"
        description="API keys and switches stored in career-ops' .env file. Secret values are never shown again after you save them, and no AI run can read this file."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => { setEditing({ key: '', secret: false, isNew: true }); setName(''); setValue(''); }}>Add a variable</Button>}
      />
      <Callout tone="info" className="mb-4">
        You only need keys here for the optional API-key evaluators (Gemini, OpenRouter, OpenAI-compatible) and for plugins. The AI workflows in this app run on your Claude Code login and need none of these.
      </Callout>
      {custom.length > 0 && (
        <Card className="mb-4">
          <h2 className="mb-1 text-[15px] font-semibold">Your variables</h2>
          {custom.map((e) => row(e.key))}
        </Card>
      )}
      {sections.map((section) => (
        <Card key={section} className="mb-4">
          <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold"><KeyRound className="size-4 text-muted" />{section}</h2>
          {data.documented.filter((d) => d.section === section).map((d) => row(d.key, d.help))}
        </Card>
      ))}
      {data.documented.length === 0 && custom.length === 0 && <Callout tone="info">No variables yet. Add one to create the .env file.</Callout>}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.isNew ? 'Add a variable' : `Set ${editing?.key}`}
        description={editing?.help}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={editing?.isNew ? !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name.trim()) : false} onClick={() => void save()}>Save</Button>
          </>
        }
      >
        <div className="space-y-3">
          {editing?.isNew && (
            <Field label="Name" help="Letters, digits and underscores, e.g. APIFY_TOKEN.">
              <Input value={name} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder="MY_API_KEY" autoFocus />
            </Field>
          )}
          <Field label="Value" help={(editing?.isNew ? SECRET_RE.test(name) : editing?.secret) ? 'Stored in .env on this computer. It will not be shown again.' : undefined}>
            <Input
              type={(editing?.isNew ? SECRET_RE.test(name) : editing?.secret) ? 'password' : 'text'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete="off"
              autoFocus={!editing?.isNew}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
          </Field>
        </div>
      </Dialog>
      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} onConfirm={() => void remove()} danger confirmLabel="Remove" loading={busy} title={`Remove ${removing}?`}>
        The line is deleted from .env. Anything that needs this value will stop working until you set it again.
      </ConfirmDialog>
    </div>
  );
}
