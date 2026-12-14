import React, { useState } from 'react';
import {
  ExternalLink,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Clock,
  X,
  Edit3,
  ChevronUp,
  ChevronDown,
  Square,
  CheckSquare,
  FileCode2,
} from 'lucide-react';
import { Draft, DraftRevision, DraftSection, DraftTodo, LatexDoc, ProjectBundle } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  bundle: ProjectBundle;
  rqFilter: string;
  latexDocs?: LatexDoc[];
  onOpenLatexDoc?: (docId: string) => void;
  onNewLatexDoc?: () => void;
  onClearRQFilter: () => void;
  onSaveDrafts: (drafts: Draft[]) => Promise<void>;
  onOpenExternal: (url: string) => void;
}

const SECTION_STATUS_NEXT: Record<string, string> = {
  todo: 'writing',
  writing: 'done',
  done: 'todo',
};

export const DraftsTab: React.FC<Props> = ({
  bundle,
  rqFilter,
  latexDocs = [],
  onOpenLatexDoc,
  onNewLatexDoc,
  onClearRQFilter,
  onSaveDrafts,
}) => {
  const { drafts, rqs, literature, experiments, project } = bundle;
  const confirm = useConfirm();

  const [selectedDraftId, setSelectedDraftId] = useState<string>(drafts[0]?.id || '');
  const activeDraft = drafts.find((d) => d.id === selectedDraftId) || drafts[0] || null;

  const [rightTab, setRightTab] = useState<'todos' | 'milestones'>('todos');
  const [todoInput, setTodoInput] = useState('');

  // Create / Edit Draft modal
  const [editingDraft, setEditingDraft] = useState<Draft | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);

  // Add / Edit Section modal
  const [editingSec, setEditingSec] = useState<DraftSection | null>(null);
  const [isNewSec, setIsNewSec] = useState(false);

  // Add Milestone inline
  const [addingRev, setAddingRev] = useState(false);
  const [revForm, setRevForm] = useState<{ label: string; note: string }>({ label: '', note: '' });

  useEscapeDismiss(!!editingDraft, () => setEditingDraft(null));
  useEscapeDismiss(!!editingSec, () => setEditingSec(null));

  const updateActiveDraft = async (updater: (d: Draft) => Draft) => {
    if (!activeDraft) return;
    await onSaveDrafts(
      drafts.map((d) =>
        d.id === activeDraft.id ? { ...updater(d), updatedAt: new Date().toISOString() } : d
      )
    );
  };

  const openNewDraft = () => {
    setEditingDraft({
      id: `draft-${Date.now()}`,
      title: '',
      kind: 'main',
      overleafUrl: project.links.overleafUrl || '',
      pageLimit: '8 pages',
      status: 'outlining',
      sections: [
        { id: `sec-${Date.now()}-1`, name: '1. Introduction', status: 'todo', rqIds: [], assets: '', notes: '' },
        { id: `sec-${Date.now()}-2`, name: '2. Related Work', status: 'todo', rqIds: [], assets: '', notes: '' },
        { id: `sec-${Date.now()}-3`, name: '3. Method', status: 'todo', rqIds: [], assets: '', notes: '' },
        { id: `sec-${Date.now()}-4`, name: '4. Experiments', status: 'todo', rqIds: [], assets: '', notes: '' },
        { id: `sec-${Date.now()}-5`, name: '5. Conclusion', status: 'todo', rqIds: [], assets: '', notes: '' },
      ],
      todos: [],
      revisions: [],
      updatedAt: new Date().toISOString(),
    });
    setIsNewDraft(true);
  };

  const handleSaveDraftModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft || !editingDraft.title.trim()) return;
    const cleaned = {
      ...editingDraft,
      title: editingDraft.title.trim(),
      overleafUrl: editingDraft.overleafUrl.trim(),
      pageLimit: (editingDraft.pageLimit || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    if (isNewDraft) {
      await onSaveDrafts([cleaned, ...drafts]);
      setSelectedDraftId(cleaned.id);
    } else {
      await onSaveDrafts(drafts.map((d) => (d.id === cleaned.id ? cleaned : d)));
    }
    setEditingDraft(null);
  };

  const deleteDraft = async (id: string) => {
    const d = drafts.find((x) => x.id === id);
    const ok = await confirm({
      title: `Delete draft "${d?.title || ''}"?`,
      message: 'This removes the draft outline, TODOs, and milestones.',
    });
    if (!ok) return;
    const next = drafts.filter((x) => x.id !== id);
    await onSaveDrafts(next);
    if (selectedDraftId === id) {
      setSelectedDraftId(next[0]?.id || '');
    }
  };

  // --- Sections ---

  const openNewSection = () => {
    const nextNum = (activeDraft?.sections?.length || 0) + 1;
    setEditingSec({
      id: `sec-${Date.now()}`,
      name: `${nextNum}. `,
      status: 'todo',
      rqIds: rqFilter ? [rqFilter] : [],
      assets: '',
      notes: '',
    });
    setIsNewSec(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSec || !editingSec.name.trim()) return;
    const cleaned = {
      ...editingSec,
      name: editingSec.name.trim(),
      assets: (editingSec.assets || '').trim(),
      notes: editingSec.notes.trim(),
    };
    await updateActiveDraft((d) => ({
      ...d,
      sections: isNewSec
        ? [...(d.sections || []), cleaned]
        : (d.sections || []).map((s) => (s.id === cleaned.id ? cleaned : s)),
    }));
    setEditingSec(null);
  };

  const cycleSectionStatus = async (secId: string) => {
    await updateActiveDraft((d) => ({
      ...d,
      sections: (d.sections || []).map((s) =>
        s.id === secId ? { ...s, status: SECTION_STATUS_NEXT[s.status] || 'todo' } : s
      ),
    }));
  };

  const moveSection = async (index: number, delta: number) => {
    if (!activeDraft) return;
    const list = [...(activeDraft.sections || [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    await updateActiveDraft((d) => ({ ...d, sections: list }));
  };

  const deleteSection = async (secId: string) => {
    const sec = activeDraft?.sections?.find((s) => s.id === secId);
    const ok = await confirm({
      title: `Delete section "${sec?.name || ''}"?`,
      message: 'Remove this section from the manuscript outline.',
    });
    if (!ok) return;
    await updateActiveDraft((d) => ({
      ...d,
      sections: (d.sections || []).filter((s) => s.id !== secId),
    }));
  };

  // --- TODOs ---

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    const item: DraftTodo = {
      id: `todo-${Date.now()}`,
      text: todoInput.trim(),
      done: false,
      createdAt: new Date().toISOString(),
    };
    await updateActiveDraft((d) => ({ ...d, todos: [item, ...(d.todos || [])] }));
    setTodoInput('');
  };

  const toggleTodo = async (id: string) => {
    await updateActiveDraft((d) => ({
      ...d,
      todos: (d.todos || []).map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }));
  };

  const deleteTodo = async (id: string) => {
    const ok = await confirm({
      title: 'Delete this TODO item?',
    });
    if (!ok) return;
    await updateActiveDraft((d) => ({
      ...d,
      todos: (d.todos || []).filter((t) => t.id !== id),
    }));
  };

  // --- Milestones ---

  const handleAddRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revForm.label.trim()) return;
    const rev: DraftRevision = {
      id: `rev-${Date.now()}`,
      label: revForm.label.trim(),
      date: new Date().toISOString().slice(0, 10),
      note: revForm.note.trim(),
    };
    await updateActiveDraft((d) => ({
      ...d,
      revisions: [rev, ...(d.revisions || [])],
    }));
    setAddingRev(false);
    setRevForm({ label: '', note: '' });
  };

  const deleteRevision = async (id: string) => {
    const ok = await confirm({
      title: 'Delete this milestone?',
    });
    if (!ok) return;
    await updateActiveDraft((d) => ({
      ...d,
      revisions: (d.revisions || []).filter((r) => r.id !== id),
    }));
  };

  // Helper: compute evidence & starred experiment readiness for a section's linked RQs
  const sectionReadiness = (rqIds: string[]) => {
    if (!rqIds || rqIds.length === 0) return null;
    const papers = literature.filter((l) => l.rqIds?.some((r) => rqIds.includes(r))).length;
    const starredRuns = experiments.filter(
      (e) => e.starred && e.rqIds?.some((r) => rqIds.includes(r))
    ).length;
    return { papers, starredRuns };
  };

  const sections = activeDraft?.sections || [];
  const doneCount = sections.filter((s) => s.status === 'done').length;
  const pct = sections.length > 0 ? Math.round((doneCount / sections.length) * 100) : 0;
  const todos = activeDraft?.todos || [];
  const openTodos = todos.filter((t) => !t.done).length;
  const revisions = activeDraft?.revisions || [];

  return (
    <div className="space-y-5">
      {/* Linked LaTeX Manuscripts (opens directly in LaTeX Studio) */}
      {(onOpenLatexDoc || onNewLatexDoc) && (
        <div className="p-3 rounded-lg border border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 shrink-0">
              <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
              LaTeX Documents
            </span>
            {latexDocs.length === 0 ? (
              <span className="text-xs text-zinc-400">No LaTeX document linked to this project yet.</span>
            ) : (
              latexDocs.map((ld) => (
                <button
                  key={ld.id}
                  type="button"
                  onClick={() => onOpenLatexDoc?.(ld.id)}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white hover:bg-emerald-50 text-zinc-800 hover:text-emerald-800 border border-zinc-200 hover:border-emerald-300 inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <FileCode2 className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span className="truncate max-w-[220px]">{ld.title}</span>
                </button>
              ))
            )}
          </div>
          {onNewLatexDoc && (
            <button
              type="button"
              onClick={onNewLatexDoc}
              className="h-7 px-2.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
              New LaTeX Doc
            </button>
          )}
        </div>
      )}

      {/* Top Bar: Draft Switcher Pills + Add Draft */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {drafts.map((d) => {
            const selected = activeDraft?.id === d.id;
            return (
              <button
                key={d.id}
                onClick={() => setSelectedDraftId(d.id)}
                className={`h-8 px-3 rounded-md text-xs font-medium border transition cursor-pointer inline-flex items-center gap-1.5 ${
                  selected
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                <span>{d.title}</span>
                <span className={`text-[10.5px] capitalize ${selected ? 'text-zinc-300' : 'text-zinc-400'}`}>
                  · {d.kind}
                </span>
              </button>
            );
          })}
          {rqFilter && (
            <span className="h-8 inline-flex items-center gap-1 text-xs font-medium px-2.5 rounded-md bg-zinc-100 text-zinc-800 border border-zinc-200">
              Highlighting {rqFilter}
              <button onClick={onClearRQFilter} className="hover:text-zinc-950 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <button
          onClick={openNewDraft}
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Draft
        </button>
      </div>

      {!activeDraft ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
          No paper drafts yet. Add a manuscript outline to track sections, TODOs, and milestones.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Active Draft Control Header + Progress Bar */}
          <div className="pb-4 border-b border-zinc-200 space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-base font-semibold text-zinc-950">{activeDraft.title}</h3>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200 capitalize">
                    {activeDraft.kind}
                  </span>
                  {activeDraft.pageLimit && (
                    <span className="text-xs text-zinc-500">{activeDraft.pageLimit}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={activeDraft.status}
                  onChange={(e) =>
                    updateActiveDraft((d) => ({ ...d, status: e.target.value }))
                  }
                  className="h-8 text-xs px-2.5 bg-white border border-zinc-200 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
                >
                  <option value="outlining">Outlining</option>
                  <option value="drafting">Drafting</option>
                  <option value="review">Internal Review</option>
                  <option value="submitted">Submitted</option>
                  <option value="rebuttal">Rebuttal</option>
                </select>
                <button
                  onClick={() => {
                    setEditingDraft({ ...activeDraft });
                    setIsNewDraft(false);
                  }}
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-950 bg-white hover:bg-zinc-100 border border-zinc-200 rounded-md cursor-pointer"
                  title="Edit draft settings"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => deleteDraft(activeDraft.id)}
                  className="h-8 px-2 text-zinc-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                  title="Delete draft"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Clean Progress Bar */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-xs font-mono text-zinc-500 shrink-0 tabular-nums">
                {doneCount}/{sections.length} sections ({pct}%)
              </span>
            </div>
          </div>

          {/* 2-Column Workspace: Left = Section Outline | Right = TODOs & Milestones */}
          <div className="grid grid-cols-12 gap-8">
            {/* Left (7 cols): Editable Section Outline */}
            <div className="col-span-7 space-y-2.5">
              <div className="flex items-center justify-between pb-1.5 border-b border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700">Manuscript Outline</span>
                <button
                  onClick={openNewSection}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Section
                </button>
              </div>

              {sections.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
                  No sections yet. Click <strong>Add Section</strong> to plan your paper outline.
                </div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {sections.map((sec, idx) => {
                    const highlighted = rqFilter && sec.rqIds?.includes(rqFilter);
                    const ready = sectionReadiness(sec.rqIds);

                    return (
                      <div
                        key={sec.id}
                        className={`py-3 flex items-start justify-between gap-3 group rounded transition px-2 -mx-2 ${
                          highlighted ? 'bg-zinc-100/80' : 'hover:bg-zinc-50/80'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          <button
                            onClick={() => cycleSectionStatus(sec.id)}
                            className="mt-0.5 cursor-pointer shrink-0"
                            title="Click to cycle: todo → writing → done"
                          >
                            {sec.status === 'done' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : sec.status === 'writing' ? (
                              <Clock className="w-4 h-4 text-amber-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-zinc-300" />
                            )}
                          </button>

                          <div
                            onClick={() => {
                              setEditingSec({ ...sec, rqIds: [...(sec.rqIds || [])] });
                              setIsNewSec(false);
                            }}
                            className="space-y-1 flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[13.5px] ${
                                  sec.status === 'done'
                                    ? 'line-through text-zinc-400'
                                    : 'text-zinc-950 font-medium'
                                }`}
                              >
                                {sec.name}
                              </span>
                              {(sec.rqIds || []).map((rqId) => (
                                <span
                                  key={rqId}
                                  className="font-mono text-[10.5px] font-medium px-1.5 py-0.2 rounded bg-zinc-100 text-zinc-700 border border-zinc-200"
                                >
                                  {rqId}
                                </span>
                              ))}
                              {sec.assets && (
                                <span className="text-[11px] font-mono text-zinc-500">
                                  [{sec.assets}]
                                </span>
                              )}
                            </div>

                            {sec.notes && (
                              <p
                                className={`text-xs leading-relaxed ${
                                  sec.status === 'done' ? 'text-zinc-400' : 'text-zinc-600'
                                }`}
                              >
                                {sec.notes}
                              </p>
                            )}

                            {ready && sec.status !== 'done' && (
                              <div className="text-[11px] text-zinc-400">
                                Linked evidence: {ready.papers} papers · {ready.starredRuns} ★ runs
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Reorder / Edit / Delete */}
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                          <button
                            disabled={idx === 0}
                            onClick={() => moveSection(idx, -1)}
                            className="p-1 text-zinc-400 hover:text-zinc-800 rounded disabled:opacity-25 cursor-pointer"
                            title="Move up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={idx === sections.length - 1}
                            onClick={() => moveSection(idx, 1)}
                            className="p-1 text-zinc-400 hover:text-zinc-800 rounded disabled:opacity-25 cursor-pointer"
                            title="Move down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingSec({ ...sec, rqIds: [...(sec.rqIds || [])] });
                              setIsNewSec(false);
                            }}
                            className="p-1 text-zinc-400 hover:text-zinc-800 rounded cursor-pointer"
                            title="Edit section"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteSection(sec.id)}
                            className="p-1 text-zinc-400 hover:text-red-600 rounded cursor-pointer"
                            title="Delete section"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right (5 cols): Writing TODOs & Milestones */}
            <div className="col-span-5 space-y-3">
              {/* Sub-tab header */}
              <div className="flex items-center justify-between border-b border-zinc-200">
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => setRightTab('todos')}
                    className={`pb-1.5 text-xs font-medium border-b-2 -mb-px transition cursor-pointer flex items-center gap-1.5 ${
                      rightTab === 'todos'
                        ? 'border-blue-600 text-zinc-950 font-semibold'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    Writing TODOs
                    {openTodos > 0 && (
                      <span className="text-[10.5px] font-mono text-zinc-400">{openTodos}</span>
                    )}
                  </button>
                  <button
                    onClick={() => setRightTab('milestones')}
                    className={`pb-1.5 text-xs font-medium border-b-2 -mb-px transition cursor-pointer flex items-center gap-1.5 ${
                      rightTab === 'milestones'
                        ? 'border-blue-600 text-zinc-950 font-semibold'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    Milestones
                    <span className="text-[10.5px] font-mono text-zinc-400">{revisions.length}</span>
                  </button>
                </div>

                {rightTab === 'milestones' && (
                  <button
                    onClick={() => setAddingRev(true)}
                    className="pb-1.5 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    + Log
                  </button>
                )}
              </div>

              {/* Tab A: Writing TODOs / Advisor Comments */}
              {rightTab === 'todos' ? (
                <div className="space-y-3">
                  <form onSubmit={handleAddTodo} className="flex gap-1.5">
                    <input
                      value={todoInput}
                      onChange={(e) => setTodoInput(e.target.value)}
                      placeholder="Add manuscript TODO or advisor comment..."
                      className="flex-1 h-8 px-2.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="submit"
                      disabled={!todoInput.trim()}
                      className="h-8 px-2.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-40"
                    >
                      Add
                    </button>
                  </form>

                  {todos.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-4 text-center">
                      No writing TODOs yet. Track edits, figure fixes, or advisor comments here.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {todos.map((t) => (
                        <div key={t.id} className="py-2 flex items-start justify-between gap-2 group">
                          <button
                            onClick={() => toggleTodo(t.id)}
                            className="flex items-start gap-2 text-left flex-1 min-w-0 cursor-pointer"
                          >
                            {t.done ? (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-zinc-300 mt-0.5 shrink-0" />
                            )}
                            <span
                              className={`text-xs leading-relaxed ${
                                t.done ? 'line-through text-zinc-400' : 'text-zinc-800'
                              }`}
                            >
                              {t.text}
                            </span>
                          </button>
                          <button
                            onClick={() => deleteTodo(t.id)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Tab B: Milestones */
                <div className="space-y-2.5">
                  {addingRev && (
                    <form
                      onSubmit={handleAddRevision}
                      className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 space-y-2"
                    >
                      <input
                        value={revForm.label}
                        onChange={(e) => setRevForm({ ...revForm, label: e.target.value })}
                        placeholder="e.g. v0.3 Camera-ready"
                        className="w-full h-8 px-2.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                        required
                        autoFocus
                      />
                      <textarea
                        rows={2}
                        value={revForm.note}
                        onChange={(e) => setRevForm({ ...revForm, note: e.target.value })}
                        placeholder="What changed in this revision?"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAddingRev(false)}
                          className="h-7 px-2.5 text-xs text-zinc-500 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="h-7 px-3 text-xs font-medium bg-blue-600 text-white rounded-md cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-zinc-100">
                    {revisions.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-4 text-center">No milestones logged yet.</p>
                    ) : (
                      revisions.map((rev) => (
                        <div key={rev.id} className="py-2.5 flex items-start justify-between gap-2 group">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-baseline gap-2">
                              <span className="text-xs font-semibold text-zinc-900">{rev.label}</span>
                              <span className="text-[11px] font-mono text-zinc-400">{rev.date}</span>
                            </div>
                            {rev.note && <p className="text-xs text-zinc-600 leading-relaxed">{rev.note}</p>}
                          </div>
                          <button
                            onClick={() => deleteRevision(rev.id)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Draft Modal */}
      {editingDraft && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingDraft(null))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveDraftModal}
            className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNewDraft ? 'New Draft' : 'Edit Draft'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  value={editingDraft.title}
                  onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
                  placeholder="e.g. ACL 2027 Main Paper"
                  className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Kind</label>
                  <select
                    value={editingDraft.kind}
                    onChange={(e) => setEditingDraft({ ...editingDraft, kind: e.target.value })}
                    className="w-full h-9 px-2 text-xs border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="main">Main Paper</option>
                    <option value="appendix">Appendix</option>
                    <option value="rebuttal">Rebuttal</option>
                    <option value="slides">Slides</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    value={editingDraft.status}
                    onChange={(e) => setEditingDraft({ ...editingDraft, status: e.target.value })}
                    className="w-full h-9 px-2 text-xs border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="outlining">Outlining</option>
                    <option value="drafting">Drafting</option>
                    <option value="review">Review</option>
                    <option value="submitted">Submitted</option>
                    <option value="rebuttal">Rebuttal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Page Limit</label>
                  <input
                    value={editingDraft.pageLimit || ''}
                    onChange={(e) => setEditingDraft({ ...editingDraft, pageLimit: e.target.value })}
                    placeholder="8 pages"
                    className="w-full h-9 px-2.5 text-xs border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-200/60 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Draft
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Section Modal */}
      {editingSec && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingSec(null))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveSection}
            className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNewSec ? 'Add Section' : 'Edit Section'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSec(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Section Title</label>
                  <input
                    value={editingSec.name}
                    onChange={(e) => setEditingSec({ ...editingSec, name: e.target.value })}
                    placeholder="e.g. 4. Experiments & Analysis"
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    value={editingSec.status}
                    onChange={(e) => setEditingSec({ ...editingSec, status: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="todo">To Do</option>
                    <option value="writing">Writing</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Figures / Tables Needed (optional)
                </label>
                <input
                  value={editingSec.assets || ''}
                  onChange={(e) => setEditingSec({ ...editingSec, assets: e.target.value })}
                  placeholder="e.g. Fig 1: Architecture, Table 1: Main Benchmark"
                  className="w-full h-9 px-3 text-xs font-mono border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>

              {rqs.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">Linked Research Questions</label>
                  <div className="flex flex-wrap gap-1.5">
                    {rqs.map((rq) => {
                      const active = editingSec.rqIds.includes(rq.id);
                      return (
                        <button
                          type="button"
                          key={rq.id}
                          onClick={() =>
                            setEditingSec({
                              ...editingSec,
                              rqIds: active
                                ? editingSec.rqIds.filter((x) => x !== rq.id)
                                : [...editingSec.rqIds, rq.id],
                            })
                          }
                          className={`h-7 px-2.5 rounded-md text-xs font-mono border cursor-pointer transition ${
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
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Writing Plan / Key Points</label>
                <textarea
                  rows={3}
                  value={editingSec.notes}
                  onChange={(e) => setEditingSec({ ...editingSec, notes: e.target.value })}
                  placeholder="Các ý chính cần viết trong section này..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSec(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-200/60 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save Section
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
