import { RefreshCw } from 'lucide-react';
import { BrowserOpenURL } from '../../wailsjs/runtime/runtime';
import type { useAppUpdates } from '../hooks/useAppUpdates';
import { useConfirm } from './ConfirmProvider';
import { isMacOS } from '../utils/platform';

export function AppUpdateSettings({ updates }: { updates: ReturnType<typeof useAppUpdates> }) {
  const confirm = useConfirm();
  const { status, activity, error, message, check, download, install } = updates;
  const available = status?.availableVersion;
  const releaseUrl = status?.releaseUrl || 'https://github.com/AIAI-Laboratory/shoko/releases';

  const restart = async () => {
    const shouldRestart = await confirm({
      title: `Install Shoko ${available}?`,
      message: 'Save any open edits before continuing. Shoko will close and reopen to finish the update.',
      confirmLabel: 'Install & Restart',
    });
    if (shouldRestart) await install();
  };

  return (
    <section aria-labelledby="app-updates" className="pb-4 border-b border-zinc-200 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="app-updates" className="text-xs font-semibold text-zinc-900">
          Shoko Updates {status?.currentVersion && <span className="ml-1 font-normal text-zinc-500">v{status.currentVersion}</span>}
        </h4>
        {isMacOS && status?.supported !== false && (
          <button
            type="button"
            disabled={!!activity}
            onClick={() => void check()}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw aria-hidden="true" className={`size-3.5 ${activity === 'checking' ? 'animate-spin' : ''}`} />
            Check for Updates
          </button>
        )}
      </div>
      <div aria-live="polite" className="text-[11px] text-zinc-600">
        {activity === 'checking' && 'Checking GitHub Releases…'}
        {activity === 'downloading' && 'Downloading and verifying the installer…'}
        {activity === 'installing' && 'Installing the update…'}
        {!activity && error && <p className="text-red-700">{error}</p>}
        {!activity && !error && (
          <p>{!isMacOS || status?.supported === false
            ? 'Automatic updates are available in the packaged Shoko app for macOS.'
            : status?.ready
              ? `Shoko ${available} is ready to install.`
              : available
                ? `Shoko ${available} is available.`
                : message || 'Shoko checks for new versions automatically.'}</p>
        )}
      </div>
      {(!isMacOS || available || error) && (
        <div className="flex flex-wrap items-center gap-3">
          {available && (
            <button
              type="button"
              disabled={!!activity}
              onClick={status?.ready ? restart : () => void download(available)}
              className="h-8 px-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-50 cursor-pointer"
            >
              {status?.ready ? 'Install & Restart' : 'Download Update'}
            </button>
          )}
          <button type="button" onClick={() => BrowserOpenURL(releaseUrl)} className="text-xs text-blue-700 hover:underline cursor-pointer">
            GitHub Releases
          </button>
        </div>
      )}
    </section>
  );
}
