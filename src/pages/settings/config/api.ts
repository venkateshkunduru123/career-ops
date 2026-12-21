// Data access for the configuration editors (profile, scanner configuration).
//
// The server applies small edit lists to the YAML file in place, so a save
// changes only the lines of the fields that changed.
import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiFailure, errorMessage } from '../../../lib/api.ts';
import { keys } from '../../../lib/queries.ts';

export type PathSeg = string | number;

export type Op =
  | { op: 'set'; path: PathSeg[]; value: unknown }
  | { op: 'delete'; path: PathSeg[]; prune?: boolean }
  | { op: 'list'; path: PathSeg[]; value: Array<string | number | boolean> }
  | { op: 'insert'; path: PathSeg[]; index?: number; value: unknown }
  | { op: 'remove'; path: PathSeg[] }
  | { op: 'move'; path: PathSeg[]; from: number; to: number };

export type Issue = { level: 'error' | 'warn' | 'info'; path: string | null; message: string };
export type ConfigKind = 'profile' | 'portals';
export type OrderHints = Record<string, string[]>;

export type ConfigPayload = {
  kind: ConfigKind;
  path: string;
  exists: boolean;
  hash: string;
  size: number;
  mtime: string | null;
  data: Record<string, any>;
  parseError: string | null;
  issues: Issue[];
  issuesPending: boolean;
  extra: Record<string, any>;
  minimal?: boolean;
  changed?: boolean;
};

export const configKey = (kind: ConfigKind) => ['config', kind] as const;

export function pathKey(path: PathSeg[]): string {
  return path.join('.');
}

export function getIn(data: unknown, path: PathSeg[]): any {
  let cur: any = data;
  for (const seg of path) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[seg as any];
  }
  return cur;
}

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function useConfig(kind: ConfigKind) {
  return useQuery({
    queryKey: configKey(kind),
    queryFn: () => api.get<ConfigPayload>(`/config/${kind}`),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
    // A save answers before the slower scanner check has run; read again to pick up its findings.
    refetchInterval: (query) => (query.state.data?.issuesPending ? 1500 : false),
  });
}

export type Saver = {
  /** Apply edits. Resolves to the new state, or null when the save failed (the reason is in `problem`). */
  save: (ops: Op[], order?: OrderHints) => Promise<ConfigPayload | null>;
  saving: boolean;
  problem: { conflict: boolean; message: string } | null;
  clearProblem: () => void;
};

/** One save at a time per file, each made from the version the previous one produced. */
export function useSaver(kind: ConfigKind): Saver {
  const qc = useQueryClient();
  const [pending, setPending] = useState(0);
  const [problem, setProblem] = useState<Saver['problem']>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const save = useCallback(
    (ops: Op[], order?: OrderHints) => {
      const run = async (): Promise<ConfigPayload | null> => {
        if (ops.length === 0) return qc.getQueryData<ConfigPayload>(configKey(kind)) ?? null;
        try {
          await qc.cancelQueries({ queryKey: configKey(kind) });
          const current = qc.getQueryData<ConfigPayload>(configKey(kind));
          if (!current) throw new Error('The file has not been loaded yet.');
          const next = await api.patch<ConfigPayload>(`/config/${kind}`, { baseHash: current.hash, ops, order });
          qc.setQueryData(configKey(kind), next);
          void qc.invalidateQueries({ queryKey: keys.file(next.path) });
          void qc.invalidateQueries({ queryKey: keys.doctor });
          void qc.invalidateQueries({ queryKey: keys.files });
          setProblem(null);
          return next;
        } catch (err) {
          setProblem({ conflict: err instanceof ApiFailure && err.code === 'conflict', message: errorMessage(err) });
          return null;
        }
      };
      setPending((n) => n + 1);
      const result = chain.current.then(run, run);
      chain.current = result;
      void result.finally(() => setPending((n) => n - 1));
      return result;
    },
    [kind, qc],
  );

  return { save, saving: pending > 0, problem, clearProblem: () => setProblem(null) };
}

/** "tracked_companies[12].name" -> words a person can follow, using the loaded data for names. */
export function describeIssuePath(path: string | null, data: Record<string, any>): string | null {
  if (!path) return null;
  const m = /^(tracked_companies|job_boards|search_queries)\[(\d+)\](?:\.(.+))?$/.exec(path);
  if (m) {
    const noun = m[1] === 'tracked_companies' ? 'Company' : m[1] === 'job_boards' ? 'Job board' : 'Search';
    const entry = data?.[m[1]]?.[Number(m[2])];
    const name = entry && typeof entry.name === 'string' && entry.name ? `"${entry.name}"` : `#${Number(m[2]) + 1}`;
    return `${noun} ${name}${m[3] ? `, ${m[3]}` : ''}`;
  }
  return path.replace(/\[(\d+)\]/g, (_all, n) => ` entry ${Number(n) + 1}`);
}
