export type Kind = 'notebook' | 'group' | 'section' | 'page';
export interface NoteNode {
  id: string;
  kind: Kind;
  name: string;
  path: string;
  children: NoteNode[];
}
export function isRemoteNotebook({ kind, path }: Pick<NoteNode, 'kind' | 'path'>): boolean {
  return kind === 'notebook' && /^(?:(?:onenote:)?https?:\/\/|(?:\\\\|\/\/)(?![?.][\\/]))[^\\/]+/i.test(path);
}

export type Source =
  | { type: 'file'; path: string }
  | { type: 'onenote'; id: string; kind: Exclude<Kind, 'group'>; name: string; path: string; pageGuid?: string };
export type Status = 'ready' | 'running' | 'done' | 'error';
export interface Job {
  key: string;
  name: string;
  detail: string;
  source: Source;
  status: Status;
  result?: string;
  error?: string;
}

export const extensions = ['one', 'onetoc2', 'onepkg'];
export const basename = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
export function supported(path: string) {
  const name = basename(path);
  return name.includes('.') && extensions.includes(name.split('.').at(-1)?.toLowerCase() || '');
}

export function fileJobs(paths: string[], windows = false): Job[] {
  return paths.filter(supported).map(path => ({
    key: `file:${windows ? path.replace(/\//g, '\\').toLowerCase() : path}`,
    name: basename(path), detail: path, source: { type: 'file', path }, status: 'ready',
  }));
}

export function liveJob(node: NoteNode, breadcrumb: string): Job | null {
  if (node.kind === 'group') return null;
  return {
    key: `live:${node.id}`, name: node.name,
    detail: node.path ? `${breadcrumb} — ${node.path}` : breadcrumb,
    source: { type: 'onenote', id: node.id, kind: node.kind, name: node.name, path: node.path },
    status: 'ready',
  };
}

export function mergeJobs(old: Job[], added: Job[]): Job[] {
  const map = new Map(old.map(job => [job.key, job]));
  for (const job of added) if (!map.has(job.key)) map.set(job.key, job);
  return [...map.values()];
}

export function filterTree(nodes: NoteNode[], query: string): NoteNode[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return nodes;
  return nodes.flatMap(node => {
    if (node.name.toLocaleLowerCase().includes(q)) return [node];
    const children = filterTree(node.children, q);
    return children.length ? [{ ...node, children }] : [];
  });
}

export function flattenNodes(nodes: NoteNode[], parent = ''): { node: NoteNode; breadcrumb: string }[] {
  return nodes.flatMap(node => {
    const breadcrumb = parent ? `${parent} / ${node.name}` : node.name;
    return [{ node, breadcrumb }, ...flattenNodes(node.children, breadcrumb)];
  });
}
