import React, { useEffect, useState } from 'react';
import {
  Plus,
  Settings,
  Trash2,
  X,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  FileText,
  ChevronRight,
  ChevronDown,
  Edit3,
  Check,
} from 'lucide-react';
import {
  ActiveTab,
  AppConfig,
  Baseline,
  Category,
  ComparisonMatrix,
  Draft,
  Experiment,
  LiteratureItem,
  Project,
  ProjectBundle,
  ResearchQuestion,
  ZoteroStatus,
} from './types';
import {
  CreateProject,
  DeleteExperiment,
  DeleteProject,
  GetComparisonMatrix,
  GetConfig,
  GetZoteroStatus,
  ListProjects,
  LoadProjectBundle,
  OpenExternal,
  OpenProjectFolder,
  SaveBaselines,
  SaveConfig,
  SaveDrafts,
  SaveExperiment,
  SaveLiterature,
  SaveProject,
  SaveRQs,
  SeedSampleProject,
} from '../wailsjs/go/main/App';
import { OverviewTab } from './components/OverviewTab';
import { LiteratureTab } from './components/LiteratureTab';
import { DatasetsTab } from './components/DatasetsTab';
import { ExperimentsTab } from './components/ExperimentsTab';
import { MatrixTab } from './components/MatrixTab';
import { DraftsTab } from './components/DraftsTab';
import { SettingsModal } from './components/SettingsModal';
import { backdropMouseDown, useEscapeDismiss } from './hooks/useEscapeDismiss';
import { useConfirm } from './components/ConfirmProvider';

const TAB_ORDER: ActiveTab[] = ['overview', 'literature', 'datasets', 'experiments', 'matrix', 'drafts'];

export default function App() {
  const confirm = useConfirm();
  const [config, setConfig] = useState<AppConfig>({
    dataDir: '',
    zoteroApiUrl: 'http://localhost:23119/api',
    zoteroDbPath: '',
    categories: [],
  });
  const [zoteroStatus, setZoteroStatus] = useState<ZoteroStatus | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [rqFilter, setRqFilter] = useState<string>('');
  const [datasetFilter, setDatasetFilter] = useState<string>('all');
  const [showSettings, setShowSettings] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  useEscapeDismiss(showNewProject, () => setShowNewProject(false));
  const [newProjForm, setNewProjForm] = useState({
    categoryId: '',
    title: '',
    venue: '',
    objective: '',
    overleafUrl: '',
  });
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renameCatName, setRenameCatName] = useState('');
  const [draggingSlug, setDraggingSlug] = useState<string | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
  const [toast, setToast] = useState<string>('');

  const categories = config.categories || [];

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  const refreshAll = async (preferredSlug?: string) => {
    const [cfg, zst, list] = await Promise.all([
      GetConfig(),
      GetZoteroStatus(),
      ListProjects(),
    ]);
    const parsedCfg = cfg as unknown as AppConfig;
    setConfig({ ...parsedCfg, categories: parsedCfg?.categories || [] });
    setZoteroStatus(zst as unknown as ZoteroStatus);
    const projList = (list as unknown as Project[]) || [];
    setProjects(projList);

    const target = preferredSlug || selectedSlug || projList[0]?.slug || '';
    if (target && projList.some((p) => p.slug === target)) {
      setSelectedSlug(target);
      await loadBundle(target);
    } else if (projList.length > 0) {
      setSelectedSlug(projList[0].slug);
      await loadBundle(projList[0].slug);
    } else {
      setSelectedSlug('');
      setBundle(null);
      setMatrix(null);
    }
  };

  const loadBundle = async (slug: string) => {
    const [rawB, rawM] = await Promise.all([
      LoadProjectBundle(slug),
      GetComparisonMatrix(slug),
    ]);
    const b = rawB as unknown as ProjectBundle;
    setBundle({
      project: {
        ...b.project,
        links: b.project?.links || { overleafUrl: '', zoteroCollection: '', repoUrl: '', dataUrl: '' },
        datasets: b.project?.datasets || [],
        metrics: b.project?.metrics || [],
        quickNotes: b.project?.quickNotes || [],
        deadlines: b.project?.deadlines || [],
      },
      rqs: b.rqs || [],
      literature: b.literature || [],
      baselines: b.baselines || [],
      experiments: b.experiments || [],
      drafts: b.drafts || [],
    });
    const m = rawM as unknown as ComparisonMatrix;
    setMatrix({
      datasets: m?.datasets || [],
      metrics: m?.metrics || [],
      rows: m?.rows || [],
    });
  };

  useEffect(() => {
    refreshAll();
  }, []);

  // Keyboard shortcuts: Cmd+1..6 for tabs, Cmd+Plus/Minus/0 for UI zoom
  useEffect(() => {
    const savedScale = localStorage.getItem('rh-ui-scale');
    if (savedScale) {
      document.documentElement.style.fontSize = `${savedScale}px`;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (!e.shiftKey) {
          const idx = parseInt(e.key, 10) - 1;
          if (idx >= 0 && idx < TAB_ORDER.length) {
            e.preventDefault();
            setActiveTab(TAB_ORDER[idx]);
            return;
          }
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          const cur = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          const next = Math.min(24, Math.round((cur + 1) * 10) / 10);
          document.documentElement.style.fontSize = `${next}px`;
          localStorage.setItem('rh-ui-scale', String(next));
          notify(`Zoom ${Math.round((next / 16) * 100)}%`);
        } else if (e.key === '-') {
          e.preventDefault();
          const cur = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          const next = Math.max(13, Math.round((cur - 1) * 10) / 10);
          document.documentElement.style.fontSize = `${next}px`;
          localStorage.setItem('rh-ui-scale', String(next));
          notify(`Zoom ${Math.round((next / 16) * 100)}%`);
        } else if (e.key === '0') {
          e.preventDefault();
          document.documentElement.style.fontSize = '';
          localStorage.removeItem('rh-ui-scale');
          notify('Zoom Auto');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectProject = async (slug: string) => {
    setSelectedSlug(slug);
    setRqFilter('');
    setDatasetFilter('all');
    await loadBundle(slug);
  };

  const openNewProject = (presetCategoryId?: string) => {
    setNewProjForm({
      categoryId: presetCategoryId !== undefined ? presetCategoryId : categories[0]?.id || '',
      title: '',
      venue: '',
      objective: '',
      overleafUrl: '',
    });
    setShowNewProject(true);
  };

  const saveCategories = async (nextCategories: Category[]) => {
    const nextCfg: AppConfig = { ...config, categories: nextCategories };
    await SaveConfig(nextCfg as any);
    setConfig(nextCfg);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    const cat: Category = {
      id: `cat-${Date.now()}`,
      name,
    };
    await saveCategories([...categories, cat]);
    setNewCatName('');
    setCreatingCat(false);
    notify('Category created');
  };

  const handleCommitRenameCategory = async (catId: string) => {
    const name = renameCatName.trim();
    setRenamingCatId(null);
    if (!name) return;
    const next = categories.map((c) => (c.id === catId ? { ...c, name } : c));
    await saveCategories(next);
    notify('Category renamed');
  };

  const handleDeleteCategory = async (cat: Category, e: React.MouseEvent) => {
    e.stopPropagation();
    const count = projects.filter((p) => p.categoryId === cat.id).length;
    const ok = await confirm({
      title: `Delete category "${cat.name}"?`,
      message:
        count > 0
          ? `${count} project(s) inside will be moved to Uncategorized (no project files will be deleted).`
          : 'This removes the empty category from the sidebar.',
    });
    if (!ok) return;
    const affected = projects.filter((p) => p.categoryId === cat.id);
    for (const p of affected) {
      await SaveProject({ ...p, categoryId: '' } as any);
    }
    await saveCategories(categories.filter((c) => c.id !== cat.id));
    await refreshAll();
    notify('Category deleted');
  };

  const handleMoveProjectToCategory = async (slug: string, categoryId: string) => {
    const proj = projects.find((p) => p.slug === slug);
    if (!proj || (proj.categoryId || '') === categoryId) return;
    await SaveProject({ ...proj, categoryId } as any);
    if (categoryId) {
      setCollapsedCats((prev) => ({ ...prev, [categoryId]: false }));
    }
    await refreshAll(selectedSlug);
    notify('Project moved');
  };

  const toggleCat = (id: string) => {
    setCollapsedCats((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjForm.title.trim()) return;
    const created = await CreateProject({
      slug: '',
      categoryId: newProjForm.categoryId || '',
      title: newProjForm.title.trim(),
      objective: newProjForm.objective.trim(),
      venue: newProjForm.venue.trim(),
      deadline: '',
      status: 'active',
      links: {
        overleafUrl: newProjForm.overleafUrl.trim(),
        zoteroCollection: '',
        repoUrl: '',
        dataUrl: '',
      },
      datasets: [],
      metrics: [],
      createdAt: '',
      updatedAt: '',
    } as any);
    if (newProjForm.categoryId) {
      setCollapsedCats((prev) => ({ ...prev, [newProjForm.categoryId]: false }));
    }
    setShowNewProject(false);
    setNewProjForm({ categoryId: '', title: '', venue: '', objective: '', overleafUrl: '' });
    setActiveTab('overview');
    await refreshAll((created as unknown as Project).slug);
    notify('Project created');
  };

  const handleCreateSampleProject = async () => {
    const created = await SeedSampleProject();
    setShowNewProject(false);
    setActiveTab('overview');
    await refreshAll((created as unknown as Project).slug);
    notify('Sample project created');
  };

  const handleDeleteProject = async (slug: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const p = projects.find((x) => x.slug === slug);
    const ok = await confirm({
      title: `Delete project "${p?.title || slug}"?`,
      message: 'This permanently deletes the project folder (YAML & Markdown files) from disk.',
    });
    if (!ok) return;
    await DeleteProject(slug);
    await refreshAll();
    notify('Project deleted');
  };

  const handleSaveProject = async (p: Project) => {
    await SaveProject(p as any);
    await refreshAll(p.slug);
    notify('Saved');
  };

  const handleSaveRQs = async (rqs: ResearchQuestion[]) => {
    if (!selectedSlug) return;
    await SaveRQs(selectedSlug, rqs as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveLiterature = async (items: LiteratureItem[]) => {
    if (!selectedSlug) return;
    await SaveLiterature(selectedSlug, items as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveBaselines = async (baselines: Baseline[]) => {
    if (!selectedSlug) return;
    await SaveBaselines(selectedSlug, baselines as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveExperiment = async (exp: Experiment) => {
    if (!selectedSlug) return;
    await SaveExperiment(selectedSlug, exp as any);
    await loadBundle(selectedSlug);
  };

  const handleDeleteExperiment = async (expId: string) => {
    if (!selectedSlug) return;
    await DeleteExperiment(selectedSlug, expId);
    await loadBundle(selectedSlug);
  };

  const handleSaveDrafts = async (drafts: Draft[]) => {
    if (!selectedSlug) return;
    await SaveDrafts(selectedSlug, drafts as any);
    await loadBundle(selectedSlug);
  };

  const handleSaveConfig = async (cfg: AppConfig) => {
    await SaveConfig(cfg as any);
    await refreshAll();
    notify('Settings saved');
  };

  const handleOpenExternal = (url: string) => {
    OpenExternal(url).catch((err) => notify(`Cannot open: ${err}`));
  };

  const handleJumpToRQ = (rqId: string, tab: ActiveTab) => {
    setRqFilter(rqId);
    setActiveTab(tab);
  };

  const handleJumpToDataset = (dsId: string) => {
    setDatasetFilter(dsId);
    setActiveTab('experiments');
  };

  const tabs: { id: ActiveTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview', count: bundle?.rqs.length },
    { id: 'literature', label: 'Literature', count: bundle?.literature.length },
    { id: 'datasets', label: 'Datasets', count: bundle?.project.datasets.length },
    { id: 'experiments', label: 'Experiments', count: bundle?.experiments.length },
    { id: 'matrix', label: 'Results Matrix', count: matrix?.rows.length },
    { id: 'drafts', label: 'Drafts', count: bundle?.drafts.length },
  ];

  const knownCategoryIds = new Set(categories.map((c) => c.id));
  const uncategorizedProjects = projects.filter(
    (p) => !p.categoryId || !knownCategoryIds.has(p.categoryId)
  );

  const renderProjectRow = (p: Project) => {
    const active = p.slug === selectedSlug;
    return (
      <div
        key={p.slug}
        draggable
        onDragStart={(e) => {
          setDraggingSlug(p.slug);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', p.slug);
        }}
        onDragEnd={() => {
          setDraggingSlug(null);
          setDragOverCatId(null);
        }}
        onClick={() => selectProject(p.slug)}
        className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition ${
          active
            ? 'bg-zinc-200/85 text-zinc-950'
            : 'text-zinc-700 hover:bg-zinc-200/45'
        } ${draggingSlug === p.slug ? 'opacity-50' : ''}`}
      >
        <div className="min-w-0 flex-1">
          <div className={`text-[12.5px] leading-snug truncate ${active ? 'font-medium' : 'font-normal'}`}>
            {p.title}
          </div>
          {p.venue && (
            <div className="text-[10.5px] text-zinc-500 truncate">{p.venue}</div>
          )}
        </div>
        <button
          onClick={(e) => handleDeleteProject(p.slug, e)}
          className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-600 rounded transition cursor-pointer shrink-0"
          title="Delete project"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="h-screen w-screen flex bg-white text-zinc-900 select-none">
      {/* macOS Sidebar */}
      <aside className="w-60 shrink-0 bg-[#f6f6f7] border-r border-zinc-200/90 flex flex-col">
        {/* Traffic light inset drag region */}
        <div className="h-11 mac-drag shrink-0" />

        <div className="px-3.5 pb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Projects
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => {
                setCreatingCat(true);
                setNewCatName('');
              }}
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
              title="New Category"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openNewProject()}
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition cursor-pointer"
              title="New Project"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline New Category Input */}
        {creatingCat && (
          <form onSubmit={handleCreateCategory} className="px-2.5 pb-2">
            <div className="flex items-center gap-1 bg-white border border-blue-500 rounded-md px-2 py-1 shadow-2xs">
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setCreatingCat(false);
                    setNewCatName('');
                  }
                }}
                placeholder="Category name..."
                className="flex-1 min-w-0 text-xs bg-transparent focus:outline-none text-zinc-900"
                autoFocus
              />
              <button
                type="submit"
                className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer"
                title="Create"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingCat(false);
                  setNewCatName('');
                }}
                className="p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1.5">
          {/* Categories Tree */}
          {categories.map((cat) => {
            const catProjects = projects.filter((p) => p.categoryId === cat.id);
            const collapsed = !!collapsedCats[cat.id];
            const isRenaming = renamingCatId === cat.id;
            const isDropTarget = dragOverCatId === cat.id;

            return (
              <div
                key={cat.id}
                onDragOver={(e) => {
                  if (!draggingSlug) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverCatId(cat.id);
                }}
                onDragLeave={() => {
                  if (dragOverCatId === cat.id) setDragOverCatId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const slug = e.dataTransfer.getData('text/plain') || draggingSlug;
                  setDragOverCatId(null);
                  setDraggingSlug(null);
                  if (slug) handleMoveProjectToCategory(slug, cat.id);
                }}
                className={`rounded-md transition ${
                  isDropTarget ? 'bg-blue-50/80 ring-1 ring-blue-400' : ''
                }`}
              >
                {/* Category Header Row */}
                <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-md hover:bg-zinc-200/50 transition">
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleCommitRenameCategory(cat.id);
                      }}
                      className="flex-1 flex items-center gap-1 min-w-0"
                    >
                      <input
                        value={renameCatName}
                        onChange={(e) => setRenameCatName(e.target.value)}
                        onBlur={() => handleCommitRenameCategory(cat.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingCatId(null);
                        }}
                        className="flex-1 min-w-0 text-xs font-medium bg-white border border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                        autoFocus
                      />
                    </form>
                  ) : (
                    <button
                      onClick={() => toggleCat(cat.id)}
                      className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                    >
                      <span className="text-zinc-400 shrink-0">
                        {collapsed ? (
                          <ChevronRight className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="text-[12px] font-semibold text-zinc-800 truncate">
                        {cat.name}
                      </span>
                      <span className="text-[10.5px] text-zinc-400 tabular-nums shrink-0">
                        {catProjects.length}
                      </span>
                    </button>
                  )}

                  {!isRenaming && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openNewProject(cat.id);
                        }}
                        className="p-0.5 rounded text-zinc-400 hover:text-blue-600 hover:bg-white/80 cursor-pointer"
                        title={`New project in ${cat.name}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingCatId(cat.id);
                          setRenameCatName(cat.name);
                        }}
                        className="p-0.5 rounded text-zinc-400 hover:text-zinc-800 hover:bg-white/80 cursor-pointer"
                        title="Rename category"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => handleDeleteCategory(cat, e)}
                        className="p-0.5 rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Delete category"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Nested Projects */}
                {!collapsed && (
                  <div className="ml-3 pl-2 border-l border-zinc-200/90 space-y-0.5 mt-0.5">
                    {catProjects.length === 0 ? (
                      <button
                        onClick={() => openNewProject(cat.id)}
                        className="w-full text-left px-2 py-1 text-[11.5px] text-zinc-400 hover:text-blue-600 rounded hover:bg-zinc-200/40 transition cursor-pointer"
                      >
                        + New project
                      </button>
                    ) : (
                      catProjects.map(renderProjectRow)
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Uncategorized Projects */}
          {categories.length === 0 ? (
            <div className="space-y-0.5">
              {projects.map(renderProjectRow)}
              {!creatingCat && (
                <button
                  onClick={() => {
                    setCreatingCat(true);
                    setNewCatName('');
                  }}
                  className="mt-2 w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/50 border border-dashed border-zinc-300/80 transition cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New Category
                </button>
              )}
            </div>
          ) : (
            (uncategorizedProjects.length > 0 || draggingSlug) && (
              <div
                onDragOver={(e) => {
                  if (!draggingSlug) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverCatId('__uncat__');
                }}
                onDragLeave={() => {
                  if (dragOverCatId === '__uncat__') setDragOverCatId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const slug = e.dataTransfer.getData('text/plain') || draggingSlug;
                  setDragOverCatId(null);
                  setDraggingSlug(null);
                  if (slug) handleMoveProjectToCategory(slug, '');
                }}
                className={`rounded-md pt-1 transition ${
                  dragOverCatId === '__uncat__' ? 'bg-blue-50/80 ring-1 ring-blue-400' : ''
                }`}
              >
                <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-md hover:bg-zinc-200/50 transition">
                  <button
                    onClick={() => toggleCat('__uncat__')}
                    className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                  >
                    <span className="text-zinc-400 shrink-0">
                      {collapsedCats['__uncat__'] ? (
                        <ChevronRight className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="text-[11.5px] font-medium text-zinc-500 truncate">
                      Uncategorized
                    </span>
                    <span className="text-[10.5px] text-zinc-400 tabular-nums shrink-0">
                      {uncategorizedProjects.length}
                    </span>
                  </button>
                  <button
                    onClick={() => openNewProject('')}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-blue-600 hover:bg-white/80 cursor-pointer"
                    title="New uncategorized project"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                {!collapsedCats['__uncat__'] && uncategorizedProjects.length > 0 && (
                  <div className="ml-3 pl-2 border-l border-zinc-200/80 space-y-0.5 mt-0.5">
                    {uncategorizedProjects.map(renderProjectRow)}
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Bottom Zotero & Settings bar */}
        <div className="px-2.5 py-2 border-t border-zinc-200/80">
          <button
            onClick={() => setShowSettings(true)}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/60 transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  zoteroStatus?.connected ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
              {zoteroStatus?.connected ? `Zotero · ${zoteroStatus.itemCount}` : 'Zotero not linked'}
            </span>
            <Settings className="w-3.5 h-3.5 text-zinc-400" />
          </button>
        </div>
      </aside>

      {/* Main Document Canvas */}
      <main className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Unified Compact Header: Real Tabs (left) + Key Tool Actions (right) */}
        <header className="h-12 mac-drag px-6 border-b border-zinc-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          {bundle ? (
            <nav className="mac-no-drag flex items-center gap-6 h-full">
              {tabs.map((t, idx) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    title={`⌘${idx + 1}`}
                    className={`relative h-full text-[13px] transition cursor-pointer flex items-center gap-1.5 border-b-2 ${
                      active
                        ? 'border-blue-600 text-zinc-950 font-semibold'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900 hover:border-zinc-300'
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.count !== undefined && t.count > 0 && (
                      <span
                        className={`text-[11px] tabular-nums px-1.5 py-0.2 rounded-full ${
                          active
                            ? 'bg-blue-50 text-blue-700 font-medium'
                            : 'bg-zinc-100 text-zinc-500'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <span className="text-[13px] font-medium text-zinc-500">Shoko</span>
          )}

          <div className="mac-no-drag flex items-center gap-1.5 shrink-0">
            {toast && (
              <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-zinc-900 text-white mr-1">
                {toast}
              </span>
            )}
            {bundle && (
              <>
                {bundle.project.links.overleafUrl && (
                  <button
                    onClick={() => handleOpenExternal(bundle.project.links.overleafUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Overleaf
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </button>
                )}
                {bundle.project.links.repoUrl && (
                  <button
                    onClick={() => handleOpenExternal(bundle.project.links.repoUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-zinc-100/80 hover:bg-zinc-200/70 transition cursor-pointer"
                    title="Open Code Repository"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    Repo
                  </button>
                )}
                <button
                  onClick={() => OpenProjectFolder(bundle.project.slug)}
                  className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
                  title="Reveal Markdown/YAML folder in Finder"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </header>

        {/* Workspace Body */}
        <div className="flex-1 overflow-y-auto px-8 py-6 select-text">
          {!bundle ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <div className="text-sm text-zinc-500">No research project selected.</div>
              <button
                onClick={() => openNewProject()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-zinc-900 text-white rounded-md hover:bg-zinc-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Project
              </button>
            </div>
          ) : (
            <div className="max-w-6xl mx-auto">
              {activeTab === 'overview' && (
                <OverviewTab
                  bundle={bundle}
                  categories={categories}
                  onSaveProject={handleSaveProject}
                  onSaveRQs={handleSaveRQs}
                  onOpenExternal={handleOpenExternal}
                  onJumpToRQ={handleJumpToRQ}
                />
              )}
              {activeTab === 'literature' && (
                <LiteratureTab
                  bundle={bundle}
                  zoteroStatus={zoteroStatus}
                  rqFilter={rqFilter}
                  onClearRQFilter={() => setRqFilter('')}
                  onSaveLiterature={handleSaveLiterature}
                  onReloadBundle={() => loadBundle(bundle.project.slug)}
                  onOpenExternal={handleOpenExternal}
                  onOpenSettings={() => setShowSettings(true)}
                />
              )}
              {activeTab === 'datasets' && (
                <DatasetsTab
                  bundle={bundle}
                  onSaveProject={handleSaveProject}
                  onOpenExternal={handleOpenExternal}
                  onJumpToDataset={handleJumpToDataset}
                />
              )}
              {activeTab === 'experiments' && (
                <ExperimentsTab
                  bundle={bundle}
                  rqFilter={rqFilter}
                  datasetFilter={datasetFilter}
                  onDatasetFilterChange={setDatasetFilter}
                  onClearRQFilter={() => setRqFilter('')}
                  onSaveExperiment={handleSaveExperiment}
                  onDeleteExperiment={handleDeleteExperiment}
                />
              )}
              {activeTab === 'matrix' && (
                <MatrixTab
                  bundle={bundle}
                  matrix={matrix}
                  onSaveProject={handleSaveProject}
                  onSaveBaselines={handleSaveBaselines}
                />
              )}
              {activeTab === 'drafts' && (
                <DraftsTab
                  bundle={bundle}
                  rqFilter={rqFilter}
                  onClearRQFilter={() => setRqFilter('')}
                  onSaveDrafts={handleSaveDrafts}
                  onOpenExternal={handleOpenExternal}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* New Project Modal */}
      {showNewProject && (
        <div
          onMouseDown={backdropMouseDown(() => setShowNewProject(false))}
          className="fixed inset-0 bg-black/25 flex items-center justify-center z-50 p-4"
        >
          <form
            onSubmit={handleCreateProject}
            className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">New Research Project</h3>
              <button
                type="button"
                onClick={() => setShowNewProject(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Category</label>
                <select
                  value={newProjForm.categoryId}
                  onChange={(e) => setNewProjForm({ ...newProjForm, categoryId: e.target.value })}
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
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  value={newProjForm.title}
                  onChange={(e) => setNewProjForm({ ...newProjForm, title: e.target.value })}
                  placeholder="Paper or project title"
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Target Venue</label>
                <input
                  value={newProjForm.venue}
                  onChange={(e) => setNewProjForm({ ...newProjForm, venue: e.target.value })}
                  placeholder="e.g. ACL 2027, NeurIPS 2027"
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Objective</label>
                <textarea
                  rows={2}
                  value={newProjForm.objective}
                  onChange={(e) => setNewProjForm({ ...newProjForm, objective: e.target.value })}
                  placeholder="Core research goal..."
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Overleaf URL</label>
                <input
                  value={newProjForm.overleafUrl}
                  onChange={(e) => setNewProjForm({ ...newProjForm, overleafUrl: e.target.value })}
                  placeholder="https://www.overleaf.com/project/..."
                  className="w-full px-2.5 py-1.5 text-sm border border-zinc-300 rounded-md focus:outline-none focus:border-zinc-900"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={handleCreateSampleProject}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                + Create Sample Project
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewProject(false)}
                  className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Create
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {showSettings && (
        <SettingsModal
          config={config}
          zoteroStatus={zoteroStatus}
          onSaveConfig={handleSaveConfig}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
