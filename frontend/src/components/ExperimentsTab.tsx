import React, { useState } from 'react';
import {
  Star,
  CopyPlus,
  Plus,
  Edit3,
  Trash2,
  X,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { Experiment, ProjectBundle } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  bundle: ProjectBundle;
  rqFilter: string;
  datasetFilter: string;
  onDatasetFilterChange: (dsId: string) => void;
  onClearRQFilter: () => void;
  onSaveExperiment: (exp: Experiment) => Promise<void>;
  onDeleteExperiment: (expId: string) => Promise<void>;
}

const STATUS_DOT: Record<string, string> = {
  planned: 'bg-zinc-300',
  running: 'bg-sky-500',
  done: 'bg-emerald-600',
  abandoned: 'bg-red-400',
};

export const ExperimentsTab: React.FC<Props> = ({
  bundle,
  rqFilter,
  datasetFilter,
  onDatasetFilterChange,
  onClearRQFilter,
  onSaveExperiment,
  onDeleteExperiment,
}) => {
  const { project, experiments, rqs } = bundle;
  const confirm = useConfirm();
  const [starredOnly, setStarredOnly] = useState(false);
  const [groupBy, setGroupBy] = useState<'dataset' | 'rq' | 'status' | 'none'>('dataset');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [editing, setEditing] = useState<Experiment | null>(null);
  useEscapeDismiss(!!editing, () => setEditing(null));
  const [hpRows, setHpRows] = useState<{ k: string; v: string }[]>([]);
  const [metricDraft, setMetricDraft] = useState<Record<string, string>>({});

  const openEditor = (exp: Experiment) => {
    setEditing({ ...exp, rqIds: [...(exp.rqIds || [])] });
    const rows = Object.entries(exp.hyperparams || {}).map(([k, v]) => ({ k, v }));
    setHpRows(rows.length > 0 ? rows : [{ k: 'lr', v: '' }, { k: 'seed', v: '42' }]);
    const mDraft: Record<string, string> = {};
    for (const m of project.metrics) {
      mDraft[m.id] = exp.metrics?.[m.id] !== undefined ? String(exp.metrics[m.id]) : '';
    }
    setMetricDraft(mDraft);
  };

  const openNew = (preset?: { datasetId?: string; rqId?: string; status?: string }) => {
    openEditor({
      id: '',
      name: '',
      status: preset?.status || 'done',
      rqIds: preset?.rqId ? [preset.rqId] : rqFilter ? [rqFilter] : [],
      datasetId:
        preset?.datasetId ||
        (datasetFilter !== 'all' ? datasetFilter : project.datasets[0]?.id || ''),
      methodName: 'Ours',
      isOurs: true,
      starred: false,
      hyperparams: {},
      metrics: {},
      takeaway: '',
      notes: '',
      createdAt: '',
      updatedAt: '',
    });
  };

  const cloneExperiment = (exp: Experiment) => {
    openEditor({
      ...exp,
      id: '',
      name: `${exp.name} (copy)`,
      starred: false,
      createdAt: '',
      updatedAt: '',
    });
  };

  const toggleStar = async (exp: Experiment) => {
    await onSaveExperiment({ ...exp, starred: !exp.starred });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    const hyperparams: Record<string, string> = {};
    for (const row of hpRows) {
      if (row.k.trim()) {
        hyperparams[row.k.trim()] = row.v.trim();
      }
    }
    const metrics: Record<string, number> = {};
    for (const [k, raw] of Object.entries(metricDraft)) {
      const parsed = parseFloat(raw);
      if (!Number.isNaN(parsed)) {
        metrics[k] = parsed;
      }
    }
    await onSaveExperiment({
      ...editing,
      hyperparams,
      metrics,
    });
    setEditing(null);
  };

  const toggleRQ = (rqId: string) => {
    if (!editing) return;
    const exists = editing.rqIds.includes(rqId);
    setEditing({
      ...editing,
      rqIds: exists ? editing.rqIds.filter((r) => r !== rqId) : [...editing.rqIds, rqId],
    });
  };

  const datasetMap = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const d of project.datasets) m.set(d.id, d.name);
    return m;
  }, [project.datasets]);

  const datasetNameById = (id: string) => datasetMap.get(id) || id || '—';

  const filtered = React.useMemo(
    () =>
      experiments.filter((exp) => {
        if (rqFilter && !exp.rqIds?.includes(rqFilter)) return false;
        if (datasetFilter !== 'all' && exp.datasetId !== datasetFilter) return false;
        if (starredOnly && !exp.starred) return false;
        return true;
      }),
    [experiments, rqFilter, datasetFilter, starredOnly]
  );

  // Build grouped sections
  type ExpGroup = {
    key: string;
    title: string;
    subtitle?: string;
    statusDot?: string;
    items: Experiment[];
    preset?: { datasetId?: string; rqId?: string; status?: string };
  };

  const groups = React.useMemo(() => {
    const result: ExpGroup[] = [];
    if (groupBy === 'none') {
      result.push({ key: 'all', title: 'All Experiments', items: filtered });
    } else if (groupBy === 'dataset') {
      for (const ds of project.datasets) {
        if (datasetFilter !== 'all' && datasetFilter !== ds.id) continue;
        const items = filtered.filter((e) => e.datasetId === ds.id);
        if (items.length > 0 || datasetFilter === ds.id) {
          result.push({
            key: `ds-${ds.id}`,
            title: ds.name,
            subtitle: ds.domain || ds.splitInfo,
            items,
            preset: { datasetId: ds.id },
          });
        }
      }
      const unassigned = filtered.filter((e) => !e.datasetId || !datasetMap.has(e.datasetId));
      if (unassigned.length > 0) {
        result.push({ key: 'ds-other', title: 'Unassigned Dataset', items: unassigned });
      }
    } else if (groupBy === 'rq') {
      for (const rq of rqs) {
        const items = filtered.filter((e) => e.rqIds?.includes(rq.id));
        if (items.length > 0) {
          result.push({
            key: `rq-${rq.id}`,
            title: rq.id,
            subtitle: rq.title,
            items,
            preset: { rqId: rq.id },
          });
        }
      }
      const unassigned = filtered.filter((e) => !e.rqIds || e.rqIds.length === 0);
      if (unassigned.length > 0) {
        result.push({ key: 'rq-none', title: 'Unassigned RQ', items: unassigned });
      }
    } else if (groupBy === 'status') {
      for (const st of ['running', 'done', 'planned', 'abandoned']) {
        const items = filtered.filter((e) => e.status === st);
        if (items.length > 0) {
          result.push({
            key: `st-${st}`,
            title: st.charAt(0).toUpperCase() + st.slice(1),
            statusDot: STATUS_DOT[st],
            items,
            preset: { status: st },
          });
        }
      }
    }
    return result;
  }, [groupBy, filtered, project.datasets, datasetFilter, datasetMap, rqs]);

  const isGrouped = groupBy !== 'none';
  const showDatasetCol = groupBy !== 'dataset';
  const colSpan = (showDatasetCol ? 6 : 5) + project.metrics.length;

  return (
    <div className="space-y-4">
      {/* Toolbar (aligned h-8) */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 h-8">
            {(
              [
                { id: 'dataset', label: 'By Dataset' },
                { id: 'rq', label: 'By RQ' },
                { id: 'status', label: 'By Status' },
                { id: 'none', label: 'Flat' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setGroupBy(opt.id)}
                className={`px-2.5 h-full text-xs font-medium rounded transition cursor-pointer ${
                  groupBy === opt.id
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={datasetFilter}
            onChange={(e) => onDatasetFilterChange(e.target.value)}
            className="h-8 px-2.5 text-xs bg-white border border-zinc-200 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
          >
            <option value="all">All datasets</option>
            {project.datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setStarredOnly(!starredOnly)}
            className={`h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-md border transition cursor-pointer ${
              starredOnly
                ? 'bg-zinc-900 text-white border-zinc-900'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            <Star className={`w-3 h-3 ${starredOnly ? 'fill-amber-400 text-amber-400' : ''}`} />
            Starred only
          </button>

          {rqFilter && (
            <span className="h-8 inline-flex items-center gap-1 text-xs font-medium px-2.5 rounded-md bg-zinc-100 text-zinc-800 border border-zinc-200">
              {rqFilter}
              <button onClick={onClearRQFilter} className="hover:text-zinc-950 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <button
          onClick={() => openNew()}
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Run
        </button>
      </div>

      {/* Unified Hierarchical Experiment Table */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
          No experiments match the current filter.
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-200 bg-white overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-zinc-50/80 border-b border-zinc-200 text-left text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                <th
                  className={`py-2.5 pr-1 w-10 text-center ${isGrouped ? 'pl-5' : 'pl-3'}`}
                  title="Starred runs sync to Results Matrix"
                >
                  ★
                </th>
                <th className="py-2.5 px-2 w-24">ID</th>
                <th className="py-2.5 px-2">Experiment</th>
                {showDatasetCol && <th className="py-2.5 px-2 w-28">Dataset</th>}
                <th className="py-2.5 px-2 w-28">RQs</th>
                {project.metrics.map((m) => (
                  <th
                    key={m.id}
                    className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap"
                  >
                    {m.name} {m.higherIsBetter ? '↑' : '↓'}
                  </th>
                ))}
                <th className="py-2.5 pl-2 pr-3 w-24 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((grp, grpIdx) => {
                const collapsed = !!collapsedGroups[grp.key];

                return (
                  <React.Fragment key={grp.key}>
                    {isGrouped && (
                      <tr
                        className={`bg-zinc-100/75 hover:bg-zinc-100 transition border-b border-zinc-200/80 ${
                          grpIdx > 0 ? 'border-t border-zinc-200' : ''
                        }`}
                      >
                        <td colSpan={colSpan} className="px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              onClick={() => toggleGroup(grp.key)}
                              className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
                            >
                              <span className="text-zinc-400 group-hover:text-zinc-600 transition shrink-0">
                                {collapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </span>
                              {grp.statusDot && (
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${grp.statusDot}`}
                                />
                              )}
                              <span className="text-[12.5px] font-semibold text-zinc-900 group-hover:text-blue-700 transition truncate">
                                {grp.title}
                              </span>
                              <span className="text-[10.5px] font-medium px-1.5 py-0.5 leading-none rounded-full bg-zinc-200/80 text-zinc-600 tabular-nums shrink-0">
                                {grp.items.length}
                              </span>
                              {grp.subtitle && (
                                <span className="text-[11.5px] text-zinc-500 truncate max-w-md">
                                  {grp.subtitle}
                                </span>
                              )}
                            </button>

                            {grp.preset && (
                              <button
                                onClick={() => openNew(grp.preset)}
                                className="text-[11px] font-medium text-zinc-500 hover:text-blue-700 hover:bg-white/90 px-2 py-0.5 rounded inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                              >
                                <Plus className="w-3 h-3" />
                                Log run
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}

                    {!collapsed && grp.items.length === 0 && (
                      <tr className="border-b border-zinc-100 last:border-b-0">
                        <td
                          colSpan={colSpan}
                          className="py-4 pl-10 pr-4 text-xs text-zinc-400 italic"
                        >
                          No runs logged in this group yet.
                        </td>
                      </tr>
                    )}

                    {!collapsed &&
                      grp.items.map((exp, itemIdx) => {
                        const isOpen = !!expandedIds[exp.id];
                        const hasDetails = Boolean(
                          exp.takeaway || exp.notes || Object.keys(exp.hyperparams || {}).length > 0
                        );
                        const isLastInGroup = itemIdx === grp.items.length - 1;

                        return (
                          <React.Fragment key={exp.id}>
                            <tr
                              onClick={() => hasDetails && toggleExpand(exp.id)}
                              className={`group bg-white hover:bg-zinc-50/90 align-middle transition ${
                                hasDetails ? 'cursor-pointer' : ''
                              } ${isOpen ? 'bg-zinc-50/70' : ''} ${
                                !isLastInGroup || isOpen ? 'border-b border-zinc-100' : ''
                              }`}
                            >
                              <td
                                className={`py-2.5 pr-1 text-center ${isGrouped ? 'pl-5' : 'pl-3'}`}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  onClick={() => toggleStar(exp)}
                                  className="cursor-pointer text-zinc-300 hover:text-amber-500 transition"
                                  title={
                                    exp.starred
                                      ? 'In Results Matrix'
                                      : 'Star to include in Results Matrix'
                                  }
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      exp.starred ? 'fill-amber-400 text-amber-500' : ''
                                    }`}
                                  />
                                </button>
                              </td>
                              <td className="py-2.5 px-2 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      STATUS_DOT[exp.status] || STATUS_DOT.planned
                                    }`}
                                    title={exp.status}
                                  />
                                  {exp.id}
                                </span>
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-zinc-400 w-3.5 shrink-0">
                                    {hasDetails ? (
                                      isOpen ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )
                                    ) : null}
                                  </span>
                                  <span className="font-medium text-zinc-900 text-[13px] truncate">
                                    {exp.name}
                                  </span>
                                  {exp.methodName && (
                                    <span className="text-[11px] text-zinc-400 truncate shrink-0">
                                      · {exp.methodName}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {showDatasetCol && (
                                <td className="py-2.5 px-2 text-zinc-700 whitespace-nowrap">
                                  {datasetNameById(exp.datasetId)}
                                </td>
                              )}
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  {(exp.rqIds || []).map((rqId) => (
                                    <span
                                      key={rqId}
                                      className="font-mono text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200/80"
                                    >
                                      {rqId}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              {project.metrics.map((m) => (
                                <td
                                  key={m.id}
                                  className="py-2.5 px-2 text-right font-mono text-[12.5px] font-semibold tabular-nums text-zinc-900 whitespace-nowrap"
                                >
                                  {exp.metrics?.[m.id] !== undefined ? exp.metrics[m.id] : '—'}
                                </td>
                              ))}
                              <td
                                className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-0.5 opacity-30 group-hover:opacity-100 transition">
                                  <button
                                    onClick={() => cloneExperiment(exp)}
                                    className="p-1 text-zinc-400 hover:text-zinc-900 rounded hover:bg-zinc-200/70 cursor-pointer"
                                    title="Clone run"
                                  >
                                    <CopyPlus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => openEditor(exp)}
                                    className="p-1 text-zinc-400 hover:text-zinc-900 rounded hover:bg-zinc-200/70 cursor-pointer"
                                    title="Edit"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={async () => {
                                      const ok = await confirm({
                                        title: `Delete experiment "${exp.id}"?`,
                                        message: `${exp.name} will be permanently deleted from experiments/.`,
                                      });
                                      if (ok) await onDeleteExperiment(exp.id);
                                    }}
                                    className="p-1 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isOpen && hasDetails && (
                              <tr
                                className={`bg-zinc-50/70 ${
                                  !isLastInGroup ? 'border-b border-zinc-100' : ''
                                }`}
                              >
                                <td colSpan={colSpan} className="py-3 pr-4 pl-12">
                                  <div className="border-l-2 border-zinc-300 pl-3.5 space-y-2">
                                    {exp.takeaway && (
                                      <div className="text-xs text-zinc-800">
                                        <span className="font-semibold text-zinc-900">
                                          Takeaway:{' '}
                                        </span>
                                        {exp.takeaway}
                                      </div>
                                    )}
                                    {Object.keys(exp.hyperparams || {}).length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {Object.entries(exp.hyperparams).map(([k, v]) => (
                                          <span
                                            key={k}
                                            className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-600"
                                          >
                                            {k}={v}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {exp.notes && (
                                      <pre className="text-[11px] text-zinc-500 font-sans whitespace-pre-wrap leading-relaxed pt-1">
                                        {exp.notes}
                                      </pre>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] text-zinc-400">
        Star (★) any run to automatically sync its metrics into the Results Matrix and LaTeX export.
      </p>

      {/* Experiment Editor Modal */}
      {editing && (
        <div
          onMouseDown={backdropMouseDown(() => setEditing(null))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-2xl max-h-[88vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                {editing.id ? `Edit ${editing.id}` : 'Log Experiment'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Name</label>
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="planned">Planned</option>
                    <option value="running">Running</option>
                    <option value="done">Done</option>
                    <option value="abandoned">Abandoned</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Dataset</label>
                  <select
                    value={editing.datasetId}
                    onChange={(e) => setEditing({ ...editing, datasetId: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="">-- Select --</option>
                    {project.datasets.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Method Row Name</label>
                  <input
                    value={editing.methodName}
                    onChange={(e) => setEditing({ ...editing, methodName: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.isOurs}
                      onChange={(e) => setEditing({ ...editing, isOurs: e.target.checked })}
                    />
                    Ours
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.starred}
                      onChange={(e) => setEditing({ ...editing, starred: e.target.checked })}
                    />
                    Star (★)
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Linked RQs</label>
                <div className="flex flex-wrap gap-1.5">
                  {rqs.map((rq) => {
                    const active = editing.rqIds.includes(rq.id);
                    return (
                      <button
                        type="button"
                        key={rq.id}
                        onClick={() => toggleRQ(rq.id)}
                        className={`px-2 py-1 rounded text-xs font-mono border cursor-pointer ${
                          active
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-white text-zinc-700 border-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {rq.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Metrics</label>
                {project.metrics.length === 0 ? (
                  <p className="text-xs text-zinc-400">Define metrics in the Results Matrix tab first.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {project.metrics.map((m) => (
                      <div key={m.id}>
                        <label className="block text-[11px] text-zinc-500 mb-0.5">
                          {m.name} {m.higherIsBetter ? '↑' : '↓'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={metricDraft[m.id] ?? ''}
                          onChange={(e) =>
                            setMetricDraft({ ...metricDraft, [m.id]: e.target.value })
                          }
                          className="w-full px-2.5 py-1 text-sm font-mono border border-zinc-300 rounded-md"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-zinc-700">Hyperparameters</label>
                  <button
                    type="button"
                    onClick={() => setHpRows([...hpRows, { k: '', v: '' }])}
                    className="text-xs text-zinc-600 hover:text-zinc-950 cursor-pointer"
                  >
                    + Add param
                  </button>
                </div>
                <div className="space-y-1.5">
                  {hpRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        value={row.k}
                        onChange={(e) =>
                          setHpRows(hpRows.map((r, i) => (i === idx ? { ...r, k: e.target.value } : r)))
                        }
                        placeholder="key"
                        className="w-1/2 px-2.5 py-1 text-xs font-mono border border-zinc-300 rounded"
                      />
                      <input
                        value={row.v}
                        onChange={(e) =>
                          setHpRows(hpRows.map((r, i) => (i === idx ? { ...r, v: e.target.value } : r)))
                        }
                        placeholder="value"
                        className="w-1/2 px-2.5 py-1 text-xs font-mono border border-zinc-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => setHpRows(hpRows.filter((_, i) => i !== idx))}
                        className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Takeaway</label>
                <input
                  value={editing.takeaway}
                  onChange={(e) => setEditing({ ...editing, takeaway: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Notes (Markdown body)</label>
                <textarea
                  rows={3}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Run
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
