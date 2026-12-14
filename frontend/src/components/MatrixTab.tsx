import React, { useState } from 'react';
import {
  Plus,
  Copy,
  Check,
  Edit3,
  Trash2,
  Code2,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Baseline,
  BaselineResult,
  ComparisonMatrix,
  Dataset,
  MetricDef,
  Project,
  ProjectBundle,
} from '../types';
import {
  ExportMatrixLaTeX,
  ExportMatrixMarkdown,
} from '../../wailsjs/go/main/App';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  bundle: ProjectBundle;
  matrix: ComparisonMatrix | null;
  onSaveProject: (p: Project) => Promise<void>;
  onSaveBaselines: (baselines: Baseline[]) => Promise<void>;
}

export const MatrixTab: React.FC<Props> = ({
  bundle,
  matrix,
  onSaveProject,
  onSaveBaselines,
}) => {
  const { project, baselines, literature } = bundle;
  const confirm = useConfirm();

  const [showSchema, setShowSchema] = useState(false);
  const [newDataset, setNewDataset] = useState('');
  const [newMetricName, setNewMetricName] = useState('');
  const [newMetricHigher, setNewMetricHigher] = useState(true);
  const [newMetricUnit, setNewMetricUnit] = useState('');

  // Inline cell editing state: { baselineId, datasetId, metricId, value }
  const [inlineCell, setInlineCell] = useState<{
    baselineId: string;
    datasetId: string;
    metricId: string;
    value: string;
  } | null>(null);

  const [editingBase, setEditingBase] = useState<Baseline | null>(null);
  const [isNewBase, setIsNewBase] = useState(false);
  const [cellValues, setCellValues] = useState<Record<string, { val: string; source: string }>>({});

  const [exportModal, setExportModal] = useState<{ title: string; code: string } | null>(null);
  const [copiedExport, setCopiedExport] = useState(false);
  useEscapeDismiss(!!editingBase, () => setEditingBase(null));
  useEscapeDismiss(!!exportModal, () => setExportModal(null));

  const cellKey = (dsId: string, mId: string) => `${dsId}::${mId}`;

  const addDataset = async () => {
    const name = newDataset.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const ds: Dataset = { id, name, description: '' };
    await onSaveProject({ ...project, datasets: [...project.datasets, ds] });
    setNewDataset('');
  };

  const removeDataset = async (id: string) => {
    const ds = project.datasets.find((d) => d.id === id);
    const ok = await confirm({
      title: `Delete dataset "${ds?.name || id}"?`,
      message: 'This removes the dataset column from the comparison matrix.',
    });
    if (!ok) return;
    await onSaveProject({
      ...project,
      datasets: project.datasets.filter((d) => d.id !== id),
    });
  };

  const addMetric = async () => {
    const name = newMetricName.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const m: MetricDef = {
      id,
      name,
      higherIsBetter: newMetricHigher,
      unit: newMetricUnit.trim(),
    };
    await onSaveProject({ ...project, metrics: [...project.metrics, m] });
    setNewMetricName('');
    setNewMetricUnit('');
  };

  const removeMetric = async (id: string) => {
    const m = project.metrics.find((x) => x.id === id);
    const ok = await confirm({
      title: `Delete metric "${m?.name || id}"?`,
      message: 'This removes the metric column from the comparison matrix.',
    });
    if (!ok) return;
    await onSaveProject({
      ...project,
      metrics: project.metrics.filter((m) => m.id !== id),
    });
  };

  const openBaselineEditor = (b: Baseline, isNew: boolean) => {
    setEditingBase({ ...b });
    setIsNewBase(isNew);
    const map: Record<string, { val: string; source: string }> = {};
    for (const r of b.results || []) {
      map[cellKey(r.datasetId, r.metricId)] = {
        val: String(r.value),
        source: r.source || 'reported',
      };
    }
    setCellValues(map);
  };

  const openNewBaseline = () => {
    openBaselineEditor(
      {
        id: `base-${Date.now()}`,
        name: '',
        paperId: '',
        citeKey: '',
        year: '',
        isOurs: false,
        notes: '',
        results: [],
      },
      true
    );
  };

  const handleLinkPaper = (paperId: string) => {
    if (!editingBase) return;
    const paper = literature.find((l) => l.id === paperId);
    if (!paper) {
      setEditingBase({ ...editingBase, paperId: '' });
      return;
    }
    setEditingBase({
      ...editingBase,
      paperId: paper.id,
      citeKey: paper.citeKey,
      year: paper.year,
      name: editingBase.name || paper.title.split(':')[0].slice(0, 32),
    });
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBase || !editingBase.name.trim()) return;
    const results: BaselineResult[] = [];
    for (const ds of project.datasets) {
      for (const m of project.metrics) {
        const entry = cellValues[cellKey(ds.id, m.id)];
        if (entry && entry.val.trim() !== '') {
          const parsed = parseFloat(entry.val);
          if (!Number.isNaN(parsed)) {
            results.push({
              datasetId: ds.id,
              metricId: m.id,
              value: parsed,
              source: entry.source || 'reported',
              experimentId: '',
            });
          }
        }
      }
    }
    const updated: Baseline = { ...editingBase, results };
    const next = isNewBase
      ? [...baselines, updated]
      : baselines.map((b) => (b.id === updated.id ? updated : b));
    await onSaveBaselines(next);
    setEditingBase(null);
  };

  const handleDeleteBaseline = async (id: string) => {
    const b = baselines.find((x) => x.id === id);
    const ok = await confirm({
      title: `Delete baseline "${b?.name || id}"?`,
      message: 'All recorded benchmark numbers for this baseline will be removed.',
    });
    if (!ok) return;
    await onSaveBaselines(baselines.filter((b) => b.id !== id));
  };

  const commitInlineCell = async () => {
    if (!inlineCell) return;
    const { baselineId, datasetId, metricId, value } = inlineCell;
    setInlineCell(null);

    const trimmed = value.trim();
    const parsed = parseFloat(trimmed);
    const next = baselines.map((b) => {
      if (b.id !== baselineId) return b;
      const existing = b.results || [];
      const idx = existing.findIndex((r) => r.datasetId === datasetId && r.metricId === metricId);
      if (trimmed === '' || Number.isNaN(parsed)) {
        // Clear cell
        return {
          ...b,
          results: existing.filter((r) => !(r.datasetId === datasetId && r.metricId === metricId)),
        };
      }
      if (idx >= 0) {
        const updated = [...existing];
        updated[idx] = { ...updated[idx], value: parsed };
        return { ...b, results: updated };
      }
      return {
        ...b,
        results: [
          ...existing,
          { datasetId, metricId, value: parsed, source: 'reported', experimentId: '' },
        ],
      };
    });
    await onSaveBaselines(next);
  };

  const openExport = async (kind: 'latex' | 'markdown') => {
    const code =
      kind === 'latex'
        ? await ExportMatrixLaTeX(project.slug)
        : await ExportMatrixMarkdown(project.slug);
    setExportModal({
      title: kind === 'latex' ? 'LaTeX Table (booktabs)' : 'Markdown Table',
      code,
    });
    setCopiedExport(false);
  };

  const copyExport = () => {
    if (!exportModal) return;
    navigator.clipboard.writeText(exportModal.code);
    setCopiedExport(true);
    setTimeout(() => setCopiedExport(false), 1800);
  };

  const datasets = matrix?.datasets || project.datasets;
  const metrics = matrix?.metrics || project.metrics;
  const rows = matrix?.rows || [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSchema(!showSchema)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer ${
              showSchema
                ? 'bg-zinc-100 text-zinc-900 border-zinc-300'
                : 'bg-white text-zinc-700 hover:bg-zinc-50 border-zinc-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Datasets ({datasets.length}) & Metrics ({metrics.length})
          </button>
          <button
            onClick={openNewBaseline}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Baseline
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => openExport('markdown')}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-white text-zinc-700 hover:bg-zinc-50 border border-zinc-200 transition cursor-pointer"
          >
            Markdown
          </button>
          <button
            onClick={() => openExport('latex')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            Export LaTeX
          </button>
        </div>
      </div>

      {/* Collapsible Schema Editor */}
      {showSchema && (
        <div className="bg-zinc-50/70 rounded-lg border border-zinc-200 p-4 grid grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-zinc-700">Datasets</h4>
            <div className="flex flex-wrap gap-1.5">
              {project.datasets.map((ds) => (
                <span
                  key={ds.id}
                  className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700"
                >
                  {ds.name}
                  <button
                    onClick={() => removeDataset(ds.id)}
                    className="text-zinc-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newDataset}
                onChange={(e) => setNewDataset(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addDataset()}
                placeholder="Dataset name"
                className="flex-1 px-2.5 py-1 text-xs bg-white border border-zinc-300 rounded-md"
              />
              <button
                onClick={addDataset}
                className="px-2.5 py-1 text-xs font-medium bg-zinc-900 text-white rounded-md cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-zinc-700">Metrics</h4>
            <div className="flex flex-wrap gap-1.5">
              {project.metrics.map((m) => (
                <span
                  key={m.id}
                  className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700"
                >
                  {m.name} {m.higherIsBetter ? '↑' : '↓'} {m.unit ? `(${m.unit})` : ''}
                  <button
                    onClick={() => removeMetric(m.id)}
                    className="text-zinc-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newMetricName}
                onChange={(e) => setNewMetricName(e.target.value)}
                placeholder="Metric (e.g. EM)"
                className="flex-1 px-2.5 py-1 text-xs bg-white border border-zinc-300 rounded-md"
              />
              <input
                value={newMetricUnit}
                onChange={(e) => setNewMetricUnit(e.target.value)}
                placeholder="Unit"
                className="w-16 px-2 py-1 text-xs bg-white border border-zinc-300 rounded-md"
              />
              <select
                value={newMetricHigher ? 'up' : 'down'}
                onChange={(e) => setNewMetricHigher(e.target.value === 'up')}
                className="px-2 py-1 text-xs border border-zinc-300 rounded-md bg-white"
              >
                <option value="up">↑ Higher</option>
                <option value="down">↓ Lower</option>
              </select>
              <button
                onClick={addMetric}
                className="px-2.5 py-1 text-xs font-medium bg-zinc-900 text-white rounded-md cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Booktabs-inspired Academic Comparison Table */}
      {datasets.length === 0 || metrics.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
          Add at least one dataset and one metric to view the comparison matrix.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse border-t-2 border-b-2 border-zinc-900">
            <thead>
              <tr className="border-b border-zinc-200">
                <th
                  rowSpan={2}
                  className="text-left py-2.5 pr-4 font-semibold text-zinc-900 min-w-[210px] align-bottom"
                >
                  Method
                </th>
                {datasets.map((ds) => (
                  <th
                    key={ds.id}
                    colSpan={metrics.length}
                    className="text-center px-3 py-2 font-semibold text-zinc-900 border-b border-zinc-200"
                  >
                    {ds.name}
                  </th>
                ))}
                <th rowSpan={2} className="w-16" />
              </tr>
              <tr className="border-b border-zinc-900">
                {datasets.map((ds) =>
                  metrics.map((m) => (
                    <th
                      key={`${ds.id}-${m.id}`}
                      className="text-right px-3 py-1.5 text-[11px] font-medium text-zinc-500 whitespace-nowrap"
                    >
                      {m.name} {m.higherIsBetter ? '↑' : '↓'}
                    </th>
                  ))
                )}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={datasets.length * metrics.length + 2}
                    className="text-center py-8 text-xs text-zinc-400"
                  >
                    No baselines or starred experiments yet.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const matchedBaseline = baselines.find((b) => b.id === row.id);
                  const prevIsBaseline = idx > 0 && !rows[idx - 1].isOurs;
                  const topMidrule = row.isOurs && prevIsBaseline;

                  return (
                    <tr
                      key={row.id}
                      className={`group hover:bg-zinc-50 ${
                        topMidrule ? 'border-t border-zinc-400' : 'border-t border-zinc-100'
                      } ${row.isOurs ? 'bg-zinc-50/70' : ''}`}
                    >
                      <td className="py-2.5 pr-4">
                        <span className={row.isOurs ? 'font-semibold text-zinc-950' : 'text-zinc-800'}>
                          {row.name}
                        </span>
                        {row.citeKey && (
                          <span className="ml-1.5 font-mono text-[11px] text-zinc-400">
                            [{row.citeKey}]
                          </span>
                        )}
                      </td>

                      {datasets.map((ds) =>
                        metrics.map((m) => {
                          const cell = row.cells[cellKey(ds.id, m.id)];
                          const isEditingThis =
                            matchedBaseline &&
                            inlineCell?.baselineId === matchedBaseline.id &&
                            inlineCell?.datasetId === ds.id &&
                            inlineCell?.metricId === m.id;

                          if (isEditingThis) {
                            return (
                              <td key={`${row.id}-${ds.id}-${m.id}`} className="px-1.5 py-1 text-right">
                                <input
                                  type="number"
                                  step="any"
                                  autoFocus
                                  value={inlineCell.value}
                                  onChange={(e) =>
                                    setInlineCell({ ...inlineCell, value: e.target.value })
                                  }
                                  onBlur={commitInlineCell}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      commitInlineCell();
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      setInlineCell(null);
                                    }
                                  }}
                                  className="w-20 h-7 px-2 text-right font-mono text-xs bg-white border border-blue-600 rounded focus:outline-none"
                                />
                              </td>
                            );
                          }

                          const startInlineEdit = () => {
                            if (!matchedBaseline) return;
                            setInlineCell({
                              baselineId: matchedBaseline.id,
                              datasetId: ds.id,
                              metricId: m.id,
                              value: cell?.hasValue ? String(cell.value) : '',
                            });
                          };

                          if (!cell || !cell.hasValue) {
                            return (
                              <td
                                key={`${row.id}-${ds.id}-${m.id}`}
                                onClick={startInlineEdit}
                                className={`text-right px-3 py-2.5 text-zinc-300 font-mono text-xs ${
                                  matchedBaseline
                                    ? 'cursor-text hover:bg-zinc-100/80 hover:text-zinc-500'
                                    : ''
                                }`}
                                title={matchedBaseline ? 'Click to enter value' : undefined}
                              >
                                —
                              </td>
                            );
                          }
                          return (
                            <td
                              key={`${row.id}-${ds.id}-${m.id}`}
                              onClick={startInlineEdit}
                              className={`text-right px-3 py-2.5 font-mono text-xs tabular-nums ${
                                matchedBaseline ? 'cursor-text hover:bg-zinc-100/80' : ''
                              }`}
                              title={
                                cell.experimentId
                                  ? `Synced from ${cell.experimentId} (edit in Experiments tab)`
                                  : `Click to edit · Source: ${cell.source || 'reported'}`
                              }
                            >
                              <span
                                className={
                                  cell.isBest
                                    ? 'font-bold text-zinc-950'
                                    : cell.isSecondBest
                                    ? 'underline decoration-zinc-500 underline-offset-2 text-zinc-800'
                                    : 'text-zinc-600'
                                }
                              >
                                {cell.value}
                              </span>
                            </td>
                          );
                        })
                      )}

                      <td className="py-2 pl-2 text-right">
                        {matchedBaseline ? (
                          <div className="inline-flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                            <button
                              onClick={() => openBaselineEditor(matchedBaseline, false)}
                              className="p-1 text-zinc-400 hover:text-zinc-900 rounded hover:bg-zinc-200/70 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteBaseline(matchedBaseline.id)}
                              className="p-1 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-zinc-400 font-mono">★ sync</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <div className="mt-2 text-[11px] text-zinc-400">
            <strong>Bold</strong> = best, <span className="underline">underline</span> = second-best. Rows marked <code>★ sync</code> are pulled live from starred experiments.
          </div>
        </div>
      )}

      {/* Baseline Editor Modal */}
      {editingBase && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingBase(null))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveBaseline}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-2xl max-h-[88vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNewBase ? 'Add Baseline' : `Edit ${editingBase.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBase(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Link Literature Paper (optional)
                </label>
                <select
                  value={editingBase.paperId}
                  onChange={(e) => handleLinkPaper(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="">-- None --</option>
                  {literature.map((l) => (
                    <option key={l.id} value={l.id}>
                      [{l.citeKey}] {l.title} ({l.year})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Method Name</label>
                  <input
                    value={editingBase.name}
                    onChange={(e) => setEditingBase({ ...editingBase, name: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">CiteKey</label>
                  <input
                    value={editingBase.citeKey}
                    onChange={(e) => setEditingBase({ ...editingBase, citeKey: e.target.value })}
                    className="w-full h-9 px-3 text-sm font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-100 space-y-2">
                <div className="text-xs font-medium text-zinc-700">Benchmark Results</div>
                <div className="border border-zinc-200 rounded-md overflow-hidden">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 text-left text-[11px] font-medium text-zinc-500">
                        <th className="py-2 px-3">Dataset</th>
                        {project.metrics.map((m) => (
                          <th key={m.id} className="py-2 px-2">
                            {m.name} {m.higherIsBetter ? '↑' : '↓'}
                          </th>
                        ))}
                        <th className="py-2 px-3 w-32">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {project.datasets.map((ds) => {
                        const firstKey = project.metrics[0] ? cellKey(ds.id, project.metrics[0].id) : '';
                        const rowSource = (firstKey && cellValues[firstKey]?.source) || 'reported';
                        return (
                          <tr key={ds.id}>
                            <td className="py-2 px-3 font-medium text-zinc-800 whitespace-nowrap">
                              {ds.name}
                            </td>
                            {project.metrics.map((m) => {
                              const ck = cellKey(ds.id, m.id);
                              const cur = cellValues[ck] || { val: '', source: rowSource };
                              return (
                                <td key={m.id} className="py-1.5 px-2">
                                  <input
                                    type="number"
                                    step="any"
                                    value={cur.val}
                                    onChange={(e) =>
                                      setCellValues({
                                        ...cellValues,
                                        [ck]: { val: e.target.value, source: cur.source || rowSource },
                                      })
                                    }
                                    placeholder="—"
                                    className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                                  />
                                </td>
                              );
                            })}
                            <td className="py-1.5 px-3">
                              <select
                                value={rowSource}
                                onChange={(e) => {
                                  const src = e.target.value;
                                  const next = { ...cellValues };
                                  for (const m of project.metrics) {
                                    const ck = cellKey(ds.id, m.id);
                                    next[ck] = { val: next[ck]?.val || '', source: src };
                                  }
                                  setCellValues(next);
                                }}
                                className="w-full h-8 px-2 text-xs bg-white border border-zinc-300 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
                              >
                                <option value="reported">reported</option>
                                <option value="reproduced">reproduced</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingBase(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Baseline
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Modal */}
      {exportModal && (
        <div
          onMouseDown={backdropMouseDown(() => setExportModal(null))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">{exportModal.title}</h3>
              <button
                onClick={() => setExportModal(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-3.5 rounded-md bg-zinc-950 text-zinc-100 text-xs font-mono overflow-x-auto max-h-[55vh] leading-relaxed">
              {exportModal.code}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setExportModal(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={copyExport}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 rounded-md cursor-pointer"
              >
                {copiedExport ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedExport ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
