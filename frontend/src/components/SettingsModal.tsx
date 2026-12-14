import React, { useState } from 'react';
import { FolderOpen, Database, X } from 'lucide-react';
import { AppConfig, ZoteroStatus } from '../types';
import { ChooseDataDir, ChooseZoteroDB } from '../../wailsjs/go/main/App';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';

interface Props {
  config: AppConfig;
  zoteroStatus: ZoteroStatus | null;
  onSaveConfig: (cfg: AppConfig) => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({
  config,
  zoteroStatus,
  onSaveConfig,
  onClose,
}) => {
  const [form, setForm] = useState<AppConfig>({ ...config });
  const [saving, setSaving] = useState(false);
  useEscapeDismiss(true, onClose);

  const pickDataDir = async () => {
    const dir = await ChooseDataDir();
    if (dir) setForm({ ...form, dataDir: dir });
  };

  const pickZoteroDB = async () => {
    const file = await ChooseZoteroDB();
    if (file) setForm({ ...form, zoteroDbPath: file });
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
        className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-lg p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-900">Settings</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Data Directory (Markdown & YAML)
            </label>
            <div className="flex gap-2">
              <input
                value={form.dataDir}
                onChange={(e) => setForm({ ...form, dataDir: e.target.value })}
                className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded-md"
              />
              <button
                type="button"
                onClick={pickDataDir}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md cursor-pointer"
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
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded-md"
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
                placeholder="/Users/you/Zotero/zotero.sqlite"
                className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded-md"
              />
              <button
                type="button"
                onClick={pickZoteroDB}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                Browse
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Default on macOS: <code>~/Zotero/zotero.sqlite</code>. Reads from a temporary snapshot so Zotero is never locked.
            </p>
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

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-3.5 py-1.5 text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 rounded-md cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
};
