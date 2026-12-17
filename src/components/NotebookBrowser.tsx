import { useMemo, useState, type ReactNode } from 'react';
import { Button, Input, Spinner } from '@fluentui/react-components';
import {
  Add20Regular, ChevronDown16Regular, ChevronRight16Regular, Search20Regular,
  ArrowClockwise20Regular, Cloud16Regular, Notebook20Regular, Folder20Regular, Document20Regular,
} from '@fluentui/react-icons';
import { isRemoteNotebook, filterTree, liveJob, flattenNodes, type NoteNode, type Job } from '../model';

interface Props {
  nodes: NoteNode[];
  loading: boolean;
  connected: boolean;
  available: boolean;
  busy: boolean;
  error: string;
  queued: Set<string>;
  onConnect: () => void;
  onAdd: (jobs: Job[]) => void;
}

const icons = {
  notebook: Notebook20Regular, group: Folder20Regular,
  section: Notebook20Regular, page: Document20Regular,
};

function toggleMember(previous: Set<string>, id: string) {
  const next = new Set(previous);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function NotebookBrowser({ nodes, loading, connected, available, busy, error, queued, onConnect, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const filtered = useMemo(() => filterTree(nodes, query), [nodes, query]);
  const all = useMemo(() => flattenNodes(nodes), [nodes]);
  const selectableNotebooks = all.filter(({ node }) => node.kind === 'notebook' && !queued.has(`live:${node.id}`));
  const allNotebooksSelected = selectableNotebooks.length > 0
    && selectableNotebooks.every(({ node }) => selected.has(node.id));
  const selection = all.filter(({ node }) => selected.has(node.id) && node.kind !== 'group' && !queued.has(`live:${node.id}`));
  const disabled = busy || loading;

  function toggleAllNotebooks() {
    const notebookIds = selectableNotebooks.map(({ node }) => node.id);
    setSelected(previous => {
      const next = new Set(previous);
      for (const id of notebookIds) {
        if (allNotebooksSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  function addSelection() {
    onAdd(selection.map(({ node, breadcrumb }) => liveJob(node, breadcrumb)).filter((job): job is Job => job !== null));
    setSelected(new Set());
  }

  function renderRows(list: NoteNode[], depth = 0, parent = ''): ReactNode {
    return list.map(node => {
      const Icon = icons[node.kind];
      const branch = node.children.length > 0;
      const searching = !!query.trim();
      const open = searching || expanded.has(node.id);
      const breadcrumb = parent ? `${parent} / ${node.name}` : node.name;
      const already = queued.has(`live:${node.id}`);
      return (
        <div key={node.id}>
          <div className={`tree-row${already ? ' queued' : ''}`} style={{ paddingLeft: 8 + depth * 18 }}>
            <button type="button" className="tree-expand" aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
              aria-expanded={branch ? open : undefined} disabled={!branch || searching}
              onClick={() => setExpanded(previous => toggleMember(previous, node.id))}>
              {branch && (open ? <ChevronDown16Regular /> : <ChevronRight16Regular />)}
            </button>
            <Icon className={`tree-icon ${node.kind}`} />
            <div className="tree-label">
              <span className="tree-name" title={node.path ? `${breadcrumb} — ${node.path}` : breadcrumb}>{node.name}</span>
              {isRemoteNotebook(node) && (
                <span className="tree-cloud" role="img" aria-label="Remote notebook" title="Remote notebook">
                  <Cloud16Regular />
                </span>
              )}
            </div>
            {node.kind !== 'group' && <>
              <input type="checkbox" aria-label={`Select ${node.name}`} disabled={already || disabled}
                checked={already || selected.has(node.id)} onChange={() => setSelected(previous => toggleMember(previous, node.id))} />
              <Button size="small" appearance="subtle" icon={<Add20Regular />} disabled={already || disabled}
                aria-label={`Add ${node.name} to queue`} title="Add to queue" onClick={() => {
                  const job = liveJob(node, breadcrumb);
                  if (job) onAdd([job]);
                  setSelected(previous => {
                    const next = new Set(previous);
                    next.delete(node.id);
                    return next;
                  });
                }} />
            </>}
          </div>
          {branch && open && renderRows(node.children, depth + 1, breadcrumb)}
        </div>
      );
    });
  }

  function renderBody() {
    if (!available) return (
      <div className="browser-empty"><Notebook20Regular /><h3>Windows desktop integration</h3>
        <p>On macOS or Linux, add exported OneNote files using the file picker or drag and drop.</p></div>
    );
    if (loading) return <div className="browser-empty"><Spinner label="Reading OneNote hierarchy…" /></div>;
    if (error) return (
      <div className="browser-empty"><h3>Could not connect</h3><p className="error-text">{error}</p>
        <Button onClick={onConnect} disabled={disabled}>Try again</Button></div>
    );
    if (!connected) return (
      <div className="browser-empty"><Notebook20Regular /><h3>Connect to OneNote</h3>
        <p>Browse your notebooks and select notes to export directly from their original files.</p>
        <Button appearance="primary" onClick={onConnect} disabled={disabled}>Connect to OneNote</Button></div>
    );
    return (
      <div className="tree" role="region" aria-label="Notebook hierarchy">
        {filtered.length ? renderRows(filtered) : <p className="empty-message">{query.trim() ? 'No matching items.' : 'No open notebooks found.'}</p>}
      </div>
    );
  }

  return (
    <section className="panel browser">
      <header className="panel-heading">
        <div><h2>OneNote notebooks</h2><p>Browse open notebooks and original file paths.</p></div>
        {available && connected && <Button appearance="subtle" icon={<ArrowClockwise20Regular />}
          onClick={onConnect} disabled={disabled} title="Refresh notebooks" aria-label="Refresh notebooks" />}
      </header>
      {available && connected && <div className="browser-controls">
        <Input aria-label="Search notebooks, sections and pages" value={query} onChange={(_, data) => setQuery(data.value)}
          placeholder="Search notebooks, sections, pages" contentBefore={<Search20Regular />} />
        <Button appearance="subtle" disabled={!selectableNotebooks.length || disabled || !!error}
          onClick={toggleAllNotebooks}>{allNotebooksSelected ? 'Deselect all notebooks' : 'Select all notebooks'}</Button>
      </div>}
      {renderBody()}
      {available && connected && <div className="browser-footer">
        <span>{selection.length} selected</span>
        <Button appearance="primary" icon={<Add20Regular />} disabled={!selection.length || disabled || !!error}
          onClick={addSelection}>Add selected</Button>
      </div>}
    </section>
  );
}
