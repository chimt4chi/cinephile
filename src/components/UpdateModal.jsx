import React, { useState, useEffect } from 'react';
import { Download, Sparkles, X, ArrowRight, CheckCircle2, AlertCircle, ExternalLink, RefreshCw, ShieldCheck, Settings } from 'lucide-react';
import {
  downloadAndInstall,
  cancelUpdateDownload,
  dismissUpdateForNow,
  openInstallSettings,
  checkInstallPermission,
  installDownloadedUpdate,
} from '../services/otaService';
import { changelogLines, friendlyUpdateError } from '../services/updateCheck';

// idle -> (permission) -> downloading -> completed | error
export default function UpdateModal({ update, onClose }) {
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState({ progress: 0, downloaded: '0 KB', total: update.size, speed: null });
  const [error, setError] = useState('');
  const busy = status === 'downloading';

  // Escape closes (not mid-download), and the page behind shouldn't scroll
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [busy, onClose]);

  const start = async (skipPermissionCheck = false) => {
    if (update.isNative && !skipPermissionCheck && !(await checkInstallPermission())) {
      setStatus('permission');
      return;
    }
    setStatus('downloading');
    setError('');
    try {
      await downloadAndInstall(update, (e) => {
        if (e.status === 'downloading') {
          setProgress(p => ({ ...p, ...e, total: e.total || p.total, progress: e.progress >= 0 ? e.progress : p.progress }));
        } else if (e.status === 'completed') {
          setStatus('completed');
        } else if (e.status === 'cancelled') {
          setStatus('idle');
        }
      });
      if (!update.isNative && !update.isDesktop) onClose();
    } catch (err) {
      if (/cancel/i.test(err?.message || '')) {
        setStatus('idle');
      } else {
        console.warn('Update failed:', err);
        setStatus('error');
        setError(friendlyUpdateError(err));
      }
    }
  };

  const later = () => {
    dismissUpdateForNow(update.latestVersion);
    onClose();
  };

  const notes = changelogLines(update.changelog);

  return (
    <div className="modal-backdrop update-backdrop" onClick={busy ? undefined : later}>
      <div className="modal-box update-modal-box" role="dialog" aria-modal="true" aria-labelledby="update-title" onClick={e => e.stopPropagation()}>
        <div className="update-head">
          <div className="update-icon"><Sparkles size={20} /></div>
          <div className="update-head-text">
            <h2 id="update-title" className="update-title">Update available</h2>
            <p className="update-subtitle">Cinephile v{update.latestVersion} is ready</p>
          </div>
          {!busy && (
            <button type="button" className="icon-btn" onClick={later} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>

        <div className="update-versions">
          <span className="badge">v{update.currentVersion}</span>
          <ArrowRight size={15} />
          <span className="badge badge-brand">v{update.latestVersion}</span>
          {update.size && <span className="update-size">{update.size}</span>}
        </div>

        {status === 'idle' && (
          <>
            <div className="update-notes">
              <div className="update-notes-heading">What's new</div>
              {notes.length === 0 ? (
                <p>Performance improvements and bug fixes.</p>
              ) : notes.slice(0, 20).map((n, i) => (
                n.kind === 'bullet'
                  ? <div key={i} className="update-note-bullet"><span aria-hidden="true">•</span><span>{n.text}</span></div>
                  : n.kind === 'heading'
                    ? <div key={i} className="update-note-heading">{n.text}</div>
                    : <p key={i}>{n.text}</p>
              ))}
            </div>
            <div className="update-actions">
              <button type="button" className="btn-primary" data-tv-autofocus onClick={() => start()}>
                <Download size={16} />
                <span>{update.isNative || update.isDesktop ? 'Update now' : 'Download APK'}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={later}>Remind me later</button>
            </div>
          </>
        )}

        {status === 'permission' && (
          <div className="update-panel">
            <div className="update-panel-row">
              <ShieldCheck size={22} className="update-warn-icon" />
              <p>
                Android needs permission to install updates from Cinephile. Open settings, turn on
                <strong> Allow from this source</strong>, then come back and tap Continue.
              </p>
            </div>
            <div className="update-actions">
              <button type="button" className="btn-primary" data-tv-autofocus onClick={openInstallSettings}>
                <Settings size={15} />
                <span>Open settings</span>
              </button>
              <button type="button" className="btn-secondary" onClick={() => start(true)}>Continue</button>
            </div>
          </div>
        )}

        {status === 'downloading' && (
          <div className="update-panel" aria-live="polite">
            <div className="update-progress-row">
              <span>Downloading… {progress.downloaded}{progress.total ? ` / ${progress.total}` : ''}</span>
              <span className="update-progress-pct">{progress.progress}%</span>
            </div>
            <div className="update-progress-track">
              <div className="update-progress-fill" style={{ transform: `scaleX(${Math.max(0.03, progress.progress / 100)})` }} />
            </div>
            {progress.speed && <p className="update-hint">{progress.speed} · keep the app open</p>}
            <div className="update-actions">
              <button type="button" className="btn-secondary" data-tv-autofocus onClick={cancelUpdateDownload}>
                <X size={14} />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}

        {status === 'completed' && (
          <div className="update-panel update-center">
            <CheckCircle2 size={34} className="update-ok-icon" />
            <p>
              {update.isDesktop
                ? 'The update is ready. Cinephile will close, update and open again.'
                : "Download verified. The Android installer should open now; if it doesn't, tap Install."}
            </p>
            <div className="update-actions">
              <button type="button" className="btn-primary" data-tv-autofocus onClick={() => installDownloadedUpdate().catch(e => { console.warn('Install failed:', e); setStatus('error'); setError(friendlyUpdateError(e)); })}>
                {update.isDesktop ? <RefreshCw size={16} /> : <Download size={16} />}
                <span>{update.isDesktop ? 'Restart and update' : 'Install'}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onClose}>{update.isDesktop ? 'Not now' : 'Close'}</button>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="update-panel update-center">
            <AlertCircle size={30} className="update-err-icon" />
            <p>{error}</p>
            <div className="update-actions">
              <button type="button" className="btn-primary" data-tv-autofocus onClick={() => start()}>
                <RefreshCw size={14} />
                <span>Try again</span>
              </button>
              <a href={update.releaseUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                <ExternalLink size={14} />
                <span>Release page</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
