import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckForAppUpdate, DownloadAppUpdate, InstallAppUpdate } from '../../wailsjs/go/main/App';
import type { updater } from '../../wailsjs/go/models';
import { isMacOS } from '../utils/platform';

export function useAppUpdates() {
  const [status, setStatus] = useState<updater.Status>();
  const [activity, setActivity] = useState<'checking' | 'downloading' | 'installing'>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  const run = useCallback(async (
    next: 'checking' | 'downloading' | 'installing',
    action: () => Promise<void>,
    quiet: boolean,
  ) => {
    if (busy.current) return;
    busy.current = true;
    setActivity(next);
    if (!quiet) {
      setError('');
      setMessage('');
    }
    try {
      await action();
    } catch (err) {
      if (!quiet) setError(String(err));
    } finally {
      busy.current = false;
      setActivity(undefined);
    }
  }, []);

  const check = useCallback((quiet = false) => run('checking', async () => {
    const update = await CheckForAppUpdate();
    setStatus(update);
    if (!quiet && update.supported && !update.availableVersion) {
      setMessage('Shoko is up to date.');
    }
  }, quiet), [run]);

  useEffect(() => {
    if (!isMacOS) return;
    const startup = window.setTimeout(() => void check(true), 3000);
    const periodic = window.setInterval(() => void check(true), 4 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(startup);
      window.clearInterval(periodic);
    };
  }, [check]);

  const download = (version: string) => run('downloading', async () => {
    setStatus(await DownloadAppUpdate(version));
  }, false);

  const install = () => run('installing', InstallAppUpdate, false);

  return { status, activity, message, error, check, download, install };
}
