import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  X,
  BookOpen,
  FlaskConical,
  FileText,
  Pin,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { ActiveTab, Category, Project, ProjectBundle, QuickNote, ResearchQuestion } from '../types';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';
import { useConfirm } from './ConfirmProvider';
import { MiniCalendar } from './MiniCalendar';

interface Props {
  bundle: ProjectBundle;
  categories: Category[];
  onSaveProject: (p: Project) => Promise<void>;
  onSaveRQs: (rqs: ResearchQuestion[]) => Promise<void>;
  onOpenExternal: (url: string) => void;
  onJumpToRQ: (rqId: string, tab: ActiveTab) => void;
}

const RQ_STATUS: Record<string, { label: string; dot: string; text: string; bar: string }> = {
  open: {
    label: 'Open',
    dot: 'bg-zinc-400',
    text: 'text-zinc-500',
    bar: 'border-l-zinc-300',
  },
  investigating: {
    label: 'Investigating',
    dot: 'bg-amber-500',
    text: 'text-amber-700',
    bar: 'border-l-amber-500',
  },
  answered: {
    label: 'Answered',
    dot: 'bg-emerald-600',
    text: 'text-emerald-700',
    bar: 'border-l-zinc-900',
  },
};

const STICKY_COLORS: { id: string; card: string; swatch: string; fade: string }[] = [
  { id: 'yellow', card: 'bg-[#fef9c3] border-[#f5e37d]', swatch: 'bg-[#fde047]', fade: 'from-[#fef9c3] via-[#fef9c3]/95' },
  { id: 'sky', card: 'bg-[#e0f2fe] border-[#bae6fd]', swatch: 'bg-[#7dd3fc]', fade: 'from-[#e0f2fe] via-[#e0f2fe]/95' },
  { id: 'sage', card: 'bg-[#dcfce7] border-[#bbf7d0]', swatch: 'bg-[#86efac]', fade: 'from-[#dcfce7] via-[#dcfce7]/95' },
  { id: 'rose', card: 'bg-[#ffe4e6] border-[#fecdd3]', swatch: 'bg-[#fda4af]', fade: 'from-[#ffe4e6] via-[#ffe4e6]/95' },
];

function getStickyStyle(color?: string) {
  return STICKY_COLORS.find((c) => c.id === color) || STICKY_COLORS[0];
}

interface StickyNoteCardProps {
  note: QuickNote;
  onOpen: (note: QuickNote) => void;
  onCycleColor: (id: string) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
}

const StickyNoteCard: React.FC<StickyNoteCardProps> = ({
  note,
  onOpen,
  onCycleColor,
  onTogglePin,
  onDelete,
}) => {
  const st = getStickyStyle(note.color);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const check = () => {
      setOverflowing(el.scrollHeight > el.clientHeight + 2);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [note.content]);

  return (
    <div
      onClick={() => onOpen(note)}
      className={`h-full rounded-lg border p-3 flex flex-col justify-between gap-2 group shadow-2xs hover:shadow-xs transition overflow-hidden cursor-pointer ${st.card}`}
    >
      <div ref={bodyRef} className="relative flex-1 min-h-0 overflow-hidden">
        <p className="text-[12.5px] text-zinc-900 leading-relaxed whitespace-pre-wrap break-words">
          {note.content}
        </p>
        {overflowing && (
          <div
            className={`absolute inset-x-0 bottom-0 pt-6 pb-0.5 bg-gradient-to-t ${st.fade} to-transparent flex justify-end`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(note);
              }}
              className="text-[11px] font-semibold text-zinc-800 hover:text-blue-700 underline underline-offset-2 cursor-pointer"
            >
              See more
            </button>
          </div>
        )}
      </div>

      <div
        className="shrink-0 flex items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 text-[10.5px] text-zinc-600">
          {note.rqId && (
            <span className="font-mono font-semibold px-1.5 py-0.5 leading-none rounded bg-white/70 text-zinc-800 border border-black/10">
              {note.rqId}
            </span>
          )}
          <span className="font-mono text-zinc-500">{(note.createdAt || '').slice(5, 10)}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onCycleColor(note.id)}
            className="opacity-0 group-hover:opacity-100 w-3 h-3 rounded-full border border-black/20 bg-white/70 hover:scale-110 transition cursor-pointer"
            title="Change note color"
          />
          <button
            type="button"
            onClick={() => onOpen(note)}
            className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-500 hover:text-zinc-900 transition cursor-pointer"
            title="Edit note"
          >
            <Edit3 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onTogglePin(note.id)}
            className={`p-0.5 cursor-pointer transition ${
              note.pinned
                ? 'text-zinc-900'
                : 'text-zinc-500 opacity-0 group-hover:opacity-100 hover:text-zinc-900'
            }`}
            title={note.pinned ? 'Unpin' : 'Pin'}
          >
            <Pin className={`w-3 h-3 ${note.pinned ? 'fill-zinc-900' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(note.id)}
            className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-500 hover:text-red-700 transition cursor-pointer"
            title="Delete note"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const OverviewTab: React.FC<Props> = ({
  bundle,
  categories,
  onSaveProject,
  onSaveRQs,
  onOpenExternal,
  onJumpToRQ,
}) => {
  const { project, rqs, literature, experiments, drafts } = bundle;
  const categoryName = categories.find((c) => c.id === project.categoryId)?.name;
  const confirm = useConfirm();
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaForm, setMetaForm] = useState<Project>(project);

  const [editingRQ, setEditingRQ] = useState<ResearchQuestion | null>(null);
  const [isNewRQ, setIsNewRQ] = useState(false);
  const [expandedRQs, setExpandedRQs] = useState<Record<string, boolean>>({});

  const toggleRQ = (id: string) => {
    setExpandedRQs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allRQsExpanded = rqs.length > 0 && rqs.every((r) => !!expandedRQs[r.id]);
  const toggleAllRQs = () => {
    if (allRQsExpanded) {
      setExpandedRQs({});
    } else {
      const next: Record<string, boolean> = {};
      for (const r of rqs) next[r.id] = true;
      setExpandedRQs(next);
    }
  };

  // Quick Idea Notes state
  const [ideaOpen, setIdeaOpen] = useState(false);
  const [ideaText, setIdeaText] = useState('');
  const [ideaRQ, setIdeaRQ] = useState('');
  const [ideaColor, setIdeaColor] = useState('yellow');
  const [editingIdea, setEditingIdea] = useState<QuickNote | null>(null);
  const [showAllIdeas, setShowAllIdeas] = useState(false);
  const quickNotes = project.quickNotes || [];
  const sortedIdeas = [...quickNotes].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaText.trim()) return;
    const note: QuickNote = {
      id: `idea-${Date.now()}`,
      content: ideaText.trim(),
      rqId: ideaRQ || undefined,
      color: ideaColor,
      pinned: false,
      createdAt: new Date().toISOString(),
    };
    await onSaveProject({ ...project, quickNotes: [note, ...quickNotes] });
    setIdeaText('');
    setIdeaOpen(false);
  };

  const handleSaveIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIdea || !editingIdea.content.trim()) return;
    const updated: QuickNote = {
      ...editingIdea,
      content: editingIdea.content.trim(),
      rqId: editingIdea.rqId || undefined,
    };
    await onSaveProject({
      ...project,
      quickNotes: quickNotes.map((n) => (n.id === updated.id ? updated : n)),
    });
    setEditingIdea(null);
  };

  const handleCycleIdeaColor = async (id: string) => {
    await onSaveProject({
      ...project,
      quickNotes: quickNotes.map((n) => {
        if (n.id !== id) return n;
        const idx = STICKY_COLORS.findIndex((c) => c.id === (n.color || 'yellow'));
        const next = STICKY_COLORS[(idx + 1) % STICKY_COLORS.length].id;
        return { ...n, color: next };
      }),
    });
  };

  const handleTogglePinIdea = async (id: string) => {
    await onSaveProject({
      ...project,
      quickNotes: quickNotes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
    });
  };

  const handleDeleteIdea = async (id: string) => {
    const ok = await confirm({
      title: 'Delete this idea note?',
      message: 'This quick note will be removed from Overview.',
    });
    if (!ok) return;
    if (editingIdea?.id === id) setEditingIdea(null);
    await onSaveProject({
      ...project,
      quickNotes: quickNotes.filter((n) => n.id !== id),
    });
  };
  useEscapeDismiss(editingMeta, () => setEditingMeta(false));
  useEscapeDismiss(!!editingRQ, () => setEditingRQ(null));
  useEscapeDismiss(!!editingIdea, () => setEditingIdea(null));
  useEscapeDismiss(showAllIdeas && !editingIdea, () => setShowAllIdeas(false));

  const openEditMeta = () => {
    setMetaForm({ ...project, links: { ...project.links } });
    setEditingMeta(true);
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProject(metaForm);
    setEditingMeta(false);
  };

  const openNewRQ = () => {
    setEditingRQ({
      id: `RQ${rqs.length + 1}`,
      title: '',
      description: '',
      status: 'open',
      conclusion: '',
    });
    setIsNewRQ(true);
  };

  const handleSaveRQ = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRQ || !editingRQ.title.trim()) return;
    const next = isNewRQ
      ? [...rqs, editingRQ]
      : rqs.map((r) => (r.id === editingRQ.id ? editingRQ : r));
    await onSaveRQs(next);
    setEditingRQ(null);
  };

  const handleDeleteRQ = async (id: string) => {
    const rq = rqs.find((r) => r.id === id);
    const ok = await confirm({
      title: `Delete ${id}?`,
      message: rq?.title || 'Remove this research question from the project.',
    });
    if (!ok) return;
    await onSaveRQs(rqs.filter((r) => r.id !== id));
  };

  const cycleRQStatus = async (rq: ResearchQuestion) => {
    const order = ['open', 'investigating', 'answered'];
    const nextStatus = order[(order.indexOf(rq.status) + 1) % order.length];
    await onSaveRQs(rqs.map((r) => (r.id === rq.id ? { ...r, status: nextStatus } : r)));
  };

  return (
    <div className="space-y-8">
      {/* Unified Top Block: Left (Project Header + Quick Idea Notes locked to Calendar height) | Right (Calendar) */}
      <section className="pb-6 border-b border-zinc-200 flex items-stretch justify-between gap-6">
        <div className="flex-1 min-w-0 relative">
          <div className="absolute inset-0 flex flex-col gap-4 overflow-hidden">
            {/* Project Header */}
            <div className="space-y-2 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              {categoryName && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80">
                  {categoryName}
                </span>
              )}
              {project.venue && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200">
                  {project.venue}
                </span>
              )}
              {project.deadline && (
                <span className="text-xs text-zinc-500">Due {project.deadline}</span>
              )}
              <span className="text-xs text-zinc-300">·</span>
              <span className="text-xs font-medium text-zinc-600 capitalize">{project.status}</span>
              {project.links.zoteroCollection && (
                <>
                  <span className="text-xs text-zinc-300">·</span>
                  <span className="text-xs text-zinc-500">Zotero: {project.links.zoteroCollection}</span>
                </>
              )}
              <button
                onClick={openEditMeta}
                className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded transition cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                Edit
              </button>
            </div>

            <h2 className="text-[22px] font-semibold tracking-tight text-zinc-950 leading-snug">
              {project.title}
            </h2>

            <p className="text-[13.5px] text-zinc-600 leading-relaxed">
              {project.objective || 'No research objective yet.'}
            </p>
          </div>

            {/* Quick Idea Notes right below Header (fills remaining height down to Calendar bottom, never grows taller) */}
            <div className="flex-1 min-h-0 flex flex-col gap-2.5 pt-1">
              <form
                onSubmit={handleAddIdea}
                className={`shrink-0 rounded-lg border transition bg-white ${
                  ideaOpen ? 'border-zinc-400 shadow-xs' : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
              <input
                value={ideaText}
                onFocus={() => setIdeaOpen(true)}
                onChange={(e) => setIdeaText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIdeaOpen(false);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="Ghi nhanh một ý tưởng..."
                className="w-full h-9 px-3 text-xs bg-transparent focus:outline-none"
              />
              {ideaOpen && (
                <div className="px-2.5 pb-2 pt-1 border-t border-zinc-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      {STICKY_COLORS.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => setIdeaColor(c.id)}
                          title={c.id}
                          className={`w-5 h-5 rounded-full flex items-center justify-center border cursor-pointer transition ${
                            ideaColor === c.id
                              ? 'border-zinc-800 bg-white'
                              : 'border-transparent hover:border-zinc-300'
                          }`}
                        >
                          <span className={`w-3.5 h-3.5 rounded-full ${c.swatch}`} />
                        </button>
                      ))}
                    </div>
                    {rqs.length > 0 && (
                      <select
                        value={ideaRQ}
                        onChange={(e) => setIdeaRQ(e.target.value)}
                        className="h-7 px-2 text-[11px] bg-zinc-50 border border-zinc-200 rounded text-zinc-700 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">General</option>
                        {rqs.map((rq) => (
                          <option key={rq.id} value={rq.id}>
                            {rq.id}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIdeaText('');
                        setIdeaOpen(false);
                      }}
                      className="h-7 px-2 text-xs text-zinc-500 hover:text-zinc-800 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={!ideaText.trim()}
                      className="h-7 px-3 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded cursor-pointer disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </form>

              {sortedIdeas.length > 0 && (
                <div className="flex-1 min-h-0 flex flex-col gap-2">
                  <div className="flex-1 min-h-0 grid grid-cols-2 gap-2.5">
                    {sortedIdeas.slice(0, 2).map((note) => (
                      <StickyNoteCard
                        key={note.id}
                        note={note}
                        onOpen={(n) => setEditingIdea({ ...n })}
                        onCycleColor={handleCycleIdeaColor}
                        onTogglePin={handleTogglePinIdea}
                        onDelete={handleDeleteIdea}
                      />
                    ))}
                  </div>
                  {sortedIdeas.length > 2 && (
                    <div className="shrink-0 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowAllIdeas(true)}
                        className="text-[11.5px] font-medium text-zinc-500 hover:text-blue-700 transition cursor-pointer"
                      >
                        See more (+{sortedIdeas.length - 2} notes)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Larger Calendar */}
        <div className="shrink-0">
          <MiniCalendar project={project} onSaveProject={onSaveProject} />
        </div>
      </section>

      {/* Research Questions Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold text-zinc-900">Research Questions</h3>
            <span className="text-xs text-zinc-400">
              {rqs.filter((r) => r.status === 'answered').length}/{rqs.length} answered
            </span>
          </div>
          <div className="flex items-center gap-2">
            {rqs.length > 0 && (
              <button
                onClick={toggleAllRQs}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
              >
                {allRQsExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            )}
            <button
              onClick={openNewRQ}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add RQ
            </button>
          </div>
        </div>

        {rqs.length === 0 ? (
          <div className="py-10 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-lg">
            No research questions yet. Add RQ1 to anchor your literature and experiments.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 border-t border-b border-zinc-200">
            {rqs.map((rq) => {
              const linkedPapers = literature.filter((l) => l.rqIds?.includes(rq.id));
              const linkedExps = experiments.filter((e) => e.rqIds?.includes(rq.id));
              const linkedSections = drafts.flatMap((d) =>
                (d.sections || []).filter((s) => s.rqIds?.includes(rq.id))
              );
              const st = RQ_STATUS[rq.status] || RQ_STATUS.open;
              const isOpen = !!expandedRQs[rq.id];

              return (
                <div
                  key={rq.id}
                  className={`${isOpen ? 'py-4' : 'py-3'} group hover:bg-zinc-50/60 transition px-1 -mx-1 rounded`}
                >
                  <div
                    onClick={() => toggleRQ(rq.id)}
                    className="flex items-start justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <span className="mt-1 text-zinc-400 shrink-0">
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="shrink-0 mt-0.5 font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-900 text-white">
                        {rq.id}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="text-[14px] font-semibold text-zinc-950 leading-snug">
                            {rq.title}
                          </h4>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              cycleRQStatus(rq);
                            }}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:opacity-80 ${st.text}`}
                            title="Click to cycle status"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                            {st.label}
                          </button>
                        </div>

                        {isOpen && (
                          <div className="space-y-2 pt-2" onClick={(e) => e.stopPropagation()}>
                            {rq.description && (
                              <p className="text-[13px] text-zinc-500 leading-relaxed">
                                {rq.description}
                              </p>
                            )}

                            {rq.conclusion && (
                              <div
                                className={`text-[13px] bg-zinc-50/80 border-l-2 ${st.bar} pl-3 pr-2 py-1.5 text-zinc-800`}
                              >
                                <span className="font-semibold text-zinc-950">Finding: </span>
                                {rq.conclusion}
                              </div>
                            )}

                            {/* Interactive cross-link chips */}
                            <div className="pt-1 flex items-center flex-wrap gap-2">
                              <button
                                onClick={() => onJumpToRQ(rq.id, 'literature')}
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-zinc-100/80 text-zinc-700 hover:bg-blue-50 hover:text-blue-700 border border-transparent hover:border-blue-200 transition cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5 text-zinc-400" />
                                {linkedPapers.length} papers
                              </button>
                              <button
                                onClick={() => onJumpToRQ(rq.id, 'experiments')}
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-zinc-100/80 text-zinc-700 hover:bg-blue-50 hover:text-blue-700 border border-transparent hover:border-blue-200 transition cursor-pointer"
                              >
                                <FlaskConical className="w-3.5 h-3.5 text-zinc-400" />
                                {linkedExps.length} experiments
                                {linkedExps.filter((e) => e.starred).length > 0 && (
                                  <span className="text-amber-600 font-semibold">
                                    ({linkedExps.filter((e) => e.starred).length} ★)
                                  </span>
                                )}
                              </button>
                              <button
                                onClick={() => onJumpToRQ(rq.id, 'drafts')}
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-zinc-100/80 text-zinc-700 hover:bg-blue-50 hover:text-blue-700 border border-transparent hover:border-blue-200 transition cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-zinc-400" />
                                {linkedSections.length} draft sections
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => {
                          setEditingRQ({ ...rq });
                          setIsNewRQ(false);
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-800 rounded hover:bg-zinc-100 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteRQ(rq.id)}
                        className="p-1.5 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Project Modal */}
      {editingMeta && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingMeta(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveMeta}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Edit Project</h3>
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                  <input
                    value={metaForm.title}
                    onChange={(e) => setMetaForm({ ...metaForm, title: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Category</label>
                  <select
                    value={metaForm.categoryId || ''}
                    onChange={(e) => setMetaForm({ ...metaForm, categoryId: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Objective</label>
                <textarea
                  rows={3}
                  value={metaForm.objective}
                  onChange={(e) => setMetaForm({ ...metaForm, objective: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Venue</label>
                  <input
                    value={metaForm.venue}
                    onChange={(e) => setMetaForm({ ...metaForm, venue: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={metaForm.deadline}
                    onChange={(e) => setMetaForm({ ...metaForm, deadline: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    value={metaForm.status}
                    onChange={(e) => setMetaForm({ ...metaForm, status: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="active">Active</option>
                    <option value="drafting">Drafting</option>
                    <option value="submitted">Submitted</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 border-t border-zinc-100 space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Overleaf URL</label>
                  <input
                    value={metaForm.links.overleafUrl}
                    onChange={(e) =>
                      setMetaForm({ ...metaForm, links: { ...metaForm.links, overleafUrl: e.target.value } })
                    }
                    placeholder="https://www.overleaf.com/project/..."
                    className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Zotero Collection</label>
                    <input
                      value={metaForm.links.zoteroCollection}
                      onChange={(e) =>
                        setMetaForm({
                          ...metaForm,
                          links: { ...metaForm.links, zoteroCollection: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Code Repo URL</label>
                    <input
                      value={metaForm.links.repoUrl}
                      onChange={(e) =>
                        setMetaForm({ ...metaForm, links: { ...metaForm.links, repoUrl: e.target.value } })
                      }
                      className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit RQ Modal */}
      {editingRQ && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingRQ(null))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveRQ}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                {isNewRQ ? 'New Research Question' : `Edit ${editingRQ.id}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRQ(null)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">ID</label>
                  <input
                    value={editingRQ.id}
                    disabled={!isNewRQ}
                    onChange={(e) => setEditingRQ({ ...editingRQ, id: e.target.value })}
                    className="w-full h-9 px-3 text-sm font-mono border border-zinc-300 rounded-md disabled:bg-zinc-100 focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    value={editingRQ.status}
                    onChange={(e) => setEditingRQ({ ...editingRQ, status: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="open">Open</option>
                    <option value="investigating">Investigating</option>
                    <option value="answered">Answered</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Question</label>
                <input
                  value={editingRQ.title}
                  onChange={(e) => setEditingRQ({ ...editingRQ, title: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Context / Plan</label>
                <textarea
                  rows={2}
                  value={editingRQ.description}
                  onChange={(e) => setEditingRQ({ ...editingRQ, description: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Finding / Conclusion</label>
                <textarea
                  rows={2}
                  value={editingRQ.conclusion}
                  onChange={(e) => setEditingRQ({ ...editingRQ, conclusion: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingRQ(null)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
      {/* All Idea Notes Modal */}
      {showAllIdeas && (
        <div
          onMouseDown={backdropMouseDown(() => setShowAllIdeas(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-baseline gap-2">
                <h3 className="text-sm font-semibold text-zinc-900">Idea Notes</h3>
                <span className="text-xs text-zinc-400">{sortedIdeas.length} notes</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAllIdeas(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-2 gap-3">
              {sortedIdeas.map((note) => (
                <div key={note.id} className="h-44">
                  <StickyNoteCard
                    note={note}
                    onOpen={(n) => setEditingIdea({ ...n })}
                    onCycleColor={handleCycleIdeaColor}
                    onTogglePin={handleTogglePinIdea}
                    onDelete={handleDeleteIdea}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* View / Edit Idea Note Modal */}
      {editingIdea && (
        <div
          onMouseDown={backdropMouseDown(() => setEditingIdea(null))}
          className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleSaveIdea}
            className={`rounded-xl shadow-2xl border w-full max-w-lg p-5 space-y-4 ${
              getStickyStyle(editingIdea.color).card
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-zinc-900">Idea Note</h3>
                <span className="font-mono text-[11px] text-zinc-500">
                  {(editingIdea.createdAt || '').slice(0, 10)}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setEditingIdea({ ...editingIdea, pinned: !editingIdea.pinned })
                  }
                  className={`p-1 rounded transition cursor-pointer ${
                    editingIdea.pinned
                      ? 'text-zinc-900 bg-black/5'
                      : 'text-zinc-500 hover:text-zinc-900 hover:bg-black/5'
                  }`}
                  title={editingIdea.pinned ? 'Unpin' : 'Pin'}
                >
                  <Pin className={`w-3.5 h-3.5 ${editingIdea.pinned ? 'fill-zinc-900' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteIdea(editingIdea.id)}
                  className="p-1 text-zinc-500 hover:text-red-700 rounded hover:bg-red-500/10 transition cursor-pointer"
                  title="Delete note"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingIdea(null)}
                  className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <textarea
              rows={8}
              value={editingIdea.content}
              onChange={(e) => setEditingIdea({ ...editingIdea, content: e.target.value })}
              className="w-full p-3 text-[13px] leading-relaxed text-zinc-900 bg-white/75 border border-black/10 rounded-lg focus:outline-none focus:border-blue-600 resize-y"
              placeholder="Write your idea..."
              required
              autoFocus
            />

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1">
                  {STICKY_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => setEditingIdea({ ...editingIdea, color: c.id })}
                      title={c.id}
                      className={`w-5 h-5 rounded-full flex items-center justify-center border cursor-pointer transition ${
                        (editingIdea.color || 'yellow') === c.id
                          ? 'border-zinc-900 bg-white'
                          : 'border-transparent hover:border-zinc-400'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${c.swatch}`} />
                    </button>
                  ))}
                </div>
                {rqs.length > 0 && (
                  <select
                    value={editingIdea.rqId || ''}
                    onChange={(e) =>
                      setEditingIdea({ ...editingIdea, rqId: e.target.value || undefined })
                    }
                    className="h-8 px-2 text-xs bg-white/80 border border-black/15 rounded-md text-zinc-700 focus:outline-none focus:border-blue-600"
                  >
                    <option value="">General</option>
                    {rqs.map((rq) => (
                      <option key={rq.id} value={rq.id}>
                        {rq.id}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingIdea(null)}
                  className="px-3 py-1.5 text-xs text-zinc-700 hover:bg-black/5 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md shadow-xs cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
