import { Button, Spinner } from '@fluentui/react-components';
import {
  Dismiss20Regular, Document20Regular, Notebook20Regular, CheckmarkCircle20Regular,
  ErrorCircle20Regular, FolderOpen20Regular, Delete20Regular, Add20Regular,
} from '@fluentui/react-icons';
import type { Job, Status } from '../model';

interface Props {
  jobs: Job[];
  busy: boolean;
  canBrowse: boolean;
  onBrowse: () => void;
  onClear: () => void;
  onRemove: (key: string) => void;
  onReveal: (path: string) => void;
}

const labels: Record<Status, string> = { ready: 'Ready', running: 'Converting', done: 'Exported', error: 'Failed' };

function JobStatus({ status }: { status: Status }) {
  return (
    <span className={`status ${status}`}>
      {status === 'running' ? <Spinner size="tiny" /> : status === 'done' ? <CheckmarkCircle20Regular />
        : status === 'error' ? <ErrorCircle20Regular /> : <span className="dot" />}
      {labels[status]}
    </span>
  );
}

export function Queue({ jobs, busy, canBrowse, onBrowse, onClear, onRemove, onReveal }: Props) {
  return (
    <section className="panel queue">
      <header className="panel-heading">
        <div><h2>Conversion queue <span className="count">{jobs.length}</span></h2><p>Drop more files anywhere to add them.</p></div>
        <div className="queue-actions">
          <Button appearance="subtle" size="small" icon={<Add20Regular />} title="Add files" aria-label="Add files"
            disabled={busy || !canBrowse} onClick={onBrowse} />
          <Button appearance="subtle" size="small" icon={<Delete20Regular />} title="Clear queue" aria-label="Clear queue"
            disabled={busy} onClick={onClear} />
        </div>
      </header>
      <div className="queue-scroll">
        <table>
          <thead><tr><th>Item / source</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{jobs.map(job => (
            <tr key={job.key}>
              <td>
                <div className="job-title">
                  {job.source.type === 'onenote' ? <Notebook20Regular /> : <Document20Regular />}
                  <span title={job.name}>{job.name}</span>
                </div>
                <div className="job-path" title={job.detail}>{job.source.type === 'onenote' ? `${job.source.kind} · ` : ''}{job.detail}</div>
                {job.error && <p className="error-text job-message">{job.error}</p>}
                {job.result && <p className="job-message muted" title={job.result}>Saved: {job.result}</p>}
              </td>
              <td><JobStatus status={job.status} /></td>
              <td><div className="row-actions">
                {job.result && <Button appearance="subtle" size="small" icon={<FolderOpen20Regular />}
                  aria-label={`Open output for ${job.name}`} title="Open output" onClick={() => onReveal(job.result!)} />}
                <Button appearance="subtle" size="small" icon={<Dismiss20Regular />}
                  aria-label={`Remove ${job.name}`} title="Remove item" disabled={busy} onClick={() => onRemove(job.key)} />
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}
