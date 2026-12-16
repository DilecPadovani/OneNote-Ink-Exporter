import { Button } from '@fluentui/react-components';
import { WeatherMoon24Regular, WeatherSunny24Regular } from '@fluentui/react-icons';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { desktop } from '../api';
import appIcon from '../../src-tauri/icons/icon.png';

interface Props {
  dark: boolean;
  os: string;
  onToggleTheme: () => void;
  onError: (message: string) => void;
}

export function TitleBar({ dark, os, onToggleTheme, onError }: Props) {
  const custom = desktop && !!os && os !== 'macos';
  const drag = custom ? { 'data-tauri-drag-region': true } : {};
  const action = (operation: 'minimize' | 'toggleMaximize' | 'close') => {
    void getCurrentWindow()[operation]().catch(e => onError(`Window action failed: ${String(e)}`));
  };
  return (
    <header className="titlebar" {...drag}>
      <div className="brand" {...drag}>
        <div className="brand-icon" {...drag}>
          <img
            src={appIcon}
            alt=""
            draggable={false}
            style={{
              width: '28px',
              height: '28px',
              objectFit: 'contain',
              display: 'block'
            }}
            {...drag}
          />
        </div>
        <strong {...drag}>NoteExport</strong>
      </div>
      <div className="titlebar-spacer" {...drag} />
      <div className="titlebar-right">
        <Button appearance="subtle" icon={dark ? <WeatherSunny24Regular /> : <WeatherMoon24Regular />}
          aria-label="Toggle color theme" title="Toggle color theme" onClick={onToggleTheme} />
        {custom && <div className="window-controls">
          <button type="button" className="window-button" aria-label="Minimize" title="Minimize" onClick={() => action('minimize')}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6H11" stroke="currentColor" /></svg>
          </button>
          <button type="button" className="window-button" aria-label="Maximize or restore" title="Maximize or restore" onClick={() => action('toggleMaximize')}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" /></svg>
          </button>
          <button type="button" className="window-button window-close" aria-label="Close" title="Close" onClick={() => action('close')}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1L11 11M11 1L1 11" stroke="currentColor" /></svg>
          </button>
        </div>}
      </div>
    </header>
  );
}
