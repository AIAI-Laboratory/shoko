import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  FileCode2,
  Folder,
  Tag,
  Trash2,
  Edit3,
  X,
  FileText,
} from 'lucide-react';
import { LatexDoc, Project } from '../types';
import { DeleteLatexDoc, UpdateLatexDocMeta } from '../../wailsjs/go/main/App';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  docs: LatexDoc[];
  projects: Project[];
  onOpenDoc: (docId: string) => void;
  onNewDoc: (presetProjectSlug?: string) => void;
  onReloadDocs: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function formatRelativeDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return iso.slice(0, 10);
}

export const LatexDashboard: React.FC<Props> = ({
  docs,
  projects,
  onOpenDoc,
  onNewDoc,
  onReloadDocs,
  onNotify,
}) => {
  const confirm = useConfirm();
  const [filterMode, setFilterMode] = useState<'all' | 'unassigned' | 'project' | 'tag'>('all');
  const [filterValue, setFilterValue] = useState('');
  const [search, setSearch] = useState('');

  // Edit Document Metadata modal (Title, Project, Tags)
  const [editingDoc, setEditingDoc] = useState<LatexDoc | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editProjectSlug, setEditProjectSlug] = useState('');
  const [editTagsStr, setEditTagsStr] = useState('');
  useEscapeDismiss(!!editingDoc, () => setEditingDoc(null));

  const projectMap = useMemo(() => {
    const m = new Map<string, Project>();
    for (const p of projects) m.set(p.slug, p);
    return m;
  }, [projects]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of docs) {
      for (const t of d.tags || []) {
        const clean = t.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [docs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (filterMode === 'unassigned' && d.projectSlug) return false;
      if (filterMode === 'project' && d.projectSlug !== filterValue) return false;
      if (filterMode === 'tag' && !(d.tags || []).includes(filterValue)) return false;
      if (q) {
        const projName = d.projectSlug ? projectMap.get(d.projectSlug)?.title || '' : '';
        return (
          d.title.toLowerCase().includes(q) ||
          projName.toLowerCase().includes(q) ||
          (d.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [docs, filterMode, filterValue, search, projectMap]);

  const openEdit = (d: LatexDoc, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingDoc(d);
    setEditTitle(d.title);
    setEditProjectSlug(d.projectSlug || '');
    setEditTagsStr((d.tags || []).join(', '));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editTitle.trim()) return;
    const tags = editTagsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await UpdateLatexDocMeta(editingDoc.id, editTitle.trim(), editProjectSlug, tags);
    setEditingDoc(null);
    await onReloadDocs();
    onNotify('Document updated');
  };

  const handleRemoveTag = async (d: LatexDoc, tag: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextTags = (d.tags || []).filter((t) => t !== tag);
    await UpdateLatexDocMeta(d.id, d.title, d.projectSlug || '', nextTags);
    await onReloadDocs();
  };

  const handleDelete = async (d: LatexDoc, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: `Delete "${d.title}"?`,
      message: 'This permanently deletes the LaTeX document, its figures, and all version history.',
    });
    if (!ok) return;
    await DeleteLatexDoc(d.id);
    await onReloadDocs();
    onNotify('Document deleted');
  };

  const headingLabel =
    filterMode === 'all'
      ? 'All documents'
      : filterMode === 'unassigned'
      ? 'Unassigned documents'
      : filterMode === 'project'
      ? projectMap.get(filterValue)?.title || 'Project documents'
      : `Tag: ${filterValue}`;

  return (
    <div className="h-full w-full flex min-h-0 bg-white">
      {/* Left Overleaf Dashboard Sidebar */}
      <aside className="w-56 shrink-0 bg-[#f6f6f7] border-r border-zinc-200/90 flex flex-col min-h-0 py-2.5 px-2 space-y-3 overflow-y-auto">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              setFilterMode('all');
              setFilterValue('');
            }}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12px] transition cursor-pointer ${
              filterMode === 'all'
                ? 'bg-emerald-600/12 text-emerald-900 font-semibold'
                : 'text-zinc-700 hover:bg-zinc-200/50'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
              All documents
            </span>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">{docs.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterMode('unassigned');
              setFilterValue('');
            }}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12px] transition cursor-pointer ${
              filterMode === 'unassigned'
                ? 'bg-emerald-600/12 text-emerald-900 font-semibold'
                : 'text-zinc-700 hover:bg-zinc-200/50'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-zinc-500" />
              Unassigned
            </span>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
              {docs.filter((d) => !d.projectSlug).length}
            </span>
          </button>
        </div>

        {/* Filter by Research Project */}
        <div className="pt-2 border-t border-zinc-200/80 space-y-1">
          <div className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
            By Project
          </div>
          {projects.length === 0 ? (
            <div className="px-2 py-1 text-[11px] text-zinc-400">No projects yet</div>
          ) : (
            projects.map((p) => {
              const cnt = docs.filter((d) => d.projectSlug === p.slug).length;
              const active = filterMode === 'project' && filterValue === p.slug;
              return (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => {
                    setFilterMode('project');
                    setFilterValue(p.slug);
                  }}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-[12px] transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600/12 text-emerald-900 font-medium'
                      : 'text-zinc-700 hover:bg-zinc-200/50'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="truncate">{p.title}</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-zinc-400 tabular-nums shrink-0">
                    {cnt}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Filter by Tags */}
        {allTags.length > 0 && (
          <div className="pt-2 border-t border-zinc-200/80 space-y-1">
            <div className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Tags
            </div>
            {allTags.map(([tag, cnt]) => {
              const active = filterMode === 'tag' && filterValue === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setFilterMode('tag');
                    setFilterValue(tag);
                  }}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-md text-[12px] transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600/12 text-emerald-900 font-medium'
                      : 'text-zinc-700 hover:bg-zinc-200/50'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Tag className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span className="truncate">{tag}</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-zinc-400 tabular-nums shrink-0">
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Main Overleaf Documents Table */}
      <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden">
        <div className="px-7 pt-6 pb-4 space-y-4 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-lg font-semibold text-zinc-950 tracking-tight truncate">
              {headingLabel}
            </h1>
            <button
              type="button"
              onClick={() =>
                onNewDoc(filterMode === 'project' ? filterValue : undefined)
              }
              className="h-8 px-3.5 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New document
            </button>
          </div>

          <div className="relative max-w-md">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search in all documents..."
              className="w-full h-8 pl-8.5 pr-7 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-emerald-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-7 pb-8 select-text">
          {filteredDocs.length === 0 ? (
            <div className="py-16 text-center border border-dashed border-zinc-200 rounded-lg space-y-2.5">
              <div className="text-sm text-zinc-500">
                {docs.length === 0
                  ? 'No LaTeX documents yet.'
                  : 'No documents match your current filter.'}
              </div>
              <button
                type="button"
                onClick={() =>
                  onNewDoc(filterMode === 'project' ? filterValue : undefined)
                }
                className="h-8 px-3.5 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create your first LaTeX document
              </button>
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-zinc-200 text-[11.5px] font-semibold text-zinc-500">
                  <th className="py-2 pl-3 pr-4 font-semibold">Title</th>
                  <th className="py-2 px-3 font-semibold w-52">Project</th>
                  <th className="py-2 px-3 font-semibold w-32">Last modified</th>
                  <th className="py-2 pl-2 pr-3 w-16" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-[12.5px]">
                {filteredDocs.map((d) => {
                  const proj = d.projectSlug ? projectMap.get(d.projectSlug) : null;
                  return (
                    <tr
                      key={d.id}
                      onClick={() => onOpenDoc(d.id)}
                      className="group hover:bg-zinc-50 transition cursor-pointer"
                    >
                      <td className="py-2.5 pl-3 pr-4">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-medium text-zinc-900 group-hover:text-emerald-700 transition">
                            {d.title}
                          </span>
                          {(d.tags || []).map((t) => (
                            <span
                              key={t}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFilterMode('tag');
                                setFilterValue(t);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200/80 text-[10.5px] text-zinc-600 hover:bg-zinc-200/70"
                            >
                              {t}
                              <button
                                type="button"
                                onClick={(e) => handleRemoveTag(d, t, e)}
                                className="text-zinc-400 hover:text-zinc-800 cursor-pointer"
                                title="Remove tag"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-zinc-600">
                        {proj ? (
                          <span className="inline-flex items-center gap-1.5 max-w-[190px] truncate">
                            <Folder className="w-3 h-3 text-zinc-400 shrink-0" />
                            <span className="truncate">{proj.title}</span>
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-zinc-500 tabular-nums">
                        {formatRelativeDate(d.updatedAt)}
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right">
                        <div className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                          <button
                            type="button"
                            onClick={(e) => openEdit(d, e)}
                            className="p-1 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
                            title="Edit title, project & tags"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDelete(d, e)}
                            className="p-1 rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete document"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Edit Metadata Modal */}
      {editingDoc && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingDoc(null))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Edit Document</h3>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-emerald-600"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Research Project</label>
                <select
                  value={editProjectSlug}
                  onChange={(e) => setEditProjectSlug(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="">Unassigned</option>
                  {projects.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  value={editTagsStr}
                  onChange={(e) => setEditTagsStr(e.target.value)}
                  placeholder="Conference, PhD, ACL"
                  className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-md cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
