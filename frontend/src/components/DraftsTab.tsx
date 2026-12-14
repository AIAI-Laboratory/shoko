import React, { useState } from 'react';
import {
  ExternalLink,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Clock,
  X,
} from 'lucide-react';
import { Draft, DraftRevision, DraftSection, ProjectBundle } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';

interface Props {
  bundle: ProjectBundle;
  rqFilter: string;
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
  onClearRQFilter,
  onSaveDrafts,
  onOpenExternal,
}) => {
  const { drafts, rqs, project } = bundle;
  const confirm = useConfirm();
  const [showNewDraft, setShowNewDraft] = useState(false);
  useEscapeDismiss(showNewDraft, () => setShowNewDraft(false));
  const [newDraft, setNewDraft] = useState({
    title: '',
    kind: 'main',
    overleafUrl: project.links.overleafUrl || '',
    status: 'outlining',
  });

  const [addingSectionFor, setAddingSectionFor] = useState<string | null>(null);
  const [sectionForm, setSectionForm] = useState<{ name: string; rqIds: string[]; notes: string }>({
    name: '',
    rqIds: [],
    notes: '',
  });

  const [addingRevFor, setAddingRevFor] = useState<string | null>(null);
  const [revForm, setRevForm] = useState<{ label: string; note: string }>({ label: '', note: '' });

  const createDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDraft.title.trim()) return;
    const d: Draft = {
      id: `draft-${Date.now()}`,
      title: newDraft.title.trim(),
      kind: newDraft.kind,
      overleafUrl: newDraft.overleafUrl.trim(),
      status: newDraft.status,
      sections: [
        { id: `sec-${Date.now()}-1`, name: '1. Introduction', status: 'todo', rqIds: [], notes: '' },
        { id: `sec-${Date.now()}-2`, name: '2. Related Work', status: 'todo', rqIds: [], notes: '' },
        { id: `sec-${Date.now()}-3`, name: '3. Method', status: 'todo', rqIds: [], notes: '' },
        { id: `sec-${Date.now()}-4`, name: '4. Experiments', status: 'todo', rqIds: [], notes: '' },
      ],
      revisions: [],
      updatedAt: new Date().toISOString(),
    };
    await onSaveDrafts([d, ...drafts]);
    setShowNewDraft(false);
    setNewDraft({ title: '', kind: 'main', overleafUrl: project.links.overleafUrl || '', status: 'outlining' });
  };

  const deleteDraft = async (id: string) => {
    const d = drafts.find((x) => x.id === id);
    const ok = await confirm({
      title: `Delete draft "${d?.title || ''}"?`,
      message: 'This removes the Overleaf link, section checklist, and milestones from this project.',
    });
    if (!ok) return;
    await onSaveDrafts(drafts.filter((d) => d.id !== id));
  };

  const updateDraftStatus = async (draftId: string, status: string) => {
    await onSaveDrafts(
      drafts.map((d) => (d.id === draftId ? { ...d, status, updatedAt: new Date().toISOString() } : d))
    );
  };

  const cycleSectionStatus = async (draftId: string, secId: string) => {
    await onSaveDrafts(
      drafts.map((d) => {
        if (d.id !== draftId) return d;
        return {
          ...d,
          sections: (d.sections || []).map((s) =>
            s.id === secId ? { ...s, status: SECTION_STATUS_NEXT[s.status] || 'todo' } : s
          ),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const deleteSection = async (draftId: string, secId: string) => {
    const d = drafts.find((x) => x.id === draftId);
    const sec = d?.sections?.find((s) => s.id === secId);
    const ok = await confirm({
      title: `Delete section "${sec?.name || ''}"?`,
      message: 'Remove this section from the checklist.',
    });
    if (!ok) return;
    await onSaveDrafts(
      drafts.map((d) =>
        d.id === draftId ? { ...d, sections: (d.sections || []).filter((s) => s.id !== secId) } : d
      )
    );
  };

  const addSection = async (e: React.FormEvent, draftId: string) => {
    e.preventDefault();
    if (!sectionForm.name.trim()) return;
    const sec: DraftSection = {
      id: `sec-${Date.now()}`,
      name: sectionForm.name.trim(),
      status: 'todo',
      rqIds: sectionForm.rqIds,
      notes: sectionForm.notes.trim(),
    };
    await onSaveDrafts(
      drafts.map((d) => (d.id === draftId ? { ...d, sections: [...(d.sections || []), sec] } : d))
    );
    setAddingSectionFor(null);
    setSectionForm({ name: '', rqIds: [], notes: '' });
  };

  const addRevision = async (e: React.FormEvent, draftId: string) => {
    e.preventDefault();
    if (!revForm.label.trim()) return;
    const rev: DraftRevision = {
      id: `rev-${Date.now()}`,
      label: revForm.label.trim(),
      date: new Date().toISOString().slice(0, 10),
      note: revForm.note.trim(),
    };
    await onSaveDrafts(
      drafts.map((d) => (d.id === draftId ? { ...d, revisions: [rev, ...(d.revisions || [])] } : d))
    );
    setAddingRevFor(null);
    setRevForm({ label: '', note: '' });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold text-zinc-900">Manuscripts & Overleaf</h3>
          {rqFilter && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
              Highlighting {rqFilter}
              <button onClick={onClearRQFilter} className="hover:text-blue-950 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>
        <button
          onClick={() => setShowNewDraft(true)}
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Draft
        </button>
      </div>

      {drafts.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
          No paper drafts yet. Link your Overleaf manuscript to track sections and milestones.
        </div>
      ) : (
        <div className="space-y-8">
          {drafts.map((draft) => {
            const sections = draft.sections || [];
            const doneCount = sections.filter((s) => s.status === 'done').length;

            return (
              <section key={draft.id} className="border-t border-zinc-200 pt-5 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-baseline gap-2.5">
                    <h4 className="text-base font-semibold text-zinc-950">{draft.title}</h4>
                    <span className="text-xs text-zinc-400 capitalize">{draft.kind}</span>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      · {doneCount}/{sections.length} done
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={draft.status}
                      onChange={(e) => updateDraftStatus(draft.id, e.target.value)}
                      className="h-8 text-xs px-2.5 bg-white border border-zinc-200 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
                    >
                      <option value="outlining">Outlining</option>
                      <option value="drafting">Drafting</option>
                      <option value="review">Internal Review</option>
                      <option value="submitted">Submitted</option>
                      <option value="rebuttal">Rebuttal</option>
                    </select>
                    {draft.overleafUrl && (
                      <button
                        onClick={() => onOpenExternal(draft.overleafUrl)}
                        className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs rounded-md transition cursor-pointer"
                      >
                        Open Overleaf
                        <ExternalLink className="w-3 h-3 opacity-85" />
                      </button>
                    )}
                    <button
                      onClick={() => deleteDraft(draft.id)}
                      className="p-1 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-8">
                  {/* Sections Checklist */}
                  <div className="col-span-2 space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-zinc-100">
                      <span className="text-xs font-medium text-zinc-500">Sections</span>
                      <button
                        onClick={() => setAddingSectionFor(draft.id)}
                        className="text-xs text-zinc-600 hover:text-zinc-950 cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>

                    <div className="divide-y divide-zinc-100">
                      {sections.map((sec) => {
                        const highlighted = rqFilter && sec.rqIds?.includes(rqFilter);
                        return (
                          <div
                            key={sec.id}
                            className={`py-2.5 flex items-start justify-between gap-2 group ${
                              highlighted ? 'bg-zinc-50 -mx-2 px-2 rounded' : ''
                            }`}
                          >
                            <div className="flex items-start gap-2.5 flex-1">
                              <button
                                onClick={() => cycleSectionStatus(draft.id, sec.id)}
                                className="mt-0.5 cursor-pointer"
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
                              <div className="space-y-0.5 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-[13px] ${
                                      sec.status === 'done'
                                        ? 'line-through text-zinc-400'
                                        : 'text-zinc-900 font-medium'
                                    }`}
                                  >
                                    {sec.name}
                                  </span>
                                  {(sec.rqIds || []).map((rqId) => (
                                    <span
                                      key={rqId}
                                      className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600"
                                    >
                                      {rqId}
                                    </span>
                                  ))}
                                </div>
                                {sec.notes && <p className="text-xs text-zinc-500">{sec.notes}</p>}
                              </div>
                            </div>
                            <button
                              onClick={() => deleteSection(draft.id, sec.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-zinc-300 hover:text-red-500 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {addingSectionFor === draft.id && (
                      <form
                        onSubmit={(e) => addSection(e, draft.id)}
                        className="p-3 rounded-md bg-zinc-50 border border-zinc-200 space-y-2"
                      >
                        <input
                          value={sectionForm.name}
                          onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                          placeholder="Section title"
                          className="w-full px-2.5 py-1 text-xs bg-white border border-zinc-300 rounded"
                          required
                          autoFocus
                        />
                        <input
                          value={sectionForm.notes}
                          onChange={(e) => setSectionForm({ ...sectionForm, notes: e.target.value })}
                          placeholder="Note (optional)"
                          className="w-full px-2.5 py-1 text-xs bg-white border border-zinc-300 rounded"
                        />
                        {rqs.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {rqs.map((rq) => {
                              const active = sectionForm.rqIds.includes(rq.id);
                              return (
                                <button
                                  type="button"
                                  key={rq.id}
                                  onClick={() =>
                                    setSectionForm({
                                      ...sectionForm,
                                      rqIds: active
                                        ? sectionForm.rqIds.filter((x) => x !== rq.id)
                                        : [...sectionForm.rqIds, rq.id],
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded text-[11px] font-mono border cursor-pointer ${
                                    active
                                      ? 'bg-zinc-900 text-white border-zinc-900'
                                      : 'bg-white text-zinc-600 border-zinc-300'
                                  }`}
                                >
                                  {rq.id}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAddingSectionFor(null)}
                            className="px-2 py-1 text-xs text-zinc-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-2.5 py-1 text-xs font-medium bg-zinc-900 text-white rounded cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Revision Timeline */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-zinc-100">
                      <span className="text-xs font-medium text-zinc-500">Milestones</span>
                      <button
                        onClick={() => setAddingRevFor(draft.id)}
                        className="text-xs text-zinc-600 hover:text-zinc-950 cursor-pointer"
                      >
                        + Log
                      </button>
                    </div>

                    {addingRevFor === draft.id && (
                      <form
                        onSubmit={(e) => addRevision(e, draft.id)}
                        className="p-2.5 rounded-md bg-zinc-50 border border-zinc-200 space-y-2"
                      >
                        <input
                          value={revForm.label}
                          onChange={(e) => setRevForm({ ...revForm, label: e.target.value })}
                          placeholder="v0.3 Camera-ready"
                          className="w-full px-2 py-1 text-xs bg-white border border-zinc-300 rounded"
                          required
                          autoFocus
                        />
                        <textarea
                          rows={2}
                          value={revForm.note}
                          onChange={(e) => setRevForm({ ...revForm, note: e.target.value })}
                          placeholder="What changed?"
                          className="w-full px-2 py-1 text-xs bg-white border border-zinc-300 rounded"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setAddingRevFor(null)}
                            className="px-2 py-1 text-xs text-zinc-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-2.5 py-1 text-xs bg-zinc-900 text-white rounded cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="divide-y divide-zinc-100">
                      {(draft.revisions || []).length === 0 ? (
                        <p className="text-xs text-zinc-400 py-2">No milestones logged.</p>
                      ) : (
                        draft.revisions.map((rev) => (
                          <div key={rev.id} className="py-2 space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-medium text-zinc-900">{rev.label}</span>
                              <span className="text-[11px] font-mono text-zinc-400">{rev.date}</span>
                            </div>
                            {rev.note && <p className="text-xs text-zinc-500">{rev.note}</p>}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* New Draft Modal */}
      {showNewDraft && (
        <div
          onMouseDown={backdropMouseDown(() => setShowNewDraft(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={createDraft}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">New Draft</h3>
              <button
                type="button"
                onClick={() => setShowNewDraft(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  value={newDraft.title}
                  onChange={(e) => setNewDraft({ ...newDraft, title: e.target.value })}
                  placeholder="e.g. Main Paper Draft"
                  className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Kind</label>
                  <select
                    value={newDraft.kind}
                    onChange={(e) => setNewDraft({ ...newDraft, kind: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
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
                    value={newDraft.status}
                    onChange={(e) => setNewDraft({ ...newDraft, status: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="outlining">Outlining</option>
                    <option value="drafting">Drafting</option>
                    <option value="review">Internal Review</option>
                    <option value="submitted">Submitted</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Overleaf URL</label>
                <input
                  value={newDraft.overleafUrl}
                  onChange={(e) => setNewDraft({ ...newDraft, overleafUrl: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewDraft(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 rounded-md cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
