import React, { useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  ExternalLink,
  FolderOpen,
  Copy,
  Check,
  X,
  ChevronRight,
  ChevronDown,
  FlaskConical,
} from 'lucide-react';
import { Dataset, Project, ProjectBundle } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';
import { isWindows } from '../utils/platform';

interface Props {
  bundle: ProjectBundle;
  onSaveProject: (p: Project) => Promise<void>;
  onOpenExternal: (url: string) => void;
  onJumpToDataset: (datasetId: string) => void;
}

export const DatasetsTab: React.FC<Props> = ({
  bundle,
  onSaveProject,
  onOpenExternal,
  onJumpToDataset,
}) => {
  const { project, experiments, baselines, literature } = bundle;
  const confirm = useConfirm();
  const datasets = project.datasets || [];

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Dataset | null>(null);
  const [isNew, setIsNew] = useState(false);
  useEscapeDismiss(!!editing, () => setEditing(null));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openNew = () => {
    setEditing({
      id: '',
      name: '',
      domain: '',
      splitInfo: '',
      url: '',
      localPath: '',
      citeKey: '',
      description: '',
    });
    setIsNew(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    const id =
      editing.id ||
      editing.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `ds-${Date.now()}`;
    const cleaned: Dataset = { ...editing, id, name: editing.name.trim() };
    const next = isNew
      ? [...datasets, cleaned]
      : datasets.map((d) => (d.id === cleaned.id ? cleaned : d));
    await onSaveProject({ ...project, datasets: next });
    setEditing(null);
  };

  const handleDelete = async (id: string) => {
    const ds = datasets.find((d) => d.id === id);
    const ok = await confirm({
      title: `Delete dataset "${ds?.name || id}"?`,
      message: 'This removes the dataset from the project and results matrix.',
    });
    if (!ok) return;
    await onSaveProject({
      ...project,
      datasets: datasets.filter((d) => d.id !== id),
    });
  };

  const copyCite = (ds: Dataset) => {
    if (!ds.citeKey) return;
    navigator.clipboard.writeText(`\\cite{${ds.citeKey}}`);
    setCopiedId(ds.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const datasetPapers = literature.filter((l) => l.role === 'dataset' || l.citeKey);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">Datasets & Benchmarks</h3>
          <span className="text-xs text-zinc-400">{datasets.length} configured</span>
        </div>
        <button
          onClick={openNew}
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Dataset
        </button>
      </div>

      {/* Compact Hierarchical Dataset List */}
      {datasets.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
          No datasets yet. Add the benchmarks you evaluate on to link experiments and comparison tables.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200/80 border-t border-b border-zinc-200/80">
          {datasets.map((ds) => {
            const runCount = experiments.filter((e) => e.datasetId === ds.id).length;
            const baselineCount = baselines.filter((b) =>
              (b.results || []).some((r) => r.datasetId === ds.id)
            ).length;
            const hasDetails = Boolean(ds.description || ds.localPath);
            const isOpen = !!expandedIds[ds.id];

            return (
              <div key={ds.id} className="py-3 group hover:bg-zinc-50/60 transition px-1 -mx-1 rounded">
                <div className="flex items-start justify-between gap-4">
                  <div
                    onClick={() => hasDetails && toggleExpand(ds.id)}
                    className={`flex items-start gap-2 flex-1 min-w-0 ${hasDetails ? 'cursor-pointer' : ''}`}
                  >
                    <span className="mt-0.5 text-zinc-400 shrink-0 w-4 flex justify-center">
                      {hasDetails ? (
                        isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )
                      ) : null}
                    </span>

                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-[14px] font-semibold text-zinc-950">{ds.name}</h4>
                        {ds.domain && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
                            {ds.domain}
                          </span>
                        )}
                        {ds.splitInfo && (
                          <span className="text-xs text-zinc-500">{ds.splitInfo}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-500">
                        {ds.citeKey && (
                          <code className="font-mono text-[11px] text-zinc-600">{ds.citeKey}</code>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToDataset(ds.id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          <FlaskConical className="w-3 h-3" />
                          {runCount} experiments
                        </button>
                        <span className="text-zinc-400">· {baselineCount} baselines</span>
                        {!isOpen && ds.description && (
                          <span className="text-[11px] text-zinc-400">· has notes</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {ds.citeKey && (
                      <button
                        onClick={() => copyCite(ds)}
                        className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-mono text-zinc-700 hover:text-blue-700 bg-white hover:bg-blue-50 border border-zinc-200 rounded transition cursor-pointer"
                        title="Copy \cite{...}"
                      >
                        {copiedId === ds.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            \cite
                          </>
                        )}
                      </button>
                    )}
                    {ds.url && (
                      <button
                        onClick={() => onOpenExternal(ds.url!)}
                        className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-medium text-zinc-700 hover:text-zinc-950 bg-white hover:bg-zinc-100 border border-zinc-200 rounded transition cursor-pointer"
                        title="Open dataset homepage / HuggingFace"
                      >
                        Source
                        <ExternalLink className="w-2.5 h-2.5 text-zinc-400" />
                      </button>
                    )}
                    {ds.localPath && (
                      <button
                        onClick={() => onOpenExternal(ds.localPath!)}
                        className="p-1.5 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-200/60 cursor-pointer"
                        title={`Open ${ds.localPath}`}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditing({ ...ds });
                        setIsNew(false);
                      }}
                      className="p-1.5 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-200/60 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(ds.id)}
                      className="p-1.5 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isOpen && hasDetails && (
                  <div className="mt-2.5 ml-6 pl-3 border-l-2 border-zinc-200 space-y-1.5">
                    {ds.description && (
                      <p className="text-[13px] text-zinc-700 leading-relaxed">{ds.description}</p>
                    )}
                    {ds.localPath && (
                      <div className="text-[11px] font-mono text-zinc-500">
                        Local path: {ds.localPath}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Dataset Modal */}
      {editing && (
        <div
          onMouseDown={backdropMouseDown(() => setEditing(null))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSave}
            className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-lg flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/70">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNew ? 'Add Dataset' : `Edit ${editing.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded hover:bg-zinc-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Dataset Name</label>
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. HotpotQA"
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Domain / Task</label>
                  <input
                    value={editing.domain || ''}
                    onChange={(e) => setEditing({ ...editing, domain: e.target.value })}
                    placeholder="e.g. Multi-hop QA"
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Size / Splits</label>
                  <input
                    value={editing.splitInfo || ''}
                    onChange={(e) => setEditing({ ...editing, splitInfo: e.target.value })}
                    placeholder="e.g. 7.4k dev · 90k train"
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">CiteKey (optional)</label>
                  <input
                    list="dataset-citekeys"
                    value={editing.citeKey || ''}
                    onChange={(e) => setEditing({ ...editing, citeKey: e.target.value })}
                    placeholder="yang2018hotpotqa"
                    className="w-full h-9 px-3 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                  <datalist id="dataset-citekeys">
                    {datasetPapers.map((p) => (
                      <option key={p.id} value={p.citeKey}>
                        {p.title}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Source / HuggingFace URL</label>
                  <input
                    value={editing.url || ''}
                    onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                    placeholder="https://huggingface.co/datasets/..."
                    className="w-full h-9 px-3 text-xs border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Local Folder Path</label>
                  <input
                    value={editing.localPath || ''}
                    onChange={(e) => setEditing({ ...editing, localPath: e.target.value })}
                    placeholder={isWindows ? 'C:\\Users\\you\\data\\hotpotqa' : '/Users/you/data/hotpotqa'}
                    className="w-full h-9 px-3 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Preprocessing / Evaluation Notes</label>
                <textarea
                  rows={3}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Evaluation script, split details, known caveats..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-zinc-100 bg-zinc-50/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200/60 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Dataset
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
