import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import Segmented from '../components/Segmented';
import Toggle from '../components/Toggle';
import { ACCENT_COLORS } from '../services/accents';
import { CURRENT_APP_VERSION, getInstalledVersion } from '../services/otaService';
import { LATEST_APK_URL } from '../services/updateCheck';
import { isNativeApp } from '../services/native';
import { isTv } from '../services/tv';

const THEMES = [{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }];

function Setting({ title, text, children }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

export default function SettingsView({ theme, onTheme, settings, onSettings, historyCount, onClearHistory, update, onCheckUpdates }) {
  const [version, setVersion] = useState(CURRENT_APP_VERSION);
  useEffect(() => { getInstalledVersion().then(setVersion); }, []);

  return (
    <div className="page settings">
      <h1 className="page-title">Settings</h1>

      {/* The TV interface is always dark: a bright screen is hard to watch from the sofa */}
      {!isTv() && (
        <Setting title="Theme">
          <Segmented options={THEMES} value={theme} onChange={onTheme} label="Theme" />
        </Setting>
      )}

      <Setting title="Accent colour" text="Used for buttons, progress and the player's controls.">
        <div className="swatches" role="group" aria-label="Accent colour">
          {ACCENT_COLORS.map(({ name, value }) => (
            <button
              key={value}
              type="button"
              className="swatch"
              style={{ backgroundColor: value }}
              aria-pressed={settings.accentColor === value}
              aria-label={name}
              title={name}
              onClick={() => onSettings({ accentColor: value })}
            >
              {settings.accentColor === value && <Check size={18} strokeWidth={3} />}
            </button>
          ))}
        </div>
      </Setting>

      <Setting title="Next episode" text="Start the next episode when one ends.">
        <Toggle checked={settings.autoNext} onChange={(autoNext) => onSettings({ autoNext })} label="Autoplay" />
      </Setting>

      <Setting
        title="Continue watching"
        text={historyCount ? `${historyCount} ${historyCount === 1 ? 'title' : 'titles'} in progress, saved on this device.` : 'Nothing in progress.'}
      >
        <button type="button" className="btn-secondary" disabled={!historyCount} onClick={onClearHistory}>Clear</button>
      </Setting>

      <Setting title="Cinephile" text={`Version ${version}`}>
        {isNativeApp ? (
          <button type="button" className={update?.hasUpdate ? 'btn-primary' : 'btn-secondary'} onClick={onCheckUpdates}>
            {update?.hasUpdate ? `Update to ${update.latestVersion}` : 'Check for updates'}
          </button>
        ) : (
          <a className="btn-secondary" href={LATEST_APK_URL}>Get the Android app</a>
        )}
      </Setting>
    </div>
  );
}
