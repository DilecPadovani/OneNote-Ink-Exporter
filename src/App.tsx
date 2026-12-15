import { useState } from 'react';
import { FluentProvider, webLightTheme, webDarkTheme } from '@fluentui/react-components';
import { CheckmarkCircle16Regular } from '@fluentui/react-icons';
import { desktop } from './api';
import { DropZone } from './components/DropZone';
import { ExportFooter } from './components/ExportFooter';
import { NotebookBrowser } from './components/NotebookBrowser';
import { Queue } from './components/Queue';
import { TitleBar } from './components/TitleBar';
import { useWorkspace } from './hooks/useWorkspace';
import { Badge } from '@fluentui/react-components';

const lightTheme = {
  ...webLightTheme,
  colorBrandBackground: '#7719aa',
  colorBrandBackgroundHover: '#64148f',
  colorBrandBackgroundPressed: '#531175',
};
const darkTheme = {
  ...webDarkTheme,
  colorBrandBackground: '#8741a9',
  colorBrandBackgroundHover: '#9954ba',
  colorBrandBackgroundPressed: '#763292',
};

export default function App() {
  const [dark, setDark] = useState(false);
  const state = useWorkspace();
  const dragging = state.hover && !state.locked;
  const connection = state.os === 'windows'
    ? state.connected ? 'OneNote connected' : 'OneNote not connected'
    : 'Local file mode';

  return (
    <FluentProvider theme={dark ? darkTheme : lightTheme} className={`app${dark ? ' dark' : ''}`}>
      <TitleBar dark={dark} os={state.os} onToggleTheme={() => setDark(value => !value)} onError={state.setNotice} />
      <main className="workspace">
        <header className="workspace-heading">
          <h1>Export your notes</h1>
          {!desktop && <small className="muted">Browser preview · Launch Tauri for file access</small>}
        </header>
        <div className="workspace-grid">
          <div className={`main-column${dragging ? ' drag-active' : ''}`}>
            {state.jobs.length === 0 ? (
              <DropZone hover={dragging} disabled={state.locked || !desktop} onBrowse={state.browse} />
            ) : (
              <Queue jobs={state.jobs} busy={state.locked} canBrowse={desktop}
                onBrowse={state.browse} onClear={state.clear} onRemove={state.remove} onReveal={state.reveal} />
            )}
          </div>
          <NotebookBrowser nodes={state.nodes} loading={state.loading} connected={state.connected}
            available={state.os === 'windows'} busy={state.locked} error={state.connectError}
            queued={state.queued} onConnect={state.connect} onAdd={state.addLive} />
        </div>
      </main>
      <ExportFooter output={state.output} workers={state.workers} maxWorkers={state.maxWorkers}
        pendingCount={state.pendingCount} locked={state.locked} desktop={desktop} canExport={state.canExport}
        busy={state.busy} resolving={state.resolving} progress={state.progress} active={state.active} notice={state.notice}
        onOutputChange={state.setOutput} onWorkersChange={state.setWorkers} onBrowse={state.chooseOutput} onExport={state.run} />
      <div className="statusbar" role="status">
        <span><CheckmarkCircle16Regular />{state.busy ? 'Export in progress' : `${state.jobs.length} queued · ${state.completed} exported${state.elapsed === null ? '' : ` · Last run ${state.elapsed.toFixed(2)} s`}`}</span>
        <Badge
          appearance="tint"
          color={
            state.os !== 'windows'
              ? 'informative'
              : state.connected
                ? 'success'
                : 'danger'
          }
          shape="rounded"
          size="medium"
        >
          {connection}
        </Badge>
      </div>
    </FluentProvider>
  );
}
