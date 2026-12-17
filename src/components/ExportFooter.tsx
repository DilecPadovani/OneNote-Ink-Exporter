import { Button, Input, ProgressBar } from '@fluentui/react-components';
import { ArrowDownload24Regular, FolderOpen20Regular, Info20Regular } from '@fluentui/react-icons';

interface Props {
  output: string;
  workers: number;
  maxWorkers: number;
  pendingCount: number;
  locked: boolean;
  desktop: boolean;
  canExport: boolean;
  busy: boolean;
  resolving: boolean;
  progress: { done: number; total: number };
  active: number;
  notice: string;
  onOutputChange: (output: string) => void;
  onWorkersChange: (workers: number) => void;
  onBrowse: () => void;
  onExport: () => void;
}

export function ExportFooter({
  output, workers, maxWorkers, pendingCount, locked, desktop, canExport,
  busy, resolving, progress, active, notice, onOutputChange, onWorkersChange, onBrowse, onExport,
}: Props) {
  const progressText = resolving
    ? 'Resolving selected page IDs…'
    : `${progress.done} / ${progress.total} finished · ${active} active`;

  return (
    <footer className="export-footer" aria-label="Export settings">
      {(busy || resolving) && (
        <div className="export-progress" role="status">
          <ProgressBar value={busy && progress.total ? progress.done / progress.total : undefined} />
          <span>{progressText}</span>
        </div>
      )}
      {notice && <div className="notice" role="status"><Info20Regular /><span>{notice}</span></div>}
      <div className="export-fields">
        <div className="field destination-field">
          <label htmlFor="output">Output folder</label>
          <div className="output-input">
            <Input id="output" value={output} placeholder="Select a destination…"
              onChange={(_, data) => onOutputChange(data.value)} disabled={locked} />
            <Button icon={<FolderOpen20Regular />} onClick={onBrowse} disabled={locked || !desktop}>Browse</Button>
          </div>
        </div>
        <div className="field worker-field">
          <label htmlFor="workers" title="Cloud OneNote exports run separately, one at a time.">Local workers</label>
          <select id="workers" value={workers} disabled={locked}
            onChange={event => onWorkersChange(Number(event.target.value))}>
            {Array.from({ length: maxWorkers }, (_, i) => (
              <option key={i + 1} value={i + 1}>{i === 0 ? '1 — Sequential' : `${i + 1} workers`}</option>
            ))}
          </select>
        </div>
        <div className="field format-field"><span className="field-label">Format</span><strong>HTML</strong></div>
        <Button className="export-button" appearance="primary" icon={<ArrowDownload24Regular />}
          disabled={!canExport} onClick={onExport}>
          {busy ? 'Exporting…' : `Export ${pendingCount} ${pendingCount === 1 ? 'item' : 'items'}`}
        </Button>
      </div>
    </footer>
  );
}
