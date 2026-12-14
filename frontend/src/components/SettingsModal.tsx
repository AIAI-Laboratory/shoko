import React, { useState } from 'react';
import { FolderOpen, Database, X, Cloud, Eye, EyeOff, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { AppConfig, ZoteroStatus } from '../types';
import {
  ChooseDataDir,
  ChooseZoteroDB,
  SyncMissingPDFsFromWebDAV,
  VerifyWebDAV,
} from '../../wailsjs/go/main/App';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { AppUpdateSettings } from './AppUpdateSettings';
import { isWindows } from '../utils/platform';

interface Props {
  config: AppConfig;
  zoteroStatus: ZoteroStatus | null;
  onSaveConfig: (cfg: AppConfig) => Promise<void>;
  onReloadLibrary?: () => Promise<void>;
  onClose: () => void;
  updates: React.ComponentProps<typeof AppUpdateSettings>['updates'];
}

export const SettingsModal: React.FC<Props> = ({
  config,
  zoteroStatus,
  onSaveConfig,
  onReloadLibrary,
  onClose,
  updates,
}) => {
  const [form, setForm] = useState<AppConfig>({
    ...config,
    webdavUrl: config.webdavUrl || '',
    webdavUsername: config.webdavUsername || '',
    webdavPassword: config.webdavPassword || '',
  });
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncingPDFs, setSyncingPDFs] = useState(false);
  useEscapeDismiss(true, onClose);

  const pickDataDir = async () => {
    const dir = await ChooseDataDir();
    if (dir) setForm({ ...form, dataDir: dir });
  };

  const pickZoteroDB = async () => {
    const file = await ChooseZoteroDB();
    if (file) setForm({ ...form, zoteroDbPath: file });
  };

  const handleVerifyWebDAV = async () => {
    if (!form.webdavUrl?.trim()) {
      setVerifyMsg({ ok: false, text: 'Enter a WebDAV URL first.' });
      return;
    }
    setVerifying(true);
    setVerifyMsg(null);
    try {
      const msg = await VerifyWebDAV(
        form.webdavUrl.trim(),
        form.webdavUsername?.trim() || '',
        form.webdavPassword || ''
      );
      setVerifyMsg({ ok: true, text: msg || 'Connected to WebDAV server.' });
    } catch (err: any) {
      setVerifyMsg({ ok: false, text: String(err) });
    } finally {
      setVerifying(false);
    }
  };

  const handleSyncMissingPDFs = async () => {
    setSyncingPDFs(true);
    setVerifyMsg(null);
    try {
      // Save current WebDAV credentials first so backend uses the latest config
      await onSaveConfig(form);
      const count = await SyncMissingPDFsFromWebDAV();
      if (onReloadLibrary) await onReloadLibrary();
      setVerifyMsg({
        ok: true,
        text:
          count > 0
            ? `Downloaded ${count} PDF(s) from WebDAV / Zotero.`
            : 'No additional missing PDFs found to download.',
      });
    } catch (err: any) {
      setVerifyMsg({ ok: false, text: String(err) });
    } finally {
      setSyncingPDFs(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig(form);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onMouseDown={backdropMouseDown(onClose)}
      className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <h3 className="text-sm font-semibold text-zinc-900">Settings</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <AppUpdateSettings updates={updates} />
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Data Directory (Markdown & YAML)
            </label>
            <div className="flex gap-2">
              <input
                value={form.dataDir}
                onChange={(e) => setForm({ ...form, dataDir: e.target.value })}
                className="flex-1 h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={pickDataDir}
                className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Browse
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Zotero Local API URL (Primary — Zotero 7+)
            </label>
            <input
              value={form.zoteroApiUrl}
              onChange={(e) => setForm({ ...form, zoteroApiUrl: e.target.value })}
              placeholder="http://localhost:23119/api"
              className="w-full h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Enable <em>Allow other applications on this computer to communicate with Zotero</em> in Zotero Settings → Advanced.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Zotero SQLite Path (Offline Fallback)
            </label>
            <div className="flex gap-2">
              <input
                value={form.zoteroDbPath}
                onChange={(e) => setForm({ ...form, zoteroDbPath: e.target.value })}
                placeholder={isWindows ? '%USERPROFILE%\\Zotero\\zotero.sqlite' : '~/Zotero/zotero.sqlite'}
                className="flex-1 h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={pickZoteroDB}
                className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                Browse
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Default location <code>{isWindows ? '%USERPROFILE%\\Zotero\\zotero.sqlite' : '~/Zotero/zotero.sqlite'}</code>.
            </p>
          </div>

          {/* WebDAV File Syncing (Zotero Koofr / Nextcloud / InfiniCLOUD) */}
          <div className="pt-3 border-t border-zinc-200 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-zinc-600" />
              <span className="text-xs font-semibold text-zinc-900">
                Zotero File Syncing (WebDAV)
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Automatically downloads Zotero attachment <code>.zip</code> PDFs from your WebDAV server (e.g. Koofr, Nextcloud) when not present locally.
            </p>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                WebDAV URL
              </label>
              <input
                value={form.webdavUrl || ''}
                onChange={(e) => setForm({ ...form, webdavUrl: e.target.value })}
                placeholder="https://app.koofr.net/dav/Koofr/zotero/"
                className="w-full h-8 px-2.5 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Username
                </label>
                <input
                  value={form.webdavUsername || ''}
                  onChange={(e) => setForm({ ...form, webdavUsername: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full h-8 px-2.5 text-xs border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Password / App Password
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={form.webdavPassword || ''}
                    onChange={(e) => setForm({ ...form, webdavPassword: e.target.value })}
                    placeholder="••••••••"
                    className="w-full h-8 pl-2.5 pr-7 text-xs border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    title={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={verifying}
                onClick={handleVerifyWebDAV}
                className="h-7 px-2.5 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 rounded-md cursor-pointer disabled:opacity-50"
              >
                {verifying ? 'Verifying...' : 'Verify Server'}
              </button>
              <button
                type="button"
                disabled={syncingPDFs || !form.webdavUrl?.trim()}
                onClick={handleSyncMissingPDFs}
                className="h-7 px-2.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${syncingPDFs ? 'animate-spin' : ''}`} />
                {syncingPDFs ? 'Syncing PDFs...' : 'Sync Missing PDFs'}
              </button>
            </div>

            {verifyMsg && (
              <div
                className={`p-2 rounded-md text-[11.5px] flex items-start gap-1.5 border ${
                  verifyMsg.ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                    : 'bg-red-50/70 border-red-200 text-red-700'
                }`}
              >
                {verifyMsg.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-red-600" />
                )}
                <span className="break-all">{verifyMsg.text}</span>
              </div>
            )}
          </div>

          {zoteroStatus && (
            <div className="p-3 rounded-md border border-zinc-200 bg-zinc-50 text-xs flex items-start gap-2">
              <span
                className={`w-2 h-2 rounded-full mt-1 shrink-0 ${
                  zoteroStatus.connected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <div className="text-zinc-700">
                {zoteroStatus.connected ? (
                  <>
                    <div className="font-medium text-zinc-900">
                      Zotero connected ({zoteroStatus.mode === 'api' ? 'Local API' : 'SQLite Snapshot'})
                    </div>
                    <div>
                      {zoteroStatus.itemCount} items · {zoteroStatus.collectionCount} collections
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-medium text-zinc-900">Zotero not connected</div>
                    <div className="text-zinc-500 break-all">{zoteroStatus.error}</div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 flex justify-end gap-2 shrink-0 bg-zinc-50/60">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 text-xs text-zinc-600 hover:bg-zinc-200/60 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-8 px-3.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
